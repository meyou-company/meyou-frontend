import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { musicErrorToastOptions } from '../music/musicErrorToast';
import { musicUploadApi } from '../services/musicUploadApi';
import { getApiErrorCode, getApiErrorMessage } from '../utils/getApiErrorMessage';

function toastErr(err, t) {
  const code = getApiErrorCode(err);
  const localized =
    code && code.startsWith('MUSIC_')
      ? t(`errors.${code}`, { defaultValue: getApiErrorMessage(err) })
      : getApiErrorMessage(err);
  toast.error(localized || t('musicUi.errors.generic'), musicErrorToastOptions(code));
}

export function useMusicUploads({ enabled = true } = {}) {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadUploads = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const res = await musicUploadApi.listUploads({ limit: 50 });
      setItems(res.items ?? []);
    } catch (err) {
      toastErr(err, t);
    } finally {
      setLoading(false);
    }
  }, [enabled, t]);

  const refreshOne = useCallback(async (trackId) => {
    try {
      const row = await musicUploadApi.getUpload(trackId);
      setItems((prev) => {
        const ix = prev.findIndex((x) => x.id === trackId);
        if (ix < 0) return [row, ...prev];
        const next = [...prev];
        next[ix] = row;
        return next;
      });
      return row;
    } catch {
      return null;
    }
  }, []);

  const removeLocal = useCallback((trackId) => {
    setItems((prev) => prev.filter((x) => x.id !== trackId));
  }, []);

  const deleteUpload = useCallback(
    async (trackId) => {
      try {
        await musicUploadApi.deleteUpload(trackId);
        removeLocal(trackId);
      } catch (err) {
        toastErr(err, t);
      }
    },
    [removeLocal, t],
  );

  const resubmit = useCallback(
    async (trackId) => {
      try {
        await musicUploadApi.resubmit(trackId);
        await refreshOne(trackId);
      } catch (err) {
        toastErr(err, t);
      }
    },
    [refreshOne, t],
  );

  return {
    items,
    loading,
    loadUploads,
    refreshOne,
    deleteUpload,
    resubmit,
  };
}