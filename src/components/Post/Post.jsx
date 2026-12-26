import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { postsApi } from '../../services/postsApi';
import profileIcons from '../../constants/profileIcons';
import {
  getCommentBackendId,
  mapApiPostToFeedItem,
  organizeComments,
} from '../../utils/mapApiPostToFeedItem';
import { findCommentInTree, updateCommentInTree } from '../../utils/commentTree';
import PostFeedBody from '../PostFeed/PostFeedBody';
import ImageLightbox from '../PostFeed/ImageLightbox';
import CommentLikeButton from '../PostFeed/CommentLikeButton';
import LunmeyoRichText from '../Lunmeyo/LunmeyoRichText';
import {
  applyCommentLikeToggle,
  mergeCommentLikeResponse,
} from '../../utils/mergeCommentLikeResponse';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { formatRelativeTime } from '../../utils/formatPostTime';
import { resolveProfileUsername } from '../../utils/profileUsername';
import { useAuthStore } from '../../zustand/useAuthStore';
import { canReportComment, canReportPost } from '../../utils/postMenuPermissions';
import { PostFeedActionMenu } from '../PostFeed/PostCardHeader';
import CommentActionMenu from '../PostFeed/CommentActionMenu';
import ReportContentModal from '../PostFeed/ReportContentModal';
import '../PostFeed/CommentLikeButton.scss';

import '../PostFeed/PostFeedBody.scss';
import './Post.scss';

export default function Post({ onGoBack, onGoProfile }) {
  const { t } = useTranslation();
  const { postId } = useParams();
  const location = useLocation();

  const query = new URLSearchParams(location.search);
  const focus = query.get('focus');

  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);

  const commentsRef = useRef(null);

  useEffect(() => {
    if (!postId) return;
    let cancelled = false;
    setLoading(true);
    setPost(null);
    (async () => {
      try {
        const data = await postsApi.getById(postId);
        if (!cancelled) setPost(mapApiPostToFeedItem(data?.post ?? data?.data?.post ?? data?.data ?? data));
      } catch (error) {
        if (!cancelled) toast.error(getApiErrorMessage(error) || t('posts.page.notFound'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [postId, t]);

  useLayoutEffect(() => {
    if (focus === 'comments' && commentsRef.current) {
      commentsRef.current.scrollIntoView({
        behavior: 'auto',
        block: 'start',
      });
    }
  }, [focus]);

  if (loading) return <p>{t('posts.page.loading')}</p>;
  if (!post) return <p>{t('posts.page.notFound')}</p>;

  const openProfile = (author) => {
    const username = resolveProfileUsername(author);
    if (username) onGoProfile?.(username);
  };

  return (
    <div className="post-page">
      <Header onBack={onGoBack} onProfile={openProfile} post={post} />

      <PostCard post={post} onProfile={openProfile} />

      <div ref={commentsRef}>
        <Comments postId={post.id} autoOpen={focus === 'comments'} onProfile={openProfile} />
      </div>
    </div>
  );
}

function Header({ onBack, onProfile, post }) {
  const { t } = useTranslation();

  return (
    <header className="post-page__topbar">
      <button className="post-page__back post-page__back--mobile" onClick={onBack}>
        <img
          className="post-page__back-icon"
          src={profileIcons.arrowLeftFilledBlack}
          alt={t('posts.page.back')}
        />
      </button>

      <button className="post-page__back post-page__back--tablet" onClick={onBack}>
        <img
          className="post-page__back-icon"
          src={profileIcons.arrowLeftBlack}
          alt={t('posts.page.back')}
        />
      </button>

      <h1 className="post-page__title">{t('posts.page.title')}</h1>

      <button type="button" className="post-page__account" onClick={() => onProfile(post.author)}>
        <img src={post.author.avatarUrl} alt={t('posts.page.account')} />
      </button>
    </header>
  );
}

function PostCard({ post, onProfile }) {
  const [viewer, setViewer] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const canReport = canReportPost(post, currentUserId);
  return (
    <div className="post">
      <div className="post__header">
        {canReport ? (
          <div className="post__menu">
            <PostFeedActionMenu canReport onReport={() => setReportOpen(true)} />
          </div>
        ) : null}
        <button type="button" className="p_1" onClick={() => onProfile(post.author)}>
          <img className="post__avatar" src={post.author.avatarUrl} alt="" />
          <span className="post__name">
            {post.author.firstName} {post.author.lastName}
          </span>
        </button>
        <div className="p_2">
          <span className="post__loation">{post.location}</span>
        </div>
      </div>

      <PostFeedBody
        post={post}
        postId={post.id}
        prioritizeFeedMedia
        onOpenLightbox={(images, index = 0) => setViewer({ images, index })}
      />
      <ImageLightbox
        isOpen={Boolean(viewer)}
        images={viewer?.images || []}
        index={viewer?.index || 0}
        onClose={() => setViewer(null)}
        onPrev={() => setViewer(current => ({ ...current, index: (current.index - 1 + current.images.length) % current.images.length }))}
        onNext={() => setViewer(current => ({ ...current, index: (current.index + 1) % current.images.length }))}
      />

      <div className="post__meta">
        ❤️ {post.counts?.likes ?? post.likesCount ?? 0} · 💬{' '}
        {post.counts?.comments ?? post.commentsCount ?? 0}
      </div>
      {canReport ? (
        <ReportContentModal
          isOpen={reportOpen}
          kind="post"
          targetId={post.id}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
    </div>
  );
}

function Comments({ postId, autoOpen, onProfile }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(autoOpen);

  if (!open) {
    return (
      <button type="button" className="comments__openBtn" onClick={() => setOpen(true)}>
        {t('posts.page.showComments')}
      </button>
    );
  }

  return <CommentsList postId={postId} onProfile={onProfile} />;
}

function CommentCard({ comment, onToggleLike, onMissingId, likingId, onProfile }) {
  const { t } = useTranslation();
  const [reportOpen, setReportOpen] = useState(false);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const canReport = canReportComment(comment, currentUserId);
  const author = comment.author;
  const name = author
    ? [author.firstName, author.lastName].filter(Boolean).join(' ').trim() ||
      author.username ||
      t('common.user')
    : t('common.user');
  const avatar = author?.avatarUrl || profileIcons.userStory;
  const timeLabel = formatRelativeTime(comment.createdAt, t);

  return (
    <div className="comments__item">
      <button type="button" className="comments__avatarBtn"
        aria-label={t('feed.openProfile', { name })}
        onClick={() => onProfile(author)}
      >
        <img className="comments__avatar" src={avatar} alt="" />
      </button>

      <div className="comments__body">
        <div className="comments__head">
          <div className="comments__headMain">
            <button type="button" className="comments__name" onClick={() => onProfile(author)}>
              {name}
            </button>
            {timeLabel ? (
              <time
                className="comments__time"
                dateTime={comment.createdAt || undefined}
                title={
                  comment.createdAt
                    ? new Date(comment.createdAt).toLocaleString()
                    : ''
                }
              >
                {timeLabel}
              </time>
            ) : null}
          </div>
          {canReport ? <CommentActionMenu onReport={() => setReportOpen(true)} /> : null}
        </div>

        <p className="comments__text">
          <LunmeyoRichText text={comment.content} />
        </p>

        <div className="comments__actions">
          <button type="button" className="comments__replyBtn">
            {t('comments.reply')}
          </button>
          <CommentLikeButton
            comment={comment}
            onToggle={onToggleLike}
            onMissingId={onMissingId}
            busy={likingId != null && String(likingId) === String(comment.id)}
          />
        </div>
      </div>
      {canReport ? (
        <ReportContentModal
          isOpen={reportOpen}
          kind="comment"
          targetId={getCommentBackendId(comment)}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
    </div>
  );
}

function CommentsList({ postId, onProfile }) {
  const { t } = useTranslation();
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [likingId, setLikingId] = useState(null);

  useEffect(() => {
    if (!postId) return;

    const fetchComments = async () => {
      try {
        const list = await postsApi.listComments(postId);
        setComments(organizeComments(Array.isArray(list) ? list : []));
      } catch (e) {
        toast.error(getApiErrorMessage(e) || t('comments.loadFailed'));
      } finally {
        setLoading(false);
      }
    };

    fetchComments();
  }, [postId, t]);

  const handleToggleCommentLike = useCallback(async (commentId) => {
    if (!commentId || likingId) return;

    const comment = findCommentInTree(comments, commentId);

    const id = getCommentBackendId(comment);
    if (!id) {
      toast.error(t('posts.toast.commentIdMissing'));
      return;
    }
    if (!comment) return;

    const snapshot = {
      ...comment,
      viewerState: { ...comment.viewerState },
    };

    setLikingId(id);
    setComments((prev) => updateCommentInTree(prev, id, applyCommentLikeToggle));

    try {
      const res = await postsApi.likeComment(id);
      setComments((prev) =>
        updateCommentInTree(prev, id, (c) => mergeCommentLikeResponse(c, res))
      );
    } catch (e) {
      setComments((prev) => updateCommentInTree(prev, id, () => snapshot));
      toast.error(getApiErrorMessage(e) || t('posts.toast.commentLikeFailed'));
    } finally {
      setLikingId(null);
    }
  }, [comments, likingId, t]);

  if (loading) return <p className="comments__loading">{t('comments.loading')}</p>;

  if (!comments.length) {
    return <p className="comments__empty">{t('comments.empty')}</p>;
  }

  return (
    <div className="comments">
      {comments.map((c) => (
        <CommentCard
          key={c.id}
          comment={c}
          onToggleLike={handleToggleCommentLike}
          onMissingId={() => toast.error(t('posts.toast.commentIdMissing'))}
          likingId={likingId}
          onProfile={onProfile}
        />
      ))}
    </div>
  );
}
