import { describe, expect, it } from 'vitest';
import { mapNotification, unwrapRealtimeNotificationEnvelope } from './notificationMapper';

describe('mapNotification', () => {
  it.each(['SYSTEM', 'FEEDBACK_REPLY'])(
    '%s never has an author, even when a server sends one',
    (type) => {
      const staff = { id: 'admin', firstName: 'Admin', username: 'root' };
      const item = mapNotification({ id: '1', type, actorId: 'admin', actor: staff });
      expect(item.actor).toBeNull();
      expect(JSON.stringify(item)).not.toMatch(/admin|root/i);
    }
  );

  it('keeps a hidden author hidden and adds no text of its own', () => {
    const item = mapNotification({
      id: '1',
      type: 'LIKE',
      actorId: 'u',
      actor: null,
      body: null,
      title: null,
    });
    expect(item).toMatchObject({ actor: null, body: null, title: null, messageParams: {} });
  });

  it('takes the parameters of the server first', () => {
    const item = mapNotification({
      id: '1',
      type: 'LIKE',
      actor: { id: 'u', firstName: 'Old' },
      messageKey: 'postLike',
      messageParams: { name: 'New' },
    });
    expect(item).toMatchObject({ messageKey: 'postLike', messageParams: { name: 'New' } });
  });
});

describe('unwrapRealtimeNotificationEnvelope', () => {
  it('"read again" and "read all" carry no notification', () => {
    expect(
      unwrapRealtimeNotificationEnvelope({
        event: 'notification.updated',
        userId: 'me',
        refresh: true,
        unreadCountApprox: 0,
      })
    ).toMatchObject({ notification: null, refresh: true, unreadCountApprox: 0, userId: 'me' });
  });

  it('finds the id of a read notification with and without the row', () => {
    expect(unwrapRealtimeNotificationEnvelope({ notificationId: 'a' }).notificationId).toBe('a');
    expect(unwrapRealtimeNotificationEnvelope({ notification: { id: 'b' } }).notificationId).toBe(
      'b'
    );
  });
});
