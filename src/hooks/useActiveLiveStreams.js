import { useCallback, useEffect, useRef, useState } from "react";
import { liveStreamsApi } from "../services/liveStreamsApi";
import { getSessionAccessToken } from "../services/api";
import { connectSocket } from "../services/socket";
import { dedupeAsync } from "../utils/dedupeAsync";
import { useAuthStore } from "../zustand/useAuthStore";

/** HTTP fallback when the shared socket is disconnected (tab visible). */
export const LIVE_ACTIVE_FALLBACK_POLL_MS = 5_000;
/** Safety net when socket is connected and live:started / live:ended are flowing. */
export const LIVE_ACTIVE_STEADY_POLL_MS = 60_000;

const getId = (value) => value?.id || value?._id || value?.userId || null;

export function normalizeActiveLiveStream(raw) {
  const envelope = raw?.data && !Array.isArray(raw.data) ? raw.data : raw || {};
  const value = envelope.stream || envelope.liveStream || envelope;
  const host = value.host || value.hostUser || value.author || value.user || value.owner || {};

  return {
    ...value,
    id: value.id || value._id || value.liveStreamId || value.streamId || null,
    host,
    hostId:
      value.hostId ||
      value.hostUserId ||
      value.ownerId ||
      value.authorId ||
      value.userId ||
      getId(host),
  };
}

export function normalizeActiveLiveList(result) {
  return (Array.isArray(result) ? result : [])
    .map(normalizeActiveLiveStream)
    .filter((stream) => stream.id && String(stream.status || "LIVE").toUpperCase() === "LIVE");
}

export function getLiveStreamUsername(stream) {
  const host = stream?.host || {};
  return (
    host.username ||
    host.nick ||
    host.nickname ||
    stream?.hostUsername ||
    stream?.username ||
    ""
  );
}

export function findActiveLiveStreamForUser(streams, user) {
  if (!user) return null;

  const userId = String(getId(user) || "");
  const username = String(user.username || user.nick || user.nickname || "").toLowerCase();

  return (
    streams.find((stream) => {
      if (userId && String(stream?.hostId || "") === userId) return true;
      return username && getLiveStreamUsername(stream).toLowerCase() === username;
    }) || null
  );
}

export function resolveLiveActivePollIntervalMs(socketConnected) {
  return socketConnected ? LIVE_ACTIVE_STEADY_POLL_MS : LIVE_ACTIVE_FALLBACK_POLL_MS;
}

export function useActiveLiveStreams({ enabled = true } = {}) {
  const [activeStreams, setActiveStreams] = useState([]);
  const storeToken = useAuthStore((state) => state.token);
  const userId = useAuthStore((state) => state.user?.id);
  const accessToken = storeToken || getSessionAccessToken();
  const loadGenerationRef = useRef(0);
  const pollIntervalRef = useRef(null);

  const reload = useCallback(async () => {
    if (!enabled) return [];

    const ownerUserId = useAuthStore.getState().user?.id;
    if (!ownerUserId) return [];

    const generation = ++loadGenerationRef.current;
    try {
      const result = await dedupeAsync(`live-streams:active:${ownerUserId}`, () =>
        liveStreamsApi.listActive(),
      );
      if (generation !== loadGenerationRef.current) return [];
      if (useAuthStore.getState().user?.id !== ownerUserId) return [];

      const normalized = normalizeActiveLiveList(result);
      setActiveStreams(normalized);
      return normalized;
    } catch {
      return [];
    }
  }, [enabled]);

  useEffect(() => {
    loadGenerationRef.current += 1;
    if (!enabled) {
      setActiveStreams([]);
      return undefined;
    }
    if (!accessToken || !userId) {
      setActiveStreams([]);
      return undefined;
    }

    const clearPollInterval = () => {
      if (pollIntervalRef.current != null) {
        window.clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };

    const schedulePoll = (intervalMs) => {
      clearPollInterval();
      if (document.visibilityState !== "visible") return;
      pollIntervalRef.current = window.setInterval(() => {
        if (document.visibilityState === "visible") {
          void reload();
        }
      }, intervalMs);
    };

    const syncPollForSocket = (socket) => {
      schedulePoll(resolveLiveActivePollIntervalMs(Boolean(socket?.connected)));
    };

    const handleStarted = (payload) => {
      const stream = normalizeActiveLiveStream(payload);
      if (!stream.id || String(stream.status || "LIVE").toUpperCase() !== "LIVE") return;

      setActiveStreams((current) => [
        ...current.filter(
          (item) =>
            String(item.id) !== String(stream.id) &&
            (!stream.hostId || String(item.hostId) !== String(stream.hostId)),
        ),
        stream,
      ]);
    };

    const handleEnded = (payload) => {
      const stream = normalizeActiveLiveStream(payload);
      if (!stream.id && !stream.hostId) return;
      setActiveStreams((current) =>
        current.filter(
          (item) =>
            (!stream.id || String(item.id) !== String(stream.id)) &&
            (!stream.hostId || String(item.hostId) !== String(stream.hostId)),
        ),
      );
    };

    const socket = connectSocket(accessToken);
    if (!socket) return undefined;

    const onConnect = () => {
      void reload();
      schedulePoll(LIVE_ACTIVE_STEADY_POLL_MS);
    };

    const onDisconnect = () => {
      schedulePoll(LIVE_ACTIVE_FALLBACK_POLL_MS);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void reload();
        syncPollForSocket(socket);
      } else {
        clearPollInterval();
      }
    };

    const onFocus = () => {
      if (document.visibilityState === "visible") void reload();
    };

    const onOnline = () => {
      if (document.visibilityState !== "visible") return;
      void reload();
      syncPollForSocket(socket);
    };

    socket.on("live:started", handleStarted);
    socket.on("live:ended", handleEnded);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);

    if (document.visibilityState === "visible") {
      void reload();
    }
    syncPollForSocket(socket);

    return () => {
      loadGenerationRef.current += 1;
      clearPollInterval();
      socket.off("live:started", handleStarted);
      socket.off("live:ended", handleEnded);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, [enabled, accessToken, userId, reload]);

  return { activeStreams, reload };
}