import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('./api', () => ({ api, apiPath: (p) => p }));
const prepareImage = vi.hoisted(() => vi.fn());
vi.mock('../utils/chatImageOptimize', async (original) => ({
  ...(await original()),
  prepareChatImageForUpload: prepareImage,
}));

import { __resetChatR2UploadsForTests, getChatR2UploadConfig, uploadChatR2File } from './chatR2UploadApi';
import { uploadMessageAttachment } from './messageMediaUploadApi';
import { setChatMediaDeliveryScope } from '../utils/chatMediaDeliveryCache';
import { ChatImageUploadError } from '../utils/chatImageOptimize';

const CONFIG = {
  enabled: true,
  types: [
    { mimeType: 'application/pdf', aliases: [], kind: 'file', maxBytes: 100 },
    { mimeType: 'image/jpeg', aliases: ['image/jpg'], kind: 'image', maxBytes: 100 },
    { mimeType: 'image/heic', aliases: [], kind: 'image', maxBytes: 100 },
    { mimeType: 'video/mp4', aliases: ['video/x-m4v'], kind: 'video', maxBytes: 100 },
    { mimeType: 'audio/webm', aliases: [], kind: 'audio', maxBytes: 100 },
  ],
};
const httpError = (status, code, details) => ({ response: { status, data: { code, details } } });
const pdf = () => new File(['pdf'], 'a.pdf', { type: 'application/pdf' });

let puts;
/** Answers of the storage, one per PUT: a status, 'network', or 'hang'. */
let answers;
class FakeXhr {
  constructor() {
    this.upload = {};
    this.headers = {};
    puts.push(this);
  }
  open(method, url) {
    Object.assign(this, { method, url });
  }
  setRequestHeader(name, value) {
    this.headers[name] = value;
  }
  send(body) {
    this.body = body;
    const answer = answers.shift() ?? 200;
    if (answer === 'hang') return;
    queueMicrotask(() => {
      if (this.aborted) return;
      this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 });
      if (answer === 'network') return this.onerror();
      this.status = answer;
      this.onload();
    });
  }
  abort() {
    this.aborted = true;
  }
}

let intents;
let completeAnswers;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  puts = [];
  answers = [];
  intents = 0;
  completeAnswers = [];
  __resetChatR2UploadsForTests();
  setChatMediaDeliveryScope('user-a');
  prepareImage.mockReset().mockImplementation(async (f) => f);
  api.get.mockReset().mockResolvedValue({ data: CONFIG });
  api.post.mockReset().mockImplementation(async (path) => {
    if (path.endsWith('/complete')) {
      const next = completeAnswers.shift();
      if (next) throw next;
      return { data: { status: 'UPLOADED' } };
    }
    intents += 1;
    return {
      data: {
        intentId: `intent-${intents}`,
        uploadUrl: `https://storage.test/${intents}`,
        method: 'PUT',
        headers: { 'Content-Type': 'canonical/type' },
        uploadUrlExpiresAt: new Date(Date.now() + 900_000).toISOString(),
        completeBefore: new Date(Date.now() + 1_800_000).toISOString(),
      },
    };
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Runs through the back-off pauses and returns the outcome. */
async function settle(promise) {
  const outcome = promise.then(
    (value) => ({ value }),
    (error) => ({ error }),
  );
  await vi.advanceTimersByTimeAsync(60_000);
  return outcome;
}

describe('choice of the storage', () => {
  it('asks once per minute and again for another account', async () => {
    await getChatR2UploadConfig();
    await getChatR2UploadConfig();
    expect(api.get).toHaveBeenCalledTimes(1);
    setChatMediaDeliveryScope('user-b');
    await getChatR2UploadConfig();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('treats a backend without the endpoint as "off"', async () => {
    api.get.mockRejectedValue(httpError(404, 'NOT_FOUND'));
    expect(await getChatR2UploadConfig()).toEqual({ enabled: false });
  });

  it('does not use the public upload when the answer is unknown', async () => {
    api.get.mockRejectedValue(httpError(503, 'SERVICE_UNAVAILABLE'));
    const { error } = await settle(uploadMessageAttachment(pdf()));
    expect(error.response.status).toBe(503);
    expect(api.get.mock.calls.every(([path]) => path === '/uploads/chat-r2/config')).toBe(true);
  });

  it('does not use the public upload after an R2 error', async () => {
    answers = [400];
    const { error } = await settle(uploadMessageAttachment(pdf()));
    expect(error.response.data.code).toBe('MEDIA_UPLOAD_FAILED');
    expect(api.get.mock.calls.every(([path]) => path === '/uploads/chat-r2/config')).toBe(true);
  });

  it('keeps Cloudinary for a user without R2', async () => {
    api.get.mockImplementation(async (path) =>
      path.includes('chat-r2')
        ? { data: { enabled: false } }
        : {
            data: {
              uploadUrl: 'https://cloud.test/upload',
              uploadFields: { signature: 's' },
            },
          },
    );
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ secure_url: 'https://cloud.test/a.pdf' }),
    })));
    const result = await uploadMessageAttachment(pdf());
    expect(result.attachment.url).toBe('https://cloud.test/a.pdf');
    expect(result.local).toBeNull();
    expect(puts).toHaveLength(0);
  });
});

describe('uploadChatR2File', () => {
  it('declares type and size, sends exactly the returned headers and no own credentials', async () => {
    const progress = vi.fn();
    const { value } = await settle(uploadChatR2File(pdf(), CONFIG, { onProgress: progress }));
    expect(api.post.mock.calls[0][1]).toEqual({ mimeType: 'application/pdf', size: 3, kind: 'file' });
    expect(puts[0].headers).toEqual({ 'Content-Type': 'canonical/type' });
    expect(progress).toHaveBeenCalledWith(0.5);
    expect(value.attachment).toEqual({ uploadIntentId: 'intent-1', fileName: 'a.pdf' });
    expect(value.attachment).not.toHaveProperty('url');
  });

  it('refuses a type outside the list and a file over the limit before any request', async () => {
    const zip = new File(['x'], 'a.zip', { type: 'application/zip' });
    expect((await settle(uploadChatR2File(zip, CONFIG))).error.code).toBe('ATTACHMENT_TYPE_NOT_ALLOWED');
    const big = new File(['x'.repeat(101)], 'a.pdf', { type: 'application/pdf' });
    expect((await settle(uploadChatR2File(big, CONFIG))).error.code).toBe('ATTACHMENT_TOO_LARGE');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('converts BMP and sends the original HEIC when the browser cannot decode it', async () => {
    prepareImage.mockResolvedValueOnce(new File(['jpg'], 'a-optimized.jpg', { type: 'image/jpeg' }));
    const bmp = await settle(uploadChatR2File(new File(['b'], 'a.bmp', { type: 'image/bmp' }), CONFIG));
    expect(prepareImage.mock.calls[0][1].convert).toBe(true);
    expect(bmp.value.attachment.fileName).toBe('a-optimized.jpg');

    prepareImage.mockRejectedValueOnce(new ChatImageUploadError('CHAT_IMAGE_OPTIMIZE_FAILED'));
    const heic = await settle(uploadChatR2File(new File(['h'], 'a.heic'), CONFIG));
    expect(heic.value.attachment.fileName).toBe('a.heic');
    expect(api.post.mock.calls.at(-2)[1].mimeType).toBe('image/heic');
  });

  it('repeats the PUT after a network error and accepts 412 as "already stored"', async () => {
    answers = ['network', 412];
    const { value } = await settle(uploadChatR2File(pdf(), CONFIG));
    expect(value.attachment.uploadIntentId).toBe('intent-1');
    expect(puts).toHaveLength(2);
    expect(intents).toBe(1);
  });

  it('takes one new link after 403 and then gives up', async () => {
    answers = [403, 403, 200];
    const { error } = await settle(uploadChatR2File(pdf(), CONFIG));
    expect(error.response.status).toBe(403);
    expect(puts).toHaveLength(2);
    expect(intents).toBe(2);
  });

  it('does not send a slow file twice when the link ended during the upload', async () => {
    answers = ['hang'];
    const upload = uploadChatR2File(pdf(), CONFIG).catch((e) => e);
    for (let minute = 0; minute < 16; minute += 1) {
      await vi.advanceTimersByTimeAsync(60_000);
      puts[0].upload.onprogress({ lengthComputable: true, loaded: minute, total: 16 });
    }
    puts[0].status = 403;
    puts[0].onload();
    expect((await upload).code).toBe('UPLOAD_EXPIRED');
    expect(puts).toHaveLength(1);
  });

  it('takes a new link instead of an old one for the next try', async () => {
    const file = pdf();
    const controller = new AbortController();
    answers = ['hang'];
    const first = uploadChatR2File(file, CONFIG, { signal: controller.signal }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await first;
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    const { value } = await settle(uploadChatR2File(file, CONFIG));
    expect(value.attachment.uploadIntentId).toBe('intent-2');
  });

  it('waits for the storage in complete, but with a limit', async () => {
    completeAnswers = [httpError(409, 'UPLOAD_NOT_FINISHED'), httpError(503, 'CHAT_MEDIA_UNAVAILABLE')];
    expect((await settle(uploadChatR2File(pdf(), CONFIG))).value).toBeTruthy();

    api.post.mockClear();
    completeAnswers = Array(20).fill(httpError(503, 'CHAT_MEDIA_UNAVAILABLE'));
    const { error } = await settle(uploadChatR2File(pdf(), CONFIG));
    expect(error.response.status).toBe(503);
    expect(api.post.mock.calls.filter(([p]) => p.endsWith('/complete'))).toHaveLength(6);
  });

  it('continues a failed upload without sending the file again', async () => {
    const file = pdf();
    completeAnswers = Array(6).fill(httpError(503, 'CHAT_MEDIA_UNAVAILABLE'));
    expect((await settle(uploadChatR2File(file, CONFIG))).error).toBeTruthy();
    const { value } = await settle(uploadChatR2File(file, CONFIG));
    expect(value.attachment.uploadIntentId).toBe('intent-1');
    expect(puts).toHaveLength(1);

    // Already complete (another file of the message failed): no request at all.
    api.post.mockClear();
    await settle(uploadChatR2File(file, CONFIG));
    expect(api.post).not.toHaveBeenCalled();
  });

  it('does not repeat a content refusal or a 429', async () => {
    completeAnswers = [httpError(422, 'ATTACHMENT_CONTENT_MISMATCH')];
    expect((await settle(uploadChatR2File(pdf(), CONFIG))).error.response.status).toBe(422);
    expect(api.post).toHaveBeenCalledTimes(2);

    api.post.mockReset().mockRejectedValue(httpError(429, 'RATE_LIMITED', { retryAfterSeconds: 30 }));
    expect((await settle(uploadChatR2File(pdf(), CONFIG))).error.response.status).toBe(429);
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it('stops on cancel and reuses the same intent for the next try', async () => {
    const file = pdf();
    const controller = new AbortController();
    answers = ['hang'];
    const first = uploadChatR2File(file, CONFIG, { signal: controller.signal }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    expect((await first).code).toBe('UPLOAD_CANCELLED');
    expect(puts[0].aborted).toBe(true);

    const { value } = await settle(uploadChatR2File(file, CONFIG));
    expect(value.attachment.uploadIntentId).toBe('intent-1');
    expect(intents).toBe(1);
  });

  it('stops when the user logs out or changes the account', async () => {
    answers = ['hang'];
    const upload = uploadChatR2File(pdf(), CONFIG).catch((e) => e);
    await vi.advanceTimersByTimeAsync(0);
    setChatMediaDeliveryScope('user-b');
    expect((await upload).code).toBe('UPLOAD_CANCELLED');
    expect(puts[0].aborted).toBe(true);
  });

  it('gives up on a connection without any progress', async () => {
    answers = ['hang', 200];
    const upload = uploadChatR2File(pdf(), CONFIG);
    await vi.advanceTimersByTimeAsync(122_000);
    expect((await upload).attachment.uploadIntentId).toBe('intent-1');
    expect(puts).toHaveLength(2);
  });
});
