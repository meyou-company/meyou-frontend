import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { formatDate } from './adminUtils';

/**
 * Moderation evidence of one report (ADMIN-MODERATION-STAGE-02 C). The summary comes with the report; the content
 * opens only on an explicit action (the server logs every view). Photos load blurred; videos and voice messages load
 * only when played. Links live 5 minutes and are kept in memory only. No sharing, forwarding or downloading.
 */

const MFA_CODES = new Set([
  'EVIDENCE_MFA_REQUIRED',
  'PRIVILEGED_MFA_SETUP_REQUIRED',
  'PRIVILEGED_MFA_SIGN_IN_REQUIRED',
]);

function errorCode(error) {
  return error?.response?.data?.code ?? error?.code ?? null;
}

const noSave = (e) => e.preventDefault();

function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function EvidenceStatusBadge({ status }) {
  const { t } = useTranslation();
  return (
    <span className={`adminStatus adminEvidenceStatus--${status}`} data-testid="evidence-status">
      {t(`admin.evidence.status.${status}`, { defaultValue: status })}
    </span>
  );
}

function MediaItem({ evidenceId, item }) {
  const { t } = useTranslation();
  const [link, setLink] = useState(item.preview?.url ?? null);
  const [revealed, setRevealed] = useState(false);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const kindLabel = t(`admin.contentReports.mediaType.${item.kind}`, { defaultValue: item.kind });

  const open = async () => {
    if (busy) return;
    try {
      setBusy(true);
      const res = await adminApi.openEvidenceMedia(evidenceId, item.id);
      setLink(res.url);
      setRevealed(true);
      setExpired(false);
    } catch (error) {
      toast.error(getApiErrorMessage(error) || t('admin.evidence.openError'));
    } finally {
      setBusy(false);
    }
  };

  if (!item.viewable) {
    return (
      <li className="adminEvidenceMedia adminEvidenceMedia--off" data-testid="evidence-media-off">
        <strong>{kindLabel}</strong>
        <small>
          {item.mimeType ? `${item.mimeType} · ` : ''}
          {formatSize(item.size)}
        </small>
        <small>
          {t(`admin.evidence.reason.${item.reason ?? item.status}`, {
            defaultValue: item.reason ?? item.status,
          })}
        </small>
      </li>
    );
  }

  const media =
    !link || expired ? null : item.kind === 'IMAGE' ? (
      <img
        src={link}
        alt={kindLabel}
        className={revealed ? 'adminEvidenceMedia__img' : 'adminEvidenceMedia__img is-blurred'}
        referrerPolicy="no-referrer"
        draggable={false}
        onContextMenu={noSave}
        onError={() => setExpired(true)}
      />
    ) : item.kind === 'VIDEO' ? (
      <video
        src={link}
        controls
        autoPlay
        playsInline
        controlsList="nodownload noremoteplayback"
        disablePictureInPicture
        disableRemotePlayback
        onContextMenu={noSave}
        onError={() => setExpired(true)}
        className="adminEvidenceMedia__video"
      />
    ) : (
      <audio
        src={link}
        controls
        autoPlay
        controlsList="nodownload"
        onContextMenu={noSave}
        onError={() => setExpired(true)}
      />
    );

  return (
    <li className="adminEvidenceMedia" data-testid={`evidence-media-${item.kind}`}>
      <div className="adminEvidenceMedia__frame">
        {media ?? (
          <div className="adminEvidenceMedia__placeholder" aria-hidden="true">
            {kindLabel}
          </div>
        )}
      </div>
      <small>
        {kindLabel}
        {item.durationSec ? ` · ${Math.round(item.durationSec)} s` : ''}
        {item.size ? ` · ${formatSize(item.size)}` : ''}
      </small>
      {expired ? <small role="status">{t('admin.evidence.linkExpired')}</small> : null}
      {!revealed || expired ? (
        <button type="button" className="adminBtn" disabled={busy} onClick={open}>
          {expired
            ? t('admin.evidence.reload')
            : item.kind === 'IMAGE'
              ? t('admin.evidence.show')
              : t('admin.evidence.play')}
        </button>
      ) : null}
    </li>
  );
}

/**
 * Facts saved with the evidence of a post or a comment (FINAL-RELEASE-BLOCKERS-01B): never the location itself,
 * the original of a repost, likes or other comments.
 */
function EvidenceFacts({ contentType, facts }) {
  const { t } = useTranslation();
  if (!facts || (contentType !== 'POST' && contentType !== 'COMMENT')) return null;
  const yes = t('admin.evidence.facts.yes');
  const no = t('admin.evidence.facts.no');
  const lines =
    contentType === 'POST'
      ? [
          facts.visibility
            ? `${t('admin.contentReports.visibility.label')}: ${t(
                `admin.contentReports.visibility.${facts.visibility}`,
                { defaultValue: facts.visibility },
              )}`
            : null,
          `${t('admin.contentReports.flags.repost')}: ${facts.isRepost ? yes : no}`,
          `${t('admin.contentReports.flags.edited')}: ${facts.edited ? yes : no}`,
          Number.isFinite(facts.media) ? `${t('admin.evidence.facts.media')}: ${facts.media}` : null,
          `${t('admin.contentReports.flags.music')}: ${facts.hasMusic ? yes : no}`,
          `${t('admin.evidence.facts.location')}: ${facts.hasLocation ? yes : no}`,
        ]
      : [facts.isReply ? t('admin.contentReports.flags.reply') : t('admin.contentReports.flags.comment')];
  return (
    <>
      <h4>{t('admin.evidence.facts.title')}</h4>
      <ul className="adminEvidenceFacts" data-testid="evidence-facts">
        {lines.filter(Boolean).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </>
  );
}

function HoldForm({ evidence, onSaved }) {
  const { t } = useTranslation();
  const [days, setDays] = useState(90);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (lift) => {
    if (saving || reason.trim().length < 10) return;
    try {
      setSaving(true);
      const res = await adminApi.setEvidenceHold(evidence.id, {
        days: lift ? null : days,
        reason: reason.trim(),
      });
      toast.success(
        res.capped ? t('admin.evidence.hold.capped') : t('admin.evidence.hold.saved'),
      );
      setReason('');
      onSaved?.();
    } catch (error) {
      toast.error(getApiErrorMessage(error) || t('admin.evidence.hold.error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="adminEvidenceHold">
      <strong>{t('admin.evidence.hold.title')}</strong>
      <small>{t('admin.evidence.hold.rule')}</small>
      <label>
        {t('admin.evidence.hold.period')}
        <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[30, 90, 180, 365].map((d) => (
            <option key={d} value={d}>
              {t('admin.evidence.hold.days', { count: d })}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('admin.evidence.hold.reason')}
        <textarea
          value={reason}
          maxLength={500}
          rows={2}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t('admin.evidence.hold.reasonHint')}
        />
      </label>
      <div className="adminModal__actions">
        <button
          type="button"
          className="adminBtn adminBtn--primary"
          disabled={saving || reason.trim().length < 10}
          onClick={() => save(false)}
        >
          {t('admin.evidence.hold.save')}
        </button>
        {evidence.holdUntil ? (
          <button
            type="button"
            className="adminBtn"
            disabled={saving || reason.trim().length < 10}
            onClick={() => save(true)}
          >
            {t('admin.evidence.hold.lift')}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** `summary` = `report.evidence` from the report API (no content). */
export default function AdminEvidence({ summary, conflictOfInterest }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [evidence, setEvidence] = useState(null);
  const [loading, setLoading] = useState(false);
  const [mfaNeeded, setMfaNeeded] = useState(false);

  // Another report: forget what was opened.
  useEffect(() => {
    setEvidence(null);
    setMfaNeeded(false);
  }, [summary?.id]);

  if (!summary) {
    return <p className="adminEvidence__none">{t('admin.evidence.none')}</p>;
  }

  const load = async () => {
    if (loading) return;
    try {
      setLoading(true);
      setEvidence(await adminApi.getEvidence(summary.id));
      setMfaNeeded(false);
    } catch (error) {
      if (MFA_CODES.has(errorCode(error))) setMfaNeeded(true);
      else toast.error(getApiErrorMessage(error) || t('admin.evidence.loadError'));
    } finally {
      setLoading(false);
    }
  };

  const view = evidence ?? summary;
  const capturing = view.status === 'CAPTURING';

  return (
    <section className="adminEvidence" data-testid="admin-evidence">
      <div className="adminEvidence__head">
        <h3>{t('admin.evidence.title')}</h3>
        <EvidenceStatusBadge status={view.status} />
      </div>
      <p className="adminEvidence__hint">
        {t(`admin.evidence.statusHint.${view.status}`, { defaultValue: '' })}
      </p>
      <div className="adminDetailGrid">
        <div className="adminDetailRow">
          <span>{t('admin.evidence.capturedAt')}</span>
          <strong>{formatDate(view.capturedAt)}</strong>
        </div>
        <div className="adminDetailRow">
          <span>{t('admin.evidence.keptUntil')}</span>
          <strong>{formatDate(view.keptUntil ?? view.holdUntil ?? view.retainUntil)}</strong>
          {view.holdUntil ? <small>{t('admin.evidence.hold.active')}</small> : null}
        </div>
      </div>

      {!evidence ? (
        <>
          {summary.media?.length ? (
            <small className="adminEvidence__files">
              {summary.media
                .map(
                  (m) =>
                    `${t(`admin.contentReports.mediaType.${m.kind}`, { defaultValue: m.kind })}: ${t(
                      `admin.evidence.mediaStatus.${m.status}`,
                      { defaultValue: m.status },
                    )}`,
                )
                .join(' · ')}
            </small>
          ) : null}
          {mfaNeeded ? (
            <div className="adminConflictNotice" role="alert" data-testid="evidence-mfa">
              {t('admin.evidence.mfaRequired')}{' '}
              <button
                type="button"
                className="adminBtn"
                onClick={() => navigate('/settings/security/two-factor')}
              >
                {t('admin.evidence.mfaOpen')}
              </button>
            </div>
          ) : null}
          {conflictOfInterest || view.status === 'PURGED' ? null : (
            <div className="adminModal__actions">
              <button
                type="button"
                className="adminBtn adminBtn--primary"
                disabled={loading}
                onClick={load}
              >
                {t('admin.evidence.open')}
              </button>
            </div>
          )}
          {!conflictOfInterest ? (
            <small className="adminEvidence__hint">{t('admin.evidence.logged')}</small>
          ) : null}
        </>
      ) : (
        <>
          <h4>{t('admin.evidence.text')}</h4>
          <div className="adminReportContent" data-testid="evidence-text">
            {evidence.textState === 'KEPT'
              ? evidence.text
              : t(`admin.evidence.textState.${evidence.textState}`)}
          </div>
          <EvidenceFacts contentType={evidence.contentType} facts={evidence.facts} />
          {evidence.media.length ? (
            <>
              <h4>{t('admin.evidence.files')}</h4>
              <ul className="adminEvidenceMediaList">
                {evidence.media.map((item) => (
                  <MediaItem key={item.id} evidenceId={evidence.id} item={item} />
                ))}
              </ul>
            </>
          ) : null}
          {capturing ? <p role="status">{t('admin.evidence.statusHint.CAPTURING')}</p> : null}
          {evidence.status !== 'PURGED' ? <HoldForm evidence={evidence} onSaved={load} /> : null}
        </>
      )}
    </section>
  );
}
