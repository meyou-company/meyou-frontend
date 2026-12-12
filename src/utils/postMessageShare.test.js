import { expect, it } from 'vitest';
import { getPostMessageShare } from './postMessageShare';
it('reads a shared post with or without an optional comment', () => {
  expect(getPostMessageShare('Comment\nhttps://lunmeyo.com/post/post-id')).toEqual({ path: '/post/post-id', comment: 'Comment' });
  expect(getPostMessageShare('https://lunmeyo.com/post/post-id')).toEqual({ path: '/post/post-id', comment: '' });
});
it('does not reinterpret external links or ordinary messages as a shared post', () => {
  for (const text of ['hello', 'https://example.com/post/id', 'javascript:alert(1)', 'https://lunmeyo.com/profile/name']) expect(getPostMessageShare(text)).toBeNull();
});
