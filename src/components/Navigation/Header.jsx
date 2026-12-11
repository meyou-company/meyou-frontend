import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { profileIcons, useNavItems } from '../../hooks/useNavItems';
import MessagesNavBadge from '../Messages/MessagesNavBadge.jsx';
import { LuPlay } from 'react-icons/lu';
import './Header.scss';

export default function Header({ alwaysVisible = false, includeMusic = false }) {
  const { t } = useTranslation();
  const navItems = useNavItems();
  const items = includeMusic
    ? [...navItems.slice(0, 2), { key: 'music', label: t('menu.music'), path: '/music' }, ...navItems.slice(2)]
    : navItems;

  return (
    <nav
      className={`header ${alwaysVisible ? 'header--always-visible' : ''}`}
      aria-label={t('live.mainNavigation')}
    >
      {items.map((item) => (
        <NavLink
          key={item.key}
          to={item.path}
          className={({ isActive }) => `header__navItem ${isActive ? 'active' : ''}`}
        >
          <span className="header__navIconWrap">
            {item.key === 'music' ? (
              <span className="header__musicIcon" aria-hidden="true"><LuPlay fill="currentColor" /></span>
            ) : <img src={profileIcons[item.icon]} className="header__icon" alt="" />}
            {item.key === 'messages' && <MessagesNavBadge />}
          </span>

          <span className="header__title">{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
