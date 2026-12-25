import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

import { useTranslation } from 'react-i18next';
import Select from 'react-select';

import {
  useGenderOptions,
  useInterestOptions,
  useMaritalStatusOptions,
} from '../../hooks/useProfileFormOptions';
import { useLocationSystem } from '../../hooks/useLocationSystem';

import MultiSelect from '../Users/Profile/EditProfileForm/MultiSelect';
import VisibilityToggle from '../Users/Profile/EditProfileForm/VisibilityToggle';

import './SearchFilterModal.scss';
import { useEscapeClose } from '../../hooks/useEscapeClose';

const EMPTY_PARAMS = {};

const AGE_MIN = 18;
/** The end of the age scale = no age limit. */
const AGE_MAX = 100;

/** Location options are plain names, so a saved value needs no loaded list. */
const toLocationOption = (name) => (name ? { value: name, label: name } : null);

export default function SearchFilterModal({
  isOpen,
  onClose,
  onApply,
  onReset,
  initialParams = EMPTY_PARAMS,
  resultCount,
}) {
  // I18N / OPTIONS
  const { t } = useTranslation();
  // HOOKS
  const genderOptions = useGenderOptions();
  const maritalStatusOptions = useMaritalStatusOptions();
  const interestOptions = useInterestOptions();

  const searchGenderOptions = useMemo(
    () => [{ value: 'ANY', label: t('search.filters.gender.any') }, ...genderOptions],
    [genderOptions, t]
  );

  const searchMaritalOptions = useMemo(
    () => [{ value: 'ANY', label: t('search.filters.maritalStatus.any') }, ...maritalStatusOptions],
    [maritalStatusOptions, t]
  );

  const defaultFilter = useMemo(
    () => ({
      nearMe: false,
      country: null,
      city: null,
      gender: searchGenderOptions[0],
      maritalStatus: searchMaritalOptions[0],
      ageMax: AGE_MAX,
      interestsEnabled: false,
      selectedInterests: [],
      online: false,
      vip: false,
      new: false,
    }),
    [searchGenderOptions, searchMaritalOptions]
  );

  const [f, setF] = useState(defaultFilter);

  // CUSTOM HOOKS
  const { countries, cities, citiesLoading } = useLocationSystem(f.country?.value || '', {
    loadCountries: isOpen,
  });

  // REACT-SELECT PORTAL
  const selectCommonProps = useMemo(
    () => ({
      menuPortalTarget: document.body,
      menuPosition: 'fixed',
      styles: {
        menuPortal: (base) => ({
          ...base,
          zIndex: 10012,
        }),
      },
    }),
    []
  );

  useEffect(() => {
    if (!isOpen) return;

    setF({
      ...defaultFilter,

      nearMe: initialParams.nearMe ?? false,

      country: toLocationOption(initialParams.country),

      city: toLocationOption(initialParams.city),

      gender:
        searchGenderOptions.find((g) => g.value === initialParams.gender) ?? searchGenderOptions[0],

      maritalStatus:
        searchMaritalOptions.find((m) => m.value === initialParams.maritalStatus) ??
        searchMaritalOptions[0],

      ageMax: initialParams.ageMax ?? AGE_MAX,
      interestsEnabled: initialParams.interestsEnabled ?? false,
      selectedInterests: Array.isArray(initialParams.interests)
        ? interestOptions.filter((option) => initialParams.interests.includes(option.value))
        : [],

      online: initialParams.online ?? false,
      vip: initialParams.vip ?? false,
      new: initialParams.new ?? false,
    });
  }, [isOpen, initialParams, searchGenderOptions, searchMaritalOptions, interestOptions, defaultFilter]);

  const reset = useCallback(() => {
    setF(defaultFilter);
    onReset?.();
  }, [defaultFilter, onReset]);

  const handleApply = useCallback(() => {
    const payload = {
      nearMe: f.nearMe,
      country: f.nearMe ? undefined : f.country?.value,
      city: f.nearMe ? undefined : f.city?.value,
      gender: f.gender?.value === 'ANY' ? undefined : f.gender?.value,
      maritalStatus: f.maritalStatus?.value === 'ANY' ? undefined : f.maritalStatus?.value,
      ageMax: f.ageMax < AGE_MAX ? f.ageMax : undefined,
      interestsEnabled: f.interestsEnabled,
      interests:
        f.selectedInterests.length > 0 ? f.selectedInterests.map((i) => i.value) : undefined,

      online: f.online,
      vip: f.vip,
      new: f.new,
    };

    onApply(payload);

    onClose();
  }, [f, onApply, onClose]);

  useEscapeClose(isOpen, onClose);

  if (!isOpen) return null;

  return createPortal(
    <>
      <div className="search-filter-overlay" onClick={onClose} aria-hidden="true" />
      <div
        className="search-filter-wrap search-filter-wrap--single"
        role="dialog"
        aria-modal="true"
        aria-labelledby="search-filter-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="search-filter search-filter--filters">
          <header className="search-filter__header search-filter__header--withClose">
            <h2 id="search-filter-title" className="search-filter__title">
              {t('search.filters.filterTitle')}
            </h2>
            <button
              type="button"
              className="search-filter__close"
              onClick={onClose}
              aria-label={t('common.close')}
            >
              ×
            </button>
          </header>

          <div className="search-filter__body">
            {/* LOCATION */}
            <section className="search-filter__block">
              <VisibilityToggle
                className="search-filter__toggle"
                checked={f.nearMe}
                onChange={(checked) =>
                  setF((prev) => ({
                    ...prev,
                    nearMe: checked,
                  }))
                }
                icon={<span aria-hidden="true">📍</span>}
                label={t('profile.info.location')}
                description={t('search.filters.near')}
              />
              <div className="search-filter__row">
                {/* COUNTRY + CITY */}
                <Select
                  className="select-wrap select-wrap--compact"
                  classNamePrefix="rs"
                  placeholder={t('profile.info.country')}
                  aria-label={t('profile.info.country')}
                  isDisabled={f.nearMe}
                  value={f.country}
                  options={countries}
                  onChange={(opt) =>
                    setF((p) => ({
                      ...p,
                      country: opt,
                      city: null,
                    }))
                  }
                  {...selectCommonProps}
                />
                <Select
                  className="select-wrap select-wrap--compact"
                  classNamePrefix="rs"
                  placeholder={t('profile.info.city')}
                  aria-label={t('profile.info.city')}
                  value={f.city}
                  options={cities}
                  isDisabled={f.nearMe || !f.country}
                  isLoading={citiesLoading}
                  onChange={(opt) =>
                    setF((p) => ({
                      ...p,
                      city: opt,
                    }))
                  }
                  {...selectCommonProps}
                />
              </div>
            </section>

            {/* GENDER */}
            <section className="search-filter__block">
              <span className="search-filter__blockTitle"> {t('profile.info.gender')}</span>

              <Select
                className="select-wrap select-wrap--compact"
                classNamePrefix="rs"
                placeholder={t('profile.editForm.fields.gender')}
                aria-label={t('profile.editForm.fields.gender')}
                options={searchGenderOptions}
                value={f.gender}
                onChange={(opt) =>
                  setF((p) => ({
                    ...p,
                    gender: opt,
                  }))
                }
                {...selectCommonProps}
              />
            </section>

            {/* MARITAL */}
            <section className="search-filter__block">
              <span className="search-filter__blockTitle">{t('search.filters.marital')}</span>
              <Select
                className="select-wrap select-wrap--compact"
                classNamePrefix="rs"
                placeholder={t('profile.editForm.fields.maritalStatus')}
                aria-label={t('profile.editForm.fields.maritalStatus')}
                options={searchMaritalOptions}
                value={f.maritalStatus}
                onChange={(opt) =>
                  setF((p) => ({
                    ...p,
                    maritalStatus: opt,
                  }))
                }
                {...selectCommonProps}
              />
            </section>

            {/* AGE */}
            <section className="search-filter__block">
              <h3 className="search-filter__blockTitle">{t('search.filters.age')}</h3>

              <div className="search-filter__ageSlider">
                <div className="search-filter__ageSliderRow">
                  <span className="search-filter__ageSliderMin">{AGE_MIN}</span>

                  <div className="search-filter__rangeWrap">
                    <input
                      type="range"
                      className="search-filter__range search-filter__range--age"
                      min={AGE_MIN}
                      max={AGE_MAX}
                      step={1}
                      value={f.ageMax}
                      onChange={(e) => {
                        const v = Number(e.target.value);

                        setF((p) => ({
                          ...p,
                          ageMax: v,
                        }));
                      }}
                      aria-label={t('search.filters.ageTo')}
                    />

                    <span
                      className="search-filter__ageValue"
                      style={{
                        left: `${((f.ageMax - AGE_MIN) / (AGE_MAX - AGE_MIN)) * 100}%`,
                      }}
                    >
                      {f.ageMax}
                    </span>
                  </div>

                  <span className="search-filter__ageSliderMax">{AGE_MAX}</span>
                </div>
              </div>
            </section>

            {/* INTERESTS */}
            <section className="search-filter__block">
              <VisibilityToggle
                className="search-filter__toggle"
                checked={f.interestsEnabled}
                onChange={(checked) =>
                  setF((prev) => ({
                    ...prev,
                    interestsEnabled: checked,
                  }))
                }
                label={t('search.filters.useMyInterests')}
              />

              <MultiSelect
                className="select-wrap--compact search-filter__interestsSelect"
                value={f.selectedInterests}
                onChange={(selectedInterests) =>
                  setF((prev) => ({
                    ...prev,
                    selectedInterests,
                  }))
                }
                options={interestOptions}
                placeholder={t('search.filters.usersInterests')}
                disabled={f.interestsEnabled}
                maxItemsNote={t('profile.editForm.maxItemsNote', { max: 10 })}
                selectProps={selectCommonProps}
              />
            </section>
            {/* ONLINE */}
            <section className="search-filter__block">
              <VisibilityToggle
                className="search-filter__toggle"
                checked={f.online}
                onChange={(checked) =>
                  setF((prev) => ({
                    ...prev,
                    online: checked,
                  }))
                }
                label={t('search.filters.online')}
              />
            </section>

            {/* VIP */}
            <section className="search-filter__block">
              <VisibilityToggle
                className="search-filter__toggle"
                checked={f.vip}
                onChange={(checked) =>
                  setF((prev) => ({
                    ...prev,
                    vip: checked,
                  }))
                }
                label={t('search.filters.vip')}
              />
            </section>

            {/* NEW */}
            <section className="search-filter__block">
              <VisibilityToggle
                className="search-filter__toggle"
                checked={f.new}
                onChange={(checked) =>
                  setF((prev) => ({
                    ...prev,
                    new: checked,
                  }))
                }
                label={t('search.filters.new')}
                description={t('search.filters.newDescription')}
              />
            </section>
          </div>

          <footer className="search-filter__footer search-filter__footer--single">
            <div className="search-filter__footerActions">
              <button type="button" className="search-filter__resetBtn" onClick={reset}>
                {t('search.filters.reset')}
              </button>
              <button type="button" className="search-filter__applyBtn" onClick={handleApply}>
                {t('search.filters.apply')}
              </button>
            </div>
            {typeof resultCount === 'number' && (
              <p className="search-filter__resultCount">
                {t('search.filters.resultCount', { count: resultCount })}
              </p>
            )}
          </footer>
        </div>
      </div>
    </>,
    document.body,
  );
}
