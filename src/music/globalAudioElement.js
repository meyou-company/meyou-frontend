/** @type {HTMLAudioElement | null} */
let sharedAudio = null;

export function getGlobalMusicAudio() {
  if (typeof document === 'undefined') return null;
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = 'none';
  }
  return sharedAudio;
}

export function isGlobalMusicAudio(el) {
  return Boolean(el && sharedAudio && el === sharedAudio);
}