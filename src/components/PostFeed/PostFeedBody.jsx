import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import PostFeedMedia from './PostFeedMedia';
import { RepostEmbedLabel } from './RepostUi';
import { isRepostCard, postAuthorDisplayName } from '../../utils/postShareContext';
import { resolveFeedPostText } from '../../utils/resolveFeedPostText';
import { getPostTextPreview, shouldExpandPostText } from '../../utils/postText';
import { clipLunmeyoSafe } from '../../utils/lunmeyoToken';
import LunmeyoRichText from '../Lunmeyo/LunmeyoRichText';
import PostFeedMusicEmbed from './PostFeedMusicEmbed';
import VipLock from '../VipLock/VipLock';
import './PostFeedBody.scss';
import './RepostUi.scss';

/**
 * Feed/profile preview: ≤200 chars shown in full; longer posts expand in place.
 * Does not use the card ⋮ menu.
 */
export function PostExpandableText({ text, className = 'postText' }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const raw = text ?? '';
  if (!raw.trim()) return null;

  const canExpand = shouldExpandPostText(raw);
  const shown = !canExpand || expanded ? raw : clipLunmeyoSafe(getPostTextPreview(raw));

  return (
    <div className="postTextExpand">
      <p className={className}>
        <LunmeyoRichText text={shown} />
      </p>
      {canExpand ? (
        <button
          type="button"
          className="postTextExpand__toggle"
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? t('posts.collapse') : t('posts.readMore')}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Текст + медіа поста. Репости (originalPostId + originalPost).
 */
export default function PostFeedBody({
  post,
  postId,
  onOpenLightbox,
  prioritizeFeedMedia = false,
  onGetVip,
}) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  if (post.accessLocked) return <VipLock label={t('vipContent.locked.post')} onGetVip={onGetVip} />;
  const vipFiles = post.media?.filter((m) => m.vipOnly).length;
  let vipNote = null;
  if (post.visibility === 'VIP') vipNote = t('vipContent.audience.VIP');
  else if (vipFiles) vipNote = t('vipContent.locked.media', { count: vipFiles });
  const badge = vipNote ? <span className="vipOnlyBadge" dir="auto">{vipNote}</span> : null;
  if (isRepostCard(post)) {
    const original = post.originalPost;
    const originalPath = `/post/${encodeURIComponent(String(post.originalPostId))}`;
    const openOriginal = () => navigate(originalPath);

    return (
      <div className="postShare">
        {badge}
        <RepostEmbedLabel author={post.author} />
        <PostExpandableText text={post?.text} className="postText postShare__comment" />
        <div
          className="postShare__embed postShare__embed--linked"
          role="link"
          tabIndex={0}
          onClick={(event) => {
            if (event.defaultPrevented || event.target.closest('a, button, input, textarea, select, video, audio, [role="button"]')) return;
            if (window.getSelection()?.toString()) return;
            openOriginal();
          }}
          onKeyDown={(event) => {
            if (event.target === event.currentTarget && event.key === 'Enter') {
              event.preventDefault();
              openOriginal();
            }
          }}
        >
          <p className="postShare__embedAuthor">{postAuthorDisplayName(original?.author)}</p>

          <PostExpandableText
            text={resolveFeedPostText(original)}
            className="postText postShare__embedText"
          />
          <PostFeedMedia
            post={original}
            postId={original?.id ?? post.originalPostId}
            onOpenLightbox={openOriginal}
            prioritizeMainImage={prioritizeFeedMedia}
            narrowMainTile
          />
          {original?.lockedMedia ? <VipLock label={t('vipContent.locked.media', { count: original.lockedMedia })} /> : null}
        </div>
      </div>
    );
  }

  return (
    <>
      {badge}
      <PostExpandableText text={resolveFeedPostText(post)} />
      {post.musicEmbed ? <PostFeedMusicEmbed embed={post.musicEmbed} /> : null}
      <PostFeedMedia
        post={post}
        postId={postId ?? post?.id}
        onOpenLightbox={onOpenLightbox}
        prioritizeMainImage={prioritizeFeedMedia}
      />
      {post.lockedMedia ? (
        <VipLock label={t('vipContent.locked.media', { count: post.lockedMedia })} onGetVip={onGetVip} />
      ) : null}
    </>
  );
}
