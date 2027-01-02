import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import profileIcons from '../../constants/profileIcons';
import VipAccessInfoModal from '../Users/Profile/VipAccessInfoModal/VipAccessInfoModal';
import './VipLock.scss';

/** VIP content the viewer has no access to: a lock that explains VIP. `tile`: a square in a grid. */
export default function VipLock({ label, tile = false, onGetVip }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`vipLock${tile ? ' vipLock--tile' : ''}`}
        onClick={(event) => {
          event.stopPropagation();
          if (onGetVip) onGetVip();
          else setOpen(true);
        }}
      >
        <img src={profileIcons.lockBlack} alt="" className="vipLock__icon" />
        <span className="vipLock__label" dir="auto">{label}</span>
        <span className="vipLock__cta" dir="auto">{t('profile.vipAccess.getVipAccess')}</span>
      </button>
      {open
        ? createPortal(
            // The card behind has click handlers of its own.
            <div onClick={(event) => event.stopPropagation()}>
              <VipAccessInfoModal isOpen variant="purchase" onClose={() => setOpen(false)} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
