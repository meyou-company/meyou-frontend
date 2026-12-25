import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usersApi } from "../../services/usersApi";
import { getFriendsFromUser, hasFriendsData } from "../../utils/profileFriends";
import { getProfileRouteHandle } from "../../utils/profileFriendNav";
import { LuCloudOff, LuSearchX, LuUsers } from "react-icons/lu";
import FriendsListRows from "../../components/Friends/FriendsListRows";
import {
  FriendsHeader,
  FriendsSearchField,
  FriendsSkeleton,
  FriendsState,
} from "../../components/Friends/FriendsParts";
import "../../components/Friends/FriendsContent.scss";

function matchQuery(user, q) {
  if (!q || !q.trim()) return true;
  const lower = q.trim().toLowerCase();
  const handle = (getProfileRouteHandle(user) || "").toLowerCase();
  const username = (user.username || "").toLowerCase();
  const first = (user.firstName || "").toLowerCase();
  const last = (user.lastName || "").toLowerCase();
  const full = `${first} ${last}`.trim();
  return (
    handle.includes(lower) ||
    username.includes(lower) ||
    first.includes(lower) ||
    last.includes(lower) ||
    full.includes(lower)
  );
}

export default function ProfileFriendsPage() {
  const { t } = useTranslation();
  const { username } = useParams();
  const navigate = useNavigate();
  const [profileUser, setProfileUser] = useState(null);
  const [friends, setFriends] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState("");

  const usernameNorm = (username ?? "").trim().replace(/^@/, "");

  useEffect(() => {
    if (!usernameNorm) {
      setLoading(false);
      setError("user_not_specified");
      return;
    }
    setLoading(true);
    setError(null);
    usersApi
      .getByUsername(usernameNorm)
      .then((res) => {
        const data = res?.data ?? res;
        setProfileUser(data);
        setFriends(getFriendsFromUser(data));
        if (!hasFriendsData(data)) setError("load_error");
      })
      .catch((e) => {
        setError(e?.response?.status === 404 ? "not_found" : "load_error");
        setProfileUser(null);
        setFriends([]);
      })
      .finally(() => setLoading(false));
  }, [usernameNorm]);

  const filtered = useMemo(
    () => friends.filter((u) => matchQuery(u, query)),
    [friends, query]
  );

  const displayName =
    profileUser
      ? [profileUser.firstName, profileUser.lastName].filter(Boolean).join(" ") ||
        profileUser.username ||
        profileUser.nick ||
        profileUser.nickname ||
        ""
      : usernameNorm;

  const errorMessage =
    error === "user_not_specified"
      ? t("profile.friendsPage.userNotSpecified")
      : error === "not_found"
        ? t("profile.friendsPage.notFound")
        : error === "load_error"
          ? t("profile.friendsPage.loadListError")
          : null;

  return (
    <div className="friends-content">
      <FriendsHeader
        title={t("profile.friendsPage.title", { name: displayName || usernameNorm })}
        onBack={() => navigate(`/profile/${usernameNorm}`)}
      />

      <FriendsSearchField
        value={query}
        onChange={setQuery}
        placeholder={t("profile.friendsPage.searchPlaceholder")}
      />

      <div className="friends-content__tabs friends-content__tabs--single" role="tablist" aria-label={t("profile.friendsPage.sections")}>
        <div
          className="friends-content__tab friends-content__tabActive"
          role="tab"
          aria-selected="true"
        >
          {t("profile.friends.title")}
        </div>
      </div>

      <div className="friends-content__listWrap">
        {loading ? (
          <FriendsSkeleton />
        ) : errorMessage ? (
          <FriendsState alert icon={<LuCloudOff />} title={errorMessage} />
        ) : filtered.length === 0 ? (
          <FriendsState
            icon={query.trim() ? <LuSearchX /> : <LuUsers />}
            title={t(query.trim() ? "profile.friendsPage.noResults" : "profile.friendsPage.noFriends")}
          />
        ) : (
          <FriendsListRows
            users={filtered}
            onOpenProfile={(handle) => navigate(`/profile/${handle}`)}
          />
        )}
      </div>
    </div>
  );
}
