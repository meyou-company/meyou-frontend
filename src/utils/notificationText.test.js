import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { changeLanguage, i18n, initI18n } from '../i18n';
import { SUPPORTED_LOCALES } from '../i18n/config';
import { mapNotification } from '../services/notificationMapper';
import { notificationText, notificationTitle } from './notificationText';

const actor = { id: 'u', firstName: 'Ana', lastName: 'B', username: 'ana' };
const UNTIL = '2027-01-15T12:00:00.000Z';
const text = (n) => notificationText(mapNotification(n), i18n.t, i18n.language);
const title = (n) => notificationTitle(mapNotification(n), i18n.t);
const system = (messageKey, messageParams = {}, rest = {}) => ({
  id: '1',
  type: 'SYSTEM',
  actor: null,
  messageKey,
  messageParams,
  body: 'Серверный текст',
  ...rest,
});

const NAMED = [
  'newFollower',
  'newFollowerVip',
  'postLike',
  'postComment',
  'postCommentReply',
  'mention',
  'newPost',
  'postShare',
  'postSharedToUser',
  'giftReceived',
  'liveStarted',
  'liveTagged',
];
const PLAIN = [
  'feedbackReply',
  'groupCallStarted',
  'groupAudioStarted',
  'system',
  'securityRefreshReuse',
];

beforeAll(() => initI18n('en'));

describe.each(SUPPORTED_LOCALES)('every messageKey of the contract in %s', (locale) => {
  beforeAll(() => changeLanguage(locale));

  it('has its own text, never the one of the server or the key', () => {
    const seen = new Set();
    for (const messageKey of [...NAMED, ...PLAIN]) {
      const s = text({
        id: '1',
        type: 'LIKE',
        actor,
        messageKey,
        messageParams: { name: 'Zed' },
        body: 'Серверный текст',
      });
      expect(s, messageKey).not.toContain('Серверный');
      expect(s, messageKey).not.toMatch(/\{\{|notifications\.|messenger\./);
      if (NAMED.includes(messageKey)) expect(s, messageKey).toContain('Zed');
      seen.add(s);
    }
    expect(seen.size).toBe(NAMED.length + PLAIN.length);
  });

  it('warnings: localized text and date, the reason as it was typed', () => {
    const reason = 'Спам <b>{{name}}</b>';
    for (const key of ['moderationWarn', 'moderationSuspend', 'moderationSuspendUntil']) {
      const s = text(system(key, { reason, until: UNTIL }));
      expect(s).toContain(reason);
      expect(s).not.toContain('Серверный');
      expect(title(system(key, { reason, until: UNTIL }))).toBeTruthy();
    }
    const s = text(system('moderationSuspendUntil', { reason, until: UNTIL }));
    expect(s).toContain(
      new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(
        new Date(UNTIL)
      )
    );
    expect(s).not.toContain(UNTIL);
  });

  it('decisions about paid VIP access: whose profile, the reason, the end of a suspension', () => {
    const params = { reason: 'Погрози', until: UNTIL, profile: 'Ana Lee' };
    const seen = new Set();
    for (const kind of ['Suspended', 'Restored', 'Resumed', 'Ended', 'PurchaseAllowed']) {
      const key = `moderationVip${kind}`;
      const s = text(system(key, params));
      expect(s, key).toContain('Ana Lee');
      expect(s.includes('Погрози'), key).toBe(kind !== 'Resumed');
      expect(s, key).not.toMatch(/Серверный|\{\{|notifications\./);
      expect(title(system(key, params))).toBeTruthy();
      expect(text(system(key, { ...params, profile: undefined }))).toBe('Серверный текст');
      seen.add(s);
    }
    expect(seen.size).toBe(5);
  });

  it('content actions (STAGE-02 G): own text per action and content, the reason, the date of a temporary hide', () => {
    const reason = 'Погрози';
    const keys = [
      'moderationStoryHidden',
      'moderationStoryHiddenUntil',
      'moderationStoryRestored',
      'moderationStoryRemoved',
      'moderationMessageHidden',
      'moderationMessageHiddenUntil',
      'moderationMessageRestored',
      'moderationMessageRemoved',
    ];
    const seen = new Set();
    for (const key of keys) {
      const s = text(system(key, { reason, until: UNTIL }));
      expect(s, key).toContain(reason);
      expect(s, key).not.toMatch(/\{\{|notifications\.|Серверный/);
      expect(title(system(key, { reason }))).toBeTruthy();
      seen.add(s);
    }
    expect(seen.size).toBe(keys.length);
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(
      new Date(UNTIL)
    );
    expect(text(system('moderationMessageHiddenUntil', { reason, until: UNTIL }))).toContain(date);
    expect(text(system('moderationStoryHiddenUntil', { reason, until: UNTIL }))).toContain(date);
  });
});

describe('fallbacks', () => {
  beforeAll(() => changeLanguage('en'));

  it('an unknown key shows `body`', () => {
    expect(text(system('somethingNew'))).toBe('Серверный текст');
    expect(text(system('toString'))).toBe('Серверный текст');
    expect(text(system('somethingNew', {}, { body: null }))).toBe('System notification');
  });

  describe('texts missing from the translation', () => {
    const notice = system('securityRefreshReuse', {}, { title: 'Заголовок' });
    const original = {};
    const without = (locale) => {
      original[locale] ??= i18n.getResourceBundle(locale, 'translation');
      const bundle = structuredClone(original[locale]);
      delete bundle.notifications.messages.securityRefreshReuse;
      delete bundle.notifications.messages.securityTitle;
      i18n.removeResourceBundle(locale, 'translation');
      i18n.addResourceBundle(locale, 'translation', bundle);
    };

    beforeAll(() => changeLanguage('uk'));
    afterAll(async () => {
      for (const [locale, bundle] of Object.entries(original)) {
        i18n.removeResourceBundle(locale, 'translation');
        i18n.addResourceBundle(locale, 'translation', bundle);
      }
      await changeLanguage('en');
    });

    it('in one language: English; in English too: the stored title and text, never the key', () => {
      without('uk');
      expect(title(notice)).toBe('Account security');
      expect(text(notice)).toContain('sign-in token');

      without('en');
      expect(title(notice)).toBe('Заголовок');
      expect(text(notice)).toBe('Серверный текст');
    });
  });

  it('a warning without its reason or date shows `body`', () => {
    expect(text(system('moderationWarn'))).toBe('Серверный текст');
    expect(text(system('moderationStoryRemoved'))).toBe('Серверный текст');
    expect(text(system('moderationMessageHiddenUntil', { reason: 'x' }))).toBe('Серверный текст');
    expect(text(system('moderationSuspendUntil', { reason: 'x', until: 'soon' }))).toBe(
      'Серверный текст'
    );
  });

  it('a hidden author stays hidden', () => {
    expect(
      text({
        id: '1',
        type: 'LIKE',
        actor: null,
        messageKey: 'postLike',
        messageParams: {},
        body: 'Кто-то',
      })
    ).toBe('User liked your post');
  });

  it('a server without `messageKey`: the same texts from type and metadata', () => {
    const old = (type, metadata, rest) =>
      text({ id: '1', type, actor, metadata, body: 'Русский текст', ...rest });
    expect(old('FOLLOW', {})).toBe('Ana B started following you');
    expect(old('FOLLOW', { actorVip: true })).toContain('VIP');
    expect(old('LIVE_STREAM_TAGGED', {})).toContain('tagged you in a live stream');
    expect(old('GROUP_CALL_STARTED', { mediaType: 'AUDIO' })).toContain('voice room');
    expect(old('SYSTEM', { moderation: 'warn', message: 'Spam' })).toContain(
      'warning. Reason: Spam'
    );
    expect(old('SYSTEM', { moderation: 'suspend', message: 'Spam', until: UNTIL })).toContain(
      'January 15, 2027'
    );
    expect(old('SYSTEM', { moderation: 'suspend', message: 'Spam', until: null })).toBe(
      'Your account is restricted. Reason: Spam'
    );
    expect(old('SYSTEM', { security: 'refresh_reuse_detected' })).toContain('sign-in token');
    expect(old('SYSTEM', {})).toBe('Русский текст');
  });
});
