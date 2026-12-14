import { api, apiPath } from './api';
import { dedupeAsync } from '../utils/dedupeAsync';
import {
  getChatMediaDeliveryScope,
  subscribeChatMediaScope,
} from '../utils/chatMediaDeliveryCache';
import { ChatImageUploadError, prepareChatImageForUpload } from '../utils/chatImageOptimize';
import { resolveVoiceAttachmentDurationForApi } from '../utils/audioDuration';
import {
  chatR2FileName,
  findChatR2TypeRule,
  isConvertibleChatImage,
  resolveChatR2Mime,
} from '../utils/chatR2FileType';

/**
 * Private chat uploads: config → intent → PUT to a signed link → complete.
 * Contract: meyou-api docs/CHAT_R2_FOUNDATION.md. An error here never falls back to a public upload.
 * Signed links live only in memory and are never logged.
 */
const CONFIG_TTL_MS = 60_000;
const STEP_RETRY_DELAYS_MS = [1000, 3000];
const COMPLETE_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 8000];
/** No progress and no answer for this long = dead connection. */
const PUT_STALL_MS = 120_000;
/**
 * A link lives 15 min and the whole file must arrive in that time: Cloudflare hands the request to the Worker,
 * which checks the expiry, only after the last byte. So an older link is not used for a new try, and a PUT
 * refused after this long was too slow. Measured by the local clock, which may differ from the server's.
 */
const LINK_REUSE_MS = 5 * 60_000;
const SLOW_PUT_MS = 10 * 60_000;
/** The API accepts a finished upload for 24 h after `completeBefore`; keep an hour of reserve. */
const SEND_WINDOW_MS = 23 * 60 * 60 * 1000;

let configCache = null;
/** Upload state per picked file, so "send again" continues instead of uploading twice. */
let uploads = new WeakMap();

subscribeChatMediaScope(() => {
  configCache = null;
  uploads = new WeakMap();
});

export class ChatUploadError extends Error {
  /** @param {string} code i18n key under `errors.<code>` */
  constructor(code, extra = {}) {
    super(code);
    this.name = 'ChatUploadError';
    this.code = code;
    Object.assign(this, extra);
  }
}

export function isUploadCancelled(err) {
  return err?.code === 'UPLOAD_CANCELLED' || err?.code === 'ERR_CANCELED' || err?.name === 'AbortError';
}

function throwIfCancelled(signal) {
  if (signal?.aborted) throw new ChatUploadError('UPLOAD_CANCELLED');
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ChatUploadError('UPLOAD_CANCELLED'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal?.aborted) onAbort();
    else signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function apiCode(err) {
  return err?.response?.data?.code ?? '';
}

/** Network problem or a temporary server answer. Never a 429: its waiting time belongs to the user. */
function isTemporary(err) {
  if (isUploadCancelled(err)) return false;
  const status = err?.response?.status;
  if (status == null) return !(err instanceof ChatUploadError) && !err?.isTransientAuthError;
  return status >= 500 && apiCode(err) !== 'CHAT_R2_DISABLED';
}

async function withRetries(run, { delays, signal, shouldRetry = isTemporary }) {
  for (let attempt = 0; ; attempt += 1) {
    throwIfCancelled(signal);
    try {
      return await run();
    } catch (err) {
      if (attempt >= delays.length || !shouldRetry(err)) throw err;
      await wait(delays[attempt], signal);
    }
  }
}

/**
 * Whether this user uploads to private storage. A backend without the endpoint (404) means "no".
 * Any other error is thrown: an unknown answer must not turn into a public upload.
 */
export async function getChatR2UploadConfig() {
  const scope = getChatMediaDeliveryScope();
  if (configCache?.scope === scope && configCache.until > Date.now()) return configCache.value;

  return dedupeAsync(`chat-r2-config:${scope}`, async () => {
    let value;
    try {
      const { data } = await withRetries(() => api.get(apiPath('/uploads/chat-r2/config')), {
        delays: STEP_RETRY_DELAYS_MS,
      });
      value = data?.enabled === true ? data : { enabled: false };
    } catch (err) {
      if (err?.response?.status !== 404) throw err;
      value = { enabled: false };
    }
    if (getChatMediaDeliveryScope() === scope) {
      configCache = { scope, value, until: Date.now() + CONFIG_TTL_MS };
    }
    return value;
  });
}

async function convertImage(file, mime, options) {
  const typed = file.type === mime ? file : new File([file], file.name, { type: mime });
  return prepareChatImageForUpload(typed, {
    onProgress: (phase) => options.onImagePrepare?.(phase),
    convert: isConvertibleChatImage(mime),
  });
}

/** Checks type and size against the config and converts photos the API or other browsers cannot use. */
async function prepareFile(file, config, options) {
  const mime = resolveChatR2Mime(file);
  let prepared = file;
  let rule = findChatR2TypeRule(config, mime);

  if (isConvertibleChatImage(mime) || rule?.kind === 'image') {
    try {
      prepared = await convertImage(file, mime, options);
      rule = findChatR2TypeRule(config, resolveChatR2Mime(prepared));
    } catch (err) {
      // This browser cannot decode the photo (HEIC in Chrome). The API accepts it as it is.
      const canSendOriginal =
        rule && err instanceof ChatImageUploadError && err.code === 'CHAT_IMAGE_OPTIMIZE_FAILED';
      if (!canSendOriginal) throw err;
    }
  }

  if (!rule) throw new ChatUploadError('ATTACHMENT_TYPE_NOT_ALLOWED');
  if (prepared.size > rule.maxBytes) {
    throw new ChatUploadError('ATTACHMENT_TOO_LARGE', {
      maxMb: Math.floor(rule.maxBytes / (1024 * 1024)),
    });
  }
  return { file: prepared, rule, mimeType: resolveChatR2Mime(prepared) };
}

async function createIntent(record, signal) {
  const { data } = await withRetries(
    () =>
      api.post(
        apiPath('/uploads/chat-r2/intents'),
        { mimeType: record.mimeType, size: record.file.size, kind: record.rule.kind },
        { signal },
      ),
    { delays: STEP_RETRY_DELAYS_MS, signal },
  );
  return data;
}

/** Plain XHR: upload progress is needed, and the API client would add the user's token to the request. */
function putFile(intent, file, { signal, onProgress }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let stallTimer = null;

    const finish = (settle, value) => {
      clearTimeout(stallTimer);
      signal?.removeEventListener('abort', onAbort);
      settle(value);
    };
    const onAbort = () => {
      xhr.abort();
      finish(reject, new ChatUploadError('UPLOAD_CANCELLED'));
    };
    const networkError = () => {
      const err = new Error('Network Error');
      err.code = 'ERR_NETWORK';
      return err;
    };
    const armStallTimer = () => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        xhr.abort();
        finish(reject, networkError());
      }, PUT_STALL_MS);
    };

    xhr.open(intent.method || 'PUT', intent.uploadUrl);
    for (const [name, value] of Object.entries(intent.headers ?? {})) {
      xhr.setRequestHeader(name, value);
    }
    xhr.upload.onprogress = (event) => {
      armStallTimer();
      if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      // 412: the object is already there — an earlier try arrived but its answer was lost.
      if ((xhr.status >= 200 && xhr.status < 300) || xhr.status === 412) {
        finish(resolve);
        return;
      }
      const err = new Error('MEDIA_UPLOAD_FAILED');
      err.response = { status: xhr.status, data: { code: 'MEDIA_UPLOAD_FAILED' } };
      finish(reject, err);
    };
    xhr.onerror = () => finish(reject, networkError());

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    armStallTimer();
    xhr.send(file);
  });
}

function isLinkOld(record) {
  return Date.now() - record.intentAt > LINK_REUSE_MS;
}

async function putWithFreshLink(record, options) {
  let refused = false;
  for (;;) {
    if (!record.intent || isLinkOld(record)) {
      record.intent = await createIntent(record, options.signal);
      record.intentAt = Date.now();
    }
    let startedAt = 0;
    try {
      await withRetries(
        () => {
          startedAt = Date.now();
          return putFile(record.intent, record.file, options);
        },
        {
          delays: STEP_RETRY_DELAYS_MS,
          signal: options.signal,
          shouldRetry: (err) => isTemporary(err) && !isLinkOld(record),
        },
      );
      record.stored = true;
      return;
    } catch (err) {
      const isRefused = err?.response?.status === 403;
      if (isRefused && Date.now() - startedAt > SLOW_PUT_MS) {
        record.intent = null;
        throw new ChatUploadError('UPLOAD_EXPIRED');
      }
      if (refused || !(isRefused || (isTemporary(err) && isLinkOld(record)))) throw err;
      refused = true;
      record.intent = null;
    }
  }
}

async function completeUpload(record, signal) {
  await withRetries(
    () =>
      api.post(
        apiPath(`/uploads/chat-r2/intents/${encodeURIComponent(record.intent.intentId)}/complete`),
        undefined,
        { signal },
      ),
    {
      delays: COMPLETE_RETRY_DELAYS_MS,
      signal,
      shouldRetry: (err) => isTemporary(err) || apiCode(err) === 'UPLOAD_NOT_FINISHED',
    },
  );
  record.completed = true;
}

function canSendStill(record) {
  const completeBefore = Date.parse(record.intent?.completeBefore);
  return !Number.isFinite(completeBefore) || Date.now() < completeBefore + SEND_WINDOW_MS;
}

function toResult(record) {
  const { file, rule, source, intent } = record;
  const duration = resolveVoiceAttachmentDurationForApi(source.voiceDurationSec ?? source.durationSec);
  const fileName = chatR2FileName(file.name, rule.mimeType);
  return {
    kind: rule.kind,
    attachment: {
      uploadIntentId: intent.intentId,
      ...(fileName ? { fileName } : {}),
      ...(duration != null ? { duration } : {}),
    },
    local: {
      file,
      mimeType: rule.mimeType,
      fileName,
      size: file.size,
      ...(duration != null ? { duration } : {}),
    },
  };
}

/**
 * @param {File} source
 * @param {object} config answer of `getChatR2UploadConfig()` with `enabled: true`
 * @param {{ signal?: AbortSignal, onProgress?: (share: number) => void,
 *   onImagePrepare?: (phase: 'decode' | 'optimize') => void }} [options]
 */
export async function uploadChatR2File(source, config, options = {}) {
  // Logout or another account stops the upload: the intent belongs to the user who started it.
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  const unsubscribe = subscribeChatMediaScope(abort);
  const signal = controller.signal;

  try {
    throwIfCancelled(signal);
    let record = uploads.get(source);
    if (record?.completed && !canSendStill(record)) record = null;
    if (!record) {
      const prepared = await prepareFile(source, config, options);
      throwIfCancelled(signal);
      record = { source, ...prepared, intent: null, stored: false, completed: false };
      uploads.set(source, record);
    }

    if (!record.stored) {
      await putWithFreshLink(record, { signal, onProgress: options.onProgress });
    }
    options.onProgress?.(1);
    if (!record.completed) await completeUpload(record, signal);
    return toResult(record);
  } catch (err) {
    if (isUploadCancelled(err)) throw new ChatUploadError('UPLOAD_CANCELLED');
    if (apiCode(err) === 'CHAT_R2_DISABLED') configCache = null;
    // The server's final word about this upload: the next try must start from the beginning.
    if ([404, 409, 410, 422].includes(err?.response?.status)) uploads.delete(source);
    throw err;
  } finally {
    unsubscribe();
    options.signal?.removeEventListener('abort', abort);
  }
}

/** The file went out with a message: one upload belongs to exactly one message. */
export function forgetChatR2Upload(source) {
  uploads.delete(source);
}

/** @internal tests only */
export function __resetChatR2UploadsForTests() {
  configCache = null;
  uploads = new WeakMap();
}
