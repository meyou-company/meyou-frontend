import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { toast } from 'sonner';

import { i18n } from '../i18n';

import { isPublicPath } from '../constants/publicRoutes';
import {
  mapNotification,
  unwrapRealtimeNotificationEnvelope,
} from '../services/notificationMapper';
import { notificationText, notificationTitle } from '../utils/notificationText';
import { canUseRealtime } from '../utils/ageConfirmation';
import { connectSocket } from '../services/socket';
import { getSessionAccessToken } from '../services/api';
import { useAuthStore } from '../zustand/useAuthStore';
import { useGiftInboxStore } from '../zustand/useGiftInboxStore';
import { useNotificationsStore } from '../zustand/useNotificationsStore';
import { useFeedbackStore } from '../zustand/useFeedbackStore';

export function NotificationsSocketProvider() {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const storeToken = useAuthStore((s) => s.token);
  const token = storeToken ?? getSessionAccessToken();
  const isAuthed = useAuthStore((s) => s.isAuthed);
  const isAuthLoading = useAuthStore((s) => s.isAuthLoading);

  /** Events may have been missed: the connection was lost, or nobody was listening (public page). */
  const missedRef = useRef(false);

  const canConnectSocket =
    !isAuthLoading &&
    isAuthed &&
    canUseRealtime(user) &&
    Boolean(token) &&
    !isPublicPath(location.pathname);

  useEffect(() => {
    if (!canConnectSocket || !token) return;

    const socket = connectSocket(token);
    if (!socket) {
      console.warn('[notifications-socket] connect skipped: missing access token');
      return;
    }

    const store = () => useNotificationsStore.getState();

    /** `null` for an event of another account: its socket may still deliver one while the account changes. */
    const read = (envelope) => {
      const event = unwrapRealtimeNotificationEnvelope(envelope);
      const me = useAuthStore.getState().user?.id;
      return event.userId && me && String(event.userId) !== String(me) ? null : event;
    };

    const applyCount = ({ unreadCountApprox }) => {
      if (typeof unreadCountApprox === 'number') store().setUnreadCount(unreadCountApprox);
      else void store().fetchUnreadCount(true);
    };

    const onCreated = (envelope) => {
      const event = read(envelope);
      const notification = event?.notification;
      if (!notification?.id || notification.type === 'MESSAGE') return;

      const item = mapNotification(notification);
      const isNew = store().receive(item);
      applyCount(event);

      if (notification.type === 'GIFT_RECEIVED') {
        const meta = notification.metadata || {};
        const giftSendId = meta.giftSendId || meta.gift_send_id;
        if (giftSendId) {
          const actor = notification.actor || {};
          useGiftInboxStore.getState().enqueue({
            id: giftSendId,
            giftId: meta.giftId,
            nameKey: meta.nameKey,
            image: meta.image,
            status: 'PENDING',
            sender: {
              id: actor.id,
              firstName: actor.firstName,
              lastName: actor.lastName,
              username: actor.username,
              avatarUrl: actor.avatarUrl,
            },
            gift: {
              id: meta.giftId,
              nameKey: meta.nameKey,
              image: meta.image,
            },
          });
        }
        return;
      }

      // Delivered twice, or already read with the list.
      if (!isNew) return;

      if (notification.type === 'FEEDBACK_REPLY') {
        void useFeedbackStore.getState().fetchUnreadCount();
        const feedbackId = notification.metadata?.feedbackId;
        toast(notificationText(item, i18n.t, i18n.language), {
          description: i18n.t('notifications.messages.feedbackReplyBody'),
          action: {
            label: i18n.t('feedback.fabLabel'),
            onClick: () => {
              useFeedbackStore.getState().open(feedbackId ? { feedbackId } : { view: 'list' });
            },
          },
        });
        return;
      }

      const title = notificationTitle(item, i18n.t);
      const text = notificationText(item, i18n.t, i18n.language);
      if (title) toast(title, { description: text });
      else toast(text);
    };

    const onUpdated = (envelope) => {
      const event = read(envelope);
      if (!event) return;
      if (event.notification?.id) store().receive(mapNotification(event.notification));
      else if (event.refresh) void store().syncList();
      applyCount(event);
    };

    const onRead = (envelope) => {
      const event = read(envelope);
      if (!event) return;
      if (event.notificationId) {
        store().receiveRead(event.notificationId, {
          readAt: event.notification?.readAt ?? event.at,
          eventAt: event.notification?.eventAt,
        });
      }
      applyCount(event);
    };

    const onReadAll = (envelope) => {
      const event = read(envelope);
      if (!event) return;
      store().receiveReadAll(event.at);
      applyCount(event);
    };

    const catchUp = () => {
      const missed = missedRef.current;
      missedRef.current = false;
      void store().fetchUnreadCount(missed);
      if (missed) void store().syncList();
    };
    const onDisconnect = () => {
      missedRef.current = true;
    };

    socket.on('connect', catchUp);
    socket.on('disconnect', onDisconnect);
    socket.on('notification.created', onCreated);
    socket.on('notification.updated', onUpdated);
    socket.on('notification.read', onRead);
    socket.on('notification.read_all', onReadAll);

    if (socket.connected) catchUp();

    return () => {
      missedRef.current = true;
      socket.off('connect', catchUp);
      socket.off('disconnect', onDisconnect);
      socket.off('notification.created', onCreated);
      socket.off('notification.updated', onUpdated);
      socket.off('notification.read', onRead);
      socket.off('notification.read_all', onReadAll);
    };
  }, [canConnectSocket, token]);

  return null;
}
