import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import Select from 'react-select';
import { PhoneInput } from 'react-international-phone';
import 'react-international-phone/style.css';

import { useAuthStore } from '../../../../zustand/useAuthStore';

import { authApi } from '../../../../services/auth';
import { profileApi } from '../../../../services/profileApi';
import { locationApi } from '../../../../services/locationApi';
import { usersApi } from '../../../../services/usersApi';

import { usePrefillProfile } from '../../../../hooks/usePrefillProfile';
import {
  useGenderOptions,
  useHobbyOptions,
  useInterestOptions,
  useMaritalStatusOptions,
} from '../../../../hooks/useProfileFormOptions';
import { useLocationSystem } from '../../../../hooks/useLocationSystem';

import {
  COMPLETE_REQUIRED_FIELDS,
  validateCompleteProfile,
  translateValidationErrors,
  completeFieldErrorsFromApi,
} from '../../../../utils/validationProfile';
import { normalizeForValidation, toCompleteProfilePayload } from '../../../../utils/profilePayload';
import { cropImageToFile } from '../../../../utils/cropImageToFile';
import { AVATAR_OUTPUT_SIZE } from '../../../../utils/avatarCrop';
import {
  getApiErrorCode,
  getApiErrorMessage,
  getApiErrorSuggestions,
} from '../../../../utils/getApiErrorMessage';
import { applyBirthDateNormalization } from '../../../../utils/profileFormUtils';

import profileIcons from '../../../../constants/profileIcons';
import BrandWordmark from '../../../BrandLogo/BrandWordmark';

import ThemeToggleDark from '../../../../components/ThemeToggleDark/ThemeToggleDark';
import AvatarCropModal from '../../../../components/AvatarCropModal/AvatarCropModal';
import BirthDateField from '../BirthDateField/BirthDateField';
import OnboardingLinks from '../../OnboardingLinks/OnboardingLinks';
import MultiSelect from '../EditProfileForm/MultiSelect';

import './CompleteProfileForm.scss';
import { fieldErrorProps } from '../../../../hooks/useFormErrors';

const EMPTY = {
  firstName: '',
  username: '',
  lastName: '',
  gender: null,
  birthDate: '',
  phone: '',

  nationality: '',
  maritalStatus: null,
  bio: '',

  interests: [],
  hobbies: [],

  country: null,
  city: null,
};

export default function CompleteProfileForm({ onBack, onSave }) {
  // I18N / OPTIONS
  const { t } = useTranslation();

  const genderOptions = useGenderOptions();
  const maritalStatusOptions = useMaritalStatusOptions();
  const interestOptions = useInterestOptions();
  const hobbiesOptions = useHobbyOptions();

  // FORM STATE
  const [values, setValues] = useState(EMPTY);
  const [touched, setTouched] = useState({});
  const [errors, setErrors] = useState({});

  const [submitError, setSubmitError] = useState('');
  const [submitErrorCode, setSubmitErrorCode] = useState('');
  const [showAllValidationErrors, setShowAllValidationErrors] = useState(false);
  const [usernameSuggestions, setUsernameSuggestions] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [usernameCheck, setUsernameCheck] = useState({
    loading: false,
    available: null,
    suggestions: [],
  });

  const [profileCompleted, setProfileCompleted] = useState(false);
  const [storedAgeConfirmedAt, setStoredAgeConfirmedAt] = useState(null);
  const [ageConfirmed, setAgeConfirmed] = useState(false);

  // AUTH / USER
  const refreshMe = useAuthStore((s) => s.refreshMe);
  const user = useAuthStore((s) => s.user);
  const backendAvatarUrl = user?.avatarUrl || '';
  // Asked once: only an account without a stored 18+ confirmation sees the checkbox (same as mobile).
  const needsAgeConfirmation = !(storedAgeConfirmedAt || user?.ageConfirmedAt);

  // AVATAR STATE
  const [cropSrc, setCropSrc] = useState('');
  const [isCropOpen, setIsCropOpen] = useState(false);
  const [isAvatarUploading, setIsAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState('');

  // REFS
  const fileRef = useRef(null);
  const genderDropdownRef = useRef(null);

  // UI STATE
  const [genderPickerOpen, setGenderPickerOpen] = useState(false);

  // CUSTOM HOOKS
  const { countries, cities, citiesLoading } = useLocationSystem(values.country?.value || '');

  usePrefillProfile({
    setProfileCompleted,
    setValues,
    interestOptions,
    hobbiesOptions,
    maritalStatusOptions,
    locationApi,
    profileApi,
    onProfileLoaded: (profile) => setStoredAgeConfirmedAt(profile.ageConfirmedAt || null),
  });

  // EFFECTS
  useEffect(() => {
    const normalized = normalizeForValidation(values);
    setErrors(
      translateValidationErrors(
        validateCompleteProfile(normalized, { needsAgeConfirmation, ageConfirmed }),
        t,
      ),
    );
  }, [values, needsAgeConfirmation, ageConfirmed, t]);

  useEffect(() => {
    const raw = String(values.username || '').trim();
    if (!raw || errors.username) {
      setUsernameCheck({ loading: false, available: null, suggestions: [] });
      if (errors.username) {
        setUsernameSuggestions([]);
      }
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        setUsernameCheck((prev) => ({ ...prev, loading: true }));
        const res = await usersApi.checkUsername(raw);
        const data = res?.data ?? res;
        const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : [];
        setUsernameCheck({
          loading: false,
          available: data?.available === true,
          suggestions,
        });
        if (data?.available === false && suggestions.length > 0) {
          setUsernameSuggestions(suggestions);
        }
      } catch {
        setUsernameCheck({ loading: false, available: null, suggestions: [] });
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [values.username, errors.username]);

  useEffect(() => {
    if (!genderPickerOpen) return;
    const handleOutside = (e) => {
      if (genderDropdownRef.current && !genderDropdownRef.current.contains(e.target)) {
        setGenderPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [genderPickerOpen]);

  // HANDLERS
  const setField = (key, val) => {
    setValues((v) => ({ ...v, [key]: val }));
    setSubmitError('');
    setSubmitErrorCode('');
    setShowAllValidationErrors(false);
    if (key === 'username') {
      setUsernameSuggestions([]);
    }
  };
  const onBlur = (key) => setTouched((prev) => ({ ...prev, [key]: true }));

  const pickAvatar = () => {
    setAvatarError('');
    fileRef.current?.click?.();
  };

  const handlePickForCrop = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const okTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!okTypes.includes(file.type)) {
      setAvatarError(t('profile.editForm.toast.invalidFileType'));
      return;
    }

    const url = URL.createObjectURL(file);
    setCropSrc(url);
    setIsCropOpen(true);
  };

  const closeCrop = () => {
    setIsCropOpen(false);
    setCropSrc('');
    setAvatarError('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleCropConfirm = async (croppedPixels, options) => {
    try {
      setIsAvatarUploading(true);
      setAvatarError('');

      const file = await cropImageToFile(cropSrc, croppedPixels, 'avatar.jpg', {
        mode: options?.mode,
        outputSize: AVATAR_OUTPUT_SIZE,
      });

      await authApi.uploadAvatar(file);

      await refreshMe();
      closeCrop();
      toast.success(t('profile.editForm.toast.avatarUpdated'));
    } catch (err) {
      const msg =
        err?.response?.status === 401
          ? t('profile.toast.avatarSessionExpired')
          : getApiErrorMessage(err, 'profile.editForm.toast.avatarUpdateError');
      toast.error(String(msg));
      setAvatarError(String(msg));
    } finally {
      setIsAvatarUploading(false);
    }
  };

  const deleteAvatar = async () => {
    try {
      setIsAvatarUploading(true);
      setAvatarError('');
      await authApi.deleteAvatar();
      await refreshMe();
      toast.success(t('profile.editForm.toast.avatarDeleted'));
    } catch (err) {
      const msg =
        err?.response?.status === 401
          ? t('profile.toast.avatarSessionExpired')
          : getApiErrorMessage(err, 'profile.editForm.toast.avatarDeleteError');
      toast.error(String(msg));
      setAvatarError(String(msg));
    } finally {
      setIsAvatarUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setShowAllValidationErrors(false);

    setTouched({
      firstName: true,
      lastName: true,
      username: true,
      phone: true,
      nationality: true,
      interests: true,
      hobbies: true,
      country: true,
      city: true,
      gender: true,
      birthDate: true,
      ageConfirmed: true,
    });

    const submitValues = applyBirthDateNormalization(values);
    if (submitValues.birthDate !== values.birthDate) {
      setValues(submitValues);
    }

    const normalized = normalizeForValidation(submitValues);
    const nextErrors = translateValidationErrors(
      validateCompleteProfile(normalized, { needsAgeConfirmation, ageConfirmed }),
      t,
    );
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      setShowAllValidationErrors(true);
      const firstKey = Object.keys(nextErrors)[0];
      toast.error(nextErrors[firstKey] || t('profile.completeForm.errors.saveError'));
      // Scroll to first invalid field so the button doesn't feel “dead”.
      window.setTimeout(() => {
        const el =
          document.querySelector(`.field--${firstKey}`) ||
          document.querySelector(`[name="${firstKey}"]`) ||
          document.querySelector('.field__hint');
        el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      }, 50);
      return;
    }

    if (usernameCheck.loading) {
      setSubmitError(t('common.loading'));
      toast.error(t('common.loading'));
      return;
    }

    if (usernameCheck.available === false) {
      const takenMsg = t('errors.USERNAME_TAKEN');
      setSubmitError(takenMsg);
      setSubmitErrorCode('USERNAME_TAKEN');
      toast.error(takenMsg);
      if (usernameSuggestions.length === 0 && usernameCheck.suggestions.length > 0) {
        setUsernameSuggestions(usernameCheck.suggestions);
      }
      return;
    }

    try {
      setIsSubmitting(true);
      const payload = toCompleteProfilePayload(submitValues, {
        ageConfirmed: needsAgeConfirmation && ageConfirmed,
      });
      await onSave?.(payload);
      setProfileCompleted(true);
    } catch (err) {
      console.log('[CompleteProfileForm] submit error', err?.response?.data || err);

      const rawCode = getApiErrorCode(err) || '';
      let payloadPhone = '';
      try {
        payloadPhone = normalizeForValidation(submitValues).phone || '';
      } catch {
        /* ignore */
      }
      const isPhoneConflict = rawCode === 'CONFLICT' && Boolean(payloadPhone);
      const fieldCodes = completeFieldErrorsFromApi(err);
      const fieldMessages = translateValidationErrors(fieldCodes, t);
      if (Object.keys(fieldCodes).length > 0) {
        setErrors((prev) => ({ ...prev, ...fieldMessages }));
        setTouched((prev) => ({
          ...prev,
          ...Object.fromEntries(Object.keys(fieldCodes).map((key) => [key, true])),
        }));
      }
      const code = isPhoneConflict ? 'PHONE_ALREADY_EXISTS' : rawCode;
      const msg = isPhoneConflict
        ? t('errors.PHONE_ALREADY_EXISTS')
        : fieldMessages.city ||
          fieldMessages.country ||
          fieldMessages.region ||
          fieldMessages.birthDate ||
          fieldMessages.ageConfirmed ||
          getApiErrorMessage(err) ||
          t('profile.completeForm.errors.saveError');
      let suggestions = getApiErrorSuggestions(err);

      setSubmitError(msg);
      setSubmitErrorCode(code);
      toast.error(msg);

      if (code === 'USERNAME_TAKEN') {
        setUsernameCheck((prev) => ({
          ...prev,
          loading: false,
          available: false,
        }));
        setTouched((prev) => ({ ...prev, username: true }));

        if (!suggestions.length && values.username?.trim()) {
          try {
            const res = await usersApi.checkUsername(values.username.trim());
            const data = res?.data ?? res;
            if (Array.isArray(data?.suggestions)) {
              suggestions = data.suggestions;
            }
          } catch {
            /* check endpoint optional */
          }
        }

        if (suggestions.length > 0) {
          setUsernameSuggestions(suggestions);
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // HELPERS
  const showError = (key) =>
    Boolean((touched[key] || showAllValidationErrors) && errors[key]);
  const showStar = (key) => {
    if (!COMPLETE_REQUIRED_FIELDS.includes(key)) return false;

    const v = values[key];
    const isEmpty =
      v === null ||
      v === undefined ||
      (typeof v === 'string' && !v.trim()) ||
      (Array.isArray(v) && v.length === 0);

    if (isEmpty) return true;

    if (key === 'phone') {
      const onlyCountryCode = v && typeof v === 'string' && v.trim().length <= 4;

      return !v || onlyCountryCode;
    }

    if (touched[key] && errors[key]) return true;
    return false;
  };

  // REACT-SELECT PORTAL
  const selectPortalTarget = typeof window !== 'undefined' ? document.body : null;

  const selectCommonProps = useMemo(() => {
    if (!selectPortalTarget) return {};
    return {
      menuPortalTarget: selectPortalTarget,
      menuPosition: 'fixed',
      styles: { menuPortal: (base) => ({ ...base, zIndex: 200 }) },
    };
  }, [selectPortalTarget]);

  const currentAvatarSrc = backendAvatarUrl;

  const submitLabel = isSubmitting
    ? t('profile.completeForm.saving')
    : profileCompleted
      ? t('profile.completeForm.update')
      : t('profile.completeForm.save');

  const showUsernameTaken =
    usernameCheck.available === false || submitErrorCode === 'USERNAME_TAKEN';
  const displayedUsernameSuggestions =
    usernameSuggestions.length > 0 ? usernameSuggestions : usernameCheck.suggestions;

  const renderUsernameSuggestions = () =>
    displayedUsernameSuggestions.length > 0 ? (
      <div className="complete-profile__usernameSuggestions">
        {displayedUsernameSuggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="cp-username-suggestion"
            onClick={() => {
              setField('username', suggestion);
              onBlur('username');
            }}
          >
            @{suggestion}
          </button>
        ))}
      </div>
    ) : null;

  return (
    <div className="complete-profile">
      <form className="complete-profile__form" onSubmit={handleSubmit}>
        <div className="cp-topbar">
          <button
            type="button"
            className="back-arrow cp-arrow"
            onClick={onBack}
            aria-label={t('common.back')}
          >
            <img
              src={profileIcons.arrowGradient}
              alt=""
              aria-hidden="true"
              className="back-arrow__icon"
            />
          </button>

          <BrandWordmark className="cp-topbar__brand" as="div" />

          <div className="cp-topbar__right">
            <ThemeToggleDark />
          </div>
        </div>

        <div className="cp-divider" />
        {/* HEADER */}
        <div className="cp-head">
          <div className="cp-head__title">{t('profile.completeForm.title')}</div>

          <div>
            <div className="cp-avatar__ring" onClick={pickAvatar} role="button" tabIndex={0}>
              {currentAvatarSrc ? (
                <img
                  className="cp-avatar__img"
                  src={currentAvatarSrc}
                  alt={t('profile.editForm.avatarAlt')}
                />
              ) : (
                <div className="cp-avatar__placeholder" aria-hidden="true">
                  <div className="cp-avatar__placeholder-inner">
                    <svg viewBox="0 0 24 24" width="54" height="54">
                      <path
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        d="M12 12c2.2 0 4-1.8 4-4s-1.8-4-4-4-4 1.8-4 4 1.8 4 4 4Zm0 2c-3.9 0-7 2.1-7 4.6V20h14v-1.4c0-2.5-3.1-4.6-7-4.6Z"
                      />
                    </svg>
                    <span>{t('profile.editForm.avatarAlt')}</span>
                  </div>
                </div>
              )}
              <span className="cp-avatar__dot" />
            </div>
          </div>

          <div className="cp-head__link">{t('profile.completeForm.addPhoto')}</div>
          <div className="cp-head__note">{t('profile.completeForm.photoNote')}</div>

          <div className="cp-head__actions">
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={handlePickForCrop} />

            <button type="button" className="cp-pill" onClick={pickAvatar}>
              {t('profile.editForm.upload')}
            </button>

            <button
              type="button"
              className="cp-pill danger"
              onClick={deleteAvatar}
              disabled={isAvatarUploading}
            >
              {isAvatarUploading ? '...' : t('profile.editForm.delete')}
            </button>
          </div>

          {avatarError && <div className="auth__error">{avatarError}</div>}
        </div>
        {/* LAST NAME */}
        <div className="field field--lastName">
          <div className="field__wrap">
            <input
              className={`text-input ${showError('lastName') ? 'is-error' : ''}`}
              aria-label={t('profile.editForm.fields.lastName')}
              {...fieldErrorProps('complete-lastName-error', showError('lastName'))}
              placeholder={t('profile.editForm.fields.lastName')}
              value={values.lastName}
              onChange={(e) => setField('lastName', e.target.value)}
              onBlur={() => onBlur('lastName')}
            />
          </div>
          {showError('lastName') && <div id="complete-lastName-error" className="field__hint">{errors.lastName}</div>}
        </div>
        {/* NAME */}
        <div className="field field--firstName">
          <div className="field__wrap">
            <input
              className={`text-input ${showError('firstName') ? 'is-error' : ''}`}
              aria-label={t('profile.editForm.fields.firstName')}
              {...fieldErrorProps('complete-firstName-error', showError('firstName'))}
              placeholder={t('profile.editForm.fields.firstName')}
              value={values.firstName}
              onChange={(e) => setField('firstName', e.target.value)}
              onBlur={() => onBlur('firstName')}
            />
          </div>
          {showError('firstName') && <div id="complete-firstName-error" className="field__hint">{errors.firstName}</div>}
        </div>
        {/* NICKNAME */}
        <div className="field field--username">
          <div className="field__wrap">
            {showStar('username') && <span className="field__star">*</span>}
            <input
              className={`text-input ${showError('username') || showUsernameTaken ? 'is-error' : ''}`}
              aria-label={t('profile.editForm.fields.username')}
              {...fieldErrorProps('complete-username-error', showError('username'))}
              placeholder={t('profile.editForm.fields.username')}
              value={values.username}
              onChange={(e) => setField('username', e.target.value)}
              onBlur={() => onBlur('username')}
              maxLength={10}
              aria-required="true"
            />
          </div>
          {showError('username') && <div id="complete-username-error" className="field__hint">{errors.username}</div>}
          {!showError('username') && usernameCheck.loading ? (
            <div className="field__hint">{t('common.loading')}</div>
          ) : null}
          {!showError('username') && showUsernameTaken ? (
            <div className="field__hint">{t('errors.USERNAME_TAKEN')}</div>
          ) : null}
          {!showError('username') && showUsernameTaken ? renderUsernameSuggestions() : null}
        </div>
        {/* СТАТЬ + ВІК: десктоп/планшет — 2 поля в одному рядку; мобілка — кожне поле - свій рядок */}
        <div className="grid-2">
          <div
            className={`field field--gender ${genderPickerOpen ? 'field--genderOpen' : ''}`}
            ref={genderDropdownRef}
          >
            {/* Десктоп/планшет: текст "СТАТЬ" навпроти опцій (один ряд) */}
            <div className="field__genderWrap field__genderWrap--desktop">
              <label className="field__label field__label--row">
                {t('profile.editForm.fields.gender')}
              </label>
              <div className="field__genderGroup">
                {genderOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`field__genderBtn ${values.gender === opt.value ? 'field__genderBtnActive' : ''}`}
                    onClick={() => setField('gender', opt.value)}
                    onBlur={() => onBlur('gender')}
                  >
                    <span className="field__genderLabel">{opt.label}</span>
                    <span className="field__genderToggle" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
            {/* Мобілка: один ряд, по натисканню — вибір поверх полів */}
            <div className="field__genderWrap field__genderWrap--mobile">
              <div className="field__genderTriggerWrap">
                <button
                  type="button"
                  className="field__genderTrigger"
                  onClick={() => setGenderPickerOpen((o) => !o)}
                  aria-expanded={genderPickerOpen}
                  aria-haspopup="listbox"
                >
                  <span className="field__genderTriggerText">
                    <span
                      className={`field__genderTriggerValue ${!values.gender ? 'field__genderTriggerValue--placeholder' : ''}`}
                    >
                      {genderOptions.find((o) => o.value === values.gender)?.label ??
                        t('profile.editForm.select')}
                    </span>
                    <span className="field__genderTriggerLabel">
                      {t('profile.editForm.fields.gender')}
                    </span>
                  </span>
                  <span className="field__genderChevron" aria-hidden="true" />
                </button>
              </div>
              {genderPickerOpen && (
                <div
                  className="field__genderDropdown profile-form-dropdown profile-dropdown-menu"
                  role="listbox"
                >
                  {genderOptions.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={values.gender === opt.value}
                      className={`profile-dropdown-option field__genderDropdownItem ${
                        values.gender === opt.value
                          ? 'profile-dropdown-option--selected field__genderDropdownItemActive'
                          : ''
                      }`}
                      onClick={() => {
                        setField('gender', opt.value);
                        onBlur('gender');
                        setGenderPickerOpen(false);
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {showError('gender') && <div id="complete-gender-error" className="field__hint">{errors.gender}</div>}
          </div>

          <div className="field field--birthDate">
            <BirthDateField
              value={values.birthDate}
              onChange={(val) => setField('birthDate', val)}
              onBlur={() => onBlur('birthDate')}
              hasError={showError('birthDate')}
              placeholderText="DD.MM.YYYY"
              ariaLabel={t('profile.editForm.fields.birthDate')}
            />
            {showError('birthDate') && <div id="complete-birthDate-error" className="field__hint">{errors.birthDate}</div>}
          </div>
        </div>
        {/* PHONE */}
        <div className="field field--phone">
          <div className="field__wrap phone-wrap">
            {showStar('phone') && <span className="field__star">*</span>}
            <PhoneInput
              defaultCountry="ua"
              value={values.phone}
              onChange={(val) => setField('phone', val)}
              onBlur={() => onBlur('phone')}
              required
              inputProps={{
                'aria-label': t('profile.editForm.fields.phone'),
                ...fieldErrorProps('complete-phone-error', showError('phone')),
              }}
              inputClassName={`phone-input ${showError('phone') ? 'is-error' : ''}`}
            />
          </div>
          {showError('phone') && <div id="complete-phone-error" className="field__hint">{errors.phone}</div>}
        </div>
        {/* NATIONALITY */}
        <div className="field field--nationality">
          <div className="field__wrap">
            <input
              className={`text-input ${showError('nationality') ? 'is-error' : ''}`}
              aria-label={t('profile.editForm.fields.nationality')}
              {...fieldErrorProps('complete-nationality-error', showError('nationality'))}
              placeholder={t('profile.editForm.fields.nationality')}
              value={values.nationality}
              onChange={(e) => setField('nationality', e.target.value)}
              onBlur={() => onBlur('nationality')}
            />
          </div>
          {showError('nationality') && <div id="complete-nationality-error" className="field__hint">{errors.nationality}</div>}
        </div>
        {/* MARITAL */}
        <div className="field">
          <div className="field__wrap select-wrap">
            <Select
              classNamePrefix="rs"
              placeholder={t('profile.editForm.fields.maritalStatus')}
              aria-label={t('profile.editForm.fields.maritalStatus')}
              value={values.maritalStatus}
              options={maritalStatusOptions}
              onChange={(opt) => setField('maritalStatus', opt)}
              onBlur={() => onBlur('maritalStatus')}
              {...selectCommonProps}
            />
          </div>
          {showError('maritalStatus') && <div id="complete-maritalStatus-error" className="field__hint">{errors.maritalStatus}</div>}
        </div>
        {/* BIO */}
        <div className="field field--bio">
          <div className="field__wrap">
            <textarea
              className={`text-area ${showError('bio') ? 'is-error' : ''}`}
              aria-label={t('profile.editForm.fields.bio')}
              {...fieldErrorProps('complete-bio-error', showError('bio'))}
              placeholder={t('profile.editForm.fields.bio')}
              value={values.bio}
              onChange={(e) => setField('bio', e.target.value)}
              onBlur={() => onBlur('bio')}
              rows={3}
              maxLength={500}
            />
          </div>

          <div className="field__meta">
            <span className="field__note">{t('profile.editForm.maxCharsNote')} </span>
            <span className="field__counter">{(values.bio || '').length}/500</span>
          </div>
          {showError('bio') && <div id="complete-bio-error" className="field__hint">{errors.bio}</div>}
        </div>
        {/* INTERESTS */}
        <MultiSelect
          className="field--interests"
          value={values.interests}
          onChange={(val) => setField('interests', val)}
          options={interestOptions}
          placeholder={t('profile.editForm.fields.interests')}
          onBlur={() => onBlur('interests')}
          error={showError('interests') ? errors.interests : ''}
          maxItemsNote={t('profile.editForm.maxItemsNote', { max: 10 })}
          selectProps={selectCommonProps}
        />
        {/* HOBBIES */}
        <MultiSelect
          className="field--hobbies"
          value={values.hobbies}
          onChange={(val) => setField('hobbies', val)}
          options={hobbiesOptions}
          placeholder={t('profile.editForm.fields.hobbies')}
          onBlur={() => onBlur('hobbies')}
          error={showError('hobbies') ? errors.hobbies : ''}
          maxItemsNote={t('profile.editForm.maxItemsNote', { max: 10 })}
          selectProps={selectCommonProps}
        />
        {/* COUNTRY + CITY */}
        <div className="grid-2">
          <div className="field field--country">
            <div className="field__wrap select-wrap">
              <Select
                classNamePrefix="rs"
                placeholder={t('profile.editForm.fields.country')}
                aria-label={t('profile.editForm.fields.country')}
                value={values.country}
                isClearable
                options={countries}
                onChange={(opt) => {
                  setValues((prev) => ({
                    ...prev,
                    country: opt,
                    city: null,
                  }));
                }}
                onBlur={() => onBlur('country')}
                {...selectCommonProps}
              />
            </div>
            {showError('country') && <div id="complete-country-error" className="field__hint">{errors.country}</div>}
          </div>

          <div className="field field--city">
            <div className="field__wrap select-wrap">
              <Select
                classNamePrefix="rs"
                placeholder={t('profile.editForm.fields.city')}
                aria-label={t('profile.editForm.fields.city')}
                value={values.city}
                isClearable
                options={cities}
                isDisabled={!values.country}
                isLoading={citiesLoading}
                onChange={(opt) => setField('city', opt)}
                onBlur={() => onBlur('city')}
                {...selectCommonProps}
              />
            </div>
            {showError('city') && <div id="complete-city-error" className="field__hint">{errors.city}</div>}
          </div>
        </div>

        {/* 18+ CONFIRMATION */}
        {needsAgeConfirmation && (
          <div className="field field--ageConfirmed">
            <label className="cp-age">
              <input
                type="checkbox"
                className="cp-age__checkbox"
                name="ageConfirmed"
                checked={ageConfirmed}
                aria-required="true"
                {...fieldErrorProps('complete-ageConfirmed-error', showError('ageConfirmed'))}
                onChange={(e) => {
                  setAgeConfirmed(e.target.checked);
                  setSubmitError('');
                  setSubmitErrorCode('');
                }}
              />
              <span className="cp-age__text">{t('profile.completeForm.ageConfirm')}</span>
            </label>
            {showError('ageConfirmed') && <div id="complete-ageConfirmed-error" className="field__hint">{errors.ageConfirmed}</div>}
          </div>
        )}

        {submitError && <div className="auth__error">{submitError}</div>}

        <button className="btn-gradient btn-gradient--lg" disabled={isSubmitting}>
          {submitLabel}
        </button>

        <OnboardingLinks disabled={isSubmitting} />
      </form>
      {/* CROP MODAL */}
      {isCropOpen && (
        <AvatarCropModal src={cropSrc} onClose={closeCrop} onConfirm={handleCropConfirm} />
      )}
    </div>
  );
}
