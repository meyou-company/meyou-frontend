import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import EarlyAccessForm from './EarlyAccessForm';
import EarlyAccessSuccess from './EarlyAccessSuccess';
import PrelaunchLogo from './PrelaunchLogo';
import PrelaunchShell from './PrelaunchShell';
import TelegramBlock from './TelegramBlock';
import { usePrelaunchIntro } from './usePrelaunchIntro';

/**
 * Registration is not open for this visitor: the intro, then the early-access request. The page is complete from the
 * start and only covered while the intro runs, so nothing here depends on the animation.
 * `notice`: why an invitation did not open the registration form (translation key).
 */
export default function PrelaunchScreen({ telegramUrl, notice, onRetry, onRegistrationOpen }) {
  const { t } = useTranslation();
  const canvasRef = useRef(null);
  const logoRef = useRef(null);
  const symbolRef = useRef(null);
  const titleRef = useRef(null);
  const [savedEmail, setSavedEmail] = useState('');
  const { stage, playing, played, skip } = usePrelaunchIntro({ canvasRef, logoRef, symbolRef });

  const onSkip = () => {
    skip();
    // The button disappears: the keyboard and the screen reader continue at the heading.
    requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }));
  };

  return (
    <PrelaunchShell
      stage={stage}
      canvasRef={played ? canvasRef : null}
      onSkip={playing ? onSkip : null}
    >
      <div className={`prelaunch__body${played ? ' is-after-intro' : ''}`}>
        <section className="prelaunch__hero">
          <div className="prelaunch__logo" ref={logoRef}>
            <PrelaunchLogo ref={symbolRef}>
              <p className="prelaunchLogo__slogan">{t('prelaunch.slogan')}</p>
            </PrelaunchLogo>
          </div>
          <div className="prelaunch__intro">
            <h1 ref={titleRef} tabIndex={-1}>
              {t('prelaunch.title')}
            </h1>
            <p>{t('prelaunch.text')}</p>
          </div>
        </section>

        <section className="prelaunch__card">
          {notice ? (
            <div className="prelaunch__notice" role="status">
              <p>{t(notice)}</p>
              {onRetry ? (
                <button type="button" onClick={onRetry}>
                  {t('common.retry')}
                </button>
              ) : null}
            </div>
          ) : null}
          {savedEmail ? (
            <EarlyAccessSuccess email={savedEmail} telegramUrl={telegramUrl} />
          ) : (
            <>
              <h2 className="prelaunch__cardTitle">{t('prelaunch.beFirst')}</h2>
              <p className="prelaunch__cardText">{t('prelaunch.beFirstText')}</p>
              <EarlyAccessForm onSaved={setSavedEmail} onRegistrationOpen={onRegistrationOpen} />
              <TelegramBlock
                url={telegramUrl}
                title={t('prelaunch.telegram.title')}
                text={t('prelaunch.telegram.text')}
              />
            </>
          )}
          <Link className="prelaunch__haveAccount" to="/auth/login">
            {t('prelaunch.haveAccount')}
          </Link>
        </section>
      </div>
    </PrelaunchShell>
  );
}
