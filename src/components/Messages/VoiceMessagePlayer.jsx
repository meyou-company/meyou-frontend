import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LuPause, LuPlay } from 'react-icons/lu';
import {
  getCachedAudioProbeDuration,
  probeAudioElementDuration,
} from '../../utils/audioElementDurationProbe';
import {
  computeVoicePlaybackProgress,
  formatVoiceTimeLabel,
  isVoiceWaveBarPlayed,
  normalizeElementDuration,
  pickAttachmentDurationSeconds,
} from '../../utils/audioDuration';
import { useSteadyMediaSrc } from '../../hooks/useSteadyMediaSrc';
import { useMediaSoundElement } from '../../music/useMediaSoundElement';
import './VoiceMessagePlayer.scss';

const WAVE_BARS = 28;

function mergeDuration(...candidates) {
  for (const value of candidates) {
    const n = normalizeElementDuration(value);
    if (n) return n;
  }
  return null;
}

export default function VoiceMessagePlayer({
  src: url,
  srcExpiresAtMs = null,
  isMine = false,
  attachment = null,
  /** Stable id of a private file: its signed link changes, the recording does not. */
  mediaKey,
  onMediaError,
}) {
  const { t } = useTranslation();
  const steady = Boolean(mediaKey);
  const { src, mediaProps, elementRef: steadyElementRef } = useSteadyMediaSrc({
    url,
    expiresAtMs: srcExpiresAtMs,
    steady,
    onMediaError,
  });
  const recordingKey = mediaKey || src;
  const audioRef = useRef(null);
  const mediaSoundRef = useMediaSoundElement({ kind: 'voice', active: Boolean(src) });
  const trackRef = useRef(null);
  const scrubbingRef = useRef(false);
  const probeGenRef = useRef(0);
  const probeAbortRef = useRef(null);
  const playbackActiveRef = useRef(false);
  const durationRef = useRef(null);

  const metaDuration = pickAttachmentDurationSeconds(attachment);
  const [duration, setDuration] = useState(() => mergeDuration(metaDuration));
  durationRef.current = duration;
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);

  const applyDuration = useCallback(
    (next) => {
      const normalized = mergeDuration(metaDuration, next);
      if (normalized) setDuration(normalized);
    },
    [metaDuration],
  );

  const syncDurationFromElement = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const fromElement = normalizeElementDuration(audio.duration);
    if (fromElement) applyDuration(fromElement);
  }, [applyDuration]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !src) return undefined;

    const generation = probeGenRef.current + 1;
    probeGenRef.current = generation;

    const onLoadedMetadata = () => syncDurationFromElement();
    const onDurationChange = () => syncDurationFromElement();
    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      if (!durationRef.current) syncDurationFromElement();
    };
    const onPlay = () => {
      playbackActiveRef.current = true;
      probeAbortRef.current?.abort();
      setIsPlaying(true);
      setHasStarted(true);
    };
    const onPause = () => {
      playbackActiveRef.current = false;
      setIsPlaying(false);
    };
    const onEnded = () => {
      const finalPos = normalizeElementDuration(audio.currentTime);
      if (finalPos) applyDuration(finalPos);
      playbackActiveRef.current = false;
      setIsPlaying(false);
      setHasStarted(false);
      setCurrentTime(0);
      audio.currentTime = 0;
    };
    const onError = (ev) => {
      if (!steady) onMediaError?.(ev);
    };

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    const knownDuration = mergeDuration(metaDuration, getCachedAudioProbeDuration(recordingKey));
    if (knownDuration) {
      applyDuration(knownDuration);
    }

    let cancelled = false;
    const shouldRunProbe = !knownDuration;
    if (shouldRunProbe) {
      probeAbortRef.current?.abort();
      const controller = new AbortController();
      probeAbortRef.current = controller;
      void probeAudioElementDuration(audio, {
        cacheKey: recordingKey,
        signal: controller.signal,
        mayRestorePosition: () =>
          audio.paused && !playbackActiveRef.current && !cancelled,
      }).then((probed) => {
        if (cancelled || probeGenRef.current !== generation) return;
        if (controller.signal.aborted) return;
        if (probed) applyDuration(probed);
      });
    }

    return () => {
      cancelled = true;
      playbackActiveRef.current = false;
      probeAbortRef.current?.abort();
      probeAbortRef.current = null;
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [applyDuration, metaDuration, onMediaError, recordingKey, src, steady, syncDurationFromElement]);

  useEffect(() => {
    applyDuration(metaDuration);
  }, [applyDuration, metaDuration]);

  useEffect(() => {
    probeAbortRef.current?.abort();
    probeAbortRef.current = null;
    playbackActiveRef.current = false;
    setCurrentTime(0);
    setIsPlaying(false);
    setHasStarted(false);
    setDuration(mergeDuration(metaDuration, getCachedAudioProbeDuration(recordingKey)));
  }, [metaDuration, recordingKey]);

  const progress = computeVoicePlaybackProgress(currentTime, duration);

  const timeMode = hasStarted && (isPlaying || currentTime > 0) ? 'active' : 'idle';
  const timeLabel = formatVoiceTimeLabel(currentTime, duration, timeMode);

  const seekToClientX = useCallback(
    (clientX) => {
      const audio = audioRef.current;
      const track = trackRef.current;
      const total = normalizeElementDuration(duration);
      if (!audio || !track || !total) return;
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const next = ratio * total;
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

  const totalForSlider = normalizeElementDuration(duration) ?? 0;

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
          aria-valuemax={totalForSlider}
          aria-valuenow={currentTime}
          aria-label={t('messenger.voiceSeekAria')}
          tabIndex={0}
          onPointerDown={onTrackPointerDown}
          onPointerMove={onTrackPointerMove}
          onPointerUp={onTrackPointerUp}
          onPointerCancel={onTrackPointerUp}
          onKeyDown={(e) => {
            const total = normalizeElementDuration(duration);
            if (!total) return;
            const step = e.key === 'ArrowLeft' ? -3 : e.key === 'ArrowRight' ? 3 : 0;
            if (!step) return;
            e.preventDefault();
            const audio = audioRef.current;
            if (!audio) return;
            const next = Math.min(total, Math.max(0, audio.currentTime + step));
            audio.currentTime = next;
            setCurrentTime(next);
            setHasStarted(true);
          }}
        >
          <div className="voiceMsgPlayer__wave" aria-hidden="true">
            {Array.from({ length: WAVE_BARS }, (_, i) => (
              <span
                key={i}
                className={`voiceMsgPlayer__bar${
                  isVoiceWaveBarPlayed(i, WAVE_BARS, progress) ? ' is-played' : ''
                }`}
                data-i={i % 7}
              />
            ))}
          </div>
        </div>
        <time className="voiceMsgPlayer__time" dateTime={`PT${Math.floor(currentTime)}S`}>
          {timeLabel}
        </time>
      </div>

      <audio
        ref={(node) => {
          audioRef.current = node;
          steadyElementRef.current = node;
          mediaSoundRef(node);
        }}
        className="voiceMsgPlayer__audio"
        src={src}
        preload="metadata"
        playsInline
        {...(steady ? mediaProps : {})}
      />
    </div>
  );
}