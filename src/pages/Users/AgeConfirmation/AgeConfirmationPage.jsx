import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import BrandWordmark from '../../../components/BrandLogo/BrandWordmark';
import OnboardingLinks from '../../../components/Users/OnboardingLinks/OnboardingLinks';
import ThemeToggleDark from '../../../components/ThemeToggleDark/ThemeToggleDark';
import { fieldErrorProps } from '../../../hooks/useFormErrors';
import { profileApi } from '../../../services/profileApi';
import { needsAgeConfirmation } from '../../../utils/ageConfirmation';
import { getApiErrorMessage } from '../../../utils/getApiErrorMessage';
import { resolvePostAuthDestination } from '../../../utils/pendingAppNavigation';
import { useAuthStore } from '../../../zustand/useAuthStore';

import '../../../components/Users/Profile/CompleteProfileForm/CompleteProfileForm.scss';
import './AgeConfirmationPage.scss';

const ERROR_ID = 'age-confirmation-error';

/**
 * One-time 18+ self-confirmation of an account that has none (older or Google accounts), web twin of the mobile
 * `AgeConfirmScreen`. Without it the person can still write to support, delete the account or log out.
 */
export default function AgeConfirmationPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const done = Boolean(user) && !needsAgeConfirmation(user);

  useEffect(() => {
    if (done) navigate(resolvePostAuthDestination('/profile'), { replace: true });
  }, [done, navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!checked) {
      setError(t('auth.validation.ageConfirm'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { user: saved } = await profileApi.confirmAge();
      useAuthStore.setState((state) => ({
        user: { ...state.user, ageConfirmedAt: saved.ageConfirmedAt },
      }));
    } catch (err) {
      setError(getApiErrorMessage(err, 'profile.ageConfirm.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="complete-profile age-confirmation">
      <form className="complete-profile__form" onSubmit={handleSubmit} noValidate>
        <div className="cp-topbar">
          <span aria-hidden="true" />
          <BrandWordmark className="cp-topbar__brand" as="div" />
          <div className="cp-topbar__right">
            <ThemeToggleDark />
          </div>
        </div>
        <div className="cp-divider" />

        <h1 className="cp-head__title age-confirmation__title">{t('profile.ageConfirm.title')}</h1>
        <p className="age-confirmation__lead">{t('profile.ageConfirm.lead')}</p>

        <div className="field">
          <label className="cp-age">
            <input
              type="checkbox"
              className="cp-age__checkbox"
              name="ageConfirmed"
              checked={checked}
              aria-required="true"
              {...fieldErrorProps(ERROR_ID, error)}
              onChange={(e) => {
                setChecked(e.target.checked);
                setError('');
              }}
            />
            <span className="cp-age__text">{t('profile.completeForm.ageConfirm')}</span>
          </label>
          {error ? (
            <div id={ERROR_ID} className="field__hint" role="alert">
              {error}
            </div>
          ) : null}
        </div>

        <button type="submit" className="btn-gradient btn-gradient--lg" disabled={busy}>
          {busy ? t('common.loading') : t('profile.ageConfirm.continue')}
        </button>

        <OnboardingLinks disabled={busy} />
      </form>
    </div>
  );
}
