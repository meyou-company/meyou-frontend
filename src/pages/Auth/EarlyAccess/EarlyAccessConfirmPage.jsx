import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PrelaunchLogo from '../../../components/Prelaunch/PrelaunchLogo';
import PrelaunchShell from '../../../components/Prelaunch/PrelaunchShell';
import TelegramBlock from '../../../components/Prelaunch/TelegramBlock';
import { useHashToken } from '../../../hooks/useHashToken';
import { prelaunchApi } from '../../../services/prelaunchApi';
import { getApiErrorCode } from '../../../utils/getApiErrorMessage';

const INVALID = new Set(['EARLY_ACCESS_LINK_INVALID', 'VALIDATION_ERROR']);

/** Button of the early-access letter: `/auth/early-access/confirm#token=…`. */
export default function EarlyAccessConfirmPage() {
  const { t } = useTranslation();
  const token = useHashToken('token');
  /**
   * checking | done | missing | invalid | failed
   * missing: no token in the address, as after a reload or «Back» (useHashToken removes it), so the link may be fine.
   */
  const [status, setStatus] = useState(token ? 'checking' : 'missing');
  const [telegramUrl, setTelegramUrl] = useState(null);

  const confirm = useCallback(async (value, isCurrent = () => true) => {
    setStatus('checking');
    try {
      await prelaunchApi.confirmEarlyAccess(value);
      if (isCurrent()) setStatus('done');
    } catch (e) {
      if (isCurrent()) setStatus(INVALID.has(getApiErrorCode(e)) ? 'invalid' : 'failed');
    }
  }, []);

  useEffect(() => {
    if (!token) return undefined;
    let current = true;
    confirm(token, () => current);
    return () => {
      current = false;
    };
  }, [confirm, token]);

  useEffect(() => {
    let current = true;
    prelaunchApi
      .status()
      .then((s) => current && setTelegramUrl(s?.telegramUrl ?? null))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  return (
    <PrelaunchShell>
      <div className="prelaunch__single">
        <PrelaunchLogo />
        <section className="prelaunch__card" aria-live="polite" aria-busy={status === 'checking'}>
          <h1 className="prelaunch__cardTitle">{t(`prelaunch.confirm.${status}Title`)}</h1>
          <p className="prelaunch__cardText">{t(`prelaunch.confirm.${status}Text`)}</p>
          {status === 'failed' ? (
            <button
              type="button"
              className="btn-gradient prelaunchForm__submit"
              onClick={() => confirm(token)}
            >
              {t('common.retry')}
            </button>
          ) : null}
          {status === 'invalid' ? (
            <Link className="btn-gradient prelaunchForm__submit" to="/auth/register">
              {t('prelaunch.requestAccess')}
            </Link>
          ) : null}
          {status === 'missing' ? (
            <Link className="prelaunch__haveAccount" to="/">
              {t('prelaunch.home')}
            </Link>
          ) : null}
          {status === 'done' ? (
            <TelegramBlock url={telegramUrl} text={t('prelaunch.success.telegram')} />
          ) : null}
        </section>
      </div>
    </PrelaunchShell>
  );
}
