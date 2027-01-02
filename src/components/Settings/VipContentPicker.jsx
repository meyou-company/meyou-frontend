import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LuFileText, LuPlay } from 'react-icons/lu';
import { VIP_CONTENT_MAX, vipContentApi } from '../../services/vipContentApi';
import { cloudinarySquareUrl } from '../../utils/cloudinaryDisplayUrl';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { useDialogKeys } from '../Users/Profile/ProfilePhotos/useDialogKeys';

const PAGE = 40;

function Preview({ item, kind }) {
  const picture = item.thumbnailUrl || (kind === 'videos' ? null : item.url);
  if (picture) return <img src={cloudinarySquareUrl(picture, 240)} alt="" loading="lazy" />;
  if (kind === 'videos' && item.url) return <video src={item.url} muted playsInline preload="metadata" aria-hidden="true" />;
  return kind === 'videos' ? <LuPlay aria-hidden="true" /> : <LuFileText aria-hidden="true" />;
}

/**
 * The owner picks what stays open. Only the differences are kept here, so items of pages that are not loaded are not
 * touched; after «deselect all» the picked list is complete by itself. `mode: null` (VIP is off): only opening.
 */
export default function VipContentPicker({ kind, mode, summary, busy, onClose, onSave }) {
  const { t } = useTranslation();
  const panelRef = useRef(null);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [cleared, setCleared] = useState(false);
  const [changed, setChanged] = useState(() => new Map());
  const [limit, setLimit] = useState(String(summary.limit ?? 3));

  useDialogKeys(panelRef, { onClose });

  const load = useCallback(async (next) => {
    setLoading(true);
    setError(null);
    try {
      const res = await vipContentApi.items(kind, { page: next, limit: PAGE });
      setItems((current) => {
        const known = new Set(current.map((item) => item.id));
        return [...current, ...res.items.filter((item) => !known.has(item.id))];
      });
      setTotal(res.total);
      setPage(next);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    load(1);
  }, [load]);

  const wasOpen = (item) => !cleared && item.open;
  const isOpen = (item) => changed.get(item.id) ?? wasOpen(item);
  const toggle = (item) =>
    setChanged((current) => {
      const next = new Map(current);
      const value = !(next.get(item.id) ?? wasOpen(item));
      if (value === wasOpen(item)) next.delete(item.id);
      else next.set(item.id, value);
      return next;
    });

  const open = [...changed].filter(([, value]) => value).map(([id]) => id);
  const close = [...changed].filter(([, value]) => !value).map(([id]) => id);
  const count = (cleared ? 0 : summary.open) + open.length - close.length;
  const number = Number(limit);
  const limited = mode === 'LIMIT';
  const limitOk = !limited || (Number.isInteger(number) && number >= 1 && number <= VIP_CONTENT_MAX);
  const tooMany = limited && limitOk && count > number;

  const save = () =>
    onSave({
      mode: mode ?? undefined,
      limit: limited ? number : undefined,
      ...(cleared ? { only: open } : { open, close }),
    });

  return (
    <div className="vipPicker" role="presentation" onClick={onClose}>
      <div
        ref={panelRef}
        className="vipPicker__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vip-picker-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="vip-picker-title" className="vipContent__title" dir="auto">
          {t('vipContent.choose')}: {t(`vipContent.kind.${kind}`)}
        </h2>
        {limited ? (
          <label className="settings-form__field">
            <span className="settings-form__label" dir="auto">{t('vipContent.picker.limit')}</span>
            <input
              className="settings-form__input"
              type="number"
              inputMode="numeric"
              min={1}
              max={VIP_CONTENT_MAX}
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
            />
          </label>
        ) : null}
        <div className="vipPicker__bar">
          <strong role="status" dir="auto">
            {limited && limitOk
              ? t('vipContent.picker.selectedOf', { count, limit: number })
              : t('vipContent.picker.selected', { count })}
          </strong>
          {mode && count > 0 ? (
            <button
              type="button"
              className="vipPicker__clear"
              onClick={() => {
                setCleared(true);
                setChanged(new Map());
              }}
            >
              {t('vipContent.picker.clear')}
            </button>
          ) : null}
        </div>
        {!limitOk ? <p className="settings-form__error" role="alert" dir="auto">{t('errors.VIP_CONTENT_LIMIT_REQUIRED')}</p> : null}
        {tooMany ? <p className="settings-form__error" role="alert" dir="auto">{t('vipContent.picker.tooMany')}</p> : null}

        <div className="vipPicker__list">
          {items.map((item) => {
            const text = item.text?.replace(/\u200B/g, '').trim() || t('vipContent.picker.noText');
            return (
              <label key={item.id} className={`vipPicker__item${item.closedByPost ? ' is-disabled' : ''}`}>
                <span className="vipPicker__preview"><Preview item={item} kind={kind} /></span>
                <input
                  type="checkbox"
                  checked={isOpen(item)}
                  disabled={busy || item.closedByPost || (!mode && item.open)}
                  onChange={() => toggle(item)}
                />
                <span className="vipPicker__text" dir="auto">
                  {item.closedByPost ? t('vipContent.picker.closedByPost') : text}
                </span>
              </label>
            );
          })}
          {total === 0 ? <p dir="auto">{t('vipContent.picker.empty')}</p> : null}
          {loading ? <p role="status">{t('common.loading')}</p> : null}
          {error ? <p role="alert" dir="auto">{getApiErrorMessage(error)}</p> : null}
          {!loading && (error || (total !== null && page * PAGE < total)) ? (
            <button type="button" className="vipContent__choose" onClick={() => load(page + 1)}>
              {t(error ? 'common.retry' : 'vipContent.picker.more')}
            </button>
          ) : null}
        </div>

        <div className="vipPicker__actions">
          <button type="button" className="vipContent__choose" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="settings-form__submit"
            onClick={save}
            disabled={busy || !limitOk || tooMany || (!mode && !open.length)}
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
