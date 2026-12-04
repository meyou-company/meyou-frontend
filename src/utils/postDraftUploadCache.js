/**
 * Media already uploaded for the current post draft, keyed by the original File the user picked.
 *
 * When publishing / saving fails after some files reached Cloudinary (network loss, POST /posts
 * error), a retry reuses those URLs instead of uploading the same bytes again — otherwise every
 * retry would leave orphan copies in Cloudinary. The backend media registry (SEC-009) accepts an
 * uploaded URL again for the same owner until it is bound to a post.
 *
 * WeakMap: entries disappear together with the draft (File objects are dropped on success,
 * removal or when the composer / edit modal unmounts).
 */
const uploadedByFile = new WeakMap();

/** @returns {{ url: string, mediaType: 'IMAGE' | 'VIDEO' } | null} */
export function getDraftUploadedMedia(file) {
  return (file && uploadedByFile.get(file)) || null;
}

export function rememberDraftUploadedMedia(file, result) {
  if (file && result?.url) uploadedByFile.set(file, { url: result.url, mediaType: result.mediaType });
}
