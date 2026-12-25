import { useAuthStore } from '../../zustand/useAuthStore';
import { getGuestPreviewProfilePath, useGuestPreviewStore } from '../../zustand/useGuestPreviewStore';
import { useNotificationsStore } from '../../zustand/useNotificationsStore';
import { useNavigate, useLocation } from 'react-router-dom';
import ThemeToggleDark from '../ThemeToggleDark/ThemeToggleDark';
import profileIcons from '../../constants/profileIcons';
import {
  useCloseMenuItem,
  useLogoutItem,
  useMenuItems,
} from '../../hooks/useMenuItems';
import { useLocaleStore } from '../../zustand/useLocaleStore';
import { useFeedbackStore } from '../../zustand/useFeedbackStore';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import './BurgerMenu.scss';
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import UserAvatar from '../UserAvatar/UserAvatar';
import { resolveBurgerMenuAction } from '../../constants/burgerMenuNavigation';

const GUEST_PREVIEW_BLOCKED_MENU = new Set([
  'edit',
  'account',
  'security',
  'policy',
  'blocked',
]);

export default function BurgerMenu({
  isOpen,
  onClose,
  onItemClick,
  toggleTheme,
  onOpenLanguageSettings,
}) {
  const { logout, user } = useAuthStore();
  const guestPreviewEnabled = useGuestPreviewStore((s) => s.enabled);
  const setGuestPreviewEnabled = useGuestPreviewStore((s) => s.setEnabled);
  const navigate = useNavigate();
  const location = useLocation();
  const toggleRef = useRef(null);
  useEscapeClose(isOpen, onClose);
  const resetNotifications = useNotificationsStore.getState().reset;
  const { t } = useTranslation();
  const menuItems = useMenuItems();
  const logoutItem = useLogoutItem();
  const closeItem = useCloseMenuItem();
  const currentLocale = useLocaleStore((s) => s.locale);
  const openFeedback = useFeedbackStore((s) => s.open);
  const feedbackUnreadCount = useFeedbackStore((s) => s.unreadCount);
  const fetchFeedbackUnreadCount = useFeedbackStore((s) => s.fetchUnreadCount);

  const avatarUrl = user?.avatarUrl || user?.avatar || null;

  const email = user?.email || '';

  const displayName = useMemo(() => {
    return [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.username || t('common.user');
  }, [user, t]);

  useEffect(() => {
    if (!isOpen) return undefined;
    void fetchFeedbackUnreadCount();
    return undefined;
  }, [isOpen, fetchFeedbackUnreadCount]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const html = document.documentElement;
    const { overflow: prevHtmlOverflow } = html.style;
    const { overflow: prevBodyOverflow } = document.body.style;
    html.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [isOpen]);

  const handleItemClick = async (id) => {
    if (guestPreviewEnabled && GUEST_PREVIEW_BLOCKED_MENU.has(id)) {
      toast.message(t('profile.guestPreview.actionDisabled'));
      onClose();
      return;
    }

    if (id === 'logout') {
      try {
        await logout();
        resetNotifications();
        navigate('/auth/login', { replace: true });
      } catch (error) {
        console.error('Logout error:', error);
      }

      onClose();
      return;
    }

    if (id === 'profile') {
      window.dispatchEvent(new CustomEvent('closeStoryOverlays'));
      navigate('/profile');
      onClose();
      return;
    }

    if (id === 'security') {
      navigate('/settings/security');
      onClose();
      return;
    }

    if (id === 'policy') {
      navigate('/settings/privacy');
      onClose();
      return;
    }

    if (id === 'edit') {
      navigate('/users/profile/edit');
      onClose();
      return;
    }

    if (id === 'language' || id === 'account') {
      if (id === 'account') {
        navigate('/settings/account');
      } else {
        onOpenLanguageSettings?.();
      }
      onClose();
      return;
    }

    if (id === 'blocked') {
      navigate('/settings/blocked');
      onClose();
      return;
    }

    if (id === 'suggestions') {
      openFeedback({ view: 'list' });
      onClose();
      return;
    }

    if (id === 'guest') {
      const next = !guestPreviewEnabled;
      const profilePath = getGuestPreviewProfilePath(location.pathname);
      setGuestPreviewEnabled(next, profilePath);
      if (next && location.pathname.replace(/\/$/, '') !== profilePath) {
        navigate(profilePath);
      }
      onClose();
      return;
    }

    const menuAction = resolveBurgerMenuAction(id);
    if (menuAction?.kind === 'route') {
      navigate(menuAction.path);
      onClose();
      return;
    }
    if (menuAction?.kind === 'feedback') {
      openFeedback({
        view: menuAction.view || 'compose',
        composeIntent: menuAction.composeIntent || 'default',
      });
      onClose();
      return;
    }

    if (id === 'terms') {
      navigate('/legal/terms');
      onClose();
      return;
    }

    if (id === 'privacy') {
      navigate('/legal/privacy');
      onClose();
      return;
    }

    if (id === 'dark') {
      toggleTheme();
    } else {
      onItemClick?.(id);
    }
    onClose();
  };

  const handleDarkClick = () => {
    const button = toggleRef.current?.querySelector('button');

    if (button) {
      button.click();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="profile-menu-wrap"
      role="dialog"
      aria-modal="true"
      aria-label={t('live.menu')}
      aria-hidden="false"
      onWheel={(e) => {
        if (!e.target.closest('.profile-menu__list')) e.preventDefault();
      }}
    >
      <div
        className="profile-menu__backdrop"
        onClick={onClose}
        role="button"
        tabIndex={0}
        aria-label={t('menu.closeMenu')}
      />
      <div className={`profile-menu ${isOpen ? 'profile-menu--open' : ''}`}>
        <div className="profile-menu__header">
          <div className="profile-menu__user">
            <button
              type="button"
              className="profile-menu__userTap"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('closeStoryOverlays'));
                navigate('/profile');
                onClose();
              }}
              aria-label={t('menu.myProfile')}
            >
              <div className="profile-menu__avatar-wrapper">
                <UserAvatar
                  user={user}
                  className="profile-menu__avatar"
                  src={avatarUrl || profileIcons.user}
                  alt=""
                  aria-hidden="true"
                />
                <span className="profile-menu__status-dot" />
              </div>

              <div className="profile-menu__infoWrapper">
                <span className="profile-menu__name">{displayName}</span>
                {email ? (
                  <a
                    href={`mailto:${email}`}
                    className="profile-menu__email profile-menu__email--belowTap"
                  >
                    {email}
                  </a>
                ) : null}
              </div>
            </button>
          </div>

          <button onClick={onClose} className="profile-menu__close">
            <img src={closeItem.icon} alt={closeItem.label} className="profile-menu__close--icon" />
          </button>
        </div>

        <div className="profile-menu__divider" />

        <nav className="profile-menu__list">
          {menuItems.map((item) => {
            // "Посмотреть как гость"
            if (item.id === 'guest') {
              return (
                <button
                  key={item.id}
                  type="button"
                  className="profile-menu__item"
                  onClick={() => handleItemClick(item.id)}
                  aria-pressed={guestPreviewEnabled}
                >
                  <img src={item.icon} alt="" className="profile-menu__icon" />
                  <span className="profile-menu__label">{item.label}</span>
                  <div
                    className={`profile-menu__guest-toggle${
                      guestPreviewEnabled ? ' is-on' : ''
                    }`}
                    aria-hidden="true"
                  >
                    <div className="profile-menu__toggle-track">
                      <div className="profile-menu__toggle-thumb" />
                    </div>
                  </div>
                </button>
              );
            }

            // "Темная тема" — с ThemeToggleDark
            if (item.id === 'dark') {
              return (
                <div
                  key={item.id}
                  className="profile-menu__item profile-menu__item--dark"
                  onClick={handleDarkClick}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && handleDarkClick()}
                >
                  <img
                    src={item.icon}
                    alt=""
                    className="profile-menu__icon profile-menu__icon--toggle"
                  />
                  <span className="profile-menu__label">{item.label}</span>

                  <div ref={toggleRef}>
                    <ThemeToggleDark className="profile-menu__theme-toggle" />
                  </div>
                </div>
              );
            }

            // остальные пункты как обычно
            return (
              <button
                key={item.id}
                className={`profile-menu__item ${item.type === 'toggle' ? 'profile-menu__item--toggle' : ''}`}
                onClick={() => handleItemClick(item.id)}
              >
                <img src={item.icon} alt="" className={`profile-menu__icon${item.id === 'music' ? ' profile-menu__icon--music' : ''}`} />
                <span className="profile-menu__label">{item.label}</span>
                {item.id === 'suggestions' && feedbackUnreadCount > 0 ? (
                  <span className="profile-menu__badge">
                    {feedbackUnreadCount > 9 ? '9+' : feedbackUnreadCount}
                  </span>
                ) : null}
              </button>
            );
          })}

          {/* язык */}
          <button
            className="profile-menu__item profile-menu__item--language"
            onClick={() => handleItemClick('language')}
          >
            <span className="profile-menu__label">
              {t(`settings.languages.${currentLocale}`)}
            </span>
            <img
              src={profileIcons.arrowRightFilledBlack}
              alt=""
              className="profile-menu__icon profile-menu__icon--language"
            />
          </button>

          {/* выход */}
          <div className="profile-menu__section">
            <button
              className="profile-menu__item profile-menu__item--logout"
              onClick={() => handleItemClick('logout')}
            >
              <img src={logoutItem.icon} alt="" className="profile-menu__icon " />
              <span className="profile-menu__label">{logoutItem.label}</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
