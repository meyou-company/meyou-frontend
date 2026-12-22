const SEEN_KEY = 'lunmeyo.prelaunchIntroSeen';

export function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/** Phones and computers that would only stutter get the still picture at once. */
function isWeakDevice() {
  const { deviceMemory, hardwareConcurrency, connection } = navigator;
  return (
    connection?.saveData === true ||
    (deviceMemory !== undefined && deviceMemory <= 2) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency <= 2)
  );
}

function wasSeen() {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Once per visit (browser tab): going to the login page and back does not start it again. */
export function markIntroSeen() {
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Private mode: the intro may play again, nothing else depends on it.
  }
}

export function shouldPlayIntro() {
  return !wasSeen() && !prefersReducedMotion() && !isWeakDevice() && 'WebGLRenderingContext' in window;
}
