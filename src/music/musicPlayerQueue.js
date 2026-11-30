import { canStreamUiTrack } from '../components/Music/musicTrackModel';

/**
 * @param {import('../components/Music/musicTypes').MusicUiTrack[]} queue
 */
export function playableQueueIndices(queue) {
  return queue
    .map((track, index) => (canStreamUiTrack(track) ? index : -1))
    .filter((i) => i >= 0);
}

/**
 * @param {number[]} playable
 * @param {number} currentIndex
 */
export function buildShuffleOrder(playable, currentIndex) {
  const rest = playable.filter((i) => i !== currentIndex);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  if (currentIndex >= 0) return [currentIndex, ...rest];
  return rest;
}

/**
 * @param {import('../components/Music/musicTypes').MusicUiTrack[]} queue
 * @param {number} currentIndex
 * @param {'off'|'all'|'one'} repeatMode
 * @param {boolean} shuffle
 * @param {number[]} shuffleOrder
 * @returns {number | null}
 */
export function resolveNextIndex(queue, currentIndex, repeatMode, shuffle, shuffleOrder) {
  if (repeatMode === 'one') return currentIndex;

  const playable = shuffle && shuffleOrder.length
    ? shuffleOrder.filter((i) => canStreamUiTrack(queue[i]))
    : playableQueueIndices(queue);

  if (!playable.length) return null;

  const pos = playable.indexOf(currentIndex);
  if (pos >= 0 && pos < playable.length - 1) return playable[pos + 1];
  if (repeatMode === 'all') return playable[0];
  return null;
}

/**
 * @param {import('../components/Music/musicTypes').MusicUiTrack[]} queue
 * @param {number} currentIndex
 * @param {boolean} shuffle
 * @param {number[]} shuffleOrder
 * @returns {number | null}
 */
export function resolvePrevIndex(queue, currentIndex, shuffle, shuffleOrder) {
  const playable = shuffle && shuffleOrder.length
    ? shuffleOrder.filter((i) => canStreamUiTrack(queue[i]))
    : playableQueueIndices(queue);

  if (!playable.length) return null;
  const pos = playable.indexOf(currentIndex);
  if (pos > 0) return playable[pos - 1];
  return playable[playable.length - 1];
}