/**
 * Cross-tab "music session ended" signal (logout / account switch / session cleared
 * in another tab). Auth cookies are shared between tabs, so a session that ended in one
 * tab is gone in all of them — but audio from the CDN keeps playing without any API
 * call that would notice. Only the player is reset; server data is untouched.
 */
const CHANNEL_NAME = 'meyou-music-session';
const STORAGE_KEY = 'meyou:music-session-reset';

let channel = null;

function getChannel() {
  if (channel || typeof BroadcastChannel === 'undefined') return channel;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
  } catch {
    channel = null;
  }
  return channel;
}

/** Tell other tabs to stop and clear their music player. */
export function broadcastMusicSessionReset() {
  const ch = getChannel();
  if (ch) {
    try {
      ch.postMessage({ type: 'reset', at: Date.now() });
      return;
    } catch {
      /* fall back to storage event */
    }
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, String(Date.now()));
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable (private mode) */
  }
}

/**
 * @param {() => void} onReset called when another tab ended the session
 * @returns {() => void} unsubscribe
 */
export function subscribeMusicSessionReset(onReset) {
  if (typeof window === 'undefined') return () => {};
  const ch = getChannel();
  const onMessage = (event) => {
    if (event?.data?.type === 'reset') onReset();
  };
  const onStorage = (event) => {
    if (event.key === STORAGE_KEY && event.newValue) onReset();
  };
  ch?.addEventListener('message', onMessage);
  window.addEventListener('storage', onStorage);
  return () => {
    ch?.removeEventListener('message', onMessage);
    window.removeEventListener('storage', onStorage);
  };
}
