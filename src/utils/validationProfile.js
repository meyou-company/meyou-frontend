import { CITY_NAME_MAX_LENGTH, getCityNameIssue } from './cityName.js';
import {
  isValidPersonName,
  normalizePersonName,
  PERSON_NAME_MAX_LENGTH,
  PERSON_NAME_MIN_LENGTH,
} from './personName.js';
import { normalizePhone } from './profileFormUtils.js';

const onlyLettersSpaces = (v) => /^[\p{L}\p{M}\s'-]+$/u.test(String(v || '').trim());

const isEmpty = (v) =>
  v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);

function req(values, errors, field, code) {
  if (isEmpty(values[field])) {
    errors[field] = code;
  }
}

/** Backend `MIN_USER_AGE` / `MAX_USER_AGE` of `POST /users/profile/complete`, same limits as the mobile form. */
const COMPLETE_BIRTH_DATE_RULES = { maxAge: 120, underAge: 'birthDateUnderAge', overAge: 'birthDateInvalid' };
const EDIT_BIRTH_DATE_RULES = { maxAge: 100, underAge: 'birthDateAge', overAge: 'birthDateAge' };

function validateBirthDate(value, errors, rules) {
  if (!value) return;

  const s = String(value).trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    errors.birthDate = 'birthDateInvalid';
    return;
  }

  const [y, m, d] = s.split('-').map(Number);

  const date = new Date(y, m - 1, d);

  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    errors.birthDate = 'birthDateInvalid';
    return;
  }

  let age = new Date().getFullYear() - y;
  const hasBirthdayPassed = new Date() >= new Date(y + age, m - 1, d);

  if (!hasBirthdayPassed) {
    age -= 1;
  }

  if (age < 0) {
    errors.birthDate = 'birthDateInvalid';
  } else if (age < 18) {
    errors.birthDate = rules.underAge;
  } else if (age > rules.maxAge) {
    errors.birthDate = rules.overAge;
  }
}

function applyPersonNameRules(value, errors, field, codes) {
  if (!value) return;
  const name = normalizePersonName(value);
  if (!name) return;
  if (name.length < PERSON_NAME_MIN_LENGTH) {
    errors[field] = codes.min;
    return;
  }
  if (name.length > PERSON_NAME_MAX_LENGTH) {
    errors[field] = codes.max;
    return;
  }
  if (!isValidPersonName(name)) {
    errors[field] = codes.format;
  }
}

function applySharedRules(values, e, birthDateRules) {
  applyPersonNameRules(values.firstName, e, 'firstName', {
    format: 'firstNameLettersOnly',
    min: 'firstNameMin',
    max: 'firstNameMax',
  });
  applyPersonNameRules(values.lastName, e, 'lastName', {
    format: 'lastNameLettersOnly',
    min: 'lastNameMin',
    max: 'lastNameMax',
  });

  if (values.nationality && !onlyLettersSpaces(values.nationality)) {
    e.nationality = 'nationalityLettersOnly';
  }

  if (values.phone) {
    const digits = normalizePhone(values.phone).replace(/\D/g, '');

    if (digits.length < 8) e.phone = 'phoneTooShort';
    if (digits.length > 16) e.phone = 'phoneTooLong';
  }

  if (values.username) {
    const u = values.username.trim();

    if (u.length < 3) {
      e.username = 'usernameMinLength';
    }
    if (u.length > 10) {
      e.username = 'usernameMaxLength';
    }
    if (!/^[a-zA-Z0-9._]+$/.test(u)) {
      e.username = 'usernameFormat';
    }
  }

  if (values.bio?.length > 500) {
    e.bio = 'bioMaxLength';
  }

  if (values.about?.length > 2000) {
    e.about = 'aboutMaxLength';
  }

  if (!e.city) {
    const cityIssue = getCityNameIssue(values.city, { required: false });
    if (cityIssue) {
      e.city = cityIssue;
    }
  }

  if (values.region) {
    const region = String(values.region).trim();
    if (region.length > CITY_NAME_MAX_LENGTH) {
      e.region = 'regionMaxLength';
    }
  }

  validateBirthDate(values.birthDate, e, birthDateRules);

  return e;
}

/** Fields the completion form requires: the backend contract and the mobile form (`REQUIRED_FIELDS`). */
export const COMPLETE_REQUIRED_FIELDS = ['username', 'phone'];

/**
 * Profile completion: nickname and phone are required, plus the 18+ checkbox for an account without a stored
 * confirmation. Every other field is optional and checked only when filled.
 */
export function validateCompleteProfile(
  values,
  { needsAgeConfirmation = false, ageConfirmed = false } = {},
) {
  const e = {};

  for (const field of COMPLETE_REQUIRED_FIELDS) {
    req(values, e, field, `${field}Required`);
  }

  applySharedRules(values, e, COMPLETE_BIRTH_DATE_RULES);

  if (needsAgeConfirmation && !ageConfirmed) {
    e.ageConfirmed = 'ageConfirmRequired';
  }

  return e;
}

export function validateEditProfile(values) {
  return applySharedRules(values, {}, EDIT_BIRTH_DATE_RULES);
}

export function translateValidationErrors(errorCodes, t) {
  const out = {};

  for (const [field, code] of Object.entries(errorCodes || {})) {
    out[field] = t(`profile.editForm.validation.${code}`, {
      defaultValue: code,
    });
  }

  return out;
}

const CITY_API_MESSAGE_TO_CODE = [
  { pattern: /^CITY_NAME_TOO_LONG$/i, code: 'cityMaxLength' },
  { pattern: /^CITY_NAME_INVALID$/i, code: 'cityInvalid' },
  {
    pattern: /название города|назва міста|city name/i,
    code: 'cityInvalid',
  },
];

function collectApiMessages(error) {
  const payload = error?.response?.data ?? error?.data ?? error;
  const collected = [];

  const push = (value) => {
    if (typeof value === 'string' && value.trim()) {
      collected.push(value.trim());
    } else if (Array.isArray(value)) {
      value.forEach(push);
    } else if (value && typeof value === 'object') {
      push(value.message);
      push(value.messages);
      push(value.constraints);
      if (typeof value.property === 'string' && value.constraints) {
        Object.values(value.constraints).forEach(push);
      }
    }
  };

  push(payload?.message);
  push(payload?.details);
  return collected;
}

/**
 * Map API location validation to the matching field only.
 * City errors never land on country/region, and vice versa.
 */
export function locationFieldErrorsFromApi(error) {
  const fieldErrors = {};

  for (const message of collectApiMessages(error)) {
    if (/country|країна|страна/i.test(message) && !/city|місто|город/i.test(message)) {
      fieldErrors.country = 'countryRequired';
      continue;
    }

    if (/region|регіон|регион/i.test(message) && !/city|місто|город/i.test(message)) {
      fieldErrors.region = 'regionMaxLength';
      continue;
    }

    const cityMatch = CITY_API_MESSAGE_TO_CODE.find((item) =>
      item.pattern.test(message),
    );
    if (cityMatch) {
      fieldErrors.city = cityMatch.code;
    }
  }

  return fieldErrors;
}

/** Completion form: location errors plus the server's birth date and 18+ refusals, each on its own field. */
export function completeFieldErrorsFromApi(error) {
  const fieldErrors = locationFieldErrorsFromApi(error);
  const messages = collectApiMessages(error);
  const code = (error?.response?.data ?? error?.data ?? error)?.code;

  if (messages.some((message) => /BIRTH_DATE_UNDER_MIN_AGE/.test(message))) {
    fieldErrors.birthDate = 'birthDateUnderAge';
  } else if (messages.some((message) => /BIRTH_DATE_INVALID/.test(message))) {
    fieldErrors.birthDate = 'birthDateInvalid';
  }

  if (code === 'AGE_CONFIRMATION_REQUIRED') {
    fieldErrors.ageConfirmed = 'ageConfirmRequired';
  }

  return fieldErrors;
}
