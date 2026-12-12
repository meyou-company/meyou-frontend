import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import MusicTrackRow from './MusicTrackRow';
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
afterEach(cleanup);
const track = { id: 'track', title: 'Test title', artist: 'Artist', durationSec: 238 };

it('toggles playback rather than restarting the active desktop track', () => {
  const play = vi.fn(); const toggle = vi.fn();
  const { container } = render(<MusicTrackRow track={track} isActive isPlaying onPlay={play} onTogglePlay={toggle} />);
  fireEvent.click(container.querySelector('.musicTrack__play'));
  expect(toggle).toHaveBeenCalledOnce();
  expect(play).not.toHaveBeenCalled();
});
it('keeps like, library and track-menu actions independent', () => {
  const like = vi.fn(); const library = vi.fn(); const menu = vi.fn();
  render(<MusicTrackRow track={track} onToggleLike={like} onToggleLibrary={library} onOpenMenu={menu} />);
  fireEvent.click(screen.getByRole('button', { name: 'musicUi.like' }));
  fireEvent.click(screen.getByRole('button', { name: 'musicUi.addToLibrary' }));
  fireEvent.click(screen.getByRole('button', { name: 'musicUi.menu.open' }));
  expect(like).toHaveBeenCalledWith(track);
  expect(library).toHaveBeenCalledWith(track);
  expect(menu.mock.calls[0][1]).toBe(track);
});
