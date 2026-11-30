import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LuPause, LuPlay } from 'react-icons/lu';
import {
  formatVoiceTimeLabel,
  isFiniteAudioDuration,
  pickAttachmentDurationSeconds,
} from '../../utils/audioDuration';
import './VoiceMessagePlayer.scss';

const WAVE_BARS = 28;

function readAudioDuration(audio) {
  if (!audio) return null;
  const d = audio.duration;
  return isFiniteAudioDuration(d) ? d : null;
}

function coerceDuration(metaSeconds, audioSeconds) {
  if (isFiniteAudioDuration(metaSeconds)) return metaSeconds;
  return audioSeconds;
}

export default function VoiceMessagePlayer({
  src,
  isMine = false,
  attachment = null,
  onMediaError,
}) {
  const { t } = useTranslation();
  const audioRef = useRef(null);
  const trackRef = useRef(null);
  const scrubbingRef = useRef(false);

  const metaDuration = pickAttachmentDurationSeconds(attachment);
  const [duration, setDuration] = useState(
    isFiniteAudioDuration(metaDuration) ? metaDuration : null,
  );
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);

  const syncDuration = useCallback(() => {
    const audio = audioRef.current;
    const fromAudio = readAudioDuration(audio);
    setDuration((prev) => coerceDuration(metaDuration, fromAudio ?? prev));
  }, [metaDuration]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;

    const onLoadedMetadata = () => syncDuration();
    const onDurationChange = () => syncDuration();
    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
    };
    const onPlay = () => {
      setIsPlaying(true);
      setHasStarted(true);
    };
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      setIsPlaying(false);
      setHasStarted(false);
      setCurrentTime(0);
      audio.currentTime = 0;
    };

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onMediaError);

    return () => {
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onMediaError);
    };
  }, [onMediaError, src, syncDuration]);

  useEffect(() => {
    if (isFiniteAudioDuration(metaDuration)) {
      setDuration(metaDuration);
    }
  }, [metaDuration]);

  useEffect(() => {
    setCurrentTime(0);
    setIsPlaying(false);
    setHasStarted(false);
  }, [src]);

  const progress =
    duration && duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  const timeMode = hasStarted && (isPlaying || currentTime > 0) ? 'active' : 'idle';
  const timeLabel = formatVoiceTimeLabel(currentTime, duration, timeMode);

  const seekToClientX = useCallback(
    (clientX) => {
      const audio = audioRef.current;
      const track = trackRef.current;
      if (!audio || !track || !isFiniteAudioDuration(duration) || duration <= 0) return;
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const next = ratio * duration;
      audio.currentTime = next;
      setCurrentTime(next);
      setHasStarted(true);
    },
    [duration],
  );

  const togglePlay = (e) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  };

  const onTrackPointerDown = (e) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    scrubbingRef.current = true;
    trackRef.current?.setPointerCapture?.(e.pointerId);
    seekToClientX(e.clientX);
  };

  const onTrackPointerMove = (e) => {
    if (!scrubbingRef.current) return;
    e.stopPropagation();
    seekToClientX(e.clientX);
  };

  const onTrackPointerUp = (e) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    trackRef.current?.releasePointerCapture?.(e.pointerId);
  };

  return (
    <div
      className={`voiceMsgPlayer${isMine ? ' voiceMsgPlayer--mine' : ' voiceMsgPlayer--theirs'}`}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="voiceMsgPlayer__playBtn"
        onClick={togglePlay}
        aria-label={
          isPlaying ? t('messenger.voicePauseAria') : t('messenger.voicePlayAria')
        }
      >
        {isPlaying ? <LuPause aria-hidden /> : <LuPlay aria-hidden />}
      </button>

      <div className="voiceMsgPlayer__body">
        <div
          ref={trackRef}
          className="voiceMsgPlayer__track"
          role="slider"
          aria-valuemin={0}
          aria-valuemax={duration ?? 0}
          aria-valuenow={currentTime}
          aria-label={t('messenger.voiceSeekAria')}
          tabIndex={0}
          onPointerDown={onTrackPointerDown}
          onPointerMove={onTrackPointerMove}
          onPointerUp={onTrackPointerUp}
          onPointerCancel={onTrackPointerUp}
          onKeyDown={(e) => {
            if (!isFiniteAudioDuration(duration)) return;
            const step = e.key === 'ArrowLeft' ? -3 : e.key === 'ArrowRight' ? 3 : 0;
            if (!step) return;
            e.preventDefault();
            const audio = audioRef.current;
            if (!audio) return;
            const next = Math.min(duration, Math.max(0, audio.currentTime + step));
            audio.currentTime = next;
            setCurrentTime(next);
            setHasStarted(true);
          }}
        >
          <div className="voiceMsgPlayer__wave" aria-hidden="true">
            {Array.from({ length: WAVE_BARS }, (_, i) => (
              <span key={i} className="voiceMsgPlayer__bar" data-i={i % 7} />
            ))}
          </div>
          <div
            className="voiceMsgPlayer__progress"
            style={{ '--voice-progress': `${progress * 100}%` }}
            aria-hidden="true"
          >
            <div className="voiceMsgPlayer__wave voiceMsgPlayer__wave--played">
              {Array.from({ length: WAVE_BARS }, (_, i) => (
                <span key={i} className="voiceMsgPlayer__bar" data-i={i % 7} />
              ))}
            </div>
          </div>
        </div>
        <time className="voiceMsgPlayer__time" dateTime={`PT${Math.floor(currentTime)}S`}>
          {timeLabel}
        </time>
      </div>

      <audio
        ref={audioRef}
        className="voiceMsgPlayer__audio"
        src={src}
        preload="metadata"
        playsInline
      />
    </div>
  );
}