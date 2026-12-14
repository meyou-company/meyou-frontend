import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k) => k }) }));
const fetchDelivery = vi.hoisted(() => vi.fn());
vi.mock('../../services/chatMediaDeliveryApi.js', () => ({ fetchChatAttachmentDelivery: fetchDelivery }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError } }));

import MessageAttachments from './MessageAttachments.jsx';
import { clearChatMediaDeliveryCache } from '../../utils/chatMediaDeliveryCache.js';

const privateAtt = (extra) => ({ id: 'att-1', url: '', protectedDelivery: true, ...extra });
const link = (url) => ({
  deliveryUrl: url,
  expiresInSeconds: 300,
  refreshAfterSeconds: 240,
  cdnEnforcesExpiry: true,
});

let seen;
beforeEach(() => {
  seen = [];
  clearChatMediaDeliveryCache();
  fetchDelivery.mockReset().mockResolvedValue(link('https://files.test/1'));
  toastError.mockReset();
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb) {
      this.cb = cb;
    }
    observe(node) {
      seen.push(() => this.cb([{ isIntersecting: true, target: node }]));
    }
    disconnect() {}
  });
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

const show = (attachments) =>
  render(<MessageAttachments attachments={attachments} conversationId="conv" />);
const scrollIntoView = () => act(async () => seen.forEach((fn) => fn()));

describe('private attachment of a message', () => {
  it('asks for the link only when the picture comes on screen', async () => {
    show([privateAtt({ mimeType: 'image/png', fileName: 'a.png' })]);
    expect(fetchDelivery).not.toHaveBeenCalled();
    await scrollIntoView();
    expect(fetchDelivery).toHaveBeenCalledWith('conv', 'att-1');
    expect(screen.getByAltText('a.png').getAttribute('src')).toBe('https://files.test/1');
  });

  it('shows Cloudinary and private files of one message side by side', async () => {
    const { container } = show([
      { id: 'old', url: 'https://cdn.test/old.mp4', mimeType: 'video/mp4' },
      privateAtt({ mimeType: 'video/mp4' }),
    ]);
    await scrollIntoView();
    expect([...container.querySelectorAll('video')].map((v) => v.getAttribute('src'))).toEqual([
      'https://cdn.test/old.mp4',
      'https://files.test/1',
    ]);
    expect(fetchDelivery).toHaveBeenCalledTimes(1);
  });

  it('shows a PDF sent together with a photo as a document', async () => {
    render(
      <MessageAttachments
        messageType="IMAGE"
        conversationId="conv"
        attachments={[
          privateAtt({ mimeType: 'application/pdf', fileName: 'a.pdf' }),
          { url: 'blob:test', mimeType: 'application/pdf', fileName: 'sending.pdf' },
        ]}
      />,
    );
    await scrollIntoView();
    expect(screen.queryByRole('img')).toBeNull();
    expect(fetchDelivery).not.toHaveBeenCalled();
    expect(screen.getByRole('button').textContent).toContain('a.pdf');
    expect(screen.getByRole('link').textContent).toContain('sending.pdf');
  });

  it('offers the file when the new link fails too (format this browser cannot play)', async () => {
    const { container } = show([privateAtt({ mimeType: 'video/quicktime', fileName: 'a.mov' })]);
    await scrollIntoView();
    fetchDelivery.mockResolvedValue(link('https://files.test/2'));
    await act(async () => fireEvent.error(container.querySelector('video')));
    expect(container.querySelector('video').getAttribute('src')).toBe('https://files.test/2');
    await act(async () => fireEvent.error(container.querySelector('video')));
    expect(fetchDelivery).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button').textContent).toContain('a.mov');
  });

  it('renews the link of a player whose refresh failed and whose link is over', async () => {
    vi.useFakeTimers();
    try {
      const { container } = show([privateAtt({ mimeType: 'video/mp4' })]);
      await scrollIntoView();
      fetchDelivery.mockRejectedValue({ response: { status: 503, data: {} } });
      await act(async () => vi.advanceTimersByTimeAsync(400_000));
      // Still on screen: the buffered part can be watched.
      expect(container.querySelector('video').getAttribute('src')).toBe('https://files.test/1');
      fetchDelivery.mockResolvedValue(link('https://files.test/2'));
      await act(async () => {
        fireEvent.error(container.querySelector('video'));
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(container.querySelector('video').getAttribute('src')).toBe('https://files.test/2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses a foreign attachment without a retry button', async () => {
    fetchDelivery.mockRejectedValue({ response: { status: 404, data: {} } });
    show([privateAtt({ mimeType: 'image/png' })]);
    await scrollIntoView();
    expect(screen.getByText('messenger.attachmentDeliveryDenied')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('downloads a document under its own name and renews an expired link once', async () => {
    const statuses = [403, 200];
    const fetchMock = vi.fn(async () => {
      const status = statuses.shift();
      return { status, ok: status === 200, blob: async () => new Blob(['12345']) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function save() {
      click.saved = this.download;
    });
    show([privateAtt({ mimeType: 'text/plain', fileName: 'нотатки.txt', size: 5 })]);
    expect(fetchDelivery).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(click.saved).toBe('нотатки.txt'));
    expect(fetchDelivery).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'omit', cache: 'no-store' });
    click.mockRestore();
  });

  it('does not save a file that is shorter than the API says', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200, ok: true, blob: async () => new Blob(['1']) })));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    show([privateAtt({ mimeType: 'text/plain', fileName: 'a.txt', size: 5 })]);
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('messenger.attachmentDownloadFailed'));
    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
  });
});
