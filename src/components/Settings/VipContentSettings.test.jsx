import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const t = (key, values) => (values ? `${key} ${JSON.stringify(values)}` : key);
vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t, i18n: { language: 'en' } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/vipContentApi', async (original) => ({
  ...(await original()),
  vipContentApi: { overview: vi.fn(), items: vi.fn(), setMode: vi.fn(), savePicked: vi.fn() },
}));

import { vipContentApi } from '../../services/vipContentApi';
import VipContentSettings from './VipContentSettings';

const kind = (extra) => ({ mode: null, limit: null, total: 3, open: 3, exposed: 0, ...extra });
const overview = (posts) => ({ vipEnabled: true, posts: kind(posts), photos: kind(), videos: kind() });
const item = (id, open, extra) => ({ id, postId: id, text: id, url: null, thumbnailUrl: null, open, exposed: false, closedByPost: false, ...extra });
const group = (name) => screen.getByRole('group', { name: `vipContent.kind.${name}` });
const mode = (name, value) => within(group(name)).getByRole('radio', { name: `vipContent.mode.${value}` });
const box = (id) => screen.getByRole('checkbox', { name: id });
const save = () => screen.getByRole('button', { name: 'common.save' });

async function show(data = overview(), vipEnabled = true) {
  vipContentApi.overview.mockResolvedValue(data);
  render(<VipContentSettings vipEnabled={vipEnabled} />);
  await waitFor(() => expect(group('posts')).toBeTruthy());
}

beforeEach(() => {
  vi.clearAllMocks();
  vipContentApi.items.mockResolvedValue({
    items: [item('a', true), item('b', false), item('c', false, { closedByPost: true })],
    total: 3,
  });
});

describe('VipContentSettings', () => {
  it('chooses nothing by itself: without a setting no mode is selected', async () => {
    await show();
    expect(screen.getAllByRole('radio').filter((radio) => radio.checked)).toHaveLength(0);
    expect(screen.getAllByRole('radio')).toHaveLength(12);
  });

  it('closes everything only after a confirmation, for one kind', async () => {
    await show();
    vipContentApi.setMode.mockResolvedValue(overview({ mode: 'NONE', open: 0 }));
    fireEvent.click(mode('posts', 'NONE'));
    expect(vipContentApi.setMode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'vipContent.confirm.yes' }));
    await waitFor(() => expect(mode('posts', 'NONE').checked).toBe(true));
    expect(vipContentApi.setMode).toHaveBeenCalledExactlyOnceWith('posts', { mode: 'NONE' });
  });

  it('«only N»: the owner picks the items, counts them and cannot go over the number', async () => {
    await show(overview({ open: 1 }));
    fireEvent.click(mode('posts', 'LIMIT'));
    await waitFor(() => expect(box('a').checked).toBe(true));
    expect(box('b').checked).toBe(false);
    expect(box('vipContent.picker.closedByPost').disabled).toBe(true);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '1' } });
    fireEvent.click(box('b'));
    expect(screen.getByText('vipContent.picker.selectedOf {"count":2,"limit":1}')).toBeTruthy();
    expect(save().disabled).toBe(true);
    fireEvent.click(box('a'));
    vipContentApi.savePicked.mockResolvedValue(overview({ mode: 'LIMIT', limit: 1, open: 1 }));
    fireEvent.click(save());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(vipContentApi.savePicked).toHaveBeenCalledWith('posts', { mode: 'LIMIT', limit: 1, open: ['b'], close: ['a'] });
  });

  it('after «deselect all» exactly the picked items stay open', async () => {
    await show(overview({ mode: 'SELECTED', open: 2 }));
    fireEvent.click(within(group('posts')).getByRole('button', { name: 'vipContent.choose' }));
    await waitFor(() => expect(box('a').checked).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'vipContent.picker.clear' }));
    fireEvent.click(box('b'));
    vipContentApi.savePicked.mockResolvedValue(overview());
    fireEvent.click(save());
    await waitFor(() => expect(vipContentApi.savePicked).toHaveBeenCalled());
    expect(vipContentApi.savePicked.mock.calls[0][1]).toEqual({ mode: 'SELECTED', limit: undefined, only: ['b'] });
  });

  it('with VIP off closed items can only be opened', async () => {
    await show(overview({ open: 1 }), false);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    fireEvent.click(within(group('posts')).getByRole('button', { name: 'vipContent.choose' }));
    await waitFor(() => expect(box('a').disabled).toBe(true));
    expect(save().disabled).toBe(true);
    fireEvent.click(box('b'));
    expect(save().disabled).toBe(false);
  });

  it('says honestly which files were public before', async () => {
    await show(overview({ mode: 'NONE', open: 0, exposed: 2 }));
    expect(screen.getByRole('note').textContent).toBe('vipContent.exposed {"count":2}');
  });

  it('a failed load shows an error and a retry, not zeros', async () => {
    vipContentApi.overview.mockRejectedValueOnce(new Error('down')).mockResolvedValue(overview());
    render(<VipContentSettings vipEnabled />);
    fireEvent.click(await screen.findByRole('button', { name: 'common.retry' }));
    await waitFor(() => expect(group('posts')).toBeTruthy());
  });
});
