import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  idempotencyKey: () => 'key-1',
  initUpload: vi.fn(),
  cloudinaryDirectUpload: vi.fn(),
  confirmUpload: vi.fn(),
  cancelUpload: vi.fn(),
  presignCover: vi.fn(),
  bindCover: vi.fn(),
  patchUpload: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), message: vi.fn() }));
vi.mock('../../services/musicUploadApi', () => ({ musicUploadApi: api }));
const t = vi.hoisted(() => (k) => k);
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));
vi.mock('sonner', () => ({ toast }));
vi.mock('../../utils/getApiErrorMessage', () => ({
  getApiErrorCode: (e) => e?.response?.data?.code ?? '',
  getApiErrorMessage: (e) => `text:${e.response.data.code}`,
}));
vi.mock('./MusicUploadModal.scss', () => ({}));

import MusicUploadModal from './MusicUploadModal';

const apiError = (code) => Object.assign(new Error('raw'), { response: { status: 409, data: { code } } });
const onClose = vi.fn();
const onCompleted = vi.fn();
const submit = () => fireEvent.submit(document.querySelector('form'));

function fill({ cover = false } = {}) {
  const [audio, image] = document.querySelectorAll('input[type=file]');
  fireEvent.change(audio, { target: { files: [new File(['a'], 'song.mp3', { type: 'audio/mpeg' })] } });
  if (cover) fireEvent.change(image, { target: { files: [new File(['i'], 'c.png', { type: 'image/png' })] } });
  const [title, artist] = document.querySelectorAll('input.musicUploadModal__input');
  fireEvent.change(title, { target: { value: 'Song' } });
  fireEvent.change(artist, { target: { value: 'Me' } });
  fireEvent.click(screen.getByRole('checkbox'));
}

beforeEach(() => {
  vi.resetAllMocks();
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  api.initUpload.mockResolvedValue({
    track: { id: 't1' },
    audioPresign: { folder: 'f', publicId: 'p' },
  });
  api.cloudinaryDirectUpload.mockResolvedValue({ secure_url: 'https://res.cloudinary.com/x' });
  api.presignCover.mockResolvedValue({ folder: 'cf', publicId: 'cp' });
});
afterEach(cleanup);

describe('MusicUploadModal: new track', () => {
  const open = () => render(<MusicUploadModal isOpen onClose={onClose} onCompleted={onCompleted} />);

  it('sends the track and the cover without an address made by the client', async () => {
    open();
    fill({ cover: true });
    submit();
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith('t1'));
    expect(api.bindCover.mock.calls[0][1]).toEqual({ coverFolder: 'cf', coverPublicId: 'cp' });
    expect(toast.success).toHaveBeenCalledWith('musicUi.upload.success');
    expect(api.cancelUpload).not.toHaveBeenCalled();
  });

  it('a failed try cancels its draft and shows only translated text', async () => {
    api.cloudinaryDirectUpload.mockRejectedValue(new Error('Cloudinary upload failed (400)'));
    open();
    fill();
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe('musicUi.upload.failed');
    expect(api.cancelUpload).toHaveBeenCalledWith('t1');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows the reason of the server by its code', async () => {
    api.initUpload.mockRejectedValue(apiError('MUSIC_UPLOAD_LIMIT'));
    open();
    fill();
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe('text:MUSIC_UPLOAD_LIMIT');
    expect(api.cancelUpload).not.toHaveBeenCalled();
  });

  it('a lost answer of confirm is a success when the server refuses to cancel', async () => {
    api.confirmUpload.mockRejectedValue(new Error('Network Error'));
    api.cancelUpload.mockRejectedValue(apiError('MUSIC_UPLOAD_STATE'));
    open();
    fill();
    submit();
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith('t1'));
  });

  it('a cover problem does not report the whole upload as failed', async () => {
    api.bindCover.mockRejectedValue(new Error('x'));
    open();
    fill({ cover: true });
    submit();
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith('t1'));
    expect(toast.message).toHaveBeenCalledWith('musicUi.upload.successNoCover');
    expect(api.cancelUpload).not.toHaveBeenCalled();
  });

  it('closing during the upload stops it and cancels the draft', async () => {
    api.cloudinaryDirectUpload.mockImplementation(
      (_p, _f, { signal }) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('stop')))),
    );
    open();
    fill();
    submit();
    await waitFor(() => expect(api.cloudinaryDirectUpload).toHaveBeenCalled());
    await act(async () => fireEvent.click(screen.getByLabelText('common.close')));
    expect(api.cancelUpload).toHaveBeenCalledWith('t1');
    expect(api.confirmUpload).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('refuses a file of another type before anything is sent', () => {
    open();
    const audio = document.querySelector('input[type=file]');
    fireEvent.change(audio, { target: { files: [new File(['a'], 'song.ogg')] } });
    expect(toast.error).toHaveBeenCalledWith('musicUi.upload.validation.audioFormat');
    expect(screen.queryByText('song.ogg')).toBeNull();
  });

  it('refuses a cover over 5 MB or of another format and keeps the one chosen before', async () => {
    open();
    fill({ cover: true });
    const image = document.querySelectorAll('input[type=file]')[1];
    const choose = (type, size) => {
      const file = new File(['i'], 'x', { type });
      Object.defineProperty(file, 'size', { value: size });
      fireEvent.change(image, { target: { files: [file] } });
    };
    choose('image/jpeg', 5 * 1024 * 1024 + 1);
    expect(toast.error).toHaveBeenLastCalledWith('musicUi.upload.validation.coverTooLarge');
    choose('image/gif', 10);
    expect(toast.error).toHaveBeenLastCalledWith('musicUi.upload.validation.coverFormat');
    submit();
    await waitFor(() => expect(api.cloudinaryDirectUpload).toHaveBeenCalledTimes(2));
    expect(api.cloudinaryDirectUpload.mock.calls[1][1].name).toBe('c.png');
  });
});

describe('MusicUploadModal: edit', () => {
  const row = { id: 't9', title: 'Old', artistName: 'Me', album: 'A', genre: 'folk', coverUrl: null };

  it('starts from the saved values and changes only the description', async () => {
    render(<MusicUploadModal isOpen edit={row} onClose={onClose} onCompleted={onCompleted} />);
    expect(document.querySelectorAll('input[type=file]')).toHaveLength(1);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText('musicUi.upload.editReviewHint')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('Old'), { target: { value: 'New' } });
    submit();
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith('t9'));
    expect(api.patchUpload.mock.calls[0].slice(0, 2)).toEqual([
      't9',
      { title: 'New', artistName: 'Me', album: 'A', genre: 'folk' },
    ]);
    expect(api.initUpload).not.toHaveBeenCalled();
    expect(api.presignCover).not.toHaveBeenCalled();
  });
});
