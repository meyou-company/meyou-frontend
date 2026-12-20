import { beforeAll, expect, it } from 'vitest';
import { initI18n } from '../i18n';
import { getLiveErrorMessage } from './getLiveErrorMessage';

beforeAll(() => initI18n('en'));
const message = (status, code, text = '') =>
  getLiveErrorMessage({ response: { status, data: { code, message: text } } });

it('a removed or closed stream says so instead of "try again"', () => {
  expect(message(404, 'LIVE_STREAM_NOT_FOUND', 'Live stream not found')).toMatch(/unavailable/);
  expect(message(403, 'LIVE_STREAM_ACCESS_DENIED')).toMatch(/unavailable/);
});

it('other errors keep their texts', () => {
  expect(message(400, 'LIVE_STREAM_NOT_ACTIVE')).toBe('This live stream has already ended.');
  expect(message(403, 'LIVE_STREAM_HOST_ONLY')).toMatch(/try again/);
});
