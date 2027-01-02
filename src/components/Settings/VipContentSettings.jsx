import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { VIP_CONTENT_KINDS, vipContentApi } from '../../services/vipContentApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import DeletePostConfirmDialog from '../PostFeed/DeletePostConfirmDialog';
import VipContentPicker from './VipContentPicker';
import './VipContentSettings.scss';

const MODES = ['ALL', 'NONE', 'LIMIT', 'SELECTED'];

function KindCard({ kind, summary, vipEnabled, busy, onMode, onPick }) {
  const { t } = useTranslation();
  const { mode, limit, open, total, exposed } = summary;
  const byHand = mode === 'LIMIT' || mode === 'SELECTED';
  return (
    <fieldset className="settings-card vipContent__kind" disabled={busy}>
      <legend className="vipContent__legend" dir="auto">{t(`vipContent.kind.${kind}`)}</legend>
      <p className="vipContent__count" dir="auto">{t('vipContent.open', { open, total })}</p>
      {vipEnabled ? (
        <>
          {MODES.map((value) => (
            <label key={value} className="vipContent__mode">
              <input
                type="radio"
                name={`vip-content-${kind}`}
                checked={mode === value}
                onChange={() => onMode(value)}
              />
              <span dir="auto">{t(`vipContent.mode.${value}`)}</span>
            </label>
          ))}
          <p className="vipContent__hint" dir="auto">{t(`vipContent.hint.${mode ?? 'UNSET'}`, { limit })}</p>
        </>
      ) : null}
      <p className="vipContent__hint" dir="auto">{t(`vipContent.about.${kind}`)}</p>
      {exposed ? (
        <p className="vipContent__warning" role="note" dir="auto">{t('vipContent.exposed', { count: exposed })}</p>
      ) : null}
      {(vipEnabled ? byHand : open < total) ? (
        <button type="button" className="vipContent__choose" onClick={() => onPick(mode)}>
          {t('vipContent.choose')}
        </button>
      ) : null}
    </fieldset>
  );
}

/** Which posts, photos and videos people without VIP see. The server decides and counts; nothing is opened by itself. */
export default function VipContentSettings({ vipEnabled }) {
  const { t } = useTranslation();
  const [overview, setOverview] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [picker, setPicker] = useState(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setOverview(await vipContentApi.overview());
    } catch {
      setFailed(true);
    }
  }, []);

  // Switching VIP on or off changes what is open.
  useEffect(() => {
    load();
  }, [load, vipEnabled]);

  const save = async (operation) => {
    if (busy) return;
    setBusy(true);
    try {
      setOverview(await operation());
      setConfirm(null);
      setPicker(null);
      toast.success(t('vipContent.saved'));
    } catch (error) {
      toast.error(getApiErrorMessage(error));
      load();
    } finally {
      setBusy(false);
    }
  };

  const chooseMode = (kind, mode) => {
    if (mode === 'ALL' || mode === 'NONE') setConfirm({ kind, mode });
    else setPicker({ kind, mode });
  };

  return (
    <section className="vipContent" aria-labelledby="vip-content-title">
      <h2 id="vip-content-title" className="vipContent__title" dir="auto">{t('vipContent.title')}</h2>
      <p className="vipContent__hint" dir="auto">{t(vipEnabled ? 'vipContent.subtitle' : 'vipContent.vipOff')}</p>
      {overview ? (
        VIP_CONTENT_KINDS.map((kind) => (
          <KindCard
            key={kind}
            kind={kind}
            summary={overview[kind]}
            vipEnabled={vipEnabled}
            busy={busy}
            onMode={(mode) => chooseMode(kind, mode)}
            onPick={(mode) => setPicker({ kind, mode })}
          />
        ))
      ) : null}
      {!overview && !failed ? <p role="status">{t('common.loading')}</p> : null}
      {failed ? (
        <div role="alert">
          <p dir="auto">{t('vipContent.loadError')}</p>
          <button type="button" className="vipContent__choose" onClick={load}>{t('common.retry')}</button>
        </div>
      ) : null}
      <DeletePostConfirmDialog
        isOpen={Boolean(confirm)}
        title={confirm ? `${t(`vipContent.kind.${confirm.kind}`)}. ${t(`vipContent.confirm.${confirm.mode}.title`)}` : ''}
        description={confirm ? t(`vipContent.confirm.${confirm.mode}.body`) : ''}
        confirmLabel={t('vipContent.confirm.yes')}
        cancelLabel={t('common.cancel')}
        confirming={busy}
        onCancel={() => !busy && setConfirm(null)}
        onConfirm={() => save(() => vipContentApi.setMode(confirm.kind, { mode: confirm.mode }))}
      />
      {picker ? (
        <VipContentPicker
          kind={picker.kind}
          mode={vipEnabled ? picker.mode : null}
          summary={overview[picker.kind]}
          busy={busy}
          onClose={() => !busy && setPicker(null)}
          onSave={(picked) => save(() => vipContentApi.savePicked(picker.kind, picked))}
        />
      ) : null}
    </section>
  );
}
