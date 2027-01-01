import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { validateCompleteProfile, translateValidationErrors } from './validationProfile.js';

const localesDir = join(dirname(fileURLToPath(import.meta.url)), '../i18n/locales');
const locales = ['en', 'uk', 'ru', 'fr', 'es', 'cs', 'tr', 'ar'];

const REQUIRED_COMPLETE_KEYS = [
  'usernameRequired',
  'phoneRequired',
  'ageConfirmRequired',
  'birthDateUnderAge',
  'birthDateInvalid',
];

function loadLocale(code) {
  return JSON.parse(readFileSync(join(localesDir, `${code}.json`), 'utf8'));
}

describe('complete profile validation i18n', () => {
  for (const code of locales) {
    it(`locale ${code} has required complete-profile validation strings`, () => {
      const data = loadLocale(code);
      for (const key of REQUIRED_COMPLETE_KEYS) {
        const value = data.profile?.editForm?.validation?.[key];
        assert.ok(typeof value === 'string' && value.trim(), `${code}.${key}`);
      }
      assert.ok(data.profile?.completeForm?.ageConfirm?.includes('18'), `${code} checkbox`);
      assert.ok(data.errors?.AGE_CONFIRMATION_REQUIRED?.includes('18'), `${code} API error`);
      assert.ok(data.auth?.validation?.ageConfirm?.includes('18'), `${code} registration error`);
      for (const key of ['title', 'lead', 'continue', 'error']) {
        assert.ok(data.profile?.ageConfirm?.[key]?.trim(), `${code}.profile.ageConfirm.${key}`);
      }
    });
  }

  it('translateValidationErrors resolves the required-field codes', () => {
    const errorCodes = validateCompleteProfile({}, { needsAgeConfirmation: true });
    const fakeT = (key) => `__${key.split('.').pop()}__`;
    assert.deepEqual(translateValidationErrors(errorCodes, fakeT), {
      username: '__usernameRequired__',
      phone: '__phoneRequired__',
      ageConfirmed: '__ageConfirmRequired__',
    });
  });
});
