import { subscribeChatMediaScope } from './chatMediaDeliveryCache';

/**
 * A private attachment has no URL until the API confirms the message. Meanwhile the sender sees the file from
 * this device. Object URLs live in memory only and are dropped on confirmation, logout or account switch.
 */
const active = new Set();

export function createLocalAttachment({ file, ...attachment }) {
  const url = URL.createObjectURL(file);
  active.add(url);
  return { ...attachment, url };
}

export function releaseLocalAttachments(attachments = []) {
  for (const { url } of attachments ?? []) {
    if (active.delete(url)) URL.revokeObjectURL(url);
  }
}

subscribeChatMediaScope(() => {
  for (const url of active) URL.revokeObjectURL(url);
  active.clear();
});
