import { useCallback, useEffect, useRef, useState } from "react";
import { authApi } from "../services/auth";
import { useAuthStore } from "../zustand/useAuthStore";

/**
 * The VIP switch of my own profile, read again from the server when the page opens (it can be changed on another device).
 * `vipEnabled` is null until it is known: a failed request is never "VIP off". A known value survives a failed refresh.
 */
export function useOwnVipEnabled() {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const vipEnabled = useAuthStore((s) =>
    typeof s.user?.vipEnabled === "boolean" ? s.user.vipEnabled : null,
  );
  const [failure, setFailure] = useState(null);
  const lastRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++lastRequest.current;
    const isCurrent = () =>
      request === lastRequest.current && useAuthStore.getState().user?.id === userId;
    try {
      const me = await authApi.me({ force: true });
      if (!isCurrent()) return;
      if (me?.id !== userId || typeof me.vipEnabled !== "boolean") {
        setFailure({ error: null });
        return;
      }
      setFailure(null);
      useAuthStore.getState().setUserPatch({ vipEnabled: me.vipEnabled });
    } catch (error) {
      if (isCurrent()) setFailure({ error });
    }
  }, [userId]);

  useEffect(() => {
    if (userId) void load();
    return () => {
      lastRequest.current += 1;
    };
  }, [userId, load]);

  const retry = useCallback(() => {
    setFailure(null);
    void load();
  }, [load]);

  return { vipEnabled, failure: vipEnabled === null ? failure : null, retry };
}
