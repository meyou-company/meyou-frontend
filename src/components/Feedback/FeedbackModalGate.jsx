import { Suspense, useEffect, useMemo, useState } from 'react';
import { useFeedbackStore } from '../../zustand/useFeedbackStore';
import { lazyWidget } from '../../utils/lazyWidget';
import { WidgetChunkErrorBoundary } from '../WidgetChunkErrorBoundary';

export default function FeedbackModalGate({ isOpen, onClose }) {
  const [loadChunk, setLoadChunk] = useState(
    () => useFeedbackStore.getState().isOpen,
  );
  const [importAttempt, setImportAttempt] = useState(0);

  const FeedbackModal = useMemo(
    () => lazyWidget(() => import('./FeedbackModal')),
    [importAttempt],
  );

  useEffect(
    () =>
      useFeedbackStore.subscribe((state) => {
        if (state.isOpen) setLoadChunk(true);
      }),
    [],
  );

  if (!loadChunk || !isOpen) return null;

  return (
    <WidgetChunkErrorBoundary
      resetKey={importAttempt}
      onRetry={() => setImportAttempt((n) => n + 1)}
    >
      <Suspense fallback={null}>
        <FeedbackModal isOpen={isOpen} onClose={onClose} />
      </Suspense>
    </WidgetChunkErrorBoundary>
  );
}