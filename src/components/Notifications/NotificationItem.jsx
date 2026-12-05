import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { formatTime } from '../../utils/utils';
import { getNotificationDate } from '../../utils/getNotificationDate';
import { replaceLunmeyoTokensForPreview } from '../../utils/lunmeyoToken';
import { useFollowingStore } from '../../zustand/useFollowingStore';
import { useFeedbackStore } from '../../zustand/useFeedbackStore';
import { useCloudinaryImageSrc } from '../../hooks/useCloudinaryImageSrc';
import { CLOUDINARY_DISPLAY_PROFILE } from '../../utils/cloudinaryDisplayProfiles';

function NotificationListImage({ url, profile, alt = '' }) {
  const { src, onError } = useCloudinaryImageSrc(url, profile);
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={onError} />;
}

export default function NotificationItem({ item, onRead }) {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const previewText = item.metadata?.previewText ?? item.previewText;
  const previewImage = item.metadata?.previewImage ?? item.previewImage;

  const isFollowing = useFollowingStore((s) => s.isFollowing);
  const follow = useFollowingStore((s) => s.follow);
  const unfollow = useFollowingStore((s) => s.unfollow);

  const isSubscribed = isFollowing(item.actor.id);

  const [loadingFollow, setLoadingFollow] = useState(false);

  const handleClick = () => {
    if (!item.readAt) onRead(item.id);
    if (item.target?.type === 'feedback') {
      useFeedbackStore
        .getState()
        .open(item.target.feedbackId ? { feedbackId: item.target.feedbackId } : { view: 'list' });
    }
    const navigationOptions =
      item.target.type === 'live'
        ? {
            state: {
              mode: 'viewer',
              host: {
                id: item.actor.id,
                username: item.actor.username,
                name: item.actor.name,
                avatarUrl: item.actor.avatar,
              },
            },
          }
        : undefined;
    navigate(buildLink(item), navigationOptions);
  };

  const handleFollow = async (e) => {
    e.stopPropagation();

    if (loadingFollow) return;
    setLoadingFollow(true);

    try {
      if (isSubscribed) {
        await unfollow(item.actor.id);
      } else {
        await follow(item.actor.id);
      }
      if (!item.readAt) {
        await onRead(item.id);
      }
    } finally {
      setLoadingFollow(false);
    }
  };

  const action = renderAction(item, isSubscribed, handleFollow, loadingFollow, t);
  const actorName = item.actor.username || item.actor.name;
  const translatedMessage =
    item.type === 'liveStarted'
      ? t('liveNotifications.started', {
          name: actorName,
          defaultValue: `${actorName} started a live stream`,
        })
      : item.type === 'groupCallStarted'
        ? t(
            item.metadata?.mediaType === 'AUDIO'
              ? 'messenger.calls.groupAudioStarted'
              : 'messenger.calls.groupVideoStarted'
          )
        : t(`notifications.messages.${item.type}`, {
            name: `${actorName} `,
          });
  const message = item.type === 'system' && item.body ? item.body : translatedMessage;
  return (
    <div className={`notification ${!item.readAt ? 'unread' : ''}`}>
      <div className="notification__avatar" onClick={handleClick}>
        <NotificationListImage
          url={item.actor.avatar}
          profile={CLOUDINARY_DISPLAY_PROFILE.AVATAR_SM}
          alt={item.actor.name}
        />
        {!item.readAt && <span className="notification__dot" />}
      </div>

      <div className="notification__content">
        <div className="notification__main" onClick={handleClick}>
          <div className="notification__texts">
            <p className="notification__text"> {message}</p>
          </div>

          {item.type === 'feedbackReply' ? (
            <p className="notification__comment">{t('notifications.messages.feedbackReplyBody')}</p>
          ) : previewText ? (
            <p className="notification__comment">
              “{replaceLunmeyoTokensForPreview(previewText, t('lunmeyo.sticker')) || previewText}”
            </p>
          ) : null}

          <span className="notification__time">{formatTime(getNotificationDate(item), t)}</span>
        </div>

        <div className="notification__right">
          {action && <div className="notification__actions">{action}</div>}

          {previewImage && (
            <div
              className="notification__preview"
              onClick={item.type !== 'newFollower' ? handleClick : undefined}
            >
              <NotificationListImage
                url={previewImage}
                profile={CLOUDINARY_DISPLAY_PROFILE.THUMB}
              />
              {renderOverlayIcon(item)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function buildLink(item) {
  const params = new URLSearchParams();

  params.set('post', item.target.postId);

  if (item.target.commentId) {
    params.set('comment', item.target.commentId);
  }

  if (item.target.parentCommentId) {
    params.set('parentComment', item.target.parentCommentId);
  }
  switch (item.target.type) {
    case 'post':
      return `/post/${item.target.postId}`;

    case 'comment':
      return `/post/${item.target.postId}?focus=comments&comment=${item.target.commentId}&parentComment=${item.target.parentCommentId}`;

    case 'profile':
      return `/profile/${item.actor.username}`;

    case 'conversation':
      return item.target.conversationId ? `/messages/${item.target.conversationId}` : '/messages';

    case 'live':
      return item.target.liveStreamId ? `/live/${item.target.liveStreamId}` : '/live';

    case 'gifts':
      return '/my-gifts';

    case 'feedback':
      return item.target.feedbackId
        ? `/first-page?feedback=${encodeURIComponent(item.target.feedbackId)}`
        : '/first-page';

    default:
      return '/notifications';
  }
}

function renderAction(item, isSubscribed, onFollow, loading, t) {
  if (item.type !== 'newFollower') return null;

  return (
    <button className="follow-btn" onClick={onFollow} disabled={loading}>
      {loading
        ? t('common.loading')
        : isSubscribed
          ? t('common.unsubscribe')
          : t('common.subscribe')}
    </button>
  );
}

function renderOverlayIcon(item) {
  switch (item.type) {
    case 'postLike':
      return <span className="notification__overlay">❤️</span>;

    case 'postComment':
    case 'postCommentReply':
      return <span className="notification__overlay">💬</span>;

    default:
      return null;
  }
}
