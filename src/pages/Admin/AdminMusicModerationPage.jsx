import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { MUSIC_UPLOAD_STATUS_KEY } from '../../components/Music/musicTypes';

const STATUS_FILTERS = ['', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'BLOCKED'];

export default function AdminMusicModerationPage() {
  const { t } = useTranslation();
  const statusLabel = (value) =>
    MUSIC_UPLOAD_STATUS_KEY[value] ? t(`musicUi.upload.status.${MUSIC_UPLOAD_STATUS_KEY[value]}`) : value;
  const [status, setStatus] = useState('PENDING_REVIEW');
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.listMusicTracks({
        status: status || undefined,
        q: q.trim() || undefined,
      });
      setItems(res.items ?? []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (trackId, action) => {
    const reason =
      action === 'REJECT' || action === 'BLOCK'
        ? window.prompt(t('admin.music.reasonPrompt', { defaultValue: 'Reason (optional)' })) || undefined
        : undefined;
    try {
      await adminApi.moderateMusicTrack(trackId, action, reason);
      await load();
    } catch (err) {
      window.alert(getApiErrorMessage(err));
    }
  };

  return (
    <div className="adminMusic">
      <h1>{t('admin.music.title', { defaultValue: 'Music moderation' })}</h1>
      <div className="adminMusic__filters">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUS_FILTERS.map((s) => (
            <option key={s || 'all'} value={s}>
              {s ? statusLabel(s) : t('admin.music.allStatuses', { defaultValue: 'All' })}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('admin.music.search', { defaultValue: 'Search title or artist' })}
        />
        <button type="button" onClick={() => void load()}>
          {t('common.refresh', { defaultValue: 'Refresh' })}
        </button>
      </div>
      {error ? <p className="adminMusic__error">{error}</p> : null}
      {loading ? <p>{t('musicUi.loading')}</p> : null}
      <ul className="adminMusic__list">
        {items.map((row) => (
          <li key={row.id} className="adminMusic__row">
            <div>
              <strong>{row.title}</strong> — {row.artistName}
              <br />
              <small>
                {statusLabel(row.moderationStatus)} · {row.rightsStatus} · {row.owner?.username || row.ownerId}
              </small>
              {row.rejectionReason ? <p>{row.rejectionReason}</p> : null}
            </div>
            <div className="adminMusic__actions">
              {row.moderationStatus === 'PENDING_REVIEW' ? (
                <>
                  <button type="button" onClick={() => void act(row.id, 'APPROVE')}>
                    {t('admin.music.approve', { defaultValue: 'Approve' })}
                  </button>
                  <button type="button" onClick={() => void act(row.id, 'REJECT')}>
                    {t('admin.music.reject', { defaultValue: 'Reject' })}
                  </button>
                </>
              ) : null}
              <button type="button" onClick={() => void act(row.id, 'BLOCK')}>
                {t('admin.music.block', { defaultValue: 'Block' })}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}