import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import profileIcons from '../../constants/profileIcons';
import { RepostHeaderIcon } from './RepostUi';
import { formatRelativeTime } from '../../utils/formatPostTime';
import { useCloudinaryImageSrc } from '../../hooks/useCloudinaryImageSrc';
import { CLOUDINARY_DISPLAY_PROFILE } from '../../utils/cloudinaryDisplayProfiles';
import ReportContentModal from './ReportContentModal';
import './PostCardHeader.scss';

/** ⋯ menu of a post card: the owner's actions, or «Report» on a post of someone else (never on one's own). */
export function PostFeedActionMenu({
  canShowMenu,
  canEdit,
  canDelete,
  canRemoveFromFeed,
  canReport = false,
  onEdit,
  onDelete,
  onRemoveFromFeed,
  onReport,
  /** { label, run } — who may see my post. */
  vipAction = null,
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!canShowMenu && !canReport) return null;

  const menuAria = t('posts.menu.actionsAria');

  return (
    <div
      className="postFeedMenuWrap"
      ref={wrapRef}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="postFeedMenuBtn"
        aria-label={menuAria}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        ⋯
      </button>
      {open && (
        <div className="postFeedMenuDropdown" role="menu" aria-label={menuAria}>
          {canEdit && (
            <button
              type="button"
              className="postFeedMenuItem"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onEdit?.();
              }}
            >
              <span className="postFeedMenuItem__icon" aria-hidden="true">
                ✏️
              </span>
              {t('posts.menu.edit')}
            </button>
          )}
          {vipAction && (
            <button
              type="button"
              className="postFeedMenuItem"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                vipAction.run();
              }}
            >
              <span className="postFeedMenuItem__icon" aria-hidden="true">
                🔒
              </span>
              {vipAction.label}
            </button>
          )}
          {canRemoveFromFeed && (
            <button
              type="button"
              className="postFeedMenuItem postFeedMenuItem--danger"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onRemoveFromFeed?.();
              }}
            >
              <span className="postFeedMenuItem__icon" aria-hidden="true">
                🗑
              </span>
              {t('posts.menu.removeFromFeed')}
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              className="postFeedMenuItem postFeedMenuItem--danger"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onDelete?.();
              }}
            >
              <span className="postFeedMenuItem__icon" aria-hidden="true">
                🗑
              </span>
              {t('posts.menu.delete')}
            </button>
          )}
          {canReport && (
            <button
              type="button"
              className="postFeedMenuItem"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onReport?.();
              }}
            >
              <span className="postFeedMenuItem__icon" aria-hidden="true">
                ⚠️
              </span>
              {t('posts.menu.report')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function PostCardHeader({
  avatarSrc,
  onAvatarClick,
  avatarDisabled = false,
  avatarAriaLabel,
  authorName,
  createdAt,
  location,
  showRepostIcon = false,
  canShowMenu = false,
  canEdit = false,
  canDelete = false,
  canRemoveFromFeed = false,
  onEdit,
  onDeleteRequest,
  onRemoveFromFeedRequest,
  /** Id of the post this card stands for (a repost: the repost itself), when the viewer may report it. */
  reportPostId = null,
  vipAction = null,
  variant = 'profile',
}) {
  const { t } = useTranslation();
  const [reportOpen, setReportOpen] = useState(false);
  const { src: displayAvatarSrc, onError: onAvatarError } = useCloudinaryImageSrc(
    avatarSrc,
    CLOUDINARY_DISPLAY_PROFILE.AVATAR_SM,
  );
  const timeLabel = formatRelativeTime(createdAt, t);
  const locationText = typeof location === 'string' ? location.trim() : '';
  const rootClass = [
    'postCardHeader',
    variant === 'firstPage' ? 'postCardHeader--firstPage' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <header className={rootClass}>
      <div className="postCardHeader__left">
        <button
          type="button"
          className="postCardHeader__avatarBtn"
          disabled={avatarDisabled}
          onClick={onAvatarClick}
          aria-label={avatarAriaLabel ?? t('posts.actions.authorAria')}
        >
          <img
            src={displayAvatarSrc}
            className="postCardHeader__avatar"
            alt=""
            decoding="async"
            onError={onAvatarError}
          />
        </button>
        <div className="postCardHeader__author">
          <div className="postCardHeader__nameLine">
            <div className="postCardHeader__nameBlock">
              <span className="postCardHeader__name">{authorName}</span>
              {showRepostIcon ? <RepostHeaderIcon /> : null}
            </div>
          </div>
          {timeLabel ? (
            <time
              className="postCardHeader__time"
              dateTime={createdAt || undefined}
              title={createdAt ? new Date(createdAt).toLocaleString() : ''}
            >
              {timeLabel}
            </time>
          ) : null}
        </div>
      </div>

      <div className="postCardHeader__aside">
        <PostFeedActionMenu
          canShowMenu={canShowMenu}
          canEdit={canEdit}
          canDelete={canDelete}
          canRemoveFromFeed={canRemoveFromFeed}
          onEdit={onEdit}
          onDelete={onDeleteRequest}
          onRemoveFromFeed={onRemoveFromFeedRequest ?? onDeleteRequest}
          canReport={Boolean(reportPostId)}
          onReport={() => setReportOpen(true)}
          vipAction={vipAction}
        />
        {locationText ? (
          <div className="postCardHeader__location">
            <img
              className="postCardHeader__locationIcon"
              src={profileIcons.location || '/home/location.svg'}
              alt=""
            />
            <span className="postCardHeader__locationText">{locationText}</span>
          </div>
        ) : null}
      </div>
      {reportPostId ? (
        <ReportContentModal
          isOpen={reportOpen}
          kind="post"
          targetId={reportPostId}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
    </header>
  );
}
