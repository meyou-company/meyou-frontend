import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  COMPLETE_REQUIRED_FIELDS,
  completeFieldErrorsFromApi,
  locationFieldErrorsFromApi,
  validateCompleteProfile,
  validateEditProfile,
} from './validationProfile.js';

const uk = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../i18n/locales/uk.json'),
    'utf8',
  ),
);

function completeValues(overrides = {}) {
  return {
    firstName: 'Anna',
    lastName: 'Koval',
    username: 'anna.k',
    phone: '+380501234567',
    nationality: 'Ukrainian',
    country: 'France',
    city: 'Paris',
    gender: 'FEMALE',
    birthDate: '1995-05-01',
    interests: ['travel'],
    hobbies: ['music'],
    ...overrides,
  };
}

describe('validateCompleteProfile city', () => {
  it('accepts international city names', () => {
    const cities = [
      'Saint-Étienne',
      "Xi'an",
      'Washington, D.C.',
      '’Aïn Deheb',
      'Нью-Йорк',
      'الرياض',
      '東京',
    ];

    for (const city of cities) {
      const errors = validateCompleteProfile(completeValues({ city }));
      assert.equal(errors.city, undefined, city);
    }
  });

  it('keeps city, country, and region errors on their own fields', () => {
    const cityOnly = validateCompleteProfile(
      completeValues({ city: '<script>Paris</script>' }),
    );
    assert.equal(cityOnly.city, 'cityInvalid');
    assert.equal(cityOnly.country, undefined);
    assert.equal(cityOnly.region, undefined);

    const noCountry = validateCompleteProfile(completeValues({ country: '', city: '' }));
    assert.deepEqual(noCountry, {});

    const regionOnly = validateEditProfile({
      region: 'x'.repeat(200),
      city: 'Saint-Étienne',
      country: 'France',
    });
    assert.equal(regionOnly.region, 'regionMaxLength');
    assert.equal(regionOnly.city, undefined);
    assert.equal(regionOnly.country, undefined);
  });
});

describe('locationFieldErrorsFromApi', () => {
  it('maps a city API message only to city', () => {
    const errors = locationFieldErrorsFromApi({
      response: {
        data: {
          code: 'VALIDATION_ERROR',
          message: 'CITY_NAME_INVALID',
        },
      },
    });
    assert.deepEqual(errors, { city: 'cityInvalid' });
  });

  it('does not copy a country message onto city', () => {
    const errors = locationFieldErrorsFromApi({
      response: {
        data: { message: ['country should not be empty'] },
      },
    });
    assert.equal(errors.city, undefined);
    assert.equal(errors.country, 'countryRequired');
  });
});

describe('validateCompleteProfile person names', () => {
  it('accepts international first and last names', () => {
    const names = [
      ['Anička', 'Nováková'],
      ['Jiří', 'Dvořák'],
      ['François', "O'Connor"],
      ['Олександра', 'Шевченко'],
      ['محمد', 'علي'],
    ];

    for (const [firstName, lastName] of names) {
      const errors = validateCompleteProfile(
        completeValues({ firstName, lastName }),
      );
      assert.equal(errors.firstName, undefined, firstName);
      assert.equal(errors.lastName, undefined, lastName);
    }
  });

  it('accepts ASCII and typographic apostrophes', () => {
    const ascii = validateCompleteProfile(
      completeValues({ lastName: "O'Connor" }),
    );
    const typographic = validateCompleteProfile(
      completeValues({ lastName: 'O\u2019Connor' }),
    );
    assert.equal(ascii.lastName, undefined);
    assert.equal(typographic.lastName, undefined);
  });

  it('uses the shared 2–32 length rule on complete and edit', () => {
    assert.equal(
      validateCompleteProfile(completeValues({ firstName: 'A' })).firstName,
      'firstNameMin',
    );
    assert.equal(
      validateEditProfile({ firstName: 'A'.repeat(33) }).firstName,
      'firstNameMax',
    );
    assert.equal(
      validateEditProfile({ firstName: 'A'.repeat(32) }).firstName,
      undefined,
    );
  });

  it('does not change city, nationality, or username rules', () => {
    const okCity = validateCompleteProfile(completeValues({ city: "Xi'an" }));
    assert.equal(okCity.city, undefined);

    const badNationality = validateCompleteProfile(
      completeValues({ nationality: 'Ukrainian123' }),
    );
    assert.equal(badNationality.nationality, 'nationalityLettersOnly');
    assert.equal(badNationality.firstName, undefined);

    const badUsername = validateCompleteProfile(
      completeValues({ username: 'Анна' }),
    );
    assert.equal(badUsername.username, 'usernameFormat');
    assert.equal(badUsername.firstName, undefined);
  });

  it('rejects HTML in firstName on complete and edit', () => {
    const complete = validateCompleteProfile(
      completeValues({ firstName: '<script>Anna</script>' }),
    );
    assert.equal(complete.firstName, 'firstNameLettersOnly');

    const edit = validateEditProfile({ firstName: 'Anička1' });
    assert.equal(edit.firstName, 'firstNameLettersOnly');
  });
});

describe('Ukrainian city validation copy', () => {
  it('does not use Russian wording', () => {
    const cityInvalid = uk.profile.editForm.validation.cityInvalid;
    const cityRequired = uk.profile.editForm.validation.cityRequired;
    const combined = `${cityInvalid} ${cityRequired} ${uk.errors.CITY_NAME_INVALID}`;
    assert.match(cityInvalid, /міст/);
    assert.doesNotMatch(combined, /город|может|только|буквы|препинания/);
  });
});

/** `YYYY-MM-DD` of someone who turned `years` `days` days ago (negative: still to come). */
function birthDateFor(years, days = 0) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear() - years}-${pad(d.getMonth() + 1)}-${pad(Math.min(d.getDate(), 28))}`;
}

const EMPTY_COMPLETE = {
  firstName: '',
  lastName: '',
  username: '',
  phone: '',
  nationality: '',
  country: '',
  city: '',
  gender: null,
  birthDate: '',
  maritalStatus: '',
  bio: '',
  interests: [],
  hobbies: [],
};

describe('validateCompleteProfile required fields (backend contract, same as mobile)', () => {
  it('requires only the nickname and the phone', () => {
    assert.deepEqual(COMPLETE_REQUIRED_FIELDS, ['username', 'phone']);
    assert.deepEqual(validateCompleteProfile(EMPTY_COMPLETE), {
      username: 'usernameRequired',
      phone: 'phoneRequired',
    });
  });

  it('accepts nickname + phone with every other field empty', () => {
    assert.deepEqual(
      validateCompleteProfile({ ...EMPTY_COMPLETE, username: 'anna.k', phone: '+380501234567' }),
      {},
    );
  });

  it('asks the 18+ confirmation only from an account without a stored one', () => {
    const values = completeValues();
    assert.deepEqual(validateCompleteProfile(values, { needsAgeConfirmation: true }), {
      ageConfirmed: 'ageConfirmRequired',
    });
    assert.deepEqual(
      validateCompleteProfile(values, { needsAgeConfirmation: true, ageConfirmed: true }),
      {},
    );
    assert.deepEqual(validateCompleteProfile(values, { needsAgeConfirmation: false }), {});
  });

  it('the checkbox does not replace the check of a stated birth date', () => {
    const confirmed = { needsAgeConfirmation: true, ageConfirmed: true };
    const check = (birthDate) =>
      validateCompleteProfile(completeValues({ birthDate }), confirmed).birthDate;
    assert.equal(check(birthDateFor(17)), 'birthDateUnderAge');
    assert.equal(check(birthDateFor(18, 40)), undefined);
    assert.equal(check(birthDateFor(110)), undefined);
    assert.equal(check(birthDateFor(125)), 'birthDateInvalid');
    assert.equal(check(birthDateFor(-2)), 'birthDateInvalid');
    assert.equal(check('01.01.19'), 'birthDateInvalid');
  });

  it('the edit form keeps its own 18–100 rule', () => {
    assert.equal(validateEditProfile({ birthDate: birthDateFor(17) }).birthDate, 'birthDateAge');
    assert.equal(validateEditProfile({ birthDate: birthDateFor(110) }).birthDate, 'birthDateAge');
    assert.equal(validateEditProfile({ birthDate: '' }).birthDate, undefined);
  });
});

describe('completeFieldErrorsFromApi', () => {
  const from = (data) => completeFieldErrorsFromApi({ response: { data } });

  it('maps birth date and 18+ refusals to their fields', () => {
    assert.deepEqual(from({ code: 'VALIDATION_ERROR', message: ['BIRTH_DATE_UNDER_MIN_AGE'] }), {
      birthDate: 'birthDateUnderAge',
    });
    assert.deepEqual(from({ code: 'VALIDATION_ERROR', message: 'BIRTH_DATE_INVALID' }), {
      birthDate: 'birthDateInvalid',
    });
    assert.deepEqual(from({ code: 'AGE_CONFIRMATION_REQUIRED', message: 'Confirm …' }), {
      ageConfirmed: 'ageConfirmRequired',
    });
    assert.deepEqual(from({ code: 'VALIDATION_ERROR', message: 'CITY_NAME_INVALID' }), {
      city: 'cityInvalid',
    });
  });
});
