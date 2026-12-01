/**
 * Regression: redesigned playlist create/edit modal, add-to-playlist flow, modal shell
 * (portal, RTL, Escape, scroll lock) and the context menu layering above the player.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const api = vi.hoisted(() => ({
  createPlaylist: vi.fn(),
  updatePlaylist: vi.fn(),
  addTrackToPlaylist: vi.fn(),
  listPlaylists: vi.fn(),
  presignPlaylistCover: vi.fn(),
}));
vi.mock('../../services/musicLibraryApi', () => ({ musicLibraryApi: api }));
const upload = vi.hoisted(() => ({ cloudinaryDirectUpload: vi.fn() }));
vi.mock('../../services/musicUploadApi', () => ({ musicUploadApi: upload }));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), message: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

const lang = vi.hoisted(() => ({ current: 'uk' }));
const t = (key, opts) => (opts && 'count' in opts ? `${key}:${opts.count}` : key);
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t,
    i18n: { language: lang.current, dir: (l) => (l === 'ar' ? 'rtl' : 'ltr') },
  }),
}));

const { default: MusicPlaylistEditorModal } = await import('./MusicPlaylistEditorModal');
const { default: MusicAddToPlaylistModal } = await import('./MusicAddToPlaylistModal');
const { default: MusicTrackContextMenu } = await import('./MusicTrackContextMenu');

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });

const nameInput = () => screen.getByPlaceholderText('musicUi.playlists.namePlaceholder');
const submitBtn = () => screen.getByRole('button', { name: 'musicUi.playlists.create' });

beforeEach(() => {
  vi.clearAllMocks();
  lang.current = 'uk';
  api.createPlaylist.mockResolvedValue({ id: 'new-pl', title: 'Road', visibility: 'PRIVATE', trackCount: 0 });
  api.updatePlaylist.mockImplementation(async (id, body) => ({ id, ...body }));
  api.addTrackToPlaylist.mockResolvedValue({ created: true });
  api.listPlaylists.mockResolvedValue({ items: [{ id: 'old-1', title: 'Old', trackCount: 3 }] });
  api.presignPlaylistCover.mockResolvedValue({ uploadUrl: 'https://api.cloudinary.test/upload', uploadFields: {} });
  upload.cloudinaryDirectUpload.mockResolvedValue({ secure_url: 'https://res.cloudinary.com/x/users/u1/cover.jpg' });
});

afterEach(() => {
  cleanup();
  document.documentElement.style.removeProperty('overflow');
  document.body.style.removeProperty('overflow');
});

describe('create playlist modal', () => {
  it('minimal create form: cover, name, visibility; no description; private by default', () => {
    render(<MusicPlaylistEditorModal isOpen onClose={() => {}} />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'musicUi.playlists.create' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'common.close' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'musicUi.playlists.cover.add' })).toBeTruthy();
    expect(nameInput()).toBeTruthy();
    expect(document.querySelector('textarea')).toBeNull();
    expect(screen.queryByText('musicUi.playlists.visibilityHint')).toBeNull();
    expect(screen.getByText('musicUi.playlists.visibilityChoice.PRIVATE')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'common.cancel' })).toBeTruthy();
  });

  it('create button disabled until a name is typed (whitespace does not count)', () => {
    render(<MusicPlaylistEditorModal isOpen onClose={() => {}} />);
    expect(submitBtn().disabled).toBe(true);
    fireEvent.change(nameInput(), { target: { value: '   ' } });
    expect(submitBtn().disabled).toBe(true);
    fireEvent.change(nameInput(), { target: { value: 'Road' } });
    expect(submitBtn().disabled).toBe(false);
  });

  it('creates once (double submit guarded) with private default; returns the new playlist', async () => {
    const onSaved = vi.fn();
    render(<MusicPlaylistEditorModal isOpen onClose={() => {}} onSaved={onSaved} />);
    fireEvent.change(nameInput(), { target: { value: '  Road  ' } });
    const form = nameInput().closest('form');
    await act(async () => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await flush();
    expect(api.createPlaylist).toHaveBeenCalledTimes(1);
    expect(api.createPlaylist).toHaveBeenCalledWith({ title: 'Road', visibility: 'PRIVATE', coverMode: 'DEFAULT' });
    expect(toast.success).toHaveBeenCalledWith('musicUi.playlists.created');
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-pl' }));
    expect(api.addTrackToPlaylist).not.toHaveBeenCalled();
  });

  it('visibility picker sends the chosen value', async () => {
    render(<MusicPlaylistEditorModal isOpen onClose={() => {}} />);
    fireEvent.click(screen.getByText('musicUi.playlists.visibilityChoice.PRIVATE'));
    const group = screen.getByRole('radiogroup');
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
    fireEvent.click(within(group).getByRole('radio', { name: /visibility\.FRIENDS/ }));
    fireEvent.change(nameInput(), { target: { value: 'Mates' } });
    await act(async () => {
      fireEvent.click(submitBtn());
    });
    expect(api.createPlaylist).toHaveBeenCalledWith(expect.objectContaining({ visibility: 'FRIENDS' }));
  });

  it('API error: localized toast, button usable again', async () => {
    api.createPlaylist.mockRejectedValue({ response: { status: 422, data: { code: 'MUSIC_PLAYLIST_LIMIT' } } });
    render(<MusicPlaylistEditorModal isOpen onClose={() => {}} />);
    fireEvent.change(nameInput(), { target: { value: 'Road' } });
    await act(async () => {
      fireEvent.click(submitBtn());
    });
    await flush();
    expect(toast.error).toHaveBeenCalledWith('errors.MUSIC_PLAYLIST_LIMIT', {
      id: 'music-error:MUSIC_PLAYLIST_LIMIT',
    });
    expect(submitBtn().disabled).toBe(false);
  });

  it('opened for a track: track is added to the NEW playlist once', async () => {
    const onSaved = vi.fn();
    render(
      <MusicPlaylistEditorModal
        isOpen
        onClose={() => {}}
        onSaved={onSaved}
        trackToAdd={{ id: 't9', externalId: 'ext-9' }}
      />,
    );
    fireEvent.change(nameInput(), { target: { value: 'Road' } });
    await act(async () => {
      fireEvent.click(submitBtn());
    });
    await flush();
    expect(api.addTrackToPlaylist).toHaveBeenCalledTimes(1);
    expect(api.addTrackToPlaylist).toHaveBeenCalledWith('new-pl', 'ext-9');
    expect(toast.success).toHaveBeenCalledWith('musicUi.playlists.createdWithTrack');
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-pl', trackCount: 1 }));
  });

  it('optional cover: invalid file rejected; valid file uploaded via presign after create', async () => {
    render(<MusicPlaylistEditorModal isOpen onClose={() => {}} />);
    const file = document.querySelector('input[type="file"]'); // portal → document.body
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:preview');
    globalThis.URL.revokeObjectURL = vi.fn();
    fireEvent.change(file, { target: { files: [new File(['x'], 'a.gif', { type: 'image/gif' })] } });
    expect(toast.error).toHaveBeenCalledWith('musicUi.playlists.cover.invalid');

    fireEvent.change(file, { target: { files: [new File(['x'], 'c.png', { type: 'image/png' })] } });
    expect(screen.getByRole('button', { name: 'musicUi.playlists.cover.change' })).toBeTruthy();
    fireEvent.change(nameInput(), { target: { value: 'Road' } });
    await act(async () => {
      fireEvent.click(submitBtn());
    });
    await flush();
    expect(api.createPlaylist).toHaveBeenCalledWith({ title: 'Road', visibility: 'PRIVATE', coverMode: 'DEFAULT' });
    expect(api.presignPlaylistCover).toHaveBeenCalledWith('new-pl', undefined);
    expect(api.updatePlaylist).toHaveBeenCalledWith('new-pl', {
      coverMode: 'CUSTOM',
      coverUrl: 'https://res.cloudinary.com/x/users/u1/cover.jpg',
    });
  });

  it('edit keeps description, visibility and cover mode', async () => {
    const pl = { id: 'p1', title: 'Old', description: 'desc', visibility: 'PUBLIC', coverMode: 'AUTO' };
    render(<MusicPlaylistEditorModal isOpen playlist={pl} onClose={() => {}} />);
    expect(screen.getByRole('heading', { name: 'musicUi.playlists.edit' })).toBeTruthy();
    const textarea = document.querySelector('textarea');
    expect(textarea.value).toBe('desc');
    fireEvent.change(textarea, { target: { value: 'new desc' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    });
    await flush();
    expect(api.updatePlaylist).toHaveBeenCalledWith('p1', {
      title: 'Old',
      description: 'new desc',
      visibility: 'PUBLIC',
      coverMode: 'AUTO',
    });
    expect(api.createPlaylist).not.toHaveBeenCalled();
  });
});

describe('add to playlist', () => {
  it('create new from the picker adds the track to the created playlist, not the first one', async () => {
    const onPlaylistsChanged = vi.fn();
    const onClose = vi.fn();
    render(
      <MusicAddToPlaylistModal
        isOpen
        track={{ id: 't1', externalId: 'ext-1' }}
        onClose={onClose}
        onPlaylistsChanged={onPlaylistsChanged}
      />,
    );
    await flush();
    expect(screen.getByText('Old')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'musicUi.playlists.createNew' }));
    fireEvent.change(nameInput(), { target: { value: 'Fresh' } });
    await act(async () => {
      fireEvent.click(submitBtn());
    });
    await flush();
    expect(api.addTrackToPlaylist).toHaveBeenCalledTimes(1);
    expect(api.addTrackToPlaylist).toHaveBeenCalledWith('new-pl', 'ext-1');
    expect(api.listPlaylists).toHaveBeenCalledTimes(1); // no re-fetch to guess the new id
    expect(onPlaylistsChanged).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-pl' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('existing playlist: single add even on double tap', async () => {
    let resolveAdd;
    api.addTrackToPlaylist.mockImplementation(() => new Promise((r) => { resolveAdd = r; }));
    render(<MusicAddToPlaylistModal isOpen track={{ id: 't1', externalId: 'ext-1' }} onClose={() => {}} />);
    await flush();
    const btn = screen.getByText('Old').closest('button');
    fireEvent.click(btn);
    fireEvent.click(btn);
    await act(async () => {
      resolveAdd({ created: true });
    });
    expect(api.addTrackToPlaylist).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('musicUi.playlists.addedTrack');
  });
});

describe('modal shell', () => {
  it('renders through a portal on <body>, locks page scroll, RTL for Arabic', () => {
    lang.current = 'ar';
    const host = document.createElement('div');
    host.className = 'music';
    document.body.appendChild(host);
    render(<MusicPlaylistEditorModal isOpen onClose={() => {}} />, { container: host });
    const dialog = screen.getByRole('dialog');
    expect(host.contains(dialog)).toBe(false);
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog.getAttribute('dir')).toBe('rtl');
    expect(document.body.style.getPropertyValue('overflow')).toBe('hidden');
    host.remove();
  });

  it('Escape closes only the top-most modal', async () => {
    const closePicker = vi.fn();
    render(<MusicAddToPlaylistModal isOpen track={{ id: 't1', externalId: 'ext-1' }} onClose={closePicker} />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'musicUi.playlists.createNew' }));
    expect(screen.getByRole('heading', { name: 'musicUi.playlists.create' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(closePicker).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'musicUi.menu.addToPlaylist' })).toBeTruthy();
  });
});

describe('track context menu', () => {
  it('mobile sheet: backdrop overlay, scroll lock, all items reachable', () => {
    const prev = window.innerWidth;
    window.innerWidth = 375;
    render(
      <MusicTrackContextMenu
        isOpen
        anchorRect={{ top: 10, bottom: 30, left: 10, right: 40 }}
        track={{ id: 't1', title: 'T' }}
        onClose={() => {}}
        onAction={() => {}}
      />,
    );
    expect(document.querySelector('.musicContextMenuOverlay--sheet')).not.toBeNull();
    expect(screen.getAllByRole('menuitem').length).toBeGreaterThanOrEqual(5);
    expect(document.documentElement.style.getPropertyValue('overflow')).toBe('hidden');
    window.innerWidth = prev;
  });
});

describe('layering (z-index) regression', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const z = (file, selectorRe) => {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    const m = src.match(selectorRe);
    return m ? Number(m[1]) : NaN;
  };
  it('menu and modals sit above every music player layer and the bottom nav', () => {
    const music = fs.readFileSync(path.join(dir, 'Music.scss'), 'utf8');
    const playerLayers = [...music.matchAll(/z-index:\s*(\d+)/g)].map((m) => Number(m[1]));
    const maxPlayer = Math.max(...playerLayers);
    const menu = z('MusicModals.scss', /\$z-menu:\s*(\d+)/);
    const modal = z('MusicModals.scss', /\$z-modal:\s*(\d+)/);
    expect(maxPlayer).toBeGreaterThanOrEqual(10010); // mobile/fullscreen player present
    expect(menu).toBeGreaterThan(maxPlayer);
    expect(modal).toBeGreaterThan(maxPlayer);
    expect(menu).toBeGreaterThan(9999); // AppBottomNav
  });
});
