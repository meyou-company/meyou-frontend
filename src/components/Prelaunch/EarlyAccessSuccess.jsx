import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import TelegramBlock from './TelegramBlock';

const SPARKS = Array.from({ length: 12 }, (_, i) => i);

/** Shown only after the server has confirmed that the request is saved. */
export default function EarlyAccessSuccess({ email, telegramUrl }) {
  const { t } = useTranslation();
  const titleRef = useRef(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return (
    <div className="prelaunchSuccess">
      <div className="prelaunchSuccess__mark" aria-hidden="true">
        {SPARKS.map((i) => (
          <i key={i} style={{ '--spark': i }} />
        ))}
        <svg viewBox="0 0 120 120">
          <defs>
            <linearGradient id="prelaunchMoon" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ff4fd0" />
              <stop offset=".55" stopColor="#8a5bff" />
              <stop offset="1" stopColor="#19c8ff" />
            </linearGradient>
          </defs>
          <circle className="prelaunchSuccess__ring" cx="60" cy="60" r="50" pathLength="1" />
          <path className="prelaunchSuccess__check" d="M39 62l15 15 29-33" pathLength="1" />
        </svg>
      </div>
      <h2 ref={titleRef} tabIndex={-1}>
        {t('prelaunch.success.title')}
      </h2>
      <p>{t('prelaunch.success.text')}</p>
      <p className="prelaunchSuccess__mail">
        {t('prelaunch.success.checkEmail')} <bdi>{email}</bdi>
      </p>
      <TelegramBlock url={telegramUrl} text={t('prelaunch.success.telegram')} />
    </div>
  );
}
