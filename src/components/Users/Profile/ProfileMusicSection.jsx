import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { musicShareApi } from '../../../services/musicShareApi';

export default function ProfileMusicSection({ userId, enabled = true }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!enabled || !userId) return undefined;
    let alive = true;
    void musicShareApi.fetchProfileMusic(userId).then((res) => {
      if (alive) setData(res);
    }).catch(() => {
      if (alive) setData(null);
    });
    return () => {
      alive = false;
    };
  }, [enabled, userId]);

  if (!data?.tracks?.length && !data?.playlists?.length) return null;

  return (
    <section className="profileMusic" aria-label={t('musicUi.share.profileSection')}>
      <h3>{t('musicUi.share.profileSection')}</h3>
      {data.artistName ? <p className="profileMusic__artist">{data.artistName}</p> : null}
      {data.tracks?.length ? (
        <ul className="profileMusic__tracks">
          {data.tracks.map((tr) => (
            <li key={tr.externalTrackId}>
              <button type="button" onClick={() => navigate(tr.sharePath)}>
                {tr.title}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {data.playlists?.length ? (
        <ul className="profileMusic__playlists">
          {data.playlists.map((pl) => (
            <li key={pl.id}>
              <button type="button" onClick={() => navigate(pl.sharePath)}>
                {pl.title}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}