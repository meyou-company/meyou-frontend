import { lazy, Suspense, useEffect, useState } from 'react';

const StoryViewerModal = lazy(() => import('./StoryViewerModal'));

/**
 * Loads StoryViewerModal chunk only after the viewer is opened at least once.
 */
export default function StoryViewerModalGate(props) {
  const { isOpen } = props;
  const [loadChunk, setLoadChunk] = useState(Boolean(isOpen));

  useEffect(() => {
    if (isOpen) setLoadChunk(true);
  }, [isOpen]);

  if (!loadChunk) return null;

  return (
    <Suspense fallback={null}>
      <StoryViewerModal {...props} />
    </Suspense>
  );
}