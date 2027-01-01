import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { fetchPendingReceivedGifts } from '../services/giftsPagination';
import { dedupeAsync } from '../utils/dedupeAsync';
import { scheduleIdleWork } from '../utils/scheduleIdleWork';
import { canUseRealtime } from '../utils/ageConfirmation';
import { useAuthStore } from '../zustand/useAuthStore';
import { useGiftInboxStore } from '../zustand/useGiftInboxStore';
import GiftBoxOverlay from '../components/Gifts/GiftBoxOverlay';

function hydratePendingGifts(userId, hydratePending) {
  return dedupeAsync(`gifts:pending:${userId}`, async () => {
    try {
      const items = await fetchPendingReceivedGifts();
      if (useAuthStore.getState().user?.id !== userId) return;
      hydratePending(items ?? []);
    } catch {
      /* ignore */
    }
  });
}

export function GiftInboxProvider() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isAuthed = useAuthStore((s) => s.isAuthed);
  const isAuthLoading = useAuthStore((s) => s.isAuthLoading);
  // Nothing is asked in the background until the 18+ confirmation is stored.
  const userId = useAuthStore((s) => (canUseRealtime(s.user) ? s.user.id : undefined));
  const hydratePending = useGiftInboxStore((s) => s.hydratePending);
  const pruneOpened = useGiftInboxStore((s) => s.pruneOpened);
  const clear = useGiftInboxStore((s) => s.clear);
  const thankMode = searchParams.get('thank') === '1';
  const showOverlay = location.pathname.startsWith('/my-gifts') && !thankMode;
  const cancelIdleRef = useRef(null);
  const sessionCancelledRef = useRef(false);

  useLayoutEffect(() => {
    if (showOverlay) pruneOpened();
  }, [showOverlay, pruneOpened]);

  useEffect(() => {
    sessionCancelledRef.current = false;
    return () => {
      sessionCancelledRef.current = true;
      cancelIdleRef.current?.();
      cancelIdleRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (isAuthLoading) return undefined;
    if (!isAuthed || !userId) {
      clear();
      cancelIdleRef.current?.();
      cancelIdleRef.current = null;
      return undefined;
    }

    const runHydrate = () => {
      if (sessionCancelledRef.current) return;
      void hydratePendingGifts(userId, hydratePending);
    };

    const onMyGiftsRoute = location.pathname.startsWith('/my-gifts');
    if (onMyGiftsRoute) {
      cancelIdleRef.current?.();
      cancelIdleRef.current = null;
      runHydrate();
      return undefined;
    }

    cancelIdleRef.current?.();
    cancelIdleRef.current = scheduleIdleWork(runHydrate, { timeout: 3000 });

    return () => {
      cancelIdleRef.current?.();
      cancelIdleRef.current = null;
    };
  }, [isAuthLoading, isAuthed, userId, location.pathname, hydratePending, clear]);

  if (!showOverlay) return null;
  return <GiftBoxOverlay />;
}