import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LunaChatConsentSettings from '../../components/Settings/LunaChatConsentSettings';
import LunaConsentSettings from '../../components/Settings/LunaConsentSettings';
import SettingsPageShell from '../../components/Settings/SettingsPageShell';
import '../../components/Settings/SettingsPageShell.scss';

/** Only what the server really applies. The other privacy settings are announced, not pretended. */
export default function PrivacySettingsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <SettingsPageShell
      title={t('settings.privacy.title')}
      subtitle={t('settings.privacy.subtitle')}
      onBack={() => navigate('/profile')}
    >
      <LunaChatConsentSettings />
      <LunaConsentSettings />
      <div className="settings-card">
        <div className="settings-toggle">
          <div className="settings-toggle__meta" dir="auto">
            <span className="settings-card__label">{t('settings.privacy.soonTitle')}</span>
            <span className="settings-card__desc">{t('settings.privacy.soonBody')}</span>
          </div>
        </div>
      </div>
    </SettingsPageShell>
  );
}
