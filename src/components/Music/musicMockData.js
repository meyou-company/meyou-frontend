/** Demo-only fictional tracks — use in unit tests and isolated stories (not production catalog). */

const COVER_GRADIENTS = [
  ['#ff6cc2', '#8d75ff'],
  ['#4f6bff', '#ff4fb1'],
  ['#7c5dfa', '#c4b5fd'],
  ['#f472b6', '#a78bfa'],
  ['#60a5fa', '#e879f9'],
  ['#34d399', '#6366f1'],
];

export const MUSIC_GENRE_IDS = ['pop', 'rock', 'electronic', 'jazz', 'hiphop', 'indie'];

function gradientForId(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash + id.charCodeAt(i) * (i + 1)) % 997;
  const pair = COVER_GRADIENTS[hash % COVER_GRADIENTS.length];
  return `linear-gradient(135deg, ${pair[0]}, ${pair[1]})`;
}

function buildTrack(partial) {
  return {
    isLiked: false,
    inLibrary: false,
    isOwn: false,
    tags: [],
    ...partial,
    coverGradient: gradientForId(partial.id),
  };
}

export const INITIAL_MOCK_TRACKS = [
  buildTrack({
    id: 'lm-1',
    title: 'Midnight Dreams',
    artist: 'Luna K.',
    album: 'Violet Hours',
    genre: 'pop',
    durationSec: 204,
    tags: ['recommended', 'popular'],
  }),
  buildTrack({
    id: 'lm-2',
    title: 'Neon Horizon',
    artist: 'Aris Vale',
    album: 'City Lights',
    genre: 'electronic',
    durationSec: 192,
    tags: ['recommended', 'popular'],
  }),
  buildTrack({
    id: 'lm-3',
    title: 'Soft Gravity',
    artist: 'Mila Rowe',
    album: 'Drift',
    genre: 'indie',
    durationSec: 221,
    tags: ['recommended'],
  }),
  buildTrack({
    id: 'lm-4',
    title: 'Golden Echo',
    artist: 'Velor',
    album: 'Singles',
    genre: 'rock',
    durationSec: 178,
    tags: ['popular'],
  }),
  buildTrack({
    id: 'lm-5',
    title: 'Winter Bloom',
    artist: 'Nora F.',
    album: 'Seasons',
    genre: 'jazz',
    durationSec: 256,
    tags: ['recommended'],
  }),
  buildTrack({
    id: 'lm-6',
    title: 'Pulse Avenue',
    artist: 'Deko Ray',
    album: 'Motion',
    genre: 'hiphop',
    durationSec: 201,
    tags: ['popular'],
  }),
  buildTrack({
    id: 'lm-7',
    title: 'Cloudwalker',
    artist: 'Luna K.',
    album: 'Violet Hours',
    genre: 'pop',
    durationSec: 189,
    tags: ['recommended'],
  }),
  buildTrack({
    id: 'lm-8',
    title: 'Silver Lines',
    artist: 'Aris Vale',
    album: 'Fragments',
    genre: 'electronic',
    durationSec: 233,
    tags: [],
  }),
  buildTrack({
    id: 'lm-9',
    title: 'Paper Satellites',
    artist: 'Mila Rowe',
    album: 'Drift',
    genre: 'indie',
    durationSec: 197,
    tags: ['popular'],
  }),
  buildTrack({
    id: 'lm-10',
    title: 'Afterglow Run',
    artist: 'Velor',
    album: 'Singles',
    genre: 'rock',
    durationSec: 215,
    tags: ['recommended', 'popular'],
  }),
  buildTrack({
    id: 'lm-own-1',
    title: 'Demo Upload (Mine)',
    artist: 'You',
    album: 'Drafts',
    genre: 'pop',
    durationSec: 164,
    isOwn: true,
    tags: ['uploads'],
  }),
];

export const MOCK_PLAYLISTS = [
  { id: 'pl-fav', titleKey: 'favorites', trackCount: 12, accent: '#ff6cc2' },
  { id: 'pl-mood', titleKey: 'mood', trackCount: 24, accent: '#8d75ff' },
  { id: 'pl-road', titleKey: 'road', trackCount: 18, accent: '#4f6bff' },
];

export const MOCK_ARTISTS = [
  { id: 'ar-luna', name: 'Luna K.', trackCount: 14 },
  { id: 'ar-aris', name: 'Aris Vale', trackCount: 9 },
  { id: 'ar-velor', name: 'Velor', trackCount: 11 },
];

export const RECENT_TRACK_IDS = ['lm-2', 'lm-7', 'lm-4', 'lm-1'];