import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import MusicTrackContextMenu from './MusicTrackContextMenu';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
vi.mock('../../hooks/useCallOverlayScrollLock', () => ({ useCallOverlayScrollLock: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('opens below the anchor and limits height instead of flipping above it', () => {
  vi.stubGlobal('innerWidth', 1440);
  vi.stubGlobal('innerHeight', 800);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 260, height: 300 });
  render(<MusicTrackContextMenu isOpen track={{ id: 'track' }} anchorRect={{ top: 640, bottom: 672, right: 1300 }} />);
  const menu = screen.getByRole('menu');
  expect(menu.style.top).toBe('680px');
  expect(menu.style.maxHeight).toBe('108px');
  expect(menu.style.left).toBe('1040px');
});
