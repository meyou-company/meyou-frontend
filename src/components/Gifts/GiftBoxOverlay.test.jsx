import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key, i18n: { dir: () => 'ltr' } }),
}));
vi.mock('../../services/giftsApi', () => ({ giftsApi: { open: vi.fn() } }));

import { giftsApi } from '../../services/giftsApi';
import { useGiftInboxStore } from '../../zustand/useGiftInboxStore';
import GiftBoxOverlay from './GiftBoxOverlay';

const gift = (id, giftId = 'flowers') => ({
  id,
  giftId,
  status: 'PENDING',
  sender: { id: 'u1', firstName: 'Ira', lastName: 'K' },
});
const pass = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));
const box = () => screen.queryByRole('button', { name: 'gifts.tapToOpen' });
const thanks = () => screen.queryByRole('button', { name: 'gifts.thankYou' });
const sky = (container) => container.querySelector('.gift-box-overlay__sky');

function setup(items, reduced = false) {
  window.matchMedia = vi.fn(() => ({ matches: reduced }));
  useGiftInboxStore.setState({ queue: items });
  return render(
    <MemoryRouter>
      <GiftBoxOverlay />
    </MemoryRouter>
  );
}

describe('GiftBoxOverlay', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.useFakeTimers();
    giftsApi.open.mockReset().mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
    window.matchMedia = originalMatchMedia;
    delete Element.prototype.animate;
    useGiftInboxStore.setState({ queue: [] });
  });

  it('opens with the timing of the mobile app: 480 ms in, 1750 ms to the card, 280 ms out', async () => {
    const { container } = setup([gift('g1')]);
    await pass(479);
    expect(box().disabled).toBe(true);
    await pass(1);
    expect(sky(container)).toBeNull();

    fireEvent.click(box());
    expect(giftsApi.open).toHaveBeenCalledExactlyOnceWith('g1');
    expect(sky(container)).not.toBeNull();
    expect(container.querySelectorAll('.gift-box-overlay__confetti')).toHaveLength(34);
    expect(container.querySelectorAll('.gift-box-overlay__rocket')).toHaveLength(7);

    await pass(1749);
    expect(thanks()).toBeNull();
    await pass(1);
    expect(document.activeElement).toBe(thanks());

    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    await pass(279);
    expect(screen.queryByRole('dialog')).not.toBeNull();
    await pass(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(giftsApi.open).toHaveBeenCalledTimes(1);
  });

  it('with reduced motion opens at once, without fireworks and animations', async () => {
    Element.prototype.animate = vi.fn();
    const { container } = setup([gift('g1', 'smile')], true);
    await pass(80);
    fireEvent.click(box());

    expect(sky(container)).toBeNull();
    expect(container.querySelector('.gift-box-overlay__burst')).toBeNull();
    expect(container.querySelector('.gift-box-overlay__rays')).toBeNull();
    expect(container.querySelector('.gift-box-overlay__gift').style.opacity).toBe('1');
    expect(container.querySelector('.gift-box-overlay__closed').style.opacity).toBe('0');
    await pass(180);
    expect(thanks()).not.toBeNull();
    expect(Element.prototype.animate).not.toHaveBeenCalled();
  });

  it('cancels every animation when it leaves the screen', async () => {
    const running = [];
    Element.prototype.animate = vi.fn(() => {
      const animation = { currentTime: 0, cancel: vi.fn() };
      running.push(animation);
      return animation;
    });
    const { unmount } = setup([gift('g1')]);
    await pass(480);
    fireEvent.click(box());
    expect(running.length).toBeGreaterThan(50);
    unmount();
    running.forEach(({ cancel }) => expect(cancel).toHaveBeenCalled());
  });

  it('shows the next gift in a closed box', async () => {
    const { container } = setup([gift('g1'), gift('g2')], true);
    await pass(80);
    fireEvent.click(box());
    await pass(180);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    await pass(140);

    expect(container.querySelector('.gift-box-overlay__closed').style.opacity).toBe('');
    expect(thanks()).toBeNull();
    await pass(80);
    expect(box().disabled).toBe(false);
  });

  it('closed unopened: the gift stays pending and its card is not shown', async () => {
    setup([gift('g1')]);
    await pass(480);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(thanks()).toBeNull();
    await pass(280);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(giftsApi.open).not.toHaveBeenCalled();
    expect(useGiftInboxStore.getState().queue).toHaveLength(1);
  });

  it('a gift that arrives after a box was closed unopened brings back a working box', async () => {
    setup([gift('g1')]);
    await pass(480);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    await pass(280);
    expect(screen.queryByRole('dialog')).toBeNull();

    act(() => useGiftInboxStore.getState().enqueue(gift('g2')));
    expect(screen.getByRole('dialog').className).toContain('gift-box-overlay--enter');
    await pass(480);
    expect(screen.getByRole('dialog').className).toContain('gift-box-overlay--idle');

    fireEvent.click(box());
    expect(giftsApi.open).toHaveBeenCalledExactlyOnceWith('g1');
    await pass(1750);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    await pass(280 + 480);
    expect(box().disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
    await pass(280);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
