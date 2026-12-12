import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import MusicPlayerBar from './MusicPlayerBar';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
afterEach(cleanup);
const track = { id: 'track', title: 'Track title', artist: 'Artist', durationSec: 120 };

it.each(['mobile', 'desktop'])('provides a working close control in the %s layout', layout => {
  const close = vi.fn(); const toggle = vi.fn();
  render(<MusicPlayerBar track={track} layout={layout} progressSec={0} volume={70} onClose={close} onTogglePlay={toggle} />);
  fireEvent.click(screen.getByRole('button', { name: 'musicUi.player.close' }));
  expect(close).toHaveBeenCalledOnce();
  expect(toggle).not.toHaveBeenCalled();
});
