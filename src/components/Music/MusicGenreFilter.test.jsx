import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { musicGenreKey, splitMusicGenres } from './musicGenreModel';

const musicApiSpy = vi.hoisted(() => ({
  getTrending: vi.fn(),
  listGenres: vi.fn(),
  searchTracks: vi.fn(),
  getIntegrationStatus: vi.fn(),
}));
vi.mock('../../services/musicApi', () => ({ musicApi: musicApiSpy }));

const stableT = (key, opts) => opts?.defaultValue ?? key;
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: stableT }) }));

const { default: MusicGenreFilter } = await import('./MusicGenreFilter');

/** Same shape/order as backend `GET /music/genres` (Audius). */
const API_GENRES = [
  'Electronic', 'Rock', 'Metal', 'Alternative', 'Hip-Hop/Rap', 'Experimental', 'Punk', 'Folk',
  'Pop', 'Ambient', 'Soundtrack', 'World', 'Jazz', 'Acoustic', 'Funk', 'R&B/Soul', 'Classical',
  'Reggae', 'Podcasts', 'Country', 'Spoken Word', 'Comedy', 'Blues', 'Kids', 'Audiobooks',
].map((id) => ({ id, name: id }));

describe('musicGenreModel', () => {
  it('normalizes API ids to i18n keys', () => {
    expect(musicGenreKey('Hip-Hop/Rap')).toBe('hiphoprap');
    expect(musicGenreKey('R&B/Soul')).toBe('rbsoul');
    expect(musicGenreKey('Spoken Word')).toBe('spokenword');
  });

  it('primary row follows priority; rest keeps API order; nothing lost or duplicated', () => {
    const { primary, extra } = splitMusicGenres(API_GENRES);
    expect(primary.map((g) => g.id)).toEqual(['Pop', 'Electronic', 'Rock', 'Hip-Hop/Rap', 'Jazz', 'Classical']);
    expect(extra.map((g) => g.id)).toEqual(
      API_GENRES.map((g) => g.id).filter((id) => !primary.some((p) => p.id === id)),
    );
    expect(primary.length + extra.length).toBe(API_GENRES.length);
  });

  it('only shows genres the API returned; tops up the row when priority genres are missing', () => {
    const { primary, extra } = splitMusicGenres([
      { id: 'Metal', name: 'Metal' },
      { id: 'Jazz', name: 'Jazz' },
      { id: 'Folk', name: 'Folk' },
    ]);
    expect(primary.map((g) => g.id)).toEqual(['Jazz', 'Metal', 'Folk']);
    expect(extra).toEqual([]);
  });

  it('legacy fallback ids keep working', () => {
    const { primary } = splitMusicGenres(
      ['pop', 'rock', 'electronic', 'jazz', 'hiphop', 'indie'].map((id) => ({ id, name: id })),
    );
    expect(primary.map((g) => g.id)).toEqual(['pop', 'electronic', 'rock', 'hiphop', 'jazz', 'indie']);
  });
});

function Harness({ initial = '' }) {
  const [selected, setSelected] = useState(initial);
  return (
    <>
      <output data-testid="selected">{selected}</output>
      <MusicGenreFilter genres={API_GENRES} selectedGenre={selected} onSelect={setSelected} />
    </>
  );
}

const rowChips = (container) =>
  within(container.querySelector('.musicGenres__list'))
    .getAllByRole('button')
    .map((b) => b.textContent);

describe('<MusicGenreFilter />', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it('collapsed: "All" + 6 primary genres; rest hidden from a11y tree', () => {
    const { container } = render(<Harness />);
    expect(rowChips(container)).toEqual([
      'musicUi.genreFilter.all', 'Pop', 'Electronic', 'Rock', 'Hip-Hop/Rap', 'Jazz', 'Classical',
    ]);
    const toggle = screen.getByRole('button', { name: /musicUi.genreFilter.showAll/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const region = container.querySelector('.musicGenres__more');
    expect(region.getAttribute('aria-hidden')).toBe('true');
    expect(region.classList.contains('is-open')).toBe(false);
    expect(screen.getByRole('button', { name: 'musicUi.genreFilter.all' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('expand / collapse toggles state and label without any API request', () => {
    const { container } = render(<Harness />);
    const toggle = container.querySelector('.musicGenres__toggle');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toContain('musicUi.genreFilter.showLess');
    const region = container.querySelector('.musicGenres__more');
    expect(region.classList.contains('is-open')).toBe(true);
    expect(region.getAttribute('aria-hidden')).toBe('false');
    expect(within(region).getAllByRole('button')).toHaveLength(API_GENRES.length - 6);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    for (const fn of Object.values(musicApiSpy)) expect(fn).not.toHaveBeenCalled();
  });

  it('genre chosen in the expanded list stays visible after collapsing', () => {
    const { container } = render(<Harness />);
    const toggle = container.querySelector('.musicGenres__toggle');
    fireEvent.click(toggle);
    fireEvent.click(within(container.querySelector('.musicGenres__more')).getByRole('button', { name: 'R&B/Soul' }));
    expect(screen.getByTestId('selected').textContent).toContain('R&B/Soul');
    act(() => {
      fireEvent.click(toggle);
    });
    const row = rowChips(container);
    expect(row).toContain('R&B/Soul');
    expect(row).toHaveLength(8);
    const pinned = within(container.querySelector('.musicGenres__list')).getByRole('button', { name: 'R&B/Soul' });
    expect(pinned.classList.contains('is-active')).toBe(true);
  });

  it('sends original API values; "All" and re-click clear the filter', () => {
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Hip-Hop/Rap' }));
    expect(screen.getByTestId('selected').textContent).toContain('Hip-Hop/Rap');
    expect(screen.getByRole('button', { name: 'Hip-Hop/Rap' }).classList.contains('is-active')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Hip-Hop/Rap' }));
    expect(screen.getByTestId('selected').textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Jazz' }));
    fireEvent.click(screen.getByRole('button', { name: 'musicUi.genreFilter.all' }));
    expect(screen.getByTestId('selected').textContent).toBe('');
    expect(container.querySelectorAll('.musicGenres__chip.is-active')).toHaveLength(1);
  });

  it('no toggle when the API returns only primary genres', () => {
    const { container } = render(
      <MusicGenreFilter genres={API_GENRES.slice(0, 3)} selectedGenre="" onSelect={() => {}} />,
    );
    expect(container.querySelector('.musicGenres__toggle')).toBeNull();
    expect(container.querySelector('.musicGenres__more')).toBeNull();
  });
});
