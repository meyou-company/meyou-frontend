import { useEffect, useRef } from 'react';
import { toast, Toaster } from 'sonner';
import { i18n } from './i18n';
import { I18nProvider } from './providers/I18nProvider';
import { useAuthStore } from './zustand/useAuthStore';
import AppRouter from './router/AppRouter';
import RootErrorBoundary from './components/RootErrorBoundary/RootErrorBoundary';
import { GlobalLoaderProvider } from './context/GlobalLoaderContext';
import GlobalLoader from './components/GlobalLoader/GlobalLoader';
import SessionRecoveryNotice from './components/SessionRecoveryNotice/SessionRecoveryNotice';
import { useModalFocusGuard } from './hooks/useModalFocusGuard';
import { useMenuFocusGuard } from './hooks/useMenuFocusGuard';
import { useModalScrollGuard } from './hooks/useModalScrollGuard';

function AppBootstrap() {
  useModalScrollGuard();
  useModalFocusGuard();
  useMenuFocusGuard();
  const didInitRef = useRef(false);

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;

    void useAuthStore.getState().init().catch(() => {
      toast.error(i18n.t('common.appLoadError'));
    });
  }, []);

  return (
    <GlobalLoaderProvider>
      <Toaster position="top-center" richColors closeButton />
      <SessionRecoveryNotice />
      <GlobalLoader />
      <AppRouter />
    </GlobalLoaderProvider>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <RootErrorBoundary>
        <AppBootstrap />
      </RootErrorBoundary>
    </I18nProvider>
  );
}
