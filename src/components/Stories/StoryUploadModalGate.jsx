import { lazy, Suspense, useEffect, useState } from 'react';

const StoryUploadModal = lazy(() => import('./StoryUploadModal'));

/** Defers StoryUploadModal JS/CSS until the user opens story upload. */
export default function StoryUploadModalGate(props) {
  const { isOpen } = props;
  const [loadChunk, setLoadChunk] = useState(Boolean(isOpen));

  useEffect(() => {
    if (isOpen) setLoadChunk(true);
  }, [isOpen]);

  if (!loadChunk) return null;

  return (
    <Suspense fallback={null}>
      <StoryUploadModal {...props} />
    </Suspense>
  );
}