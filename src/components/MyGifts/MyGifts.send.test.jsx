import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/giftsApi', () => ({
  giftsApi: {
    send: vi.fn(),
    getCatalog: vi.fn(),
    getReceived: vi.fn(),
    getRecipient: vi.fn(),
  },
}));
vi.mock('../../services/subscriptionsApi', () => ({ subscriptionsApi: { getFollowing: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock('react-i18next', async (importOriginal) => {
  const t = (key, opts) => (opts?.time ? `${key} ${opts.time}` : key);
  const i18n = { language: 'en', exists: () => true };
  return { ...(await importOriginal()), useTranslation: () => ({ t, i18n }) };
});

import { toast } from 'sonner';
import { giftsApi } from '../../services/giftsApi';
import { subscriptionsApi } from '../../services/subscriptionsApi';
import { useAuthStore } from '../../zustand/useAuthStore';
import { useGiftSendStore } from '../../zustand/useGiftSendStore';
import MyGifts from './MyGifts';

const friends = [
  { id: 'x', firstName: 'Xenia', username: 'x' },
  { id: 'y', firstName: 'Yan', username: 'y' },
];
const httpError = (status, code, details) =>
  Object.assign(new Error('http'), { response: { status, data: { code, details }, headers: {} } });

/** Chooses the gift `smile` for both friends and returns the send button. */
async function choose() {
  render(<MyGifts goBack={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /gifts\.catalog\.smile/ }));
  fireEvent.click(screen.getByText('gifts.pickRecipients'));
  fireEvent.click(await screen.findByText('Xenia'));
  fireEvent.click(screen.getByText('Yan'));
  return within(screen.getByRole('dialog')).getByText('gifts.send');
}

beforeEach(() => {
  vi.clearAllMocks();
  useGiftSendStore.getState().reset();
  useAuthStore.setState({ user: { id: 'me' }, token: 't', isAuthed: true });
  giftsApi.send.mockReset().mockResolvedValue({ id: 'g' });
  giftsApi.getCatalog.mockRejectedValue(new Error('offline'));
  subscriptionsApi.getFollowing.mockResolvedValue({ data: { items: friends } });
});

describe('MyGifts sending', () => {
  it('a double click sends each gift once', async () => {
    const button = await choose();
    await act(async () => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(giftsApi.send).toHaveBeenCalledTimes(2);
  });

  it('partial success: every status is shown and only the unsent gift is repeated', async () => {
    giftsApi.send.mockImplementation(async ({ receiverId }) => {
      if (receiverId === 'y') throw httpError(503, 'GIFTS_TEMPORARILY_UNAVAILABLE');
      return { id: 'g' };
    });
    fireEvent.click(await choose());
    const dialog = await screen.findByRole('dialog', { name: 'gifts.sendPartialError' });
    expect(within(dialog).getAllByRole('listitem').map((el) => el.dataset.status)).toEqual(['sent', 'failed']);
    expect(within(dialog).getByText('errors.GIFTS_TEMPORARILY_UNAVAILABLE')).toBeTruthy();

    const key = giftsApi.send.mock.calls[1][0].clientId;
    giftsApi.send.mockReset().mockResolvedValue({ id: 'g2' });
    fireEvent.click(within(dialog).getByText('common.retry'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(giftsApi.send.mock.calls).toEqual([[{ giftId: 'smile', receiverId: 'y', clientId: key }]]);
    expect(screen.queryByRole('dialog', { name: 'gifts.sendPartialError' })).toBeNull();
  });

  it('closing a partial result clears the choice, so sent gifts cannot be sent again', async () => {
    giftsApi.send.mockResolvedValueOnce({ id: 'g' }).mockRejectedValueOnce(httpError(403, 'USER_BLOCKED'));
    fireEvent.click(await choose());
    const dialog = await screen.findByRole('dialog', { name: 'gifts.sendPartialError' });
    expect(within(dialog).queryByText('common.retry')).toBeNull();
    fireEvent.click(within(dialog).getByText('common.close'));
    expect(useGiftSendStore.getState().jobs).toEqual([]);
    expect(screen.queryByLabelText('gifts.selected')).toBeNull();
  });

  it('429: the waiting time is shown and the repeat is disabled', async () => {
    giftsApi.send.mockRejectedValue(httpError(429, 'RATE_LIMITED', { retryAfterSeconds: 120 }));
    fireEvent.click(await choose());
    const dialog = await screen.findByRole('dialog', { name: 'gifts.notSent' });
    expect(within(dialog).getByText(/gifts\.retryIn 2 min/)).toBeTruthy();
    expect(within(dialog).getByText('common.retry').disabled).toBe(true);
    expect(giftsApi.send).toHaveBeenCalledTimes(1);
  });

  it('a refused paid gift keeps its own notice', async () => {
    giftsApi.send.mockRejectedValue(httpError(400, 'GIFTS_PAYMENT_NOT_AVAILABLE'));
    fireEvent.click(await choose());
    expect(await screen.findByText('gifts.paymentUnavailableTitle')).toBeTruthy();
    expect(screen.queryByText('common.retry')).toBeNull();
  });
});
