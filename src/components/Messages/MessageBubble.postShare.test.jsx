import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import MessageBubble from './MessageBubble';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
afterEach(cleanup);
function LocationProbe() { const location = useLocation(); return <output data-testid="path">{location.pathname}</output>; }
it('renders a received shared post as a clickable link without opening the message menu', () => {
  const menu = vi.fn();
  render(<MemoryRouter initialEntries={['/messages/chat']}><LocationProbe /><MessageBubble
    message={{ id: 'received', type: 'TEXT', text: 'Look at this\nhttps://lunmeyo.com/post/original', createdAt: '2026-12-11T12:00:00Z' }}
    isMine={false} currentUserId="receiver" onOpenMenu={menu}
  /></MemoryRouter>);
  expect(screen.getByText('Look at this')).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'posts.share.defaultText' }));
  expect(screen.getByTestId('path').textContent).toBe('/post/original');
  expect(menu).not.toHaveBeenCalled();
});
