import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCallOverlayScrollLock } from '../../hooks/useCallOverlayScrollLock';
import './MusicModals.scss';

function computePosition(anchorRect, menuSize) {
  const pad = 12;
  const gap = 8;
  const { width: menuW, height: menuH } = menuSize;
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;

  let top = anchorRect.bottom + gap;
  let left = anchorRect.right - menuW;

  if (top + menuH > viewportH - pad) top = anchorRect.top - menuH - gap;
  if (left + menuW > viewportW - pad) left = viewportW - menuW - pad;
  if (left < pad) left = pad;
  if (top < pad) top = pad;

  return { top, left };
}

export default function MusicTrackContextMenu({
  isOpen,
  anchorRect,
  track,
  onClose,
  onAction,
}) {
  const { t } = useTranslation();
  const menuRef = useRef(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [ready, setReady] = useState(false);
  // Background page must not scroll under the open menu (music keeps playing).
  useCallOverlayScrollLock(Boolean(isOpen && track));

  const baseItems = [
    { id: 'playlist', label: t('musicUi.menu.addToPlaylist') },
    { id: 'share', label: t('musicUi.menu.share') },
    { id: 'artist', label: t('musicUi.menu.goToArtist') },
    { id: 'stories', label: t('musicUi.menu.useInStories') },
    { id: 'report', label: t('musicUi.menu.reportCopyright'), danger: true },
  ];

  const ownItems = track?.isOwn
    ? [
        { id: 'edit', label: t('musicUi.menu.edit') },
        { id: 'delete', label: t('musicUi.menu.delete'), danger: true },
      ]
    : [];

  const items = [...baseItems, ...ownItems];

  useLayoutEffect(() => {
    if (!isOpen || !anchorRect || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    setPosition(computePosition(anchorRect, { width: rect.width, height: rect.height }));
    setReady(true);
  }, [isOpen, anchorRect, items.length]);

  useEffect(() => {
    if (!isOpen) {
      setReady(false);
      return undefined;
    }
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    const onPointer = (e) => {
      if (!menuRef.current?.contains(e.target)) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !track) return null;

  const isMobile = window.innerWidth < 768;

  return (
    <div
      className={`musicContextMenuOverlay${isMobile ? ' musicContextMenuOverlay--sheet' : ''}`}
      role="presentation"
    >
      <div
        ref={menuRef}
        className={`musicContextMenu${ready ? ' is-ready' : ''}${isMobile ? ' musicContextMenu--sheet' : ''}`}
        style={isMobile ? undefined : { top: position.top, left: position.left }}
        role="menu"
        aria-label={t('musicUi.menu.open')}
      >
        <ul className="musicContextMenu__list">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                role="menuitem"
                className={`musicContextMenu__item${item.danger ? ' musicContextMenu__item--danger' : ''}`}
                onClick={() => {
                  onAction?.(item.id, track);
                  onClose?.();
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
        {isMobile ? (
          <button type="button" className="musicContextMenu__cancel" onClick={onClose}>
            {t('common.cancel')}
          </button>
        ) : null}
      </div>
    </div>
  );
}