import { normalizePersonName } from './personName.js';
import { normalizePhone } from './profileFormUtils';

/** Перевірка формату YYYY-MM-DD та віку 18–100 */
export function isValidBirthDate(s) {
  if (!s || typeof s !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return false;

  const today = new Date();
  let age = today.getFullYear() - y;
  const birthdayThisYear = new Date(today.getFullYear(), m - 1, d);
  const hasBirthdayPassed = today >= birthdayThisYear;

  if (!hasBirthdayPassed) age--;

  return age >= 18 && age <= 100;
}

const MAX_INTERESTS = 10;
const MAX_HOBBIES = 10;

const mapSelectToStrings = (arr, max) =>
  (Array.isArray(arr) ? arr : [])
    .map((x) => (typeof x === 'string' ? x : x?.value))
    .filter(Boolean)
    .slice(0, max);

export function normalizeForValidation(v) {
  return {
    firstName: v.firstName,
    lastName: v.lastName,
    phone: normalizePhone(v.phone),

    nationality: v.nationality,
    username: v.username,
    bio: v.bio,
    about: v.about,

    profession: v.profession,

    languages: mapSelectToStrings(v.languages, 20),
    interests: mapSelectToStrings(v.interests, MAX_INTERESTS),
    hobbies: mapSelectToStrings(v.hobbies, MAX_HOBBIES),

    maritalStatus: v.maritalStatus?.value || '',
    country: v.country?.value || '',
    region:
      typeof v.region === 'string'
        ? v.region.trim()
        : v.region?.value || v.region?.label || '',
    city: v.city?.value || '',

    gender: v.gender,
    birthDate: v.birthDate,

    instagram: v.instagram,
    telegram: v.telegram,
    profileVisibility: v.profileVisibility || {},
  };
}

export function toEditProfilePayload(v) {
  const birthDate =
    v.birthDate && typeof v.birthDate === 'string' && v.birthDate.trim()
      ? v.birthDate.trim()
      : undefined;

  const interests = mapSelectToStrings(v.interests, MAX_INTERESTS);
  const hobbies = mapSelectToStrings(v.hobbies, MAX_HOBBIES);
  const languages = mapSelectToStrings(v.languages, 20);

  const payload = {
    firstName: normalizePersonName(v.firstName || ''),
    lastName: normalizePersonName(v.lastName || ''),

    birthDate: birthDate ? `${birthDate}T00:00:00.000Z` : undefined,
    phone: normalizePhone(v.phone),

    nationality: v.nationality?.trim(),

    country: v.country?.value || undefined,
    city: v.city?.value || undefined,

    maritalStatus: v.maritalStatus?.value || undefined,
    gender: v.gender || undefined,

    bio: v.bio?.trim() || undefined,
    about: v.about?.trim() || undefined,
    profession: v.profession?.trim() || undefined,

    instagram: v.instagram?.trim() || undefined,
    telegram: v.telegram?.trim() || undefined,
    interests,
    hobbies,
    languages,

    profileVisibility: v.profileVisibility || undefined,
  };

  if (v.username?.trim()) {
    payload.username = v.username.trim();
  }

  return payload;
}
/** `ageConfirmed` — the 18+ checkbox was shown and ticked; `false` is never sent (the backend refuses it). */
export function toCompleteProfilePayload(v, { ageConfirmed = false } = {}) {
  const birthDate =
    v.birthDate && typeof v.birthDate === 'string' && v.birthDate.trim()
      ? v.birthDate.trim()
      : undefined;

  const interests = mapSelectToStrings(v.interests, MAX_INTERESTS);
  const hobbies = mapSelectToStrings(v.hobbies, MAX_HOBBIES);

  const city =
    typeof v.city === 'string'
      ? v.city.trim()
      : v.city?.value || v.city?.label || undefined;

  const gender =
    typeof v.gender === 'string'
      ? v.gender
      : v.gender?.value || undefined;

  const payload = {
    firstName: normalizePersonName(v.firstName || ''),
    lastName: normalizePersonName(v.lastName || ''),

    birthDate: birthDate ? `${birthDate}T00:00:00.000Z` : undefined,
    phone: normalizePhone(v.phone),

    nationality: v.nationality?.trim(),

    country: v.country?.value || undefined,
    city: city || undefined,

    maritalStatus: v.maritalStatus?.value || undefined,
    gender,

    bio: v.bio?.trim() || undefined,

    interests,
    hobbies,
  };

  if (v.username?.trim()) {
    payload.username = v.username.trim();
  }

  if (ageConfirmed === true) {
    payload.ageConfirmed = true;
  }

  return payload;
}
