import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getGiftDisplayById } from '../../constants/giftDisplayCatalog';
import { giftsApi } from '../../services/giftsApi';
import {
  selectPendingGiftCount,
  useGiftInboxStore,
} from '../../zustand/useGiftInboxStore';
import {
  BASE_IN,
  BURST_HEARTS,
  BURST_SPARKS,
  CLOSED_OUT,
  FLASH,
  GIFT_RISE,
  GLOW,
  LID_FLY,
  RAYS_IN,
  RAYS_PATH,
  SHAKE,
} from './giftBoxMotion';
import GiftFireworks from './GiftFireworks';
import Moving from './Moving';
import './GiftBoxOverlay.scss';

const BOX_CLOSED = '/gifts/box/gift-box-closed.webp';
const BOX_BASE = '/gifts/box/gift-box-base.webp';
const BOX_LID = '/gifts/box/gift-box-lid.webp';

// Phase times of the mobile app: the box trembles, then the fireworks go up.
const ENTER_MS = 480;
const OPENING_MS = 1750;
const DISMISS_MS = 280;
const REDUCED_ENTER_MS = 80;
const REDUCED_OPENING_MS = 180;
const REDUCED_DISMISS_MS = 140;

const SMILE_ASSET = '/gifts/smile.webp';

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

const PREVIEW_SENDER = { firstName: 'Anja', lastName: 'Kuzma' };

const PREVIEW_GIFTS = {
  smile: {
    id: 'preview',
    giftId: 'smile',
    message: 'Для тебе 💕',
    image: SMILE_ASSET,
    nameKey: 'gifts.catalog.smile',
    sender: PREVIEW_SENDER,
    gift: {
      id: 'smile',
      image: SMILE_ASSET,
      nameKey: 'gifts.catalog.smile',
    },
  },
  flowers: {
    id: 'preview',
    giftId: 'flowers',
    message: 'Для тебе 💕',
    image: '/gifts/flowers.png',
    nameKey: 'gifts.catalog.flowers',
    sender: PREVIEW_SENDER,
    gift: {
      id: 'flowers',
      image: '/gifts/flowers.png',
      nameKey: 'gifts.catalog.flowers',
    },
  },
};

function previewGiftFromQuery() {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('giftBoxPreview');
  if (value === 'flowers') return PREVIEW_GIFTS.flowers;
  if (value === '1' || value === 'smile') return PREVIEW_GIFTS.smile;
  return null;
}

function resolveGiftKind(current) {
  const id = current?.gift?.id || current?.giftId || '';
  if (id === 'smile') return 'smile';
  const image = current?.gift?.image || current?.image || '';
  if (typeof image === 'string' && /\/smile\.(webp|jpg|png)(\?|$)/i.test(image)) {
    return 'smile';
  }
  return 'default';
}

function resolveGiftImage(current, giftKind) {
  if (giftKind === 'smile') return SMILE_ASSET;
  const id = current?.gift?.id || current?.giftId;
  return getGiftDisplayById(id)?.image || current?.gift?.image || current?.image;
}

function senderIdOf(item) {
  return item?.sender?.id || item?.senderId || '';
}

export default function GiftBoxOverlay() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const queued = useGiftInboxStore((s) => s.queue[0] || null);
  const pendingCount = useGiftInboxStore(selectPendingGiftCount);
  const current = queued || previewGiftFromQuery();
  const dismissCurrent = useGiftInboxStore((s) => s.dismissCurrent);
  const markOpened = useGiftInboxStore((s) => s.markOpened);
  const [phase, setPhase] = useState('enter');
  const [busy, setBusy] = useState(false);
  const [openedId, setOpenedId] = useState(null);
  const [previewClosed, setPreviewClosed] = useState(false);
  const [suppressed, setSuppressed] = useState(false);
  const timersRef = useRef([]);
  const thanksRef = useRef(null);
  const sceneRef = useRef(null);
  const giftIdRef = useRef(null);
  const pendingCountRef = useRef(pendingCount);

  const clearTimers = () => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  };

  const later = (fn, ms) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  useEffect(() => {
    if (pendingCount > pendingCountRef.current) setSuppressed(false);
    pendingCountRef.current = pendingCount;
  }, [pendingCount]);

  useEffect(() => {
    clearTimers();
    if (!current?.id || suppressed) return undefined;
    giftIdRef.current = current.id;
    setBusy(false);
    setPhase('enter');
    later(
      () => setPhase('idle'),
      prefersReducedMotion() ? REDUCED_ENTER_MS : ENTER_MS,
    );
    return clearTimers;
  }, [current?.id, suppressed]);

  useEffect(() => {
    if (phase === 'revealed') {
      thanksRef.current?.focus();
    }
  }, [phase]);

  if (previewClosed || !current || (suppressed && queued)) return null;

  const gift = current.gift || {};
  const giftKind = resolveGiftKind(current);
  const image = resolveGiftImage(current, giftKind);
  const nameKey =
    gift.nameKey ||
    current.nameKey ||
    getGiftDisplayById(gift.id || current.giftId)?.nameKey;
  const giftName = nameKey ? t(nameKey) : '';
  const sender = current.sender;
  const senderName = sender
    ? [sender.firstName, sender.lastName].filter(Boolean).join(' ') ||
      sender.username
    : '';
  const message = typeof current.message === 'string' ? current.message.trim() : '';
  const showIdleCopy = phase === 'enter' || phase === 'idle';
  const opened = openedId === current.id;
  const showRevealCard = opened && (phase === 'revealed' || phase === 'dismiss');
  const still = prefersReducedMotion();
  const moving = { play: opened, still };
  const canTapBox = phase === 'idle' && !busy;
  const canDismiss = (phase === 'idle' || phase === 'revealed') && !busy;

  const handleOpen = () => {
    if (!canTapBox) return;
    setBusy(true);
    setPhase('opening');
    const id = current.id;
    setOpenedId(id);
    if (id !== 'preview') {
      void giftsApi
        .open(id)
        .then(() => {
          if (giftIdRef.current !== id) return;
          markOpened(id);
          window.dispatchEvent(new CustomEvent('meyou:gift-opened'));
        })
        .catch(() => {
          /* Gift stays PENDING in DB and will show again after refresh. */
        });
    }
    later(() => {
      setPhase('revealed');
      setBusy(false);
    }, prefersReducedMotion()
      ? REDUCED_OPENING_MS
      : OPENING_MS);
  };

  const handleDismiss = () => {
    if (!canDismiss) return;
    const openedThisGift = phase === 'revealed';
    setBusy(true);
    setPhase('dismiss');
    later(() => {
      setBusy(false);
      if (current.id === 'preview') {
        setPreviewClosed(true);
        return;
      }
      if (openedThisGift) {
        dismissCurrent();
        return;
      }
      setSuppressed(true);
      // Hidden, not removed: the box comes back with the next gift and must start anew.
      setPhase('enter');
    }, prefersReducedMotion() ? REDUCED_DISMISS_MS : DISMISS_MS);
  };

  const handleThanks = () => {
    if (!canDismiss || phase !== 'revealed') return;
    const senderId = senderIdOf(current);
    const name = senderName;
    const isPreview = current.id === 'preview';
    setBusy(true);
    setPhase('dismiss');
    later(() => {
      setBusy(false);
      if (senderId) {
        navigate(`/my-gifts?to=${encodeURIComponent(senderId)}&thank=1`, {
          replace: true,
          state: { receiverName: name },
        });
      }
      if (!isPreview) dismissCurrent();
      else setPreviewClosed(true);
    }, prefersReducedMotion() ? REDUCED_DISMISS_MS : DISMISS_MS);
  };

  return (
    <div
      className={`gift-box-overlay gift-box-overlay--${phase} gift-box-overlay--gift-${giftKind}`}
      role="dialog"
      aria-modal="true"
      aria-label={t('gifts.boxAria')}
      dir={i18n.dir()}
    >
      <button
        type="button"
        className="gift-box-overlay__backdrop"
        onClick={handleDismiss}
        disabled={!canDismiss}
        aria-label={t('common.close')}
      />

      {opened && !still ? <GiftFireworks key={current.id} sceneRef={sceneRef} /> : null}

      <div className="gift-box-overlay__stage">
        <div
          key={current.id}
          ref={sceneRef}
          className="gift-box-overlay__scene"
          aria-hidden={showRevealCard}
        >
          <div className="gift-box-overlay__aura" />

          <div className="gift-box-overlay__bob">
            <Moving className="gift-box-overlay__box" motion={SHAKE} {...moving}>
              {still ? null : (
                <Moving className="gift-box-overlay__rays" motion={RAYS_IN} {...moving}>
                  <svg viewBox="0 0 200 200">
                    <defs>
                      <radialGradient
                        id="gift-box-rays"
                        cx="100"
                        cy="100"
                        r="100"
                        gradientUnits="userSpaceOnUse"
                      >
                        <stop offset="0.1" stopColor="#ffc857" stopOpacity="0.6" />
                        <stop offset="1" stopColor="#ffc857" stopOpacity="0" />
                      </radialGradient>
                    </defs>
                    <path d={RAYS_PATH} fill="url(#gift-box-rays)" />
                  </svg>
                </Moving>
              )}
              <Moving
                as="img"
                src={BOX_BASE}
                alt=""
                className="gift-box-overlay__base"
                draggable={false}
                motion={BASE_IN}
                {...moving}
              />
              <Moving className="gift-box-overlay__innerGlow" motion={GLOW} {...moving} />
              <Moving
                as="img"
                src={BOX_LID}
                alt=""
                className="gift-box-overlay__lid"
                draggable={false}
                motion={LID_FLY}
                {...moving}
              />
              <Moving
                as="img"
                src={BOX_CLOSED}
                alt=""
                className="gift-box-overlay__closed"
                draggable={false}
                motion={CLOSED_OUT}
                {...moving}
              />
              {image ? (
                <Moving
                  as="img"
                  src={image}
                  alt={showRevealCard ? giftName : ''}
                  className="gift-box-overlay__gift"
                  draggable={false}
                  motion={GIFT_RISE[giftKind]}
                  {...moving}
                />
              ) : null}
            </Moving>
          </div>

          {opened && !still ? (
            <div className="gift-box-overlay__burst" aria-hidden="true">
              {BURST_SPARKS.map(({ size, motion }, index) => (
                <Moving
                  key={`s-${index}`}
                  className="gift-box-overlay__spark"
                  style={{ '--size': `${size}px` }}
                  motion={motion}
                  play
                />
              ))}
              {BURST_HEARTS.map(({ size, motion }, index) => (
                <Moving
                  key={`h-${index}`}
                  className="gift-box-overlay__heart"
                  style={{ '--size': `${size}px` }}
                  motion={motion}
                  play
                >
                  ❤
                </Moving>
              ))}
              <Moving className="gift-box-overlay__flash" motion={FLASH} play />
            </div>
          ) : null}

          {showIdleCopy ? (
            <button
              type="button"
              className="gift-box-overlay__boxHit"
              onClick={handleOpen}
              disabled={!canTapBox}
              aria-label={t('gifts.tapToOpen')}
            />
          ) : null}
        </div>

        <div className="gift-box-overlay__footer">
          {showIdleCopy ? (
            <>
              <p className="gift-box-overlay__kicker">{t('gifts.youHaveAGift')}</p>
              <p className="gift-box-overlay__hint">{t('gifts.tapToOpen')}</p>
            </>
          ) : null}

          {showRevealCard ? (
            <div className="gift-box-overlay__card">
              {senderName ? (
                <p className="gift-box-overlay__from">
                  {t('gifts.fromSender', { name: senderName })}
                </p>
              ) : null}
              {giftName ? (
                <p className="gift-box-overlay__name">{giftName}</p>
              ) : null}
              {message ? (
                <p className="gift-box-overlay__message">{message}</p>
              ) : null}
              <button
                type="button"
                ref={thanksRef}
                className="gift-box-overlay__thanks"
                onClick={handleThanks}
              >
                {t('gifts.thankYou')}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
