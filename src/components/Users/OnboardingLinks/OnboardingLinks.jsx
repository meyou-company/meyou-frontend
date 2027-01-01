import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { getLegalUi } from '../../../i18n/legal';
import { ACCOUNT_DELETION_PATH } from '../../../utils/ageConfirmation';
import { useAuthStore } from '../../../zustand/useAuthStore';
import { useFeedbackStore } from '../../../zustand/useFeedbackStore';

import './OnboardingLinks.scss';

/** What stays possible before onboarding is finished: write to support, delete the account, log out. */
export default function OnboardingLinks({ disabled = false }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);
  const openFeedback = useFeedbackStore((s) => s.open);
  const [leaving, setLeaving] = useState(false);

  const handleLogout = async () => {
    setLeaving(true);
    try {
      await logout();
    } catch {
      /* the local session is cleared anyway */
    }
    navigate('/auth/login', { replace: true });
  };

  return (
    <div className="onboarding-links">
      <button
        type="button"
        onClick={() => openFeedback({ view: 'compose', composeIntent: 'support' })}
      >
        {t('menu.support')}
      </button>
      <button type="button" onClick={() => navigate(`${ACCOUNT_DELETION_PATH}?manage=delete`)}>
        {getLegalUi(i18n.language).deleteAccountAction}
      </button>
      <button type="button" disabled={disabled || leaving} onClick={handleLogout}>
        {t('menu.logout')}
      </button>
    </div>
  );
}
