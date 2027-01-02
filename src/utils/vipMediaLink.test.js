import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/api', () => ({ api: { get: vi.fn() }, apiPath: (p) => p }));

import { api } from '../services/api';
import { freshMediaUrl, installVipMediaRenewal, isVipMediaLink } from './vipMediaLink';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const link = (sec, kind = 'post') =>
  `https://api.test/api/vip-media/${kind}/${ID}?t=${Math.floor(Date.now() / 1000) + sec}.viewer.sig`;
const flush = () => new Promise((r) => setTimeout(r));

describe('links to VIP photos and videos', () => {
  let remove;
  const onError = vi.fn();
  const add = (tag, src) => {
    const el = document.createElement(tag);
    el.setAttribute('src', src);
    el.addEventListener('error', onError);
    document.body.append(el);
    return el;
  };
  const fail = async (el) => {
    el.dispatchEvent(new Event('error'));
    await flush();
  };

  beforeEach(() => {
    remove = installVipMediaRenewal();
  });
  afterEach(() => {
    remove();
    document.body.innerHTML = '';
    vi.clearAllMocks();
  });

  it('a photo whose link has expired gets a new one; the component sees no error', async () => {
    const old = link(-5);
    const next = link(900);
    api.get.mockResolvedValue({ data: { url: next } });
    const a = add('img', old);
    const b = add('img', old);
    a.dispatchEvent(new Event('error'));
    await fail(b);
    expect([a.getAttribute('src'), b.getAttribute('src')]).toEqual([next, next]);
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith(`/vip-media/post/${ID}/link`);
    expect(onError).not.toHaveBeenCalled();
  });

  it('a video goes on from the same place', async () => {
    const next = link(900, 'video');
    api.get.mockResolvedValue({ data: { url: next } });
    const el = add('video', link(-5, 'video'));
    el.play = vi.fn(() => Promise.resolve());
    el.currentTime = 42;
    Object.defineProperty(el, 'paused', { value: false });
    await fail(el);
    expect(el.getAttribute('src')).toBe(next);
    el.currentTime = 0;
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(el.currentTime).toBe(42);
    expect(el.play).toHaveBeenCalled();
  });

  it('no new link when the access is over, and no loop when the new one fails too', async () => {
    api.get.mockRejectedValueOnce(new Error('404'));
    const gone = add('img', link(-5));
    await fail(gone);
    expect(onError).toHaveBeenCalledTimes(1);

    api.get.mockResolvedValue({ data: { url: link(900) } });
    const broken = add('img', link(-5));
    await fail(broken);
    await fail(broken);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it('an answer that comes late does not replace another photo', async () => {
    api.get.mockResolvedValue({ data: { url: link(900) } });
    const el = add('img', link(-5));
    el.dispatchEvent(new Event('error'));
    el.setAttribute('src', 'https://res.cloudinary.com/x/image/upload/a.jpg');
    await flush();
    expect(el.getAttribute('src')).toContain('/upload/a.jpg');
  });

  it('ordinary files are left alone, and only an expired link is renewed before loading', async () => {
    const open = 'https://res.cloudinary.com/x/image/upload/a.jpg';
    await fail(add('img', open));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(isVipMediaLink(open)).toBe(false);
    expect(await freshMediaUrl(open)).toBe(open);
    const good = link(600);
    expect(await freshMediaUrl(good)).toBe(good);
    expect(api.get).not.toHaveBeenCalled();
    const next = link(900);
    api.get.mockResolvedValue({ data: { url: next } });
    expect(await freshMediaUrl(link(-5))).toBe(next);
  });
});
