import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  captureReactivationFromError,
  clearReactivation,
  describeAuthError,
  readReactivation,
  takeReactivationFromError,
} from './reactivationSession';

const TOKEN = 'A'.repeat(40) + '-_9';

function refusal(code, details, status = 403) {
  return { response: { status, data: { statusCode: status, code, details } } };
}

afterEach(() => {
  clearReactivation();
  vi.useRealTimers();
});

describe('takeReactivationFromError', () => {
  it('reads a deactivated refusal and scrubs the token from the error', () => {
    const err = refusal('ACCOUNT_DEACTIVATED', {
      reactivationToken: TOKEN,
      expiresInSec: 600,
      allowedOperations: ['REACTIVATE', 'REQUEST_DELETION'],
    });
    const ctx = takeReactivationFromError(err, { source: 'password' });
    expect(ctx).toMatchObject({
      token: TOKEN,
      code: 'ACCOUNT_DEACTIVATED',
      allowedOperations: ['REACTIVATE', 'REQUEST_DELETION'],
      source: 'password',
    });
    expect(err.response.data.details.reactivationToken).toBeUndefined();
    expect(JSON.stringify(err)).not.toContain(TOKEN);
  });

  it('keeps scheduledDeletionAt for a pending deletion', () => {
    const ctx = takeReactivationFromError(
      refusal('ACCOUNT_DELETION_PENDING', {
        reactivationToken: TOKEN,
        expiresInSec: 600,
        allowedOperations: ['REACTIVATE'],
        scheduledDeletionAt: '2027-01-05T10:00:00.000Z',
      }),
    );
    expect(ctx.scheduledDeletionAt).toBe('2027-01-05T10:00:00.000Z');
    expect(ctx.allowedOperations).toEqual(['REACTIVATE']);
  });

  it('never offers REACTIVATE for a moderation suspension (even if the payload did)', () => {
    const ctx = takeReactivationFromError(
      refusal(
        'ACCOUNT_SUSPENDED',
        {
          reactivationToken: TOKEN,
          expiresInSec: 600,
          allowedOperations: ['REACTIVATE', 'REQUEST_DELETION'],
          indefinite: true,
        },
        401,
      ),
    );
    expect(ctx.allowedOperations).toEqual(['REQUEST_DELETION']);
    expect(ctx.indefinite).toBe(true);
  });

  it('ignores a suspension that offers no operation', () => {
    expect(
      takeReactivationFromError(
        refusal('ACCOUNT_SUSPENDED', { reactivationToken: TOKEN, allowedOperations: ['REACTIVATE'] }, 401),
      ),
    ).toBeNull();
  });

  it.each([
    ['other code', refusal('INVALID_CREDENTIALS', { reactivationToken: TOKEN, allowedOperations: ['REACTIVATE'] }, 401)],
    ['no details', refusal('ACCOUNT_DEACTIVATED', undefined)],
    ['suspension without token', refusal('ACCOUNT_SUSPENDED', { suspendedUntil: '2027-01-01' }, 401)],
    ['network error', { message: 'Network Error', code: 'ERR_NETWORK' }],
    ['null', null],
  ])('returns null for %s', (_label, err) => {
    expect(takeReactivationFromError(err)).toBeNull();
  });

  it('rejects a malformed token but still scrubs it', () => {
    const err = refusal('ACCOUNT_DEACTIVATED', {
      reactivationToken: 'short<script>',
      allowedOperations: ['REACTIVATE'],
    });
    expect(takeReactivationFromError(err)).toBeNull();
    expect(err.response.data.details.reactivationToken).toBeUndefined();
  });
});

describe('in-memory holder', () => {
  it('stores in memory only (no web storage) and clears', () => {
    const err = refusal('ACCOUNT_DEACTIVATED', {
      reactivationToken: TOKEN,
      expiresInSec: 600,
      allowedOperations: ['REACTIVATE'],
    });
    expect(captureReactivationFromError(err)).toBe(true);
    expect(readReactivation()?.token).toBe(TOKEN);
    const storages = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
    expect(storages).not.toContain(TOKEN);
    expect(window.location.href).not.toContain(TOKEN);
    clearReactivation();
    expect(readReactivation()).toBeNull();
  });

  it('expires before the server TTL', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T10:00:00Z'));
    captureReactivationFromError(
      refusal('ACCOUNT_DEACTIVATED', {
        reactivationToken: TOKEN,
        expiresInSec: 600,
        allowedOperations: ['REACTIVATE'],
      }),
    );
    vi.setSystemTime(new Date('2026-12-06T10:09:50Z'));
    expect(readReactivation()).not.toBeNull();
    vi.setSystemTime(new Date('2026-12-06T10:09:56Z'));
    expect(readReactivation()).toBeNull();
  });

  it('describeAuthError exposes only status and code', () => {
    const err = refusal('ACCOUNT_DEACTIVATED', { reactivationToken: TOKEN });
    expect(JSON.stringify(describeAuthError(err))).not.toContain(TOKEN);
    expect(describeAuthError(err)).toMatchObject({ status: 403, code: 'ACCOUNT_DEACTIVATED' });
  });
});
