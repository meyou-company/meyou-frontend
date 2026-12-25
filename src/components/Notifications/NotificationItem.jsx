import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { BRAND_LOGO_SRC } from '../../constants/brand';
import { notificationLink } from '../../utils/notificationLink';
import { notificationText, notificationTitle } from '../../utils/notificationText';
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
  const { t, i18n } = useTranslation();

  const previewText = item.metadata?.previewText ?? item.previewText;
  const previewImage = item.metadata?.previewImage ?? item.previewImage;

  const isFollowing = useFollowingStore((s) => s.isFollowing);
  const follow = useFollowingStore((s) => s.follow);
  const unfollow = useFollowingStore((s) => s.unfollow);

  const actor = item.actor;
  const isSubscribed = Boolean(actor) && isFollowing(actor.id);
  const link = notificationLink(item);

  const [loadingFollow, setLoadingFollow] = useState(false);

  const handleClick = () => {
    if (!item.readAt) onRead(item.id);
    if (item.target?.type === 'feedback') {
      useFeedbackStore
        .getState()
        .open(item.target.feedbackId ? { feedbackId: item.target.feedbackId } : { view: 'list' });
    }
    const navigationOptions =
      item.target.type === 'live' && actor
        ? {
            state: {
              mode: 'viewer',
              host: {
                id: actor.id,
                username: actor.username,
                name: actor.name,
                avatarUrl: actor.avatar,
              },
            },
          }
        : undefined;
    if (link) navigate(link, navigationOptions);
  };

  const handleFollow = async (e) => {
    e.stopPropagation();

    if (loadingFollow) return;
    setLoadingFollow(true);

    try {
      if (isSubscribed) {
        await unfollow(actor.id);
      } else {
        await follow(actor.id);
      }
      if (!item.readAt) {
        await onRead(item.id);
      }
    } finally {
      setLoadingFollow(false);
    }
  };

  const action = renderAction(item, actor, isSubscribed, handleFollow, loadingFollow, t);
  const title = notificationTitle(item, t);
  // The keyboard and screen readers use this one element; the picture and the preview repeat it for the mouse.
  const Main = link ? Link : 'button';
  const mainProps = link
    ? {
        to: link,
        onClick: (e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          handleClick();
        },
      }
    : { type: 'button', onClick: handleClick };
  const message = notificationText(item, t, i18n.language);
  return (
    <div
      className={`notification ${!item.readAt ? 'unread' : ''} ${title ? 'notification--official' : ''}`}
    >
      <div className="notification__avatar" onClick={handleClick}>
        <NotificationListImage
          url={actor?.avatar ?? BRAND_LOGO_SRC}
          profile={CLOUDINARY_DISPLAY_PROFILE.AVATAR_SM}
          alt={actor?.name ?? ''}
        />
        {!item.readAt && <span className="notification__dot" />}
      </div>

      <div className="notification__content">
        <Main className="notification__main" {...mainProps}>
          {!item.readAt && <span className="sr-only">{t('notifications.unread')}. </span>}
          <span className="notification__texts">
            {title && <span className="notification__title">{title}</span>}
            <span className="notification__text" dir="auto">
              {message}
            </span>
          </span>

          {item.type === 'feedbackReply' ? (
            <span className="notification__comment">
              {t('notifications.messages.feedbackReplyBody')}
            </span>
          ) : previewText ? (
            <span className="notification__comment" dir="auto">
              “{replaceLunmeyoTokensForPreview(previewText, t('lunmeyo.sticker')) || previewText}”
            </span>
          ) : null}

          <span className="notification__time">{formatTime(getNotificationDate(item), t)}</span>
        </Main>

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

function renderAction(item, actor, isSubscribed, onFollow, loading, t) {
  if (item.type !== 'newFollower' || !actor) return null;

  return (
    <button type="button" className="follow-btn" onClick={onFollow} disabled={loading}>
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
