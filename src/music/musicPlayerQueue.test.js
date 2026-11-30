import { describe, expect, it } from 'vitest';
import {
  buildShuffleOrder,
  playableQueueIndices,
  resolveNextIndex,
  resolvePrevIndex,
} from './musicPlayerQueue';

const cleared = (id) => ({
  id,
  externalId: id,
  title: id,
  artist: 'A',
  rightsStatus: 'cleared',
  isStreamable: true,
});

const blocked = (id) => ({
  id,
  externalId: id,
  title: id,
  artist: 'A',
  rightsStatus: 'unknown',
  isStreamable: true,
});

describe('musicPlayerQueue', () => {
  it('skips non-playable tracks', () => {
    const queue = [cleared('a'), blocked('b'), cleared('c')];
    expect(playableQueueIndices(queue)).toEqual([0, 2]);
  });

  it('resolves next with repeat all', () => {
    const queue = [cleared('a'), cleared('b')];
    expect(resolveNextIndex(queue, 1, 'all', false, [])).toBe(0);
    expect(resolveNextIndex(queue, 1, 'off', false, [])).toBe(null);
  });

  it('resolves prev in shuffle order', () => {
    const queue = [cleared('a'), cleared('b'), cleared('c')];
    const order = buildShuffleOrder([0, 1, 2], 1);
    expect(resolvePrevIndex(queue, order[2], true, order)).toBe(order[1]);
  });
});