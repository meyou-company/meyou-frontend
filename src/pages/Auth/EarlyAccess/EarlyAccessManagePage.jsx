import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PrelaunchLogo from '../../../components/Prelaunch/PrelaunchLogo';
import PrelaunchShell from '../../../components/Prelaunch/PrelaunchShell';
import { useHashToken } from '../../../hooks/useHashToken';
import { prelaunchApi } from '../../../services/prelaunchApi';
import { getApiErrorCode } from '../../../utils/getApiErrorMessage';

const INVALID = new Set(['EARLY_ACCESS_LINK_INVALID', 'VALIDATION_ERROR']);

/** Last link of the early-access letter: stop the news or delete the request, without an account. */
export default function EarlyAccessManagePage() {
  const { t } = useTranslation();
  const token = useHashToken('token');
  /** checking | ready | deleted | missing (no token: reload or «Back») | invalid | failed */
  const [status, setStatus] = useState(token ? 'checking' : 'missing');
  const [request, setRequest] = useState(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (value, isCurrent = () => true) => {
    setStatus('checking');
    try {
      const data = await prelaunchApi.getRequest(value);
      if (!isCurrent()) return;
      setRequest(data);
      setStatus('ready');
    } catch (e) {
      if (isCurrent()) setStatus(INVALID.has(getApiErrorCode(e)) ? 'invalid' : 'failed');
    }
  }, []);

  useEffect(() => {
    if (!token) return undefined;
    let current = true;
    load(token, () => current);
    return () => {
      current = false;
    };
  }, [load, token]);

  const run = async (action) => {
    setBusy(true);
    setError(false);
    try {
      await action();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  const withdraw = () => run(async () => setRequest(await prelaunchApi.withdrawNews(token)));
  const remove = () =>
    run(async () => {
      await prelaunchApi.deleteRequest(token);
      setStatus('deleted');
    });

  return (
    <PrelaunchShell>
      <div className="prelaunch__single">
        <PrelaunchLogo />
        <section className="prelaunch__card" aria-live="polite" aria-busy={status === 'checking'}>
          <h1 className="prelaunch__cardTitle">
            {t(status === 'deleted' ? 'prelaunch.manage.deletedTitle' : 'prelaunch.manage.title')}
          </h1>
          {status === 'checking' ? <p>{t('common.loading')}</p> : null}
          {status === 'missing' ? <p>{t('prelaunch.manage.missingText')}</p> : null}
          {status === 'invalid' ? <p>{t('prelaunch.confirm.invalidText')}</p> : null}
          {status === 'deleted' ? <p>{t('prelaunch.manage.deletedText')}</p> : null}
          {status === 'failed' ? (
            <>
              <p>{t('prelaunch.confirm.failedText')}</p>
              <button
                type="button"
                className="btn-gradient prelaunchForm__submit"
                onClick={() => load(token)}
              >
                {t('common.retry')}
              </button>
            </>
          ) : null}
          {status === 'ready' ? (
            <>
              <p>
                {t('prelaunch.manage.email')} <bdi>{request.email}</bdi>
              </p>
              <p>{t(request.marketing ? 'prelaunch.manage.newsOn' : 'prelaunch.manage.newsOff')}</p>
              {request.marketing ? (
                <button
                  type="button"
                  className="prelaunch__secondary"
                  onClick={withdraw}
                  disabled={busy}
                >
                  {t('prelaunch.manage.withdraw')}
                </button>
              ) : null}
              {asking ? (
                <div className="prelaunch__ask">
                  <p>{t('prelaunch.manage.deleteQuestion')}</p>
                  <button
                    type="button"
                    className="prelaunch__secondary is-danger"
                    onClick={remove}
                    disabled={busy}
                  >
                    {t('prelaunch.manage.deleteConfirm')}
                  </button>
                  <button
                    type="button"
                    className="prelaunch__secondary"
                    onClick={() => setAsking(false)}
                    disabled={busy}
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="prelaunch__secondary is-danger"
                  onClick={() => setAsking(true)}
                  disabled={busy}
                >
                  {t('prelaunch.manage.delete')}
                </button>
              )}
              {error ? (
                <p className="prelaunchForm__error" role="alert">
                  {t('prelaunch.confirm.failedText')}
                </p>
              ) : null}
            </>
          ) : null}
          <Link className="prelaunch__haveAccount" to="/">
            {t('prelaunch.home')}
          </Link>
        </section>
      </div>
    </PrelaunchShell>
  );
}
