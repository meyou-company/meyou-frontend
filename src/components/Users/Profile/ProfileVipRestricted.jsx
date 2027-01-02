import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { DEFAULT_AVATAR } from '../../../constants/brand';
import { useProfileAuthorFeed } from '../../../hooks/useProfileAuthorFeed';
import ProfilePostsFeed from './ProfilePostsFeed/ProfilePostsFeed';
import './ProfileVipRestricted.scss';

/**
 * The owner blocked me, but my paid VIP access remains: VIP and public posts to look at. The server sends nothing else
 * about the owner, so nothing else is drawn, and no action that it would refuse is offered.
 */
export default function ProfileVipRestricted({ user, loadSecondary, onReport }) {
  const { t } = useTranslation();
  const { feedPosts, feedLoading, feedError, feedActions } = useProfileAuthorFeed(user.id, {
    enabled: loadSecondary,
    readOnly: true,
  });
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ');
  const avatar = user.avatarUrl || DEFAULT_AVATAR;
  const handle = encodeURIComponent(user.username);

  return (
    <div className="profileVipRestricted" data-testid="profile-vip-restricted">
      <header className="profileVipRestricted__head">
        <img className="profileVipRestricted__avatar" src={avatar} alt="" />
        <div>
          <h1>{user.username || fullName}</h1>
          {fullName && fullName !== user.username ? <p>{fullName}</p> : null}
        </div>
      </header>
      <p className="profileVipRestricted__note" role="note" dir="auto">
        {t('vipSubscriptions.contactRestricted')}
      </p>
      <nav className="profileVipRestricted__actions" aria-label={t('profile.visitor.profileActions')}>
        <Link dir="auto" to={`/profile/${handle}/photos`}>{t('profile.tabs.photo')}</Link>
        <Link dir="auto" to={`/video?authorId=${encodeURIComponent(user.id)}`}>{t('profile.tabs.video')}</Link>
        <Link dir="auto" to="/settings/vip-subscriptions">{t('vipSubscriptions.manage')}</Link>
        <button dir="auto" type="button" onClick={onReport}>
          {t('profile.visitor.report')}
        </button>
      </nav>
      <ProfilePostsFeed
        feedPosts={feedPosts}
        feedLoading={feedLoading}
        feedError={feedError}
        feedActions={feedActions}
        displayAvatar={avatar}
        titleName={user.username || fullName}
        readOnly
      />
    </div>
  );
}
