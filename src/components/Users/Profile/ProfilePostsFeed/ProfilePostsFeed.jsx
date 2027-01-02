import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import profileIcons from '../../../../constants/profileIcons';
import { authApi } from '../../../../services/auth';
import { getApiErrorMessage } from '../../../../utils/getApiErrorMessage';
import { downloadPhoto, photoUrlToFile } from '../../../../utils/photoViewerActions';
import { splitPostMedia } from '../../../../utils/postMedia';
import PostCommentsSection from '../../../PostFeed/PostCommentsSection';
import PostFeedBody from '../../../PostFeed/PostFeedBody';
import '../../../PostFeed/PostFeedBody.scss';
import '../../../PostFeed/RepostUi.scss';
import { useAuthStore } from '../../../../zustand/useAuthStore';
import { isRepostCard, postAuthorDisplayName } from '../../../../utils/postShareContext';
import { resolvePostMenuPermissions } from '../../../../utils/postMenuPermissions';
import PostCardHeader from '../../../PostFeed/PostCardHeader';
import '../../../PostFeed/PostCardHeader.scss';
import SharePostModal from '../../../PostFeed/SharePostModal';
import EditPostModal from '../../../PostFeed/EditPostModal';
import DeletePostConfirmDialog from '../../../PostFeed/DeletePostConfirmDialog';
import ImageLightbox from '../../../PostFeed/ImageLightbox';

/**
 * Стрічка постів профілю (як у ProfileHome): завантаження даних — у useProfileAuthorFeed.
 */
export default function ProfilePostsFeed({
  feedPosts,
  feedLoading,
  feedError,
  feedActions,
  displayAvatar,
  titleName,
  onViewProfileAvatar,
  sectionClassName = 'feed',
  readOnly = false,
  onGetVip,
}) {
  const { t } = useTranslation();
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxImages, setLightboxImages] = useState([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxPost, setLightboxPost] = useState(null);
  const [lightboxCanManage, setLightboxCanManage] = useState(false);

  const [searchParams] = useSearchParams();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const refreshMe = useAuthStore((s) => s.refreshMe);

  const targetPostId = searchParams.get('post');

  useEffect(() => {
    if (!targetPostId || !feedPosts.length) return;

    const timeout = setTimeout(() => {
      const element = document.getElementById(`post-${targetPostId}`);

      if (element) {
        element.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });

        element.classList.add('highlight-post');

        setTimeout(() => {
          element.classList.remove('highlight-post');
        }, 2000);
      }
    }, 100);

    return () => clearTimeout(timeout);
  }, [targetPostId, feedPosts]);

  const openPostImageViewer = (images, startIndex = 0, post = null, canManage = false) => {
    const list = Array.isArray(images) ? images.filter(Boolean) : [];
    if (!list.length) return;
    const safeIndex = Math.min(Math.max(Number(startIndex) || 0, 0), list.length - 1);
    setLightboxImages(list);
    setLightboxIndex(safeIndex);
    setLightboxPost(post);
    setLightboxCanManage(canManage);
    setIsLightboxOpen(true);
  };

  const closeLightbox = () => {
    setIsLightboxOpen(false);
    setLightboxImages([]);
    setLightboxIndex(0);
    setLightboxPost(null);
    setLightboxCanManage(false);
  };

  const moveLightbox = (delta) => {
    if (!lightboxImages.length) return;
    setLightboxIndex((prev) => (prev + delta + lightboxImages.length) % lightboxImages.length);
  };

  const currentLightboxUrl = lightboxImages[lightboxIndex] || '';

  const saveLightboxPhoto = async () => {
    if (!currentLightboxUrl) return;
    try {
      await downloadPhoto(currentLightboxUrl);
    } catch (error) {
      console.error('[photo viewer save] failed', error);
      window.open(currentLightboxUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const makeLightboxPhotoProfile = async () => {
    if (!currentLightboxUrl || !lightboxCanManage) return;
    try {
      const file = await photoUrlToFile(currentLightboxUrl, 'avatar.jpg');
      await authApi.uploadAvatar(file);
      await refreshMe?.();
      toast.success(t('profile.photos.profileUpdated'));
    } catch (error) {
      toast.error(getApiErrorMessage(error) || t('profile.photos.profileUpdateError'));
    }
  };

  const sharedPostImageUrl = splitPostMedia(feedActions.sharePost).images[0]?.url || '';

  const downloadSharedPostPhoto = async () => {
    if (!sharedPostImageUrl) return;
    try {
      await downloadPhoto(sharedPostImageUrl, 'lunmeyo-post-photo.jpg');
    } catch (error) {
      console.error('[post share download] failed', error);
      toast.error(t('profile.photos.downloadError'));
    }
  };

  return (
    <>
      <section className={sectionClassName}>
        {feedLoading && (
          <p className="feedLoadingHint" aria-live="polite">
            {t('posts.loading')}
          </p>
        )}
        {!feedLoading && feedError && (
          <p className="feedErrorHint" role="alert">
            {feedError}
          </p>
        )}
        {!feedLoading && !feedError && feedPosts.length === 0 && (
          <p className="feedEmptyHint">{t('posts.empty')}</p>
        )}
        {feedPosts.map((post, feedIndex) => {
          const repost = isRepostCard(post);
          const headerName = repost
            ? postAuthorDisplayName(post.author)
            : titleName;
          const headerAvatar =
            (repost && post.author?.avatarUrl) || displayAvatar;
          const menuPerms = readOnly || post.accessLocked
            ? {
                canShowMenu: false,
                canEdit: false,
                canDelete: false,
                canRemoveFromFeed: false,
                canReport: false,
              }
            : resolvePostMenuPermissions(post, currentUserId);

          return (
          <article
            id={`post-${post.id}`}
            key={post.id}
            className={`postCard${post.permissions?.canEdit ? ' postCard--canEdit' : ''}${post.permissions?.canDelete ? ' postCard--canDelete' : ''}`}
            data-can-edit={post.permissions?.canEdit === true ? 'true' : 'false'}
            data-can-delete={post.permissions?.canDelete === true ? 'true' : 'false'}
          >
            <PostCardHeader
              avatarSrc={headerAvatar}
              onAvatarClick={() => onViewProfileAvatar?.()}
              avatarAriaLabel={t('profile.viewPhoto')}
              authorName={headerName}
              createdAt={post.createdAt}
              location={post.location}
              showRepostIcon={repost}
              canShowMenu={menuPerms.canShowMenu}
              canEdit={menuPerms.canEdit}
              canDelete={menuPerms.canDelete}
              canRemoveFromFeed={menuPerms.canRemoveFromFeed}
              onEdit={() => feedActions.openEditPost(post)}
              onDeleteRequest={() => feedActions.requestDeletePost(post)}
              onRemoveFromFeedRequest={() => feedActions.requestDeletePost(post)}
              reportPostId={menuPerms.canReport ? post.id : null}
              vipAction={feedActions.vipActionOf?.(post)}
              variant="profile"
            />

            <PostFeedBody
              post={post}
              postId={post.id}
              prioritizeFeedMedia={feedIndex === 0}
              onGetVip={onGetVip}
              onOpenLightbox={(images, index) =>
                openPostImageViewer(images, index, post, !repost && menuPerms.canEdit)
              }
            />

            {!readOnly && !post.accessLocked ? (
            <div className="postActions">
              <button
                className={`postActionBtn ${post.viewerState?.isLiked ? 'postActionBtn--active postActionBtn--liked' : ''}`}
                type="button"
                aria-label={t('posts.actions.like')}
                aria-pressed={post.viewerState?.isLiked === true}
                onClick={() => feedActions.onLike(post)}
              >
                <img
                  src={profileIcons.like || '/home/like.svg'}
                  className="postActionIcon"
                  alt=""
                />
                <span className="postActionCount">{post.counts?.likes ?? 0}</span>
              </button>

              <button
                className="postActionBtn"
                type="button"
                aria-label={t('posts.actions.comment')}
                onClick={() => feedActions.toggleCommentsOpen(post.id)}
              >
                <img
                  src={profileIcons.comments || '/home/comments.svg'}
                  className="postActionIcon"
                  alt=""
                />
                <span className="postActionCount">{post.counts?.comments ?? 0}</span>
              </button>

              <button
                className={`postActionBtn ${post.viewerState?.isSaved ? 'postActionBtn--active' : ''}`}
                type="button"
                aria-label={t('posts.actions.save')}
                aria-pressed={post.viewerState?.isSaved === true}
                onClick={() => feedActions.onSave(post)}
              >
                <img
                  src={profileIcons.saved || '/icon1/saved.svg'}
                  className="postActionIcon"
                  alt=""
                />
                <span className="postActionCount">{post.counts?.saves ?? 0}</span>
              </button>

              <button
                className="postActionBtn"
                type="button"
                aria-label={t('posts.actions.share')}
                onClick={() => feedActions.openSharePost(post)}
              >
                <img
                  src={profileIcons.share || '/home/to-share.svg'}
                  className="postActionIcon"
                  alt=""
                />
                <span className="postActionCount">{post.counts?.reposts ?? 0}</span>
              </button>
            </div>
            ) : null}

            {!readOnly && feedActions.isCommentsOpen(post.id) && (
              <PostCommentsSection
                post={post}
                comments={post.comments}
                commentDraft={feedActions.commentDraft}
                onCommentDraftChange={feedActions.setCommentDraft}
                onSubmitComment={() =>
                  feedActions.submitComment(post, feedActions.commentDraft)
                }
                onDeleteComment={(commentId, meta) =>
                  feedActions.onDeleteComment(post, commentId, meta)
                }
                onEditComment={(commentId, text, meta) =>
                  feedActions.onEditComment(post, commentId, text, meta)
                }
                onLikeComment={(commentId) =>
                  feedActions.onLikeComment(post, commentId)
                }
                likingCommentId={feedActions.likingCommentId}
                replyOpenCommentId={feedActions.replyOpenCommentId}
                replyDraft={feedActions.replyDraft}
                onReplyDraftChange={feedActions.setReplyDraft}
                onOpenReplyComposer={feedActions.openReplyComposer}
                onSubmitReply={feedActions.submitReply}
                onShowMoreReplies={feedActions.showMoreReplies}
                variant="profile"
              />
            )}
          </article>
          );
        })}
      </section>

      <ImageLightbox
        isOpen={isLightboxOpen}
        images={lightboxImages}
        index={lightboxIndex}
        onClose={closeLightbox}
        onPrev={() => moveLightbox(-1)}
        onNext={() => moveLightbox(1)}
        onEdit={lightboxCanManage && lightboxPost ? () => {
          const post = lightboxPost;
          closeLightbox();
          feedActions.openEditPost(post);
        } : undefined}
        onDelete={lightboxCanManage && lightboxPost ? () => {
          const post = lightboxPost;
          closeLightbox();
          feedActions.requestDeletePost(post);
        } : undefined}
        onSave={lightboxCanManage && currentLightboxUrl ? saveLightboxPhoto : undefined}
        onMakeProfile={lightboxCanManage ? makeLightboxPhotoProfile : undefined}
      />

      {!readOnly ? (
      <>
      <SharePostModal
        post={feedActions.sharePost}
        isOpen={Boolean(feedActions.sharePost)}
        onClose={feedActions.closeSharePost}
        onSendToUsers={feedActions.handleSendToUsers}
        onRepostToFeed={feedActions.handleRepostToFeed}
        isReposted={feedActions.sharePost?.viewerState?.isReposted === true}
        onDownload={sharedPostImageUrl ? downloadSharedPostPhoto : undefined}
        downloadLabel={t('profile.photos.download')}
      />

      <EditPostModal
        post={feedActions.editingPost}
        isOpen={Boolean(feedActions.editingPost)}
        onClose={feedActions.closeEditPost}
        onSave={feedActions.saveEditPost}
        saving={feedActions.isSavingEditPost}
        displayAvatar={displayAvatar}
      />

      <DeletePostConfirmDialog
        isOpen={Boolean(feedActions.deleteConfirmPost)}
        variant={feedActions.deleteConfirmIsRepost ? "repostRemove" : "delete"}
        onCancel={feedActions.cancelDeletePost}
        onConfirm={feedActions.confirmDeletePost}
        confirming={feedActions.isDeletingPost}
      />
      </>
      ) : null}

    </>
  );
}
