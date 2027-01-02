/** `messageKey` of the API (meyou-api docs/NOTIFICATIONS_CONTRACT.md) → i18n key. */
const MESSAGES = 'notifications.messages';
const TEXT_KEYS = {
  newFollower: `${MESSAGES}.newFollower`,
  newFollowerVip: `${MESSAGES}.newFollowerVip`,
  postLike: `${MESSAGES}.postLike`,
  postComment: `${MESSAGES}.postComment`,
  postCommentReply: `${MESSAGES}.postCommentReply`,
  mention: `${MESSAGES}.mention`,
  newPost: `${MESSAGES}.newPost`,
  postShare: `${MESSAGES}.postShare`,
  postSharedToUser: `${MESSAGES}.postSharedToUser`,
  giftReceived: `${MESSAGES}.giftReceived`,
  liveStarted: 'liveNotifications.started',
  liveTagged: `${MESSAGES}.liveTagged`,
  groupCallStarted: 'messenger.calls.groupVideoStarted',
  groupAudioStarted: 'messenger.calls.groupAudioStarted',
  feedbackReply: `${MESSAGES}.feedbackReply`,
  system: `${MESSAGES}.system`,
  moderationWarn: `${MESSAGES}.moderationWarn`,
  moderationSuspend: `${MESSAGES}.moderationSuspend`,
  moderationSuspendUntil: `${MESSAGES}.moderationSuspendUntil`,
  moderationStoryHidden: `${MESSAGES}.moderationStoryHidden`,
  moderationStoryHiddenUntil: `${MESSAGES}.moderationStoryHiddenUntil`,
  moderationStoryRestored: `${MESSAGES}.moderationStoryRestored`,
  moderationStoryRemoved: `${MESSAGES}.moderationStoryRemoved`,
  moderationMessageHidden: `${MESSAGES}.moderationMessageHidden`,
  moderationMessageHiddenUntil: `${MESSAGES}.moderationMessageHiddenUntil`,
  moderationMessageRestored: `${MESSAGES}.moderationMessageRestored`,
  moderationMessageRemoved: `${MESSAGES}.moderationMessageRemoved`,
  moderationVipSuspended: `${MESSAGES}.moderationVipSuspended`,
  moderationVipRestored: `${MESSAGES}.moderationVipRestored`,
  moderationVipResumed: `${MESSAGES}.moderationVipResumed`,
  moderationVipEnded: `${MESSAGES}.moderationVipEnded`,
  moderationVipPurchaseAllowed: `${MESSAGES}.moderationVipPurchaseAllowed`,
  securityRefreshReuse: `${MESSAGES}.securityRefreshReuse`,
};
const NEEDS_REASON = new Set([
  'moderationWarn',
  'moderationSuspend',
  'moderationSuspendUntil',
  'moderationStoryHidden',
  'moderationStoryHiddenUntil',
  'moderationStoryRestored',
  'moderationStoryRemoved',
  'moderationMessageHidden',
  'moderationMessageHiddenUntil',
  'moderationMessageRestored',
  'moderationMessageRemoved',
  'moderationVipSuspended',
  'moderationVipRestored',
  'moderationVipResumed',
  'moderationVipEnded',
  'moderationVipPurchaseAllowed',
]);
/** Keys whose text has a date (`until`). */
const NEEDS_UNTIL = new Set([
  'moderationSuspendUntil',
  'moderationStoryHiddenUntil',
  'moderationMessageHiddenUntil',
  'moderationVipSuspended',
]);

/** `null` when no loaded language has the text: i18next returns the key itself then. */
function translated(t, key, values) {
  const text = t(key, values);
  return text === key ? null : text;
}

/** The moment in the reader's own time zone and language; "" when it is not a date. */
function formatUntil(value, language) {
  const date = new Date(value ?? '');
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeStyle: 'short' }).format(date);
}

/**
 * The line of a mapped notification in the language of the app. The server text (`body`) is only for a `messageKey` this
 * version does not know or has no text for, or one that came without what its text needs.
 */
export function notificationText(item, t, language) {
  const { messageKey: key, messageParams: params = {}, body } = item;
  const textKey = Object.hasOwn(TEXT_KEYS, key ?? '') ? TEXT_KEYS[key] : null;
  const until = NEEDS_UNTIL.has(key) ? formatUntil(params.until, language) : '';
  const incomplete = (NEEDS_REASON.has(key) && !params.reason) || (NEEDS_UNTIL.has(key) && !until) ||
    (key?.startsWith('moderationVip') && !params.profile);

  if (!textKey || incomplete) return body || t(`${MESSAGES}.system`);
  const values = { name: params.name || t('common.user'), reason: params.reason, until, profile: params.profile };
  return translated(t, textKey, values) ?? (body || t(`${MESSAGES}.system`));
}

/** Heading above the line: only notices of the administration have one. */
export function notificationTitle(item, t) {
  if (item.messageKey === 'securityRefreshReuse')
    return translated(t, `${MESSAGES}.securityTitle`) ?? item.title;
  if (NEEDS_REASON.has(item.messageKey))
    return translated(t, `${MESSAGES}.moderationTitle`) ?? item.title;
  return null;
}
