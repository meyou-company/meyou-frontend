import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { useSteadyImageSrc, useSteadyMediaSrc } from './useSteadyMediaSrc';

function Player({ url, expiresAtMs, onMediaError, steady = true }) {
  const { src, mediaProps, elementRef } = useSteadyMediaSrc({ url, expiresAtMs, steady, onMediaError });
  return <video data-testid="v" ref={elementRef} src={src || undefined} {...mediaProps} />;
}
function Picture({ url, onMediaError }) {
  const { src, imageProps } = useSteadyImageSrc({ url, steady: true, onMediaError });
  return <img alt="p" src={src || undefined} {...imageProps} />;
}
const setup = (props) => {
  const view = render(<Player {...props} />);
  const el = view.getByTestId('v');
  let paused = true;
  Object.defineProperty(el, 'paused', { get: () => paused, configurable: true });
  Object.defineProperty(el, 'ended', { value: false, configurable: true });
  el.play = vi.fn(async () => {
    paused = false;
  });
  return { ...view, el, setPaused: (v) => { paused = v; } };
};

describe('useSteadyMediaSrc', () => {
  it('keeps the link of a playing video and swaps it on pause with the same position', () => {
    const { el, rerender, setPaused } = setup({ url: 'a' });
    setPaused(false);
    el.currentTime = 12;
    fireEvent.timeUpdate(el);
    rerender(<Player url="b" />);
    expect(el.getAttribute('src')).toBe('a');

    setPaused(true);
    fireEvent.pause(el);
    expect(el.getAttribute('src')).toBe('b');
    el.currentTime = 0;
    fireEvent.timeUpdate(el);
    fireEvent.loadedMetadata(el);
    expect(el.currentTime).toBe(12);
    expect(el.play).not.toHaveBeenCalled();
  });

  it('renews an expired link when the player only waits, as Safari does', () => {
    const onMediaError = vi.fn();
    const soon = Date.now() + 60_000;
    const past = Date.now() - 1;
    const { el, rerender, setPaused } = setup({ url: 'a', expiresAtMs: soon, onMediaError });
    setPaused(false);
    el.currentTime = 25;
    fireEvent.timeUpdate(el);
    // Ordinary buffering of a valid link.
    fireEvent.waiting(el);
    fireEvent.stalled(el);
    expect(onMediaError).not.toHaveBeenCalled();

    rerender(<Player url="a" expiresAtMs={past} onMediaError={onMediaError} />);
    fireEvent.waiting(el);
    expect(onMediaError).toHaveBeenCalledTimes(1);
    rerender(<Player url="b" expiresAtMs={soon} onMediaError={onMediaError} />);
    expect(el.getAttribute('src')).toBe('b');
    el.currentTime = 0;
    fireEvent.loadedMetadata(el);
    expect(el.currentTime).toBe(25);
    expect(el.play).toHaveBeenCalledTimes(1);
    fireEvent.waiting(el);
    expect(onMediaError).toHaveBeenCalledTimes(1);
  });

  it('uses the link already received when a playing video stops on the expired one', () => {
    const onMediaError = vi.fn();
    const { el, rerender, setPaused } = setup({ url: 'a', expiresAtMs: Date.now() - 1, onMediaError });
    setPaused(false);
    rerender(<Player url="b" expiresAtMs={Date.now() + 60_000} onMediaError={onMediaError} />);
    expect(el.getAttribute('src')).toBe('a');
    fireEvent.stalled(el);
    expect(el.getAttribute('src')).toBe('b');
    expect(onMediaError).not.toHaveBeenCalled();
  });

  it('asks for a new link after an error and goes on playing from the same place', () => {
    const onMediaError = vi.fn();
    const { el, rerender, setPaused } = setup({ url: 'a', onMediaError });
    setPaused(false);
    el.currentTime = 30;
    fireEvent.seeking(el);
    fireEvent.error(el);
    expect(onMediaError).toHaveBeenCalledTimes(1);

    rerender(<Player url="b" onMediaError={onMediaError} />);
    expect(el.getAttribute('src')).toBe('b');
    el.currentTime = 0;
    fireEvent.loadedMetadata(el);
    expect(el.currentTime).toBe(30);
    expect(el.play).toHaveBeenCalledTimes(1);
  });

  it('is transparent for public files', () => {
    const onMediaError = vi.fn();
    const { el, rerender } = setup({ url: 'a', steady: false, onMediaError });
    rerender(<Player url="b" steady={false} onMediaError={onMediaError} />);
    expect(el.getAttribute('src')).toBe('b');
  });
});

describe('useSteadyImageSrc', () => {
  it('does not reload a shown picture, but uses the new link after an error', () => {
    const onMediaError = vi.fn();
    const { getByAltText, rerender } = render(<Picture url="a" onMediaError={onMediaError} />);
    const img = getByAltText('p');
    fireEvent.load(img);
    rerender(<Picture url="b" onMediaError={onMediaError} />);
    expect(img.getAttribute('src')).toBe('a');
    fireEvent.error(img);
    expect(img.getAttribute('src')).toBe('b');
    expect(onMediaError).not.toHaveBeenCalled();
    fireEvent.error(img);
    expect(onMediaError).toHaveBeenCalledTimes(1);
  });
});
