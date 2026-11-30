import { Suspense, useEffect, useState } from 'react';
import { useFeedbackStore } from '../../zustand/useFeedbackStore';
import { lazyWidget } from '../../utils/lazyWidget';

const FeedbackModal = lazyWidget(
  () => import('./FeedbackModal'),
  { moduleId: 'feedback-modal' },
);

export default function FeedbackModalGate({ isOpen, onClose }) {
  const [loadChunk, setLoadChunk] = useState(
    () => useFeedbackStore.getState().isOpen,
  );

  useEffect(
    () =>
      useFeedbackStore.subscribe((state) => {
        if (state.isOpen) setLoadChunk(true);
      }),
    [],
  );

  if (!loadChunk) return null;

  return (
    <Suspense fallback={null}>
      <FeedbackModal isOpen={isOpen} onClose={onClose} />
    </Suspense>
  );
}