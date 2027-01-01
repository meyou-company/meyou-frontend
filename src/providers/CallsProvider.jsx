import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { toast } from 'sonner';

import IncomingCallModal from '../components/Calls/IncomingCallModal';
import {
  LazyActiveCallOverlay,
  LazyGroupCallOverlay,
  preloadCallOverlayChunks,
} from './callOverlayChunks.jsx';
import OutgoingCallScreen from '../components/Calls/OutgoingCallScreen';
import { CALL_SOCKET_EVENTS } from '../constants/callEvents';
import { isPublicPath } from '../constants/publicRoutes';
import { useCallSounds } from '../hooks/useCallSounds';
import { getSessionAccessToken } from '../services/api';
import { callsApi } from '../services/callsApi';
import { connectSocket } from '../services/socket';
import { getApiErrorMessage } from '../utils/getApiErrorMessage';
import { canUseRealtime } from '../utils/ageConfirmation';
import { clearSharedCallRoom } from '../utils/callRoomSessionLoader';
import { useAuthStore } from '../zustand/useAuthStore';
import { useCallsStore } from '../zustand/useCallsStore';
import { useGroupRoomsStore } from '../zustand/useGroupRoomsStore';
import '../components/Calls/Calls.scss';

function envelopeToCall(envelope) {
  if (!envelope?.callId) return null;
  return {
    id: envelope.callId,
    conversationId: envelope.conversationId,
    kind: envelope.kind || 'DIRECT',
    callerId: envelope.caller?.id,
    calleeId: envelope.callee?.id ?? null,
    caller: envelope.caller,
    callee: envelope.callee,
    mediaType: envelope.mediaType,
    status: envelope.status,
    createdAt: envelope.createdAt,
    endReason: envelope.endReason ?? null,
    participants: envelope.participants || [],
    participantCount: envelope.participantCount,
    conversationName: envelope.conversationName || null,
  };
}

function isGroupCall(call) {
  return call?.kind === 'GROUP';
}

/**
 * Global call signaling + UI. Mount once next to other socket providers.
 */
export function CallsProvider() {
  const { t } = useTranslation();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const storeToken = useAuthStore((s) => s.token);
  const token = storeToken ?? getSessionAccessToken();
  const isAuthed = useAuthStore((s) => s.isAuthed);
  const isAuthLoading = useAuthStore((s) => s.isAuthLoading);

  const phase = useCallsStore((s) => s.phase);
  const call = useCallsStore((s) => s.call);
  const media = useCallsStore((s) => s.media);
  const mediaType = useCallsStore((s) => s.mediaType);
  const connectionStatus = useCallsStore((s) => s.connectionStatus);
  const micEnabled = useCallsStore((s) => s.micEnabled);
  const cameraEnabled = useCallsStore((s) => s.cameraEnabled);
  const uiMode = useCallsStore((s) => s.uiMode);
  const error = useCallsStore((s) => s.error);

  const endingRef = useRef(false);
  const restoredRef = useRef(false);
  const {
    playIncoming,
    playOutgoing,
    playEnded,
    stopRinging,
    needsUnlock,
    dismissUnlockHint,
  } = useCallSounds();

  const canConnectSocket =
    !isAuthLoading &&
    isAuthed &&
    canUseRealtime(user) &&
    Boolean(token) &&
    !isPublicPath(location.pathname);

  // Preload LiveKit UI while ringing / before active media (keeps incoming signaling eager).
  useEffect(() => {
    if (
      phase === 'incoming' ||
      phase === 'outgoing' ||
      phase === 'connecting' ||
      phase === 'active' ||
      phase === 'error'
    ) {
      void preloadCallOverlayChunks();
    }
  }, [phase]);

  const clearCall = useCallback(async () => {
    stopRinging();
    await clearSharedCallRoom('clearCall/reset');
    useCallsStore.getState().reset();
    endingRef.current = false;
  }, [stopRinging]);

  // Ring / ringback follows call phase (single instance, no stacked loops).
  useEffect(() => {
    if (phase === 'incoming') {
      void playIncoming();
      return undefined;
    }
    if (phase === 'outgoing') {
      void playOutgoing();
      return undefined;
    }
    stopRinging();
    return undefined;
  }, [phase, playIncoming, playOutgoing, stopRinging]);

  const hangupRemote = useCallback(async (callId, action = 'end') => {
    if (!callId || endingRef.current) return;
    endingRef.current = true;
    try {
      if (action === 'cancel') await callsApi.cancel(callId);
      else if (action === 'reject') await callsApi.reject(callId);
      else if (action === 'leave') await callsApi.leave(callId);
      else await callsApi.end(callId);
    } catch (e) {
      console.warn('[calls] hangup failed', e);
    } finally {
      await clearCall();
    }
  }, [clearCall]);

  // Restore RINGING/ACTIVE after reload (no duplicate incoming event).
  useEffect(() => {
    if (!canConnectSocket || restoredRef.current) return undefined;
    restoredRef.current = true;
    let cancelled = false;

    (async () => {
      try {
        const data = await callsApi.getActive();
        if (cancelled || !data?.call) return;
        const active = data.call;
        const role =
          data.role ||
          (active.callerId === user?.id ? 'caller' : 'callee');

        if (active.status === 'RINGING') {
          if (role === 'caller') {
            useCallsStore.getState().setOutgoing({
              call: active,
              media: data.media,
              mediaType: active.mediaType,
            });
          } else {
            useCallsStore.getState().setIncoming({ call: active });
          }
          return;
        }

        if (active.status === 'ACTIVE' && data.media?.token) {
          if (isGroupCall(active)) {
            useGroupRoomsStore.getState().upsertFromCall(active);
          }
          useCallsStore.getState().setActive({
            call: active,
            media: data.media,
            role,
          });
        }
      } catch (e) {
        console.warn('[calls] restore active failed', e);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [canConnectSocket, user?.id]);

  // Socket signaling
  useEffect(() => {
    if (!canConnectSocket || !token) return undefined;

    const socket = connectSocket(token);
    if (!socket) return undefined;

    const onIncoming = (envelope) => {
      console.log('[CALL EVENT]', 'call.incoming', envelope);
      if (envelope?.kind === 'GROUP') return;
      const next = envelopeToCall(envelope);
      if (!next) {
        console.warn('[CALL EVENT] call.incoming ignored: bad payload');
        return;
      }
      const state = useCallsStore.getState();
      if (state.call?.id === next.id) {
        console.log('[CALL EVENT] call.incoming deduped same callId');
        return;
      }
      if (state.phase !== 'idle' && state.call?.id !== next.id) {
        console.warn('[CALL EVENT] call.incoming blocked busy phase=', state.phase);
        toast.error(t('messenger.calls.busyLocal'));
        return;
      }
      useCallsStore.getState().setIncoming({ call: next });
      console.log('[CALL EVENT] setIncoming phase=incoming callId=', next.id);
    };

    const onAccepted = (envelope) => {
      console.log('[CALL EVENT]', 'call.accepted', envelope);
      const next = envelopeToCall(envelope);
      if (!next) return;
      const state = useCallsStore.getState();
      if (
        state.call &&
        String(state.call.id ?? '') !== String(next.id ?? '')
      )
        return;

      if (state.role === 'caller') {
        const apply = (mediaConn) => {
          useCallsStore.getState().setActive({
            call: { ...state.call, ...next, status: 'ACTIVE' },
            media: mediaConn || state.media,
            role: 'caller',
          });
        };
        if (state.media?.token) {
          apply(state.media);
        } else {
          void callsApi.getActive().then((data) => {
            if (data?.call?.id === next.id) apply(data.media);
            else apply(null);
          });
        }
      } else {
        useCallsStore.getState().applyRemoteCallUpdate(next);
      }
    };

    const onTerminal = (envelope) => {
      console.log('[CALL EVENT]', envelope?.event, envelope);
      const callId = envelope?.callId;
      if (!callId) return;
      const state = useCallsStore.getState();
      if (
        state.call &&
        String(state.call.id ?? '') !== String(callId ?? '')
      )
        return;

      stopRinging();
      // Local hangup already played end tone via handleEnd (endingRef set).
      if (envelope.event === 'call.ended' && !endingRef.current) {
        void playEnded();
      }

      if (envelope.event === 'call.rejected') {
        toast(t('messenger.calls.rejected'));
      } else if (envelope.event === 'call.cancelled') {
        toast(t('messenger.calls.cancelled'));
      } else if (envelope.event === 'call.missed') {
        toast(t('messenger.calls.missed'));
      } else if (envelope.event === 'call.busy') {
        toast.error(t('messenger.calls.busy'));
      } else if (envelope.event === 'call.ended') {
        toast(t('messenger.calls.ended'));
      }
      void clearCall();
    };

    const onGroupRoomEvent = (envelope) => {
      const event = envelope?.event;
      if (!envelope?.callId) return;
      if (event === 'call.room_ended') {
        useGroupRoomsStore.getState().removeByCallId(envelope.callId);
        const state = useCallsStore.getState();
        if (state.call?.id === envelope.callId) {
          if (!endingRef.current) void playEnded();
          toast(t('messenger.calls.groupRoomEnded'));
          void clearCall();
        }
        return;
      }
      useGroupRoomsStore.getState().upsertFromEnvelope(envelope);
      const state = useCallsStore.getState();
      if (state.call?.id === envelope.callId) {
        useCallsStore.getState().applyRemoteCallUpdate(envelopeToCall(envelope));
      }
      if (event === 'call.room_started' && envelope.caller?.id !== user?.id) {
        const isVideo = envelope.mediaType === 'VIDEO';
        toast(t(isVideo ? 'messenger.calls.groupVideoStarted' : 'messenger.calls.groupAudioStarted'));
      }
    };

    const handlers = {
      'call.incoming': onIncoming,
      'call.accepted': onAccepted,
      'call.rejected': onTerminal,
      'call.cancelled': onTerminal,
      'call.ended': onTerminal,
      'call.busy': onTerminal,
      'call.missed': onTerminal,
      'call.room_started': onGroupRoomEvent,
      'call.participant_joined': onGroupRoomEvent,
      'call.participant_left': onGroupRoomEvent,
      'call.room_ended': onGroupRoomEvent,
    };

    for (const event of CALL_SOCKET_EVENTS) {
      socket.on(event, handlers[event]);
    }

    return () => {
      for (const event of CALL_SOCKET_EVENTS) {
        socket.off(event, handlers[event]);
      }
    };
  }, [canConnectSocket, token, clearCall, t, stopRinging, playEnded]);

  // Tab close: end ringing quickly. Do NOT end ACTIVE calls on pagehide —
  // mobile camera permission / tab switches fire pagehide and were causing
  // callsApi.end → deleteCallRoom → DisconnectReason.ROOM_DELETED (5) loops.
  useEffect(() => {
    const endRingingOnly = () => {
      const state = useCallsStore.getState();
      const id = state.call?.id;
      if (!id) return;
      if (state.phase === 'outgoing') {
        void callsApi.cancel(id);
      } else if (state.phase === 'incoming') {
        void callsApi.reject(id);
      }
    };

    const onBeforeUnload = () => {
      const state = useCallsStore.getState();
      const id = state.call?.id;
      if (!id) return;
      if (state.phase === 'outgoing') {
        void callsApi.cancel(id);
      } else if (state.phase === 'incoming') {
        void callsApi.reject(id);
      } else if (state.phase === 'active' || state.phase === 'connecting') {
        if (isGroupCall(state.call)) void callsApi.leave(id);
        else void callsApi.end(id);
      }
    };

    window.addEventListener('pagehide', endRingingOnly);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('pagehide', endRingingOnly);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  useEffect(() => {
    if (!error) return undefined;
    // Media/connect errors must NOT auto-hangup or remount ActiveCallOverlay.
    // Remount would disconnect LiveKit and reconnect in a loop.
    toast.error(error);
    useCallsStore.getState().setConnectionStatus('failed');
    useCallsStore.setState({ error: null });
    return undefined;
  }, [error]);

  const handleAccept = async () => {
    const callId = call?.id || useCallsStore.getState().call?.id;
    console.log('[CALL UI] accept click', { callId, phase });
    if (!callId) {
      toast.error(t('messenger.calls.acceptFailed'));
      return;
    }
    stopRinging();
    try {
      const data = await callsApi.accept(callId);
      console.log('[CALL UI] accept ok', data?.call?.id);
      useCallsStore.getState().setActive({
        call: data.call,
        media: data.media,
        role: 'callee',
      });
    } catch (e) {
      console.error('[CALL UI] accept failed', e);
      toast.error(getApiErrorMessage(e) || t('messenger.calls.acceptFailed'));
      await clearCall();
    }
  };

  const handleReject = () => {
    const callId = call?.id || useCallsStore.getState().call?.id;
    console.log('[CALL UI] reject click', { callId, phase });
    if (!callId) return;
    stopRinging();
    void hangupRemote(callId, 'reject');
  };
  const handleCancel = () => {
    const callId = call?.id || useCallsStore.getState().call?.id;
    console.log('[CALL UI] cancel click', { callId, phase });
    if (!callId) return;
    stopRinging();
    void hangupRemote(callId, 'cancel');
  };
  const handleEnd = () => {
    const current = useCallsStore.getState().call;
    const callId = current?.id;
    console.log('[CALL UI] end click', { callId, phase });
    if (!callId) return;
    stopRinging();
    void playEnded();
    void hangupRemote(callId, isGroupCall(current) ? 'leave' : 'end');
  };

  const unlockHint = needsUnlock ? (
    <button
      type="button"
      className="callSoundUnlock"
      onClick={() => {
        dismissUnlockHint();
        if (phase === 'incoming') void playIncoming();
        else if (phase === 'outgoing') void playOutgoing();
      }}
    >
      {t('messenger.calls.enableSound')}
    </button>
  ) : null;

  if (phase === 'incoming' && call) {
    return (
      <>
        {unlockHint}
        <IncomingCallModal
          call={call}
          onAccept={() => void handleAccept()}
          onReject={handleReject}
        />
      </>
    );
  }

  if (phase === 'outgoing' && call) {
    return (
      <>
        {unlockHint}
        <OutgoingCallScreen
          call={call}
          mediaType={mediaType}
          connectionStatus={connectionStatus}
          onCancel={handleCancel}
        />
      </>
    );
  }

  if (
    (phase === 'connecting' || phase === 'active' || phase === 'error') &&
    call &&
    media?.token &&
    isGroupCall(call)
  ) {
    return (
      <>
        {unlockHint}
        <LazyGroupCallOverlay
          call={call}
          media={media}
          mediaType={mediaType}
          localUserId={user?.id}
          micEnabled={micEnabled}
          cameraEnabled={cameraEnabled}
          compact={uiMode === 'mini'}
          onMicChange={(v) => useCallsStore.getState().setMicEnabled(v)}
          onCameraChange={(v) => useCallsStore.getState().setCameraEnabled(v)}
          onConnectionStatus={(s) =>
            useCallsStore.getState().setConnectionStatus(s)
          }
          onLeave={handleEnd}
          onCancel={handleCancel}
          onMinimize={() => useCallsStore.getState().setUiMode('mini')}
          onExpand={() => useCallsStore.getState().setUiMode('full')}
          onFatalError={(msg) => useCallsStore.getState().setError(msg)}
        />
      </>
    );
  }

  if (
    (phase === 'connecting' || phase === 'active' || phase === 'error') &&
    call &&
    media?.token
  ) {
    console.log('CALL OVERLAY RENDER STATE', {
      phase,
      hasCall: Boolean(call),
      callId: call?.id,
      hasToken: Boolean(media?.token),
      hasUrl: Boolean(media?.url),
      roomName: media?.roomName,
      tokenTail: media?.token ? String(media.token).slice(-8) : null,
    });
    return (
      <>
        {unlockHint}
        <LazyActiveCallOverlay
          call={call}
          media={media}
          mediaType={mediaType}
          localUserId={user?.id}
          micEnabled={micEnabled}
          cameraEnabled={cameraEnabled}
          onMicChange={(v) => useCallsStore.getState().setMicEnabled(v)}
          onCameraChange={(v) => useCallsStore.getState().setCameraEnabled(v)}
          onConnectionStatus={(s) =>
            useCallsStore.getState().setConnectionStatus(s)
          }
          onEnd={handleEnd}
          onCancel={handleCancel}
          onFatalError={(msg) => useCallsStore.getState().setError(msg)}
        />
      </>
    );
  }

  if (phase === 'connecting' && call) {
    return (
      <>
        {unlockHint}
        <OutgoingCallScreen
          call={call}
          mediaType={mediaType}
          connectionStatus="connecting"
          onCancel={handleCancel}
        />
      </>
    );
  }

  return unlockHint;
}

/** Start a call from chat UI. */
export async function startConversationCall(conversationId, mediaType, options = {}) {
  const state = useCallsStore.getState();
  if (state.phase !== 'idle') {
    throw new Error('CALL_BUSY_LOCAL');
  }

  const data = await callsApi.start(conversationId, { mediaType });
  if (options.group || data.call?.kind === 'GROUP') {
    useGroupRoomsStore.getState().upsertFromCall(data.call);
    useCallsStore.getState().setActive({
      call: data.call,
      media: data.media,
      role: 'participant',
    });
    useCallsStore.getState().setUiMode('full');
    return data;
  }

  useCallsStore.getState().setOutgoing({
    call: data.call,
    media: data.media,
    mediaType: data.call?.mediaType || mediaType,
  });
  return data;
}

export async function joinConversationGroupRoom(callId) {
  const state = useCallsStore.getState();
  if (state.phase !== 'idle' && state.call?.id !== callId) {
    throw new Error('CALL_BUSY_LOCAL');
  }
  const data = await callsApi.join(callId);
  useGroupRoomsStore.getState().upsertFromCall(data.call);
  useCallsStore.getState().setActive({
    call: data.call,
    media: data.media,
    role: 'participant',
  });
  useCallsStore.getState().setUiMode('full');
  return data;
}
