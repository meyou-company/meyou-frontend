import { memo } from "react";
import { useTranslation } from "react-i18next";
import { LuCrown, LuUserMinus, LuUserPlus } from "react-icons/lu";
import { DEFAULT_AVATAR } from "../../constants/brand";
import { getProfileRouteHandle } from "../../utils/profileFriendNav";
import OnlineStatus from "../Presence/OnlineStatus";
import UserAvatar from "../UserAvatar/UserAvatar";

function displayName(u) {
  return [u.firstName, u.lastName].map((part) => (part || "").trim()).filter(Boolean).join(" ");
}

const FriendsRow = memo(function FriendsRow({ user, onOpenProfile, action, busy, onAction }) {
  const { t } = useTranslation();
  const handle = getProfileRouteHandle(user);
  const uname = handle ? `@${handle}` : "";
  const name = displayName(user);
  const vip = user.isVipRelation === true;
  const subscribe = action === "subscribe";
  const ActionIcon = subscribe ? LuUserPlus : LuUserMinus;

  return (
    <li className={`friends-content__item${vip ? " friends-content__item--vip" : ""}`}>
      <button
        type="button"
        className="friends-content__userBtn"
        onClick={() => onOpenProfile?.(handle)}
        disabled={!handle}
        aria-label={
          handle
            ? t("profile.friends.openProfile", { name: name || handle })
            : t("profile.friends.profileUnavailable")
        }
      >
        <span className="friends-content__avatarWrap">
          <UserAvatar
            className="friends-content__avatar"
            src={user.avatarUrl || user.avatar || DEFAULT_AVATAR}
            alt=""
            size={56}
            vipVisual={vip}
            loading="lazy"
          />
          <OnlineStatus user={user} className="onlineStatus--onAvatar friends-content__dot" />
        </span>
        <span className="friends-content__userInfo">
          <span className="friends-content__name">
            <bdi>{name || uname || "—"}</bdi>
          </span>
          {name && uname ? <span className="friends-content__username">{uname}</span> : null}
          <OnlineStatus user={user} variant="label" className="friends-content__presence" />
        </span>
      </button>
      {vip ? (
        <span className="friends-content__vipBadge">
          <LuCrown aria-hidden="true" />
          {t("friends.page.vipBadge")}
        </span>
      ) : action && onAction ? (
        <button
          type="button"
          className={`friends-content__action friends-content__action--${action}`}
          onClick={() => onAction(user)}
          disabled={busy}
          aria-busy={busy}
          aria-label={`${t(subscribe ? "friends.page.subscribeBack" : "friends.page.unsubscribe")}: ${name || uname}`}
        >
          {busy ? (
            <span className="friends-content__spinner" aria-hidden="true" />
          ) : (
            <ActionIcon aria-hidden="true" />
          )}
          <span className="friends-content__actionLabel">
            {t(subscribe ? "friends.page.subscribe" : "friends.page.unsubscribe")}
          </span>
        </button>
      ) : null}
    </li>
  );
});

/**
 * Спільний список людей для /friends та /profile/:user/friends.
 */
export default function FriendsListRows({ users, onOpenProfile, action = null, busyIds, onAction }) {
  return (
    <ul className="friends-content__list">
      {users.map((u) => (
        <FriendsRow
          key={u.id || getProfileRouteHandle(u)}
          user={u}
          onOpenProfile={onOpenProfile}
          action={action}
          busy={busyIds?.has(u.id) === true}
          onAction={onAction}
        />
      ))}
    </ul>
  );
}
