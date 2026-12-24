import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getLocaleDirection } from '../../i18n/config';
import LanguageSwitcher from '../LanguageSwitcher/LanguageSwitcher';
import './Prelaunch.scss';

/** Night sky, language and sign-in: the frame of all pre-launch pages. Night in both themes, like the sign-in pages. */
export default function PrelaunchShell({ stage = 'ready', canvasRef, onSkip, children }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  return (
    <main
      className="prelaunch"
      data-stage={stage}
      dir={getLocaleDirection(i18n.resolvedLanguage || i18n.language)}
    >
      <div className="prelaunch__sky" aria-hidden="true">
        <i className="prelaunch__glow prelaunch__glow--a" />
        <i className="prelaunch__glow prelaunch__glow--b" />
        <i className="prelaunch__stars" />
        <i className="prelaunch__horizon" />
      </div>
      {canvasRef ? <canvas ref={canvasRef} className="prelaunch__canvas" aria-hidden="true" /> : null}
      <header className="prelaunch__top">
        <LanguageSwitcher />
        <button type="button" className="prelaunch__login" onClick={() => navigate('/auth/login')}>
          {t('prelaunch.login')}
        </button>
      </header>
      {children}
      {onSkip ? (
        <button type="button" className="prelaunch__skip" onClick={onSkip}>
          {t('prelaunch.skip')}
        </button>
      ) : null}
    </main>
  );
}
