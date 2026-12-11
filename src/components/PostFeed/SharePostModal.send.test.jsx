import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import SharePostModal from './SharePostModal';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
vi.mock('../../services/subscriptionsApi', () => ({ subscriptionsApi: { getFollowing: async () => [{ id: 'a', username: 'Alice' }, { id: 'b', username: 'Bob' }] } }));
vi.mock('../EmojiPicker/EmojiPickerButton', () => ({ default: () => null }));
afterEach(cleanup);

it('keeps the modal pending until the chat send is acknowledged', async () => {
  let acknowledge;
  const send = vi.fn(() => new Promise(resolve => { acknowledge = resolve; }));
  const close = vi.fn();
  render(<SharePostModal isOpen post={{ id: 'post-id' }} onClose={close} onSendToUsers={send} />);
  fireEvent.click(await screen.findByRole('button', { name: /Alice/ }));
  fireEvent.click(screen.getByRole('button', { name: 'posts.share.send' }));
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ postId: 'post-id', recipientUserIds: ['a'] }));
  expect(close).not.toHaveBeenCalled();
  acknowledge({ messages: [{ id: 'sent' }] });
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
});

it('retries only recipients who have not yet received the post', async () => {
  const error = Object.assign(new Error('Send failed'), { sentRecipientUserIds: ['a'] });
  const send = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce({});
  const close = vi.fn();
  render(<SharePostModal isOpen post={{ id: 'post-id' }} onClose={close} onSendToUsers={send} />);
  fireEvent.click(await screen.findByRole('button', { name: /Alice/ }));
  fireEvent.click(screen.getByRole('button', { name: /Bob/ }));
  fireEvent.click(screen.getByRole('button', { name: 'posts.share.send' }));
  await screen.findByText('Send failed');
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'posts.share.send' }));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  expect(send.mock.calls[1][0].recipientUserIds).toEqual(['b']);
});
