import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Header from './Header';
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
vi.mock('../Messages/MessagesNavBadge.jsx', () => ({ default: () => null }));
afterEach(cleanup);
it('shows the active music destination on the music page', () => {
  render(<MemoryRouter initialEntries={['/music']}><Header alwaysVisible includeMusic /></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'menu.music' }).getAttribute('aria-current')).toBe('page');
  expect(screen.getAllByRole('link')).toHaveLength(6);
});
it('leaves existing navigation unchanged on other pages', () => {
  render(<MemoryRouter><Header /></MemoryRouter>);
  expect(screen.queryByRole('link', { name: 'menu.music' })).toBeNull();
  expect(screen.getAllByRole('link')).toHaveLength(5);
});
