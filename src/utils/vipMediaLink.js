import { api, apiPath } from '../services/api';

/**
 * Photos and videos of VIP posts come as links of the API that live 10–15 minutes:
 * `…/api/vip-media/<kind>/<id>?t=<expiry>.<viewer>.<signature>` (meyou-api `docs/VIP_MEDIA_PRIVACY.md`).
 * While the page stays open they are replaced here; the server gives a new one only to somebody who may still look.
 */
const LINK = /\/api\/vip-media\/([a-z-]+)\/([0-9a-f-]{36})\?(?:.*&)?t=(\d+)\./i;
/** A link that fails again right after it was replaced is not replaced once more. */
const RETRY_AFTER_MS = 30_000;
const EARLY_MS = 20_000;

const pending = new Map();
const fileOf = (url) => LINK.exec(url)?.slice(1, 3).join('/').toLowerCase();

export const isVipMediaLink = (url) => typeof url === 'string' && LINK.test(url);

const isExpired = (url) => Number(LINK.exec(url)?.[3]) * 1000 - EARLY_MS <= Date.now();

/** A new link for the same file, or `null` when the viewer may not see it any more. */
export function renewVipMediaLink(url) {
  const key = fileOf(url || '');
  if (!key) return Promise.resolve(null);
  if (!pending.has(key)) {
    pending.set(
      key,
      api
        .get(apiPath(`/vip-media/${key}/link`))
        .then(({ data }) => (isVipMediaLink(data?.url) ? data.url : null))
        .catch(() => null)
        .finally(() => pending.delete(key)),
    );
  }
  return pending.get(key);
}

/** The address to load now: an expired link is replaced first, everything else is returned as it is. */
export async function freshMediaUrl(url) {
  if (!isVipMediaLink(url) || !isExpired(url)) return url;
  return (await renewVipMediaLink(url)) || url;
}

function show(el, url) {
  if (!(el instanceof HTMLVideoElement)) {
    el.src = url;
    return;
  }
  // The viewer goes on from the same place.
  const { currentTime, autoplay } = el;
  const play = autoplay || !el.paused;
  el.src = url;
  if (currentTime > 0) {
    el.addEventListener(
      'loadedmetadata',
      () => {
        el.currentTime = currentTime;
      },
      { once: true },
    );
  }
  if (play) el.play()?.catch?.(() => {});
}

/**
 * One listener for every `<img>` and `<video>` of the app: `error` does not bubble, but it can be captured. The
 * component hears about the error only when there is no new link.
 */
export function installVipMediaRenewal(root = window) {
  const renewedAt = new WeakMap();
  const onError = (event) => {
    const el = event.target;
    if (!(el instanceof HTMLImageElement || el instanceof HTMLVideoElement)) return;
    const failed = el.getAttribute('src');
    if (!isVipMediaLink(failed)) return;
    const last = renewedAt.get(el);
    const file = fileOf(failed);
    if (last?.file === file && Date.now() - last.at < RETRY_AFTER_MS) return;
    renewedAt.set(el, { file, at: Date.now() });
    event.stopImmediatePropagation();
    void renewVipMediaLink(failed).then((url) => {
      // The element already shows something else.
      if (el.getAttribute('src') !== failed) return;
      if (url) show(el, url);
      else el.dispatchEvent(new Event('error'));
    });
  };
  root.addEventListener('error', onError, true);
  return () => root.removeEventListener('error', onError, true);
}
