import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import StoryViewerModalGate from '../../components/Stories/StoryViewerModalGate';
import { storiesApi } from '../../services/storiesApi';
import { useAuthStore } from '../../zustand/useAuthStore';
import { buildStoryViewerGroupFromOpen } from '../../utils/storyViewerOpen';

export default function StoryDeepLinkPage() {
  const { storyId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const currentUserId = user?.id;
  const [viewerGroup, setViewerGroup] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!storyId) {
      navigate('/', { replace: true });
      return undefined;
    }

    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const openPayload = await storiesApi.openForMessenger(storyId);
        const fallbackAuthor = {
          id: user?.id,
          username: user?.username,
          name: user?.firstName || user?.username || '',
          avatarUrl: user?.avatarUrl,
        };
        const group = buildStoryViewerGroupFromOpen(openPayload, fallbackAuthor);
        if (cancelled) return;
        if (group) {
          setViewerGroup(group);
        } else {
          toast.error(t('messenger.storyUnavailable'));
          navigate('/', { replace: true });
        }
      } catch {
        if (!cancelled) {
          toast.error(t('messenger.storyUnavailable'));
          navigate('/', { replace: true });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [storyId, navigate, t, user?.id, user?.username, user?.firstName, user?.avatarUrl]);

  if (loading) {
    return (
      <div className="storyDeepLinkPage" aria-busy="true" aria-live="polite">
        <p>{t('common.loading')}</p>
      </div>
    );
  }

  if (!viewerGroup) return null;

  return (
    <StoryViewerModalGate
      isOpen
      groups={[viewerGroup]}
      initialGroupIndex={0}
      initialStoryIndex={0}
      currentUserId={currentUserId}
      onClose={() => navigate('/', { replace: true })}
    />
  );
}