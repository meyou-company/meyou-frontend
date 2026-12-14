import { loadChatAttachmentDelivery } from './chatMediaDeliveryCache';

const PDF_MIME = 'application/pdf';
/** The saved / opened copy must outlive the click; the browser needs it only to start. */
const BLOB_URL_LIFETIME_MS = 5 * 60_000;

async function getLink(conversationId, attachmentId, force) {
  const entry = await loadChatAttachmentDelivery(conversationId, attachmentId, { force });
  if (entry.status === 'ready' && entry.deliveryUrl) return entry.deliveryUrl;
  const err = new Error('ATTACHMENT_LINK_UNAVAILABLE');
  err.accessDenied = Boolean(entry.error?.nonRetryable);
  throw err;
}

async function fetchFile(conversationId, attachment) {
  for (const force of [false, true]) {
    const url = await getLink(conversationId, attachment.id, force);
    const response = await fetch(url, { credentials: 'omit', cache: 'no-store' });
    // The link expired or was signed with a key that is gone: one new link, then give up.
    if (response.status === 403 && !force) continue;
    if (!response.ok) break;
    const data = await response.blob();
    // Content-Length may be absent; the size from the API tells whether the file is whole.
    const expected = Number(attachment.size);
    if (expected > 0 && data.size !== expected) break;
    return data.slice(0, data.size, attachment.mimeType || 'application/octet-stream');
  }
  throw new Error('ATTACHMENT_DOWNLOAD_FAILED');
}

function saveFile(url, fileName) {
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName || 'file';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/**
 * Opens a private PDF in a new tab, saves any other file under its own name. The file is fetched first:
 * a signed link has no file name in it and must not stay in the browser history.
 */
export async function openChatAttachmentFile({ conversationId, attachment }) {
  // A tab can be opened only during the click itself, before the file is here.
  const tab = attachment.mimeType === PDF_MIME ? window.open('', '_blank') : null;
  if (tab) tab.opener = null;
  try {
    const file = await fetchFile(conversationId, attachment);
    const url = URL.createObjectURL(file);
    setTimeout(() => URL.revokeObjectURL(url), BLOB_URL_LIFETIME_MS);
    if (tab && !tab.closed) tab.location.replace(url);
    else if (!tab) saveFile(url, attachment.fileName);
  } catch (err) {
    tab?.close();
    throw err;
  }
}
