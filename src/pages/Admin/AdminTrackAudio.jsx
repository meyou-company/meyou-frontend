import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { assertSafeMusicStreamUrl } from '../../music/musicStreamRedirect';
import { useMediaSoundElement } from '../../music/useMediaSoundElement';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';

function Player({ url, title, onError }) {
  const soundRef = useMediaSoundElement({ kind: 'other' });
  // Only one track of the list sounds at a time.
  const pauseOthers = (event) => {
    document.querySelectorAll('audio.adminMusic__audio').forEach((el) => {
      if (el !== event.currentTarget) el.pause();
    });
  };
  return (
    <audio
      ref={soundRef}
      className="adminMusic__audio"
      src={url}
      controls
      autoPlay
      onPlay={pauseOthers}
      onError={onError}
      aria-label={title}
    />
  );
}

/** Listening before the decision: the server gives moderators a link that expires, in any status of the track. */
export default function AdminTrackAudio({ trackId, title }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const listen = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const data = await adminApi.getMusicTrackAudio(trackId);
      setUrl(assertSafeMusicStreamUrl(data?.url, { provider: 'lunmeyo' }));
    } catch (err) {
      setError(err?.response ? getApiErrorMessage(err) : t('admin.music.listenError'));
    } finally {
      setLoading(false);
    }
  };

  const stop = (message = '') => {
    setUrl('');
    setError(message);
  };

  return (
    <div className="adminMusic__listen">
      <button
        type="button"
        className="adminBtn"
        disabled={loading}
        aria-label={`${t(url ? 'admin.music.stopListening' : 'admin.music.listen')}: ${title}`}
        onClick={() => (url ? stop() : void listen())}
      >
        {t(url ? 'admin.music.stopListening' : 'admin.music.listen')}
      </button>
      {url ? (
        <Player url={url} title={title} onError={() => stop(t('admin.music.listenError'))} />
      ) : null}
      {error ? (
        <p className="adminMusic__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
