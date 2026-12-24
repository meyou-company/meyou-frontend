import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { formatDate } from './adminUtils';

/**
 * Admin actions on a reported story or message (ADMIN-MODERATION-STAGE-02 G): hide (for a while or until restored),
 * restore, delete for good, dismiss the report. Which actions are offered comes from the server (`report.actions`):
 * the server checks rights, 2FA, conflict of interest, the content state and the saved evidence again on every call.
 */

const HIDE_DAYS = [1, 3, 7, 30];
const REASON_MIN = 10;
const REASON_MAX = 500;

const MFA_CODES = new Set([
  'CONTENT_ACTION_MFA_REQUIRED',
  'PRIVILEGED_MFA_SETUP_REQUIRED',
  'PRIVILEGED_MFA_SIGN_IN_REQUIRED',
]);
/** The report changed meanwhile (another admin, the end of a hide): show it as it is now. */
const STALE_CODES = new Set(['CONTENT_ACTION_CONFLICT', 'CONTENT_EVIDENCE_NOT_SECURED']);

function errorCode(error) {
  return error?.response?.data?.code ?? error?.code ?? null;
}

/** «Visible» / «Hidden until …» / «Hidden until restored» / «Deleted by the administration». */
export function ModerationState({ moderation }) {
  const { t } = useTranslation();
  if (!moderation) return null;
  const { state, hiddenUntil } = moderation;
  const text =
    state === 'HIDDEN'
      ? hiddenUntil
        ? t('admin.contentActions.state.hiddenUntil', { date: formatDate(hiddenUntil) })
        : t('admin.contentActions.state.hiddenIndefinitely')
      : t(`admin.contentActions.state.${state}`, { defaultValue: state });
  return (
    <span className={`adminStatus adminModerationState--${state}`} data-testid="moderation-state">
      {text}
    </span>
  );
}

export default function AdminContentActions({ kind, report, onUpdated, onStale }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [action, setAction] = useState(null);
  const [reason, setReason] = useState('');
  const [hideDays, setHideDays] = useState(null);
  const [saving, setSaving] = useState(false);
  const [mfaNeeded, setMfaNeeded] = useState(false);

  // Another report or a new state: start over.
  useEffect(() => {
    setAction(null);
    setReason('');
    setHideDays(null);
  }, [report.id, report.status, report.content?.moderation?.state]);

  const actions = Array.isArray(report.actions) ? report.actions : [];
  const trimmed = reason.trim();
  const reasonOk = trimmed.length >= REASON_MIN && trimmed.length <= REASON_MAX;

  const submit = async () => {
    if (saving || !action || !reasonOk) return;
    try {
      setSaving(true);
      const updated = await adminApi.actOnContentReport(kind, report.id, {
        action,
        reason: trimmed,
        ...(action === 'HIDE' ? { hideDays } : {}),
      });
      toast.success(t(`admin.contentActions.done.${action}`));
      setMfaNeeded(false);
      onUpdated?.(updated);
    } catch (error) {
      const code = errorCode(error);
      if (MFA_CODES.has(code)) setMfaNeeded(true);
      else toast.error(getApiErrorMessage(error) || t('admin.contentActions.error'));
      if (STALE_CODES.has(code)) onStale?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="adminContentActions" data-testid="content-actions">
      <div className="adminEvidence__head">
        <h3>{t('admin.contentActions.title')}</h3>
        <ModerationState moderation={report.content?.moderation} />
      </div>

      {report.deleteBlocked ? (
        <p className="adminContentActions__hint" data-testid="delete-blocked">
          {t(`admin.contentActions.deleteBlocked.${report.deleteBlocked}`)}
        </p>
      ) : null}

      {actions.length === 0 && !report.conflictOfInterest ? (
        <p className="adminContentActions__hint">{t('admin.contentActions.none')}</p>
      ) : null}

      {action ? null : (
        <div className="adminModal__actions">
          {actions.map((a) => (
            <button
              key={a}
              type="button"
              className={`adminBtn${a === 'DELETE' ? ' adminBtn--danger' : a === 'RESTORE' ? ' adminBtn--primary' : ''}`}
              onClick={() => setAction(a)}
            >
              {t(`admin.contentActions.action.${a}`)}
            </button>
          ))}
        </div>
      )}

      {action ? (
        <div
          className={`adminContentActions__confirm${action === 'DELETE' ? ' is-danger' : ''}`}
          role="group"
          aria-label={t(`admin.contentActions.action.${action}`)}
        >
          <strong>{t(`admin.contentActions.confirm.${action}`)}</strong>
          <p role={action === 'DELETE' ? 'alert' : undefined}>
            {t(`admin.contentActions.explain.${action}`)}
          </p>
          {action === 'HIDE' ? (
            <label>
              {t('admin.contentActions.period')}
              <select
                value={hideDays ?? ''}
                onChange={(e) => setHideDays(e.target.value ? Number(e.target.value) : null)}
              >
                {HIDE_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {t(`admin.contentActions.periods.${d}`)}
                  </option>
                ))}
                <option value="">{t('admin.contentActions.untilRestored')}</option>
              </select>
            </label>
          ) : null}
          <label>
            {t('admin.contentActions.reason')}
            <textarea
              value={reason}
              maxLength={REASON_MAX}
              rows={3}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t(
                action === 'DISMISS'
                  ? 'admin.contentActions.reasonHintDismiss'
                  : 'admin.contentActions.reasonHint'
              )}
            />
            <small>
              {trimmed.length < REASON_MIN
                ? t('admin.contentActions.reasonShort', { count: REASON_MIN })
                : `${trimmed.length} / ${REASON_MAX}`}
            </small>
          </label>
          <div className="adminModal__actions">
            <button
              type="button"
              className="adminBtn"
              disabled={saving}
              onClick={() => setAction(null)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className={`adminBtn ${action === 'DELETE' ? 'adminBtn--dangerSolid' : 'adminBtn--primary'}`}
              disabled={saving || !reasonOk}
              onClick={submit}
            >
              {t(`admin.contentActions.submit.${action}`)}
            </button>
          </div>
        </div>
      ) : null}

      {mfaNeeded ? (
        <div className="adminConflictNotice" role="alert" data-testid="content-actions-mfa">
          {t('errors.CONTENT_ACTION_MFA_REQUIRED')}{' '}
          <button
            type="button"
            className="adminBtn"
            onClick={() => navigate('/settings/security/two-factor')}
          >
            {t('admin.evidence.mfaOpen')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
