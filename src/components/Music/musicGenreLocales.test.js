import { describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES } from '../../i18n/config';
import { musicGenreKey } from './musicGenreModel';
import { MUSIC_FALLBACK_GENRE_IDS } from './musicTypes';

const locales = import.meta.glob('../../i18n/locales/*.json', { eager: true, import: 'default' });

/** Genre ids served by backend `GET /music/genres` (Audius provider) + frontend fallback ids. */
const GENRE_IDS = [
  'Electronic', 'Rock', 'Metal', 'Alternative', 'Hip-Hop/Rap', 'Experimental', 'Punk', 'Folk',
  'Pop', 'Ambient', 'Soundtrack', 'World', 'Jazz', 'Acoustic', 'Funk', 'R&B/Soul', 'Classical',
  'Reggae', 'Podcasts', 'Country', 'Spoken Word', 'Comedy', 'Blues', 'Kids', 'Audiobooks',
  ...MUSIC_FALLBACK_GENRE_IDS,
];

describe('music genre translations', () => {
  it.each(SUPPORTED_LOCALES)('%s: every genre + filter control is translated', (code) => {
    const json = locales[`../../i18n/locales/${code}.json`];
    expect(json, code).toBeTruthy();
    for (const id of GENRE_IDS) {
      const value = json.musicUi.genres[musicGenreKey(id)];
      expect(typeof value === 'string' && value.trim().length > 0, `${code}: ${id}`).toBe(true);
    }
    for (const key of ['all', 'showAll', 'showLess', 'moreLabel']) {
      expect(json.musicUi.genreFilter[key]?.trim(), `${code}: genreFilter.${key}`).toBeTruthy();
    }
  });
});
