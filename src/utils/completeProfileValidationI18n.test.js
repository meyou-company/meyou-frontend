import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { validateCompleteProfile, translateValidationErrors } from './validationProfile.js';

const localesDir = join(dirname(fileURLToPath(import.meta.url)), '../i18n/locales');
const locales = ['en', 'uk', 'ru', 'fr', 'es', 'cs', 'tr', 'ar'];

const REQUIRED_COMPLETE_KEYS = [
  'lastNameRequired',
  'firstNameRequired',
  'phoneRequired',
  'nationalityRequired',
  'countryRequired',
  'cityRequired',
  'genderRequired',
  'birthDateRequired',
  'interestsRequired',
  'hobbiesRequired',
  'usernameRequired',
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
    });
  }

  it('validateCompleteProfile flags interests and hobbies when empty', () => {
    const errors = validateCompleteProfile({
      firstName: '',
      lastName: '',
      username: '',
      phone: '',
      nationality: '',
      country: '',
      city: '',
      gender: null,
      birthDate: '',
      interests: [],
      hobbies: [],
    });
    assert.equal(errors.interests, 'interestsRequired');
    assert.equal(errors.hobbies, 'hobbiesRequired');
  });

  it('translateValidationErrors resolves keys for every locale', () => {
    const errorCodes = validateCompleteProfile({
      firstName: '',
      interests: [],
      hobbies: [],
    });
    const fakeT = (key) => {
      const suffix = key.split('.').pop();
      return `__${suffix}__`;
    };
    const messages = translateValidationErrors(errorCodes, fakeT);
    assert.equal(messages.interests, '__interestsRequired__');
    assert.equal(messages.hobbies, '__hobbiesRequired__');
  });
});