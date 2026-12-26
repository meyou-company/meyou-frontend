import { describe, expect, it } from 'vitest';
import { assertSafeMusicStreamUrl, isOpaqueCrossOriginStreamRedirect } from './musicStreamRedirect';

describe('assertSafeMusicStreamUrl', () => {
  it('allows https Audius CDN without secrets in query', () => {
    const url = assertSafeMusicStreamUrl(
      'https://cn1.audius.co/v1/tracks/abc/stream?signature=%7B%7D',
    );
    expect(url).toContain('audius.co');
  });

  it('allows LUNMEYO Cloudinary delivery URLs', () => {
    const url = assertSafeMusicStreamUrl(
      'https://res.cloudinary.com/lunmeyo/video/upload/v1/track.mp3',
      { provider: 'lunmeyo' },
    );
    expect(url).toContain('cloudinary.com');
  });

  it('allows the LUNMEYO link that expires, only for LUNMEYO and only from Cloudinary', () => {
    const query = 'expires_at=1798300000&public_id=a&signature=s&api_key=1';
    const link = `https://api.cloudinary.com/v1_1/demo/video/download?${query}`;
    expect(assertSafeMusicStreamUrl(link, { provider: 'lunmeyo' })).toBe(link);
    for (const [url, provider] of [
      [link, 'audius'],
      [link.replace('expires_at', 'x'), 'lunmeyo'],
      [link.replace('/video/download', '/image/destroy'), 'lunmeyo'],
      [link.replace('api.cloudinary.com', 'api.cloudinary.com.evil.example'), 'lunmeyo'],
      [link.replace('https', 'http'), 'lunmeyo'],
    ]) {
      expect(() => assertSafeMusicStreamUrl(url, { provider })).toThrow();
    }
  });

  it('rejects URLs with api keys in query', () => {
    expect(() =>
      assertSafeMusicStreamUrl('https://cn1.audius.co/stream?api_key=secret'),
    ).toThrow('MUSIC_STREAM_REDIRECT_INVALID');
  });

  it('rejects non-Audius hosts for Audius provider', () => {
    expect(() => assertSafeMusicStreamUrl('https://evil.example/x.mp3')).toThrow(
      'MUSIC_STREAM_REDIRECT_INVALID',
    );
  });
});

describe('browser stream redirect behavior', () => {
  it('documents that manual redirect responses are opaque cross-origin (Location unreadable)', () => {
    expect(isOpaqueCrossOriginStreamRedirect()).toBe(true);
  });
});