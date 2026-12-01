/**
 * Regression: the music section must be fully translated in all 8 locales.
 * Scans music source files for t('…') keys, checks dynamic key families, API error
 * codes, plural forms (CLDR categories per language) and interpolation tokens.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES } from './config';
import { MUSIC_UPLOAD_STATUS_KEY } from '../components/Music/musicTypes';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES = Object.fromEntries(
  SUPPORTED_LOCALES.map((code) => [
    code,
    JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/locales', `${code}.json`), 'utf8')),
  ]),
);
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function get(obj, key) {
  return key.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

function hasKey(locale, key) {
  if (typeof get(locale, key) === 'string') return true;
  return ['one', 'other'].some((c) => typeof get(locale, `${key}_${c}`) === 'string');
}

function flatten(value, prefix = '') {
  if (!value || typeof value !== 'object') return [[prefix, value]];
  return Object.entries(value).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));
}

function musicSourceFiles() {
  const dirs = ['components/Music', 'pages/Music', 'music'];
  const single = [
    'hooks/useMusicLibrary.js',
    'hooks/useMusicPage.js',
    'hooks/useMusicUploads.js',
    'hooks/useMusicFavoriteToggle.js',
    'zustand/useMusicPlayerStore.js',
    'components/Messages/MessageMusicShare.jsx',
    'components/PostFeed/PostFeedMusicEmbed.jsx',
    'components/Users/Profile/ProfileMusicSection.jsx',
    'pages/Admin/AdminMusicModerationPage.jsx',
    'utils/musicMessageShare.js',
  ];
  const fromDirs = dirs.flatMap((d) =>
    fs
      .readdirSync(path.join(SRC, d))
      .filter((f) => /\.(jsx?|tsx?)$/.test(f) && !/\.test\./.test(f))
      .map((f) => path.join(d, f)),
  );
  return [...fromDirs, ...single];
}

function staticKeysUsed() {
  const keys = new Map();
  const re = /\bt\(\s*(['"`])((?:(?!\1)[^\\$]|\\.)+?)\1/g;
  for (const rel of musicSourceFiles()) {
    const src = fs.readFileSync(path.join(SRC, rel), 'utf8');
    let m;
    while ((m = re.exec(src))) {
      if (!keys.has(m[2])) keys.set(m[2], rel);
    }
  }
  return keys;
}

/** Key families built with template literals in music components. */
const DYNAMIC_KEYS = [
  ...['forYou', 'myMusic', 'playlists', 'myUploads'].map((id) => `musicUi.tabs.${id}`),
  ...['recommended', 'popular', 'recent', 'favorites', 'library', 'playlist', 'genres'].map(
    (id) => `musicUi.sections.${id}`,
  ),
  ...['default', 'error', 'integrationOff', 'accessDenied', 'search', 'library', 'uploads', 'playlists', 'uploadsDisabled'].map(
    (v) => `musicUi.empty.${v}`,
  ),
  ...Object.values(MUSIC_UPLOAD_STATUS_KEY).map((s) => `musicUi.upload.status.${s}`),
  ...['PRIVATE', 'FRIENDS', 'PUBLIC'].map((v) => `musicUi.playlists.visibility.${v}`),
  ...['DEFAULT', 'AUTO', 'CUSTOM'].map((v) => `musicUi.playlists.coverMode.${v}`),
  ...['One', 'All', 'Off'].map((m) => `musicUi.player.repeat${m}`),
];

/** Music error codes returned by the API (`errors.${code}` toasts). */
const API_MUSIC_ERROR_CODES = [
  'MUSIC_ARTIST_NOT_FOUND', 'MUSIC_CATALOG_UNAVAILABLE', 'MUSIC_INTEGRATION_DISABLED', 'MUSIC_LIBRARY_LIMIT',
  'MUSIC_MODERATION_FORBIDDEN', 'MUSIC_PLAYLIST_LIMIT', 'MUSIC_PLAYLIST_NOT_FOUND', 'MUSIC_PLAYLIST_TRACK_LIMIT',
  'MUSIC_PROVIDER_RATE_LIMITED', 'MUSIC_PROVIDER_UNAVAILABLE', 'MUSIC_RIGHTS_BLOCKED', 'MUSIC_SHARE_FORBIDDEN',
  'MUSIC_SHARE_NOT_FOUND', 'MUSIC_SHARING_DISABLED', 'MUSIC_TRACK_NOT_FOUND', 'MUSIC_UPLOAD_INVALID',
  'MUSIC_UPLOAD_LIMIT', 'MUSIC_UPLOAD_NOT_FOUND', 'MUSIC_UPLOAD_STATE', 'MUSIC_USER_UPLOADS_DISABLED',
];

const musicTree = (locale) =>
  new Map([
    ...flatten({ musicUi: locale.musicUi }),
    ...flatten({ admin: { music: locale.admin?.music } }).filter(([, v]) => v !== undefined),
  ]);

const tokens = (value) => [...String(value).matchAll(/{{[\s\S]*?}}/g)].map((m) => m[0]).sort();

describe('music i18n completeness', () => {
  const used = staticKeysUsed();

  it('finds the music t() keys to check', () => {
    expect(used.size).toBeGreaterThan(100);
  });

  it.each(SUPPORTED_LOCALES)('%s: every key used in music code exists', (code) => {
    const missing = [...used].filter(([key]) => !hasKey(LOCALES[code], key)).map(([k, f]) => `${k} (${f})`);
    expect(missing).toEqual([]);
  });

  it.each(SUPPORTED_LOCALES)('%s: dynamic music keys and API error codes exist', (code) => {
    const keys = [...DYNAMIC_KEYS, ...API_MUSIC_ERROR_CODES.map((c) => `errors.${c}`)];
    expect(keys.filter((k) => !hasKey(LOCALES[code], k))).toEqual([]);
  });

  it.each(SUPPORTED_LOCALES)('%s: has every English music key (musicUi, admin.music)', (code) => {
    const base = (k) => k.replace(PLURAL_SUFFIX, '');
    const own = new Set([...musicTree(LOCALES[code])].filter(([, v]) => typeof v === 'string').map(([k]) => base(k)));
    const missing = [...new Set([...musicTree(LOCALES.en).keys()].map(base))].filter((k) => !own.has(k));
    expect(missing).toEqual([]);
  });

  it.each(SUPPORTED_LOCALES)('%s: no empty values; interpolation matches English', (code) => {
    const en = musicTree(LOCALES.en);
    const problems = [];
    for (const [key, value] of musicTree(LOCALES[code])) {
      if (typeof value !== 'string') continue;
      if (!value.trim()) problems.push(`${key}: empty`);
      if (PLURAL_SUFFIX.test(key)) continue;
      if (en.has(key) && tokens(en.get(key)).join() !== tokens(value).join()) {
        problems.push(`${key}: ${tokens(value)} vs en ${tokens(en.get(key))}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it.each(SUPPORTED_LOCALES)('%s: plural music keys have all CLDR forms of the language', (code) => {
    const categories = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    const plurals = new Set(
      [...musicTree(LOCALES.en).keys()].filter((k) => PLURAL_SUFFIX.test(k)).map((k) => k.replace(PLURAL_SUFFIX, '')),
    );
    expect(plurals.size).toBeGreaterThanOrEqual(3);
    const problems = [];
    for (const key of plurals) {
      if (typeof get(LOCALES[code], key) === 'string') problems.push(`${key}: stale non-plural base key`);
      for (const c of categories) {
        const v = get(LOCALES[code], `${key}_${c}`);
        if (typeof v !== 'string') problems.push(`${key}_${c}: missing`);
        else if (!['zero', 'one', 'two'].includes(c) && !v.includes('{{count}}')) problems.push(`${key}_${c}: no {{count}}`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('music plurals render correctly (real i18next)', () => {
  const inst = i18next.createInstance();
  inst.init({
    lng: 'en',
    fallbackLng: 'en',
    resources: Object.fromEntries(SUPPORTED_LOCALES.map((c) => [c, { translation: LOCALES[c] }])),
    interpolation: { escapeValue: false },
  });
  const tc = (lng, n) => inst.t('musicUi.playlists.trackCount', { lng, count: n });

  it('uses the right word form per number', () => {
    expect([1, 2, 5].map((n) => tc('en', n))).toEqual(['1 track', '2 tracks', '5 tracks']);
    expect([1, 2, 5, 21, 11].map((n) => tc('uk', n))).toEqual(['1 трек', '2 треки', '5 треків', '21 трек', '11 треків']);
    expect([1, 3, 5].map((n) => tc('ru', n))).toEqual(['1 трек', '3 трека', '5 треков']);
    expect([1, 3, 5].map((n) => tc('cs', n))).toEqual(['1 skladba', '3 skladby', '5 skladeb']);
    expect([1, 2].map((n) => tc('fr', n))).toEqual(['1 titre', '2 titres']);
    expect([1, 2].map((n) => tc('es', n))).toEqual(['1 tema', '2 temas']);
    expect([0, 1, 2, 3, 11, 100].map((n) => tc('ar', n))).toEqual([
      'لا توجد مقاطع', 'مقطع واحد', 'مقطعان', '3 مقاطع', '11 مقطعًا', '100 مقطع',
    ]);
    expect(tc('tr', 3)).toBe('3 parça');
    expect(inst.t('musicUi.library.count', { lng: 'uk', count: 3 })).toBe('3 збережені треки');
    expect(inst.t('musicUi.playlists.total', { lng: 'en', count: 1 })).toBe('1 playlist');
  });
});
