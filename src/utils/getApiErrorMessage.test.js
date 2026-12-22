import { beforeAll, describe, expect, it } from 'vitest';
import { initI18n } from '../i18n/index.js';
import {
  getApiErrorCode,
  getApiErrorMessage,
  getRetryAfterSeconds,
} from './getApiErrorMessage.js';
import { createCloudinaryUploadError } from './mediaUploadApiError.js';

describe('getApiErrorMessage — upload / rate limit', () => {
  beforeAll(async () => {
    await initI18n('en');
  });

  it('maps presign HTTP 429 with RATE_LIMITED body and retryAfterSeconds', () => {
    const err = {
      response: {
        status: 429,
        data: {
          code: 'RATE_LIMITED',
          details: { retryAfterSeconds: 42 },
        },
        headers: {},
      },
    };
    expect(getApiErrorCode(err)).toBe('RATE_LIMITED');
    expect(getRetryAfterSeconds(err)).toBe(42);
    const message = getApiErrorMessage(err);
    expect(message).toMatch(/42/);
    expect(message).toMatch(/Too many attempts\. Try again in 42/);
  });

  it('maps HTTP 429 without body code using Retry-After header', () => {
    const err = {
      response: {
        status: 429,
        data: { message: 'Too Many Requests' },
        headers: { 'retry-after': '15' },
      },
    };
    expect(getApiErrorCode(err)).toBe('RATE_LIMITED');
    expect(getRetryAfterSeconds(err)).toBe(15);
    const message = getApiErrorMessage(err);
    expect(message).toMatch(/15/);
  });

  it('maps Cloudinary 500 upload failure to MEDIA_UPLOAD_FAILED', () => {
    const err = createCloudinaryUploadError({ status: 500, statusText: 'Error' }, {
      error: { message: 'cloudinary down' },
    });
    expect(getApiErrorCode(err)).toBe('MEDIA_UPLOAD_FAILED');
    const message = getApiErrorMessage(err);
    expect(message).toMatch(/Could not upload/i);
  });

  it('maps class-validator email message to a localized validation key', () => {
    const err = {
      response: {
        status: 400,
        data: {
          message: ['email must be an email'],
        },
      },
    };
    expect(getApiErrorCode(err)).toBe('VALIDATION_EMAIL_INVALID');
    const message = getApiErrorMessage(err);
    expect(message).toMatch(/valid email/i);
    expect(message).not.toMatch(/must be an email/i);
  });

  it('treats fetch network errors as NETWORK_ERROR', () => {
    const err = { code: 'ERR_NETWORK', message: 'Network Error' };
    expect(getApiErrorCode(err)).toBe('NETWORK_ERROR');
    const message = getApiErrorMessage(err);
    expect(message).toMatch(/connect/i);
  });
});

describe('getApiErrorMessage — Luna errors', () => {
  beforeAll(async () => {
    await initI18n('uk');
  });

  it('maps Luna OpenAI rate limit with retry metadata', async () => {
    const { getLunaErrorMeta, isLunaRetryAllowed, getApiErrorMessage } = await import(
      './getApiErrorMessage.js'
    );
    const err = {
      response: {
        data: {
          code: 'LUNA_OPENAI_RATE_LIMIT',
          details: { retryable: true, retryAfterSeconds: 5 },
        },
      },
    };
    expect(getLunaErrorMeta(err).retryable).toBe(true);
    expect(isLunaRetryAllowed(err)).toBe(true);
    const message = getApiErrorMessage(err);
    expect(message).toMatch(/запит/i);
  });

  it('allows retry when the backend could not mark the error (offline, gateway, busy)', async () => {
    const { isLunaRetryAllowed } = await import('./getApiErrorMessage.js');
    expect(isLunaRetryAllowed({ code: 'ERR_NETWORK', message: 'Network Error' })).toBe(true);
    expect(isLunaRetryAllowed({ code: 'ECONNABORTED', message: 'timeout of 25000ms exceeded' })).toBe(true);
    expect(isLunaRetryAllowed({ response: { status: 502, data: '' } })).toBe(true);
    expect(isLunaRetryAllowed({ response: { status: 429, data: { code: 'LUNA_BUSY' } } })).toBe(true);
    expect(isLunaRetryAllowed({ response: { status: 500, data: { code: 'INTERNAL_ERROR' } } })).toBe(false);
    expect(isLunaRetryAllowed({ response: { status: 429, data: { code: 'LUNA_DAILY_LIMIT' } } })).toBe(false);
  });

  it('hides retry for platform budget exhaustion', async () => {
    const { isLunaRetryAllowed } = await import('./getApiErrorMessage.js');
    const err = {
      response: {
        data: {
          code: 'LUNA_OPENAI_INSUFFICIENT_QUOTA',
          details: { retryable: false, quotaRestored: true },
        },
      },
    };
    expect(isLunaRetryAllowed(err)).toBe(false);
  });

  it('does not leak raw provider errors in the message', () => {
    const err = {
      response: {
        data: {
          code: 'LUNA_AI_UNAVAILABLE',
          message: 'OpenAI 503: insufficient_quota internal trace',
        },
      },
    };
    const message = getApiErrorMessage(err);
    expect(message).not.toMatch(/trace/i);
    expect(message).not.toMatch(/OpenAI/i);
  });
});