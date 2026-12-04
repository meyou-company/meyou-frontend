import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useAuthStore } from '../../zustand/useAuthStore';

export const SESSION_RECOVERY_TOAST_ID = 'auth-session-recovery';

/**
 * Temporary connection problem while the session is kept (offline / 5xx / 429 …).
 * Uses the app's existing sonner toasts — no new UI.
 */
export default function SessionRecoveryNotice() {
  const { t } = useTranslation();
  const isSessionRecovering = useAuthStore((s) => s.isSessionRecovering);
  const wasRecoveringRef = useRef(false);

  useEffect(() => {
    if (isSessionRecovering) {
      wasRecoveringRef.current = true;
      toast.warning(t('common.sessionRecovery.offline'), {
        id: SESSION_RECOVERY_TOAST_ID,
        duration: Infinity,
        action: {
          label: t('common.retry'),
          onClick: () => {
            void useAuthStore.getState().recoverSession({ manual: true });
          },
        },
      });
      return;
    }
    if (wasRecoveringRef.current) {
      wasRecoveringRef.current = false;
      toast.dismiss(SESSION_RECOVERY_TOAST_ID);
      if (useAuthStore.getState().isAuthed) {
        toast.success(t('common.sessionRecovery.restored'), { duration: 3000 });
      }
    }
  }, [isSessionRecovering, t]);

  return null;
}
