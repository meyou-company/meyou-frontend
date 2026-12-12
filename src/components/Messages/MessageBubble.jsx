import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getPostMessageShare } from '../../utils/postMessageShare';
import { getMyReactionEmoji } from '../../constants/messageReactions';
import { isMessageSeenByPeer } from '../../utils/messageReadReceipt';
import { isEmojiOnlyMessage, splitMessageTextWithEmoji } from '../../utils/messageTextDisplay';
import { useStoryChatPreview } from '../../hooks/useStoryChatPreview';
import { getStoryMessageText, getStoryReplyPreview } from '../../utils/storyMessagePreview';
import { getLunmeyoItemFromMessage } from '../../constants/lunmeyoCatalog';
import {
  isStandaloneLunmeyoMessage,
  splitLunmeyoText,
} from '../../utils/lunmeyoToken';
import LunmeyoMedia from '../Lunmeyo/LunmeyoMedia';
import MessageAttachments from './MessageAttachments';
import MessageMusicShare from './MessageMusicShare';
import { getMusicShareFromMessage } from '../../utils/musicMessageShare';
import MessageReactionBar from './MessageReactionBar';
import {
  playLongPressClickSound,
  triggerLongPressHaptic,
} from '../../utils/messageLongPressFeedback';
import './MessageBubble.scss';

const LONG_PRESS_MS = 450;
const LONG_PRESS_MOVE_TOLERANCE_PX = 14;
const REACTION_HIDE_DELAY_MS = 400;

function ReadReceipt({ isSeen, pending, sendFailed, hideChecks, deliveryStatus, t }) {
  if (pending) {
    return (
      <span className="msgBubble__sending" role="status" aria-label={t('messenger.sendingStatus')}>
        <span className="msgBubble__sendingClock" aria-hidden="true" />
      </span>
    );
  }
  if (sendFailed) {
    return (
      <span className="msgBubble__sendFailed" role="status" aria-label={t('messenger.sendFailedStatus')}>
        !
      </span>
    );
  }
  if (hideChecks) return null;
  if (isSeen || deliveryStatus === 'SEEN') {
    return (
      <span className="msgBubble__checks is-read" role="status" aria-label={t('messenger.seenStatus')}>
        ✓✓
      </span>
    );
  }
  if (deliveryStatus === 'DELIVERED') {
    return (
      <span className="msgBubble__checks" role="status" aria-label={t('messenger.deliveredStatus')}>
        ✓✓
      </span>
    );
  }
  return (
    <span className="msgBubble__checks" role="status" aria-label={t('messenger.sentStatus')}>
      ✓
    </span>
  );
}

function renderEmojiText(text, keyPrefix = 'e') {
  const parts = splitMessageTextWithEmoji(text);
  const hasEmoji = parts.some((part) => part.type === 'emoji');
  if (!hasEmoji) return text;
  return parts.map((part, index) =>
    part.type === 'emoji' ? (
      <span key={`${keyPrefix}-${index}-${part.value}`} className="msgBubble__emoji">
        {part.value}
      </span>
    ) : (
      part.value
    ),
  );
}

function MessageText({ text }) {
  if (!text) return null;

  const lunmeyoParts = splitLunmeyoText(text);
  const hasLunmeyo = lunmeyoParts.some((part) => part.type === 'sticker');
  if (hasLunmeyo) {
    return (
      <p className="msgBubble__text">
        {lunmeyoParts.map((part, index) =>
          part.type === 'sticker' ? (
            <span key={`${part.id}-${index}`} className="lunmeyoRichText__sticker">
              <LunmeyoMedia itemId={part.id} size="message" />
            </span>
          ) : (
            <span key={`t-${index}`}>{renderEmojiText(part.value, `t${index}`)}</span>
          ),
        )}
      </p>
    );
  }

  const emojiOnly = isEmojiOnlyMessage(text);
  const className = `msgBubble__text${emojiOnly ? ' msgBubble__text--emojiOnly' : ''}`;

  if (emojiOnly) {
    return <p className={className}>{text}</p>;
  }

  return <p className={className}>{renderEmojiText(text)}</p>;
}

function aggregateReactions(reactions = []) {
  const counts = new Map();
  for (const r of reactions) {
    const emoji = r.emoji;
    if (!emoji) continue;
    counts.set(emoji, (counts.get(emoji) || 0) + 1);
  }
  return [...counts.entries()].map(([emoji, count]) => ({ emoji, count }));
}

function getStoryAuthorLabel(preview, fallback) {
  const author = preview?.author || {};
  const name = author.username || author.name || [author.firstName, author.lastName].filter(Boolean).join(' ');
  return name || fallback;
}

function StoryReplyPreview({ preview, onOpenStory, authorFallback }) {
  const { t } = useTranslation();
  const { loading, preview: serverPreview } = useStoryChatPreview(preview?.storyId);

  if (!preview?.storyId) return null;

  const authorLabel = getStoryAuthorLabel(
    {
      ...preview,
      author: serverPreview?.available ? serverPreview.author : preview.author,
    },
    authorFallback || t('messenger.storyAuthorFallback', { defaultValue: 'Story author' }),
  );

  const unavailableLabel = t('messenger.storyUnavailable');

  if (!loading && serverPreview && !serverPreview.available) {
    return (
      <div className="msgBubble__storyPreview msgBubble__storyPreview--unavailable">
        <span className="msgBubble__storyThumb msgBubble__storyThumb--unavailable" aria-hidden="true">
          <span className="msgBubble__storyThumbPlaceholder" />
        </span>
        <div className="msgBubble__storyMeta">
          <span className="msgBubble__storyAuthor">{authorLabel}</span>
          <span className="msgBubble__storyUnavailable">{unavailableLabel}</span>
        </div>
      </div>
    );
  }

  const mediaType = serverPreview?.available
    ? serverPreview.mediaType
    : preview.mediaType;
  const isVideo = mediaType === 'video' || mediaType?.startsWith?.('video');
  const mediaUrl = serverPreview?.available ? serverPreview.mediaUrl : '';
  const caption = serverPreview?.available
    ? (serverPreview.text || preview.text)
    : preview.text;

  const content = (
    <>
      <span className="msgBubble__storyAuthor">{authorLabel}</span>
      <div className="msgBubble__storyThumb" aria-hidden="true">
        {loading ? (
          <span className="msgBubble__storyThumbPlaceholder" />
        ) : mediaUrl ? (
          isVideo ? (
            <video src={mediaUrl} muted playsInline preload="metadata" />
          ) : (
            <img src={mediaUrl} alt="" />
          )
        ) : (
          <span className="msgBubble__storyThumbPlaceholder" />
        )}
        {isVideo && mediaUrl ? <span className="msgBubble__storyVideoMark" /> : null}
      </div>
      <div className="msgBubble__storyMeta">
        {preview.kind === 'reply' ? (
          <span className="msgBubble__storyLabel">
            {t('messenger.storyReply', { defaultValue: 'Story reply' })}
          </span>
        ) : null}
        {caption ? <span className="msgBubble__storyText">{caption}</span> : null}
      </div>
    </>
  );

  const canOpen = Boolean(serverPreview?.available && !loading);

  if (canOpen) {
    return (
      <button
        type="button"
        className="msgBubble__storyPreview msgBubble__storyPreview--button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenStory?.(preview);
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        aria-label={t('messenger.openStoryReply', {
          defaultValue: 'Open story by {{name}}',
          name: authorLabel,
        })}
      >
        {content}
      </button>
    );
  }

  return (
    <div className="msgBubble__storyPreview msgBubble__storyPreview--unavailable">
      {content}
    </div>
  );
}

export default function MessageBubble({
  message,
  isMine,
  currentUserId,
  conversationId,
  peerAvatarUrl,
  peerName = '',
  showSenderName = false,
  hideReadReceipt = false,
  onOpenMenu,
  onReactionSelect,
  onOpenStory,
  storyAuthorFallback,
  highlight = false,
  seenMessageIds,
}) {
  const { t } = useTranslation();
  const [showReactions, setShowReactions] = useState(false);
  const longPressTimerRef = useRef(null);
  const longPressTriggeredRef = useRef(false);
  const longPressStartRef = useRef(null);
  const [longPressVisual, setLongPressVisual] = useState(false);
  const hideReactionsTimerRef = useRef(null);
  const replyTo = message.replyTo;
  const storyPreview = getStoryReplyPreview(message);
  const musicShare = getMusicShareFromMessage(message);
  const displayText = getStoryMessageText(message);
  const postShare = getPostMessageShare(displayText);
  const deletedForEveryone = message.deletedForEveryone === true;
  const lunmeyoItem = !deletedForEveryone && !storyPreview
    ? getLunmeyoItemFromMessage(message)
    : null;
  const stickerOnly = Boolean(lunmeyoItem) && isStandaloneLunmeyoMessage(message);
  const myReaction = getMyReactionEmoji(message.reactions, currentUserId);
  const reactionSummary = aggregateReactions(message.reactions || []);
  const isSeenByPeer = isMessageSeenByPeer(message, seenMessageIds);

  const timeLabel = (() => {
    if (!message.createdAt) return '';
    try {
      return new Date(message.createdAt).toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  })();

  const openMenu = (target) => {
    if (message.pending) return;
    const rect = target.getBoundingClientRect();
    onOpenMenu?.(message, rect, timeLabel, isMine);
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const cancelLongPress = () => {
    clearLongPress();
    longPressStartRef.current = null;
    setLongPressVisual(false);
  };

  const startLongPress = (e) => {
    if (message.pending) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    longPressTriggeredRef.current = false;
    clearLongPress();
    const point = e.touches?.[0] ?? e;
    longPressStartRef.current = { x: point.clientX, y: point.clientY };
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      setLongPressVisual(true);
      triggerLongPressHaptic();
      playLongPressClickSound();
      openMenu(e.currentTarget);
      window.setTimeout(() => setLongPressVisual(false), 220);
    }, LONG_PRESS_MS);
  };

  const onLongPressMove = (e) => {
    const start = longPressStartRef.current;
    if (!start) return;
    const point = e.touches?.[0] ?? e;
    const dx = Math.abs(point.clientX - start.x);
    const dy = Math.abs(point.clientY - start.y);
    if (dx > LONG_PRESS_MOVE_TOLERANCE_PX || dy > LONG_PRESS_MOVE_TOLERANCE_PX) {
      cancelLongPress();
    }
  };

  const handleBubbleClick = (e) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    openMenu(e.currentTarget);
  };

  const peerInitial = peerName.charAt(0).toUpperCase() || '?';

  const replySticker = replyTo ? getLunmeyoItemFromMessage(replyTo) : null;
  const replyLabel = replyTo?.deleted
    ? t('messenger.deletedMessage')
    : replySticker
      ? t(replySticker.nameKey, { defaultValue: t('lunmeyo.sticker') })
      : replyTo?.text || t('messenger.attachmentPreview');

  const canShowReactionBar = !isMine && !deletedForEveryone;

  const clearHideReactionsTimer = () => {
    if (hideReactionsTimerRef.current) {
      clearTimeout(hideReactionsTimerRef.current);
      hideReactionsTimerRef.current = null;
    }
  };

  const scheduleHideReactions = () => {
    clearHideReactionsTimer();
    hideReactionsTimerRef.current = setTimeout(() => {
      setShowReactions(false);
      hideReactionsTimerRef.current = null;
    }, REACTION_HIDE_DELAY_MS);
  };

  const handleHoverZoneEnter = () => {
    if (!canShowReactionBar) return;
    clearHideReactionsTimer();
    setShowReactions(true);
  };

  const handleHoverZoneLeave = () => {
    if (!canShowReactionBar) return;
    scheduleHideReactions();
  };

  useEffect(() => () => clearHideReactionsTimer(), []);

  return (
    <div
      className={`msgBubbleRow${isMine ? ' is-mine' : ' is-theirs'}${highlight ? ' is-highlight' : ''}`}
      data-message-id={message.id}
    >
      {!isMine ? (
        <div className="msgBubbleRow__avatar" aria-hidden="true">
          {peerAvatarUrl ? (
            <img src={peerAvatarUrl} alt="" />
          ) : (
            <span>{peerInitial}</span>
          )}
        </div>
      ) : null}

      <div className="msgBubbleRow__content">
        {showSenderName && !isMine && peerName ? (
          <span className="msgBubbleRow__sender">{peerName}</span>
        ) : null}
        <div
          className={`msgBubbleRow__hoverZone${canShowReactionBar ? ' can-react' : ''}${showReactions ? ' is-reactions-visible' : ''}`}
          onMouseEnter={handleHoverZoneEnter}
          onMouseLeave={handleHoverZoneLeave}
        >
          {showReactions && canShowReactionBar ? (
            <MessageReactionBar
              className="msgBubbleRow__reactions"
              selectedEmoji={myReaction}
              onMouseEnter={clearHideReactionsTimer}
              onSelect={(emoji) => {
                onReactionSelect?.(message, emoji);
                clearHideReactionsTimer();
                setShowReactions(false);
              }}
            />
          ) : null}

          <div
            className={`msgBubble${isMine ? ' msgBubble--mine' : ' msgBubble--theirs'}${stickerOnly ? ' msgBubble--sticker' : ''}${message.pending ? ' is-pending' : ''}${message.sendFailed ? ' is-failed' : ''}${longPressVisual ? ' is-long-press-active' : ''}`}
            onClick={handleBubbleClick}
            onMouseDown={startLongPress}
            onMouseUp={cancelLongPress}
            onMouseLeave={cancelLongPress}
            onTouchStart={startLongPress}
            onTouchEnd={cancelLongPress}
            onTouchMove={onLongPressMove}
            onPointerMove={onLongPressMove}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleBubbleClick(e);
              }
            }}
          >
          {replyTo ? (
            <div className="msgBubble__reply">
              <span className="msgBubble__replyLabel">
                {isMine ? t('messenger.youReplied') : t('messenger.repliedTo')}
              </span>
              <p className="msgBubble__replyQuote">{replyLabel}</p>
            </div>
          ) : null}

          {message.forwardedFrom ? (
            <span className="msgBubble__forwarded">{t('messenger.forwarded')}</span>
          ) : null}

          {deletedForEveryone ? (
            <p className="msgBubble__text msgBubble__text--deleted">{t('messenger.deletedMessage')}</p>
          ) : (
            <>
              <StoryReplyPreview
                preview={storyPreview}
                onOpenStory={onOpenStory}
                authorFallback={storyAuthorFallback}
              />
              {musicShare ? <MessageMusicShare message={message} /> : null}
              {!storyPreview && !musicShare ? (
                <MessageAttachments
                  attachments={message.attachments}
                  isMine={isMine}
                  messageType={message.type}
                  conversationId={conversationId || message.conversationId}
                />
              ) : null}
              {stickerOnly ? (
                <LunmeyoMedia item={lunmeyoItem} size="message" />
              ) : displayText ? (
                <>
                  <MessageText text={postShare ? postShare.comment : displayText} />
                  {postShare ? (
                    <Link
                      to={postShare.path}
                      className="msgBubble__postShare"
                      onClick={event => event.stopPropagation()}
                      onMouseDown={event => event.stopPropagation()}
                      onTouchStart={event => event.stopPropagation()}
                      onKeyDown={event => event.stopPropagation()}
                    >
                      <span className="msgBubble__postShareLabel">{t(isMine ? 'posts.share.sentPost' : 'posts.share.receivedPost')}</span>
                      <span>{t('posts.share.defaultText')}</span>
                      <span className="msgBubble__postSharePath">{postShare.path}</span>
                    </Link>
                  ) : null}
                </>
              ) : null}
            </>
          )}

          <div className="msgBubble__footer">
            {reactionSummary.length > 0 ? (
              <span className="msgBubble__reactions">
                {reactionSummary.map(({ emoji, count }) => (
                  <span key={emoji} className="msgBubble__reactionChip">
                    {emoji}
                    {count > 1 ? <span className="msgBubble__reactionCount">{count}</span> : null}
                  </span>
                ))}
              </span>
            ) : null}
            {message.editedAt ? (
              <span className="msgBubble__edited">{t('messenger.edited')}</span>
            ) : null}
            <time className="msgBubble__time" dateTime={message.createdAt || undefined}>
              {timeLabel}
            </time>
            {isMine ? (
              <ReadReceipt
                isSeen={isSeenByPeer}
                pending={Boolean(message.pending)}
                sendFailed={Boolean(message.sendFailed)}
                hideChecks={hideReadReceipt}
                deliveryStatus={message.deliveryStatus}
                t={t}
              />
            ) : null}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
