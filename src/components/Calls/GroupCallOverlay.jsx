import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  LuMic,
  LuMicOff,
  LuMonitor,
  LuMonitorOff,
  LuVideo,
  LuVideoOff,
  LuVolume2,
} from 'react-icons/lu';
import { ConnectionState, ParticipantEvent, RoomEvent, Track } from 'livekit-client';
import {
  adoptSharedCallRoom,
  createGroupCallRoom,
  getSharedCallRoomSession,
  isCameraNotReadableError,
  isCameraStartInFlight,
  isLocalCameraLive,
  releaseSharedCallRoom,
  setLocalCameraEnabled,
} from '../../utils/callRoomSession';
import { useCallsStore } from '../../zustand/useCallsStore';
import ScreenSharePane from './CallScreenSharePane';
import { SCREEN_SHARE_OPTIONS } from '../../utils/callScreenShare';
import { useCallOverlayScrollLock } from '../../hooks/useCallOverlayScrollLock';
import { useCallStageMode } from '../../hooks/useCallStageMode';
import { useCallLayoutTransition } from '../../hooks/useCallLayoutTransition';
import CallStageModeSwitch from './CallStageModeSwitch';
import { useCallRecovery } from '../../hooks/useCallRecovery';
import CallConnectionNotice from './CallConnectionNotice';

function displayName(user, fallback = '') {
  if (!user) return fallback;
  if (user.name?.trim()) return user.name.trim();
  const full = `${user.firstName || ''} ${user.lastName || ''}`.trim();
  return full || user.username || fallback;
}

function initials(name) {
  return (name || '?').charAt(0).toUpperCase();
}

function mapConnectError(err, t) {
  const msg = String(err?.message || err || '').toLowerCase();
  if (msg.includes('permission') || msg.includes('notallowed') || msg.includes('denied')) {
    return t('messenger.calls.permissionDenied');
  }
  if (msg.includes('notfound') || msg.includes('device')) {
    return t('messenger.calls.deviceMissing');
  }
  if (
    msg.includes('network') ||
    msg.includes('websocket') ||
    msg.includes('timeout') ||
    msg.includes('connection')
  ) {
    return t('messenger.calls.networkError');
  }
  return t('messenger.calls.connectFailed');
}

function userIdOf(user) {
  return user?.id || user?.userId || '';
}

function usersFromCall(call) {
  const list = [];
  const add = (user) => {
    const id = userIdOf(user);
    if (!id || list.some((row) => row.id === id)) return;
    list.push({
      id,
      name: displayName(user, id),
      avatarUrl: user?.avatarUrl || null,
    });
  };
  add(call?.caller);
  if (Array.isArray(call?.participants)) {
    for (const row of call.participants) {
      add(row?.id ? row : row?.user);
    }
  }
  return list;
}

function collectParticipantTiles(room, localUserId, call) {
  const tiles = [];
  const seen = new Set();
  const roster = usersFromCall(call);
  const livekitById = new Map();
  const local = room?.localParticipant;
  const localIdentity = local?.identity || localUserId || '';
  if (local && localIdentity) {
    livekitById.set(localIdentity, { participant: local, isLocal: true });
  }
  if (room?.remoteParticipants) {
    for (const remote of room.remoteParticipants.values()) {
      if (!remote?.identity || livekitById.has(remote.identity)) continue;
      livekitById.set(remote.identity, { participant: remote, isLocal: false });
    }
  }

  const pushTile = (identity, isLocal, participant) => {
    if (!identity || seen.has(identity)) return;
    seen.add(identity);
    const rosterUser = roster.find((user) => user.id === identity);
    tiles.push({
      identity,
      name:
        participant?.name ||
        rosterUser?.name ||
        tFallback(call, identity, identity),
      avatarUrl: rosterUser?.avatarUrl || avatarFor(call, identity),
      isLocal,
      participant: participant || null,
    });
  };

  if (localIdentity) {
    pushTile(localIdentity, true, local || null);
  } else if (localUserId) {
    pushTile(localUserId, true, null);
  }

  for (const [identity, entry] of livekitById) {
    if (identity === localIdentity) continue;
    pushTile(identity, false, entry.participant);
  }

  for (const user of roster) {
    if (user.id === localIdentity || user.id === localUserId) continue;
    pushTile(user.id, false, livekitById.get(user.id)?.participant || null);
  }

  tiles.sort((a, b) => {
    if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
    return String(a.identity).localeCompare(String(b.identity));
  });
  return tiles;
}

function cameraPublication(participant) {
  return participant?.getTrackPublication?.(Track.Source.Camera) || null;
}

function publicationHasLiveCamera(pub) {
  if (!pub || pub.source !== Track.Source.Camera || !pub.track) return false;
  const readyState = pub.track.mediaStreamTrack?.readyState;
  return !pub.isMuted && readyState !== 'ended';
}

function ensureRemoteCameraSubscribed(participant) {
  const pub = cameraPublication(participant);
  if (!pub || pub.isSubscribed !== false) return;
  if (typeof pub.setSubscribed === 'function') {
    try {
      pub.setSubscribed(true);
    } catch {
      /* ignore */
    }
  }
}

function isRemoteMicrophonePublication(pub) {
  if (!pub || isScreenShareSource(pub.source)) return false;
  return (
    pub.source === Track.Source.Microphone || pub.kind === Track.Kind.Audio
  );
}

function ensureRemoteMicrophoneSubscribed(participant) {
  if (!participant?.trackPublications) return;
  participant.trackPublications.forEach((pub) => {
    if (!isRemoteMicrophonePublication(pub)) return;
    if (pub.isSubscribed === false && typeof pub.setSubscribed === 'function') {
      try {
        pub.setSubscribed(true);
      } catch {
        /* ignore */
      }
    }
  });
}

function attachRemoteMicrophone(participant, audioEl) {
  if (!participant || !audioEl) return false;
  ensureRemoteMicrophoneSubscribed(participant);
  let attached = false;
  participant.trackPublications.forEach((pub) => {
    if (!pub.track || !isRemoteMicrophonePublication(pub)) return;
    pub.track.attach(audioEl);
    attached = true;
  });
  if (attached) {
    void audioEl.play?.().catch(() => {});
  }
  return attached;
}

function detachTrackFromElement(track, element) {
  if (!track || !element) return;
  try {
    track.detach(element);
  } catch {
    /* ignore */
  }
}

function screenShareSupport() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { ok: false, reason: 'unsupported' };
  }
  if (!window.isSecureContext) return { ok: false, reason: 'insecure' };
  if (typeof navigator.mediaDevices?.getDisplayMedia !== 'function') {
    return { ok: false, reason: 'unsupported' };
  }
  return { ok: true, reason: '' };
}

function isScreenShareCancelError(error) {
  const name = String(error?.name || '');
  const message = String(error?.message || '').toLowerCase();
  return (
    name === 'AbortError' ||
    message.includes('abort') ||
    message.includes('cancel') ||
    message.includes('dismiss')
  );
}

function tFallback(call, identity, fallback) {
  const match = usersFromCall(call).find((user) => user.id === identity);
  return match?.name || fallback;
}

function avatarFor(call, identity) {
  return usersFromCall(call).find((user) => user.id === identity)?.avatarUrl || null;
}

function getGroupGridCols(count, narrow) {
  const n = Math.max(1, Number(count) || 1);
  if (n === 1) return 1;
  if (n === 2) return narrow ? 1 : 2;
  if (n <= 4) return 2;
  if (narrow) return n <= 6 ? 2 : 3;
  if (n <= 9) return 3;
  return Math.min(4, Math.ceil(Math.sqrt(n)));
}

function isScreenShareSource(source) {
  return (
    source === Track.Source.ScreenShare ||
    source === Track.Source.ScreenShareAudio
  );
}

function collectScreenShares(room, call, localUserId) {
  if (!room) return [];
  const shares = [];
  const consider = (participant, isLocal) => {
    if (!participant) return;
    participant.trackPublications.forEach((pub) => {
      if (pub.source !== Track.Source.ScreenShare || !pub.track || pub.isMuted || pub.track.mediaStreamTrack?.readyState === 'ended') {
        return;
      }
      const identity = participant.identity || (isLocal ? localUserId : '');
      shares.push({
        identity,
        name: participant.name || tFallback(call, identity, identity),
        isLocal,
        participant,
      });
    });
  };
  consider(room.localParticipant, true);
  for (const remote of room.remoteParticipants.values()) {
    consider(remote, false);
  }
  return shares;
}

function bindParticipantMedia(participant, onChange) {
  if (!participant || typeof participant.on !== 'function') {
    return () => {};
  }
  const events = [
    ParticipantEvent.TrackSubscribed,
    ParticipantEvent.TrackUnsubscribed,
    ParticipantEvent.TrackMuted,
    ParticipantEvent.TrackUnmuted,
    ParticipantEvent.TrackPublished,
    ParticipantEvent.TrackUnpublished,
    ParticipantEvent.LocalTrackPublished,
    ParticipantEvent.LocalTrackUnpublished,
  ];
  events.forEach((event) => participant.on(event, onChange));
  return () => {
    events.forEach((event) => participant.off(event, onChange));
  };
}

function ParticipantTile({ tile, speaking, youLabel, layoutKey }) {
  const videoRef = useRef(null);
  const [hasVideo, setHasVideo] = useState(false);
  const participantSid = tile.participant?.sid || '';

  useLayoutEffect(() => {
    const participant = tile.participant;

    const sync = () => {
      const videoEl = videoRef.current;
      if (!participant) {
        setHasVideo(false);
        return;
      }
      if (!tile.isLocal) ensureRemoteCameraSubscribed(participant);
      const cam = cameraPublication(participant);
      if (cam?.track && videoEl) {
        cam.track.attach(videoEl);
      }
      const live = publicationHasLiveCamera(cam);
      setHasVideo(live);
    };

    sync();
    if (!participant) return undefined;
    const unbind = bindParticipantMedia(participant, sync);
    return () => {
      unbind();
      const cam = cameraPublication(participant);
      detachTrackFromElement(cam?.track, videoRef.current);
    };
  }, [tile.identity, tile.isLocal, participantSid]);

  useLayoutEffect(() => {
    const participant = tile.participant;
    const videoEl = videoRef.current;
    const cam = cameraPublication(participant);
    if (cam?.track && videoEl) {
      cam.track.attach(videoEl);
    }
  }, [layoutKey, tile.identity, participantSid]);

  return (
    <div
      className={`callGroupTile${speaking ? ' is-speaking' : ''}${
        hasVideo ? ' is-video' : ' is-audio'
      }`}
      data-call-tile={tile.identity}
    >
      <video
        ref={videoRef}
        className={`callGroupTile__video${hasVideo ? '' : ' is-hidden'}`}
        autoPlay
        playsInline
        muted
      />
      {!hasVideo && (
        <div className="callGroupTile__avatar" aria-hidden="true">
          {tile.avatarUrl ? (
            <img src={tile.avatarUrl} alt="" />
          ) : (
            <span>{initials(tile.name)}</span>
          )}
        </div>
      )}
      <span className="callGroupTile__name">
        {tile.name}
        {tile.isLocal ? ` (${youLabel})` : ''}
      </span>
    </div>
  );
}

function RemoteParticipantAudio({ participant }) {
  const audioRef = useRef(null);
  const identity = participant?.identity || participant?.sid || '';

  useLayoutEffect(() => {
    const audioEl = audioRef.current;
    if (!participant || !audioEl) return undefined;

    const sync = () => {
      attachRemoteMicrophone(participant, audioEl);
    };

    sync();
    const unbind = bindParticipantMedia(participant, sync);
    return () => {
      unbind();
      participant.trackPublications.forEach((pub) => {
        if (isRemoteMicrophonePublication(pub)) {
          detachTrackFromElement(pub.track, audioRef.current);
        }
      });
    };
  }, [identity, participant]);

  return (
    <audio
      ref={audioRef}
      autoPlay
      playsInline
      data-identity={identity}
    />
  );
}

function GroupRemoteAudio({ room }) {
  const [remotes, setRemotes] = useState([]);

  useEffect(() => {
    if (!room) {
      setRemotes([]);
      return undefined;
    }

    const sync = () => {
      setRemotes([...room.remoteParticipants.values()]);
    };

    sync();
    room.on(RoomEvent.ParticipantConnected, sync);
    room.on(RoomEvent.ParticipantDisconnected, sync);
    room.on(RoomEvent.TrackSubscribed, sync);
    room.on(RoomEvent.TrackUnsubscribed, sync);
    room.on(RoomEvent.Connected, sync);
    return () => {
      room.off(RoomEvent.ParticipantConnected, sync);
      room.off(RoomEvent.ParticipantDisconnected, sync);
      room.off(RoomEvent.TrackSubscribed, sync);
      room.off(RoomEvent.TrackUnsubscribed, sync);
      room.off(RoomEvent.Connected, sync);
    };
  }, [room]);

  if (!room) return null;
  return (
    <div className="callGroupRemoteAudio" aria-hidden="true">
      {remotes.map((participant) => (
        <RemoteParticipantAudio
          key={participant.identity || participant.sid}
          participant={participant}
        />
      ))}
    </div>
  );
}


export default function GroupCallOverlay({
  call,
  media,
  mediaType,
  localUserId,
  micEnabled,
  cameraEnabled,
  compact,
  onMicChange,
  onCameraChange,
  onConnectionStatus,
  onLeave,
  onMinimize,
  onExpand,
  onFatalError,
}) {
  const { t } = useTranslation();
  useCallOverlayScrollLock(!compact);
  const recovery = useCallRecovery(call, media, true);
  const recoveryRef = useRef(recovery);
  recoveryRef.current = recovery;
  const roomRef = useRef(null);
  const connectGenRef = useRef(0);
  const tRef = useRef(t);
  const callRef = useRef(call);
  const mediaTypeRef = useRef(mediaType);
  const localUserIdRef = useRef(localUserId);
  const micEnabledRef = useRef(micEnabled);
  const cameraEnabledRef = useRef(cameraEnabled);
  const onMicChangeRef = useRef(onMicChange);
  const onCameraChangeRef = useRef(onCameraChange);
  const onConnectionStatusRef = useRef(onConnectionStatus);
  const onFatalErrorRef = useRef(onFatalError);

  const [isConnected, setIsConnected] = useState(false);
  const [statusLabel, setStatusLabel] = useState(t('messenger.calls.connecting'));
  const [tiles, setTiles] = useState([]);
  const [screenShares, setScreenShares] = useState([]);
  const stageRef = useRef(null);
  const stageView = useCallStageMode(screenShares);
  const [selectedShareId, setSelectedShareId] = useState(null);
  const [speakingIds, setSpeakingIds] = useState(() => new Set());
  const [screenShareOn, setScreenShareOn] = useState(false);
  const [speakerSupported, setSpeakerSupported] = useState(false);
  const [audioOutputs, setAudioOutputs] = useState([]);
  const [cameraError, setCameraError] = useState(null);
  const [micError, setMicError] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [screenShareError, setScreenShareError] = useState(null);
  const [screenShareBusy, setScreenShareBusy] = useState(false);
  const [narrowViewport, setNarrowViewport] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(max-width: 720px)').matches
      : false,
  );

  useEffect(() => {
    tRef.current = t;
    callRef.current = call;
    mediaTypeRef.current = mediaType;
    localUserIdRef.current = localUserId;
    micEnabledRef.current = micEnabled;
    cameraEnabledRef.current = cameraEnabled;
    onMicChangeRef.current = onMicChange;
    onCameraChangeRef.current = onCameraChange;
    onConnectionStatusRef.current = onConnectionStatus;
    onFatalErrorRef.current = onFatalError;
  });

  const isVideo =
    (mediaType || call?.mediaType) === 'VIDEO' || Boolean(cameraEnabled);

  useEffect(() => {
    let cancelled = false;
    const url = recovery.media?.url;
    const token = recovery.media?.token;
    const callId = call?.id;
    const roomName = recovery.media?.roomName;

    if (!url || !token) {
      onFatalErrorRef.current?.(tRef.current('messenger.calls.connectFailed'));
      return undefined;
    }

    const gen = ++connectGenRef.current;
    const { room, reused } = adoptSharedCallRoom({
      callId,
      url,
      token,
      roomName,
      createRoom: createGroupCallRoom,
    });
    roomRef.current = room;

    const syncParticipants = () => {
      setTiles(
        collectParticipantTiles(
          room,
          localUserIdRef.current,
          callRef.current,
        ),
      );
    };

    let screenMediaTrack;
    const onBrowserStop = () => {
      void room.localParticipant.setScreenShareEnabled(false).catch(() => {});
      setScreenShareOn(false);
      syncScreen();
    };
    const syncScreen = () => {
      screenMediaTrack?.removeEventListener('ended', onBrowserStop);
      if (room.state === ConnectionState.Disconnected) {
        screenMediaTrack = null;
        setScreenShares([]);
        setScreenShareOn(false);
        return;
      }
      setScreenShares(
        collectScreenShares(room, callRef.current, localUserIdRef.current),
      );
      const localShare = room.localParticipant?.getTrackPublication(
        Track.Source.ScreenShare,
      );
      const sharing = Boolean(localShare?.track && !localShare.isMuted && localShare.track.mediaStreamTrack?.readyState !== 'ended');
      setScreenShareOn(sharing);
      screenMediaTrack = localShare?.track?.mediaStreamTrack;
      if (sharing) screenMediaTrack?.addEventListener('ended', onBrowserStop, { once: true });
    };

    const syncRoster = () => {
      syncParticipants();
      syncScreen();
    };

    const onScreenTrack = (trackOrPub, maybePub) => {
      const source = maybePub?.source || trackOrPub?.source;
      if (isScreenShareSource(source)) syncScreen();
    };

    const markConnected = () => {
      if (cancelled || connectGenRef.current !== gen) return;
      setIsConnected(true);
      recoveryRef.current.connected();
      setStatusLabel(tRef.current('messenger.calls.inCall'));
      onConnectionStatusRef.current?.('connected');
      syncRoster();
    };

    const onConnection = (state) => {
      if (state === ConnectionState.Connected) markConnected();
      else if (state === ConnectionState.Reconnecting) {
        setStatusLabel(tRef.current('messenger.calls.reconnecting'));
        onConnectionStatusRef.current?.('reconnecting');
      } else if (state === ConnectionState.Disconnected) {
        setIsConnected(false);
        setStatusLabel(tRef.current('messenger.calls.disconnected'));
        onConnectionStatusRef.current?.('disconnected');
        setScreenShares([]);
        setScreenShareOn(false);
      }
    };
    const onDisconnected = reason => {
      onConnection(ConnectionState.Disconnected);
      recoveryRef.current.disconnected(reason);
    };

    const onSpeakers = (speakers) => {
      setSpeakingIds(new Set((speakers || []).map((s) => s.identity)));
    };

    room.on(RoomEvent.Connected, markConnected);
    room.on(RoomEvent.ConnectionStateChanged, onConnection);
    room.on(RoomEvent.Disconnected, onDisconnected);
    room.on(RoomEvent.ParticipantConnected, syncRoster);
    room.on(RoomEvent.ParticipantDisconnected, syncRoster);
    room.on(RoomEvent.TrackSubscribed, onScreenTrack);
    room.on(RoomEvent.TrackUnsubscribed, onScreenTrack);
    room.on(RoomEvent.TrackPublished, onScreenTrack);
    room.on(RoomEvent.TrackUnpublished, onScreenTrack);
    room.on(RoomEvent.LocalTrackPublished, onScreenTrack);
    room.on(RoomEvent.LocalTrackUnpublished, onScreenTrack);
    room.on(RoomEvent.ActiveSpeakersChanged, onSpeakers);

    (async () => {
      if (
        reused &&
        (room.state === ConnectionState.Connected ||
          room.state === ConnectionState.Connecting ||
          room.state === ConnectionState.Reconnecting ||
          room.state === ConnectionState.SignalReconnecting)
      ) {
        if (room.state === ConnectionState.Connected) {
          void room
            .startAudio()
            .then(() => setAudioBlocked(false))
            .catch(() => setAudioBlocked(true));
          markConnected();
        }
        return;
      }

      try {
        await room.connect(url, token);
        if (getSharedCallRoomSession()?.room !== room) return;
        try {
          await room.startAudio();
          setAudioBlocked(false);
        } catch (error) {
          console.warn('GROUP startAudio blocked', error);
          setAudioBlocked(true);
        }
        const micOn = Boolean(micEnabledRef.current);
        try {
          await room.localParticipant.setMicrophoneEnabled(micOn);
          setMicError(false);
        } catch (error) {
          console.warn('GROUP microphone start failed', error);
          setMicError(true);
          onMicChangeRef.current?.(false);
        }
        const wantVideo = Boolean(cameraEnabledRef.current);
        if (wantVideo) {
          try {
            await setLocalCameraEnabled(room, true);
          } catch (err) {
            setCameraError(
              isCameraNotReadableError(err) ? 'not-readable' : 'failed',
            );
            onCameraChangeRef.current?.(false);
          }
        }
        if (!cancelled && connectGenRef.current === gen) markConnected();
      } catch (err) {
        if (!cancelled && connectGenRef.current === gen) {
          recoveryRef.current.disconnected();
          const msg = mapConnectError(err, tRef.current);
          setStatusLabel(msg);
          onFatalErrorRef.current?.(msg);
        }
      }
    })();

    return () => {
      cancelled = true;
      room.off(RoomEvent.Connected, markConnected);
      room.off(RoomEvent.ConnectionStateChanged, onConnection);
      room.off(RoomEvent.Disconnected, onDisconnected);
      screenMediaTrack?.removeEventListener('ended', onBrowserStop);
      room.off(RoomEvent.ParticipantConnected, syncRoster);
      room.off(RoomEvent.ParticipantDisconnected, syncRoster);
      room.off(RoomEvent.TrackSubscribed, onScreenTrack);
      room.off(RoomEvent.TrackUnsubscribed, onScreenTrack);
      room.off(RoomEvent.TrackPublished, onScreenTrack);
      room.off(RoomEvent.TrackUnpublished, onScreenTrack);
      room.off(RoomEvent.LocalTrackPublished, onScreenTrack);
      room.off(RoomEvent.LocalTrackUnpublished, onScreenTrack);
      room.off(RoomEvent.ActiveSpeakersChanged, onSpeakers);

      const state = useCallsStore.getState();
      const sameCallStillActive =
        state.call &&
        String(state.call.id ?? '') === String(callId ?? '') &&
        (state.phase === 'active' ||
          state.phase === 'connecting' ||
          state.phase === 'error');

      void releaseSharedCallRoom(room, {
        force: !sameCallStillActive,
        callId,
        reason: sameCallStillActive
          ? 'group overlay cleanup retain'
          : 'group overlay cleanup disconnect',
      });
    };
  }, [recovery.media?.url, recovery.media?.token, call?.id, recovery.media?.roomName, recovery.attempt]);

  useEffect(() => {
    const room = roomRef.current;
    if (!room || room.state !== ConnectionState.Connected) return;
    void room.localParticipant
      .setMicrophoneEnabled(Boolean(micEnabled))
      .then(() => setMicError(false))
      .catch((error) => {
        console.warn('GROUP microphone toggle failed', error);
        setMicError(true);
        onMicChangeRef.current?.(false);
      });
  }, [micEnabled, isConnected]);

  useEffect(() => {
    const room = roomRef.current;
    if (!room || room.state !== ConnectionState.Connected) return;
    if (!cameraEnabled) {
      void setLocalCameraEnabled(room, false);
      setCameraError(null);
      return;
    }
    if (isCameraStartInFlight() || isLocalCameraLive(room)) return;
    void setLocalCameraEnabled(room, true)
      .then(() => {
        setCameraError(null);
      })
      .catch((error) => {
        setCameraError(isCameraNotReadableError(error) ? 'not-readable' : 'failed');
        onCameraChangeRef.current?.(false);
      });
  }, [cameraEnabled, isConnected]);

  useEffect(() => {
    const room = roomRef.current;
    if (!room) return;
    setTiles(
      collectParticipantTiles(room, localUserId, call),
    );
  }, [call, localUserId, isConnected]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 720px)');
    const apply = () => setNarrowViewport(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const supported = Boolean(
      typeof HTMLMediaElement !== 'undefined' &&
        HTMLMediaElement.prototype.setSinkId,
    );
    setSpeakerSupported(supported);
    if (!supported || !navigator.mediaDevices?.enumerateDevices) {
      return () => {
        cancelled = true;
      };
    }
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        if (cancelled) return;
        setAudioOutputs(list.filter((d) => d.kind === 'audiooutput'));
      })
      .catch(() => {
        if (!cancelled) setAudioOutputs([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const switchCamera = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      const track = pub?.track;
      if (track && typeof track.restartTrack === 'function') {
        const facingMode =
          track.mediaStreamTrack?.getSettings?.()?.facingMode === 'environment'
            ? 'user'
            : 'environment';
        await track.restartTrack({ facingMode });
      }
    } catch {
      /* unsupported */
    }
  };

  const screenShareCapability = screenShareSupport();
  const screenShareBlockedReason = !screenShareCapability.ok
    ? t(
        screenShareCapability.reason === 'insecure'
          ? 'messenger.calls.screenShareInsecure'
          : 'messenger.calls.screenShareUnsupported',
      )
    : '';

  const toggleScreenShare = async () => {
    if (screenShareBlockedReason || screenShareBusy) return;
    const room = roomRef.current;
    if (!room || room.state !== ConnectionState.Connected) {
      setScreenShareError(t('messenger.calls.screenShareNotConnected'));
      return;
    }
    setScreenShareBusy(true);
    setScreenShareError(null);
    const next = !screenShareOn;
    if (next) setSelectedShareId(room.localParticipant.identity);
    try {
      await room.localParticipant.setScreenShareEnabled(next, SCREEN_SHARE_OPTIONS);
      const pub = room.localParticipant.getTrackPublication(
        Track.Source.ScreenShare,
      );
      const live = Boolean(pub?.track && !pub.isMuted);
      setScreenShareOn(next ? live : false);
      setScreenShares(
        collectScreenShares(room, callRef.current, localUserIdRef.current),
      );
    } catch (error) {
      if (isScreenShareCancelError(error)) {
        setScreenShareOn(false);
        setScreenShares(
          collectScreenShares(room, callRef.current, localUserIdRef.current),
        );
        return;
      }
      const name = String(error?.name || '');
      const message = String(error?.message || '').toLowerCase();
      if (name === 'NotAllowedError' || message.includes('permission')) {
        setScreenShareError(t('messenger.calls.screenSharePermissionDenied'));
      } else if (name === 'NotSupportedError' || message.includes('support')) {
        setScreenShareError(t('messenger.calls.screenShareUnsupported'));
      } else {
        setScreenShareError(t('messenger.calls.screenShareFailed'));
      }
      setScreenShareOn(false);
      setScreenShares(
        collectScreenShares(room, callRef.current, localUserIdRef.current),
      );
    } finally {
      setScreenShareBusy(false);
    }
  };

  const changeSpeaker = async (event) => {
    const room = roomRef.current;
    const deviceId = event.target.value;
    if (!room || !deviceId) return;
    try {
      await room.switchActiveDevice('audiooutput', deviceId);
    } catch {
      /* unsupported */
    }
  };

  const title =
    call?.conversationName ||
    t(
      isVideo
        ? 'messenger.calls.groupVideoRoom'
        : 'messenger.calls.groupAudioRoom',
    );
  const count = tiles.length || 1;
  const gridCols = getGroupGridCols(count, narrowViewport);
  const hasScreenShare = screenShares.length > 0;
  const showScreen = hasScreenShare && stageView.mode === 'screen';
  const activeShare = screenShares.find(share => share.identity === selectedShareId) || screenShares.find(share => !share.isLocal) || screenShares[0];
  const layoutKey = `${gridCols}:${showScreen ? 1 : 0}:${count}`;
  useCallLayoutTransition(stageRef, layoutKey);

  const unlockAudio = () => {
    const room = roomRef.current;
    if (!room) return;
    void room
      .startAudio()
      .then(() => setAudioBlocked(false))
      .catch(() => setAudioBlocked(true));
  };

  const body = (
    <div
      className={`callOverlay callOverlay--group${compact ? ' is-mini' : ' callOverlay--active'}`}
      role="dialog"
      aria-modal={!compact}
      aria-label={title}
      onPointerDown={unlockAudio}
    >
      <GroupRemoteAudio room={isConnected ? roomRef.current : null} />
      {compact ? (
        <button
          type="button"
          className="callMiniBar"
          onClick={onExpand}
        >
          <span className="callMiniBar__icon" aria-hidden="true">
            {isVideo ? '🎥' : '🔊'}
          </span>
          <span className="callMiniBar__text">
            {title}
            <small>
              {t('messenger.calls.groupParticipantsNow', { count })}
            </small>
          </span>
          <span className="callMiniBar__status">
            {isConnected ? t('messenger.calls.inCall') : statusLabel}
          </span>
        </button>
      ) : (
        <div
          className={`callActive callActive--group${
            showScreen ? ' has-screen' : ''
          }`}
        >
          <div className="callGroup__top">
            <h2 className="callOverlay__name">{title}</h2>
            <p className="callOverlay__hint">
              {t('messenger.calls.groupParticipantsNow', { count })}
              {' · '}
              {isConnected ? t('messenger.calls.inCall') : statusLabel}
            </p>
            <button
              type="button"
              className="callGroup__back"
              onClick={onMinimize}
            >
              {t('messenger.calls.backToChat')}
            </button>
          </div>

          <div className="callGroup__stage" ref={stageRef}>
            {hasScreenShare ? (
              <div className={`callGroup__screenStage${showScreen ? '' : ' is-view-hidden'}`} aria-hidden={!showScreen}>
                {[activeShare].map((share) => (
                  <ScreenSharePane
                    key={`share-${share.identity}`}
                    share={share}
                  />
                ))}
                {screenShares.length > 1 && <div className="callScreenShare__switcher">
                  {screenShares.map(share => <button key={share.identity} type="button" aria-pressed={share.identity === activeShare?.identity} onClick={() => setSelectedShareId(share.identity)}>{share.isLocal ? t('messenger.calls.you') : share.name}</button>)}
                </div>}
              </div>
            ) : null}

            <div
              className="callGroupGrid is-video"
              data-count={count}
              style={{ '--group-cols': gridCols }}
            >
              {tiles.map((tile) => (
                <ParticipantTile
                  key={tile.isLocal ? `local-${tile.identity}` : `remote-${tile.identity}`}
                  tile={tile}
                  speaking={speakingIds.has(tile.identity)}
                  youLabel={t('messenger.calls.you')}
                  layoutKey={layoutKey}
                />
              ))}
            </div>
          </div>

          <div className="callActive__footer">
            <CallConnectionNotice recovery={recovery} />
            {hasScreenShare && <CallStageModeSwitch mode={stageView.mode} onChange={stageView.setMode} />}
            {audioBlocked ? (
              <p className="callActive__cameraErrorBody">
                {t('messenger.calls.tapToHear')}
              </p>
            ) : null}
            {micError ? (
              <p className="callActive__cameraErrorBody">
                {t('messenger.calls.micFailed')}
              </p>
            ) : null}
            {cameraError ? (
              <p className="callActive__cameraErrorBody">
                {t('messenger.calls.cameraBusyTitle')}
              </p>
            ) : null}
            {screenShareError ? (
              <p className="callActive__cameraErrorBody">{screenShareError}</p>
            ) : null}
            {screenShareBlockedReason && <p className="callActive__cameraErrorBody">{screenShareBlockedReason}</p>}
            <div className="callActive__controls">
              <button
                type="button"
                className={`callOverlay__ctrl${micEnabled ? '' : ' is-off'}`}
                onClick={() => onMicChange?.(!micEnabled)}
                disabled={!isConnected}
                aria-label={
                  micEnabled
                    ? t('messenger.calls.muteMic')
                    : t('messenger.calls.unmuteMic')
                }
              >
                {micEnabled ? <LuMic /> : <LuMicOff />}
              </button>
              <button
                type="button"
                className={`callOverlay__ctrl${cameraEnabled ? '' : ' is-off'}`}
                onClick={() => onCameraChange?.(!cameraEnabled)}
                disabled={!isConnected}
                aria-label={
                  cameraEnabled
                    ? t('messenger.calls.cameraOff')
                    : t('messenger.calls.cameraOn')
                }
              >
                {cameraEnabled ? <LuVideo /> : <LuVideoOff />}
              </button>
              <button
                type="button"
                className="callOverlay__ctrl"
                onClick={() => void switchCamera()}
                aria-label={t('messenger.calls.switchCamera')}
              >
                🔄
              </button>
              <button
                type="button"
                className={`callOverlay__ctrl${screenShareOn ? '' : ' is-off'}`}
                onClick={() => void toggleScreenShare()}
                disabled={!isConnected || Boolean(screenShareBlockedReason) || screenShareBusy}
                title={
                  screenShareBlockedReason ||
                  (screenShareOn
                    ? t('messenger.calls.stopScreenShare')
                    : t('messenger.calls.screenShare'))
                }
                aria-label={
                  screenShareOn
                    ? t('messenger.calls.stopScreenShare')
                    : t('messenger.calls.screenShare')
                }
                aria-pressed={screenShareOn}
              >
                {screenShareOn ? <LuMonitorOff /> : <LuMonitor />}
              </button>
              {speakerSupported && audioOutputs.length > 1 ? (
                <label className="callOverlay__ctrl callOverlay__ctrl--select">
                  <LuVolume2 aria-hidden="true" />
                  <select
                    aria-label={t('messenger.calls.speaker')}
                    onChange={(e) => void changeSpeaker(e)}
                  >
                    {audioOutputs.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || t('messenger.calls.speaker')}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <button
                type="button"
                className="callOverlay__ctrl callOverlay__ctrl--end"
                onClick={onLeave}
                aria-label={t('messenger.calls.leaveRoom')}
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(body, document.body);
}
