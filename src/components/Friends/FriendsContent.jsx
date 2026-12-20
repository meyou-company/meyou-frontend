import { useCallback, useId } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LuCloudOff, LuCrown, LuSearchX, LuUserCheck, LuUserPlus, LuUsers } from "react-icons/lu";
import { toast } from "sonner";
import { useConnections } from "../../hooks/useConnections";
import { useInfiniteScroll } from "../../hooks/useInfiniteScroll";
import {
  CONNECTION_TABS,
  actionForConnectionTab,
  parseConnectionTab,
} from "../../utils/connectionTabs";
import { getApiErrorMessage } from "../../utils/getApiErrorMessage";
import FriendsListRows from "./FriendsListRows";
import { FriendsHeader, FriendsSearchField, FriendsSkeleton, FriendsState } from "./FriendsParts";
import FriendsTabs from "./FriendsTabs";
import "./FriendsContent.scss";

const TAB_ICONS = {
  friends: <LuUsers />,
  followers: <LuUserPlus />,
  following: <LuUserCheck />,
  vip: <LuCrown />,
};

export default function FriendsContent({ onBack, onOpenProfile, onFindFriends }) {
  const { t } = useTranslation();
  const panelId = useId();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseConnectionTab(searchParams.get("tab"));
  const activeTab = CONNECTION_TABS.find((item) => item.id === tab);

  const {
    status,
    error,
    refreshing,
    hasMore,
    moreStatus,
    moreError,
    counts,
    rows,
    query,
    setQuery,
    searching,
    searchPaused,
    continueSearch,
    canShowMore,
    showMore,
    retry,
    retryMore,
    busyIds,
    changeSubscription,
  } = useConnections(tab);
  const sentinelRef = useInfiniteScroll(showMore, canShowMore);

  const handleTabChange = (nextTab) => {
    if (nextTab === tab) return;
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === "friends") nextParams.delete("tab");
    else nextParams.set("tab", nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  const handleAction = useCallback(
    async (user) => {
      try {
        await changeSubscription(user);
      } catch (e) {
        // A toast, not a line above the list: the row may be far down a long list.
        toast.error(t("friends.page.actionError"), { description: getApiErrorMessage(e) });
      }
    },
    [changeSubscription, t],
  );

  const retryButton = (onClick) => (
    <button type="button" className="friends-content__primaryBtn" onClick={onClick}>
      {t("common.retry")}
    </button>
  );

  const renderNoRows = () => {
    if (status === "error" || moreStatus === "error") {
      return (
        <FriendsState
          alert
          icon={<LuCloudOff />}
          title={t("friends.page.loadError")}
          text={getApiErrorMessage(status === "error" ? error : moreError)}
        >
          {retryButton(status === "error" ? retry : retryMore)}
        </FriendsState>
      );
    }
    if (searchPaused) {
      return (
        <FriendsState icon={<LuSearchX />} title={t("friends.page.searchPartial")}>
          <button type="button" className="friends-content__primaryBtn" onClick={continueSearch}>
            {t("explore.loadMore")}
          </button>
        </FriendsState>
      );
    }
    // Not read to the end yet: "nobody found" would be a guess.
    if (status !== "ready" || hasMore) return <FriendsSkeleton />;
    if (searching) {
      return (
        <FriendsState
          icon={<LuSearchX />}
          title={t("friends.page.emptySearch")}
          text={t("friends.page.emptySearchHint")}
        >
          <button type="button" className="friends-content__ghostBtn" onClick={() => setQuery("")}>
            {t("explore.clearSearch")}
          </button>
        </FriendsState>
      );
    }
    return (
      <FriendsState
        icon={TAB_ICONS[tab]}
        title={t(activeTab.emptyKey)}
        text={t("friends.page.emptyHint")}
      >
        <button type="button" className="friends-content__primaryBtn" onClick={onFindFriends}>
          <LuUserPlus aria-hidden="true" />
          {t("profile.friends.findFriends")}
        </button>
      </FriendsState>
    );
  };

  return (
    <div className="friends-content">
      <FriendsHeader title={t("friends.page.title")} onBack={onBack}>
        <button
          type="button"
          className="friends-content__findBtn"
          onClick={onFindFriends}
          aria-label={t("profile.friends.findFriends")}
        >
          <LuUserPlus aria-hidden="true" />
          <span>{t("profile.friends.findFriends")}</span>
        </button>
      </FriendsHeader>

      <FriendsTabs tab={tab} counts={counts} onChange={handleTabChange} panelId={panelId} />
      <FriendsSearchField
        value={query}
        onChange={setQuery}
        placeholder={t("friends.page.searchPlaceholder")}
      />

      <div
        key={tab}
        id={panelId}
        className="friends-content__listWrap"
        role="tabpanel"
        aria-labelledby={`${panelId}-${tab}`}
        aria-busy={refreshing || moreStatus === "loading"}
      >
        {status === "ready" && error ? (
          <div className="friends-content__notice" role="alert">
            <span>{t("friends.page.refreshError")}</span>
            <button type="button" onClick={retry}>
              {t("common.retry")}
            </button>
          </div>
        ) : null}

        {rows.length === 0 ? (
          renderNoRows()
        ) : (
          <>
            <FriendsListRows
              users={rows}
              onOpenProfile={onOpenProfile}
              action={actionForConnectionTab(tab)}
              busyIds={busyIds}
              onAction={handleAction}
            />
            {moreStatus === "loading" ? (
              <div className="friends-content__footer" role="status">
                <span className="friends-content__spinner" aria-hidden="true" />
                <span className="friends-content__srOnly">{t("common.loading")}</span>
              </div>
            ) : moreStatus === "error" ? (
              <div className="friends-content__footer" role="alert">
                <span>{getApiErrorMessage(moreError)}</span>
                {retryButton(retryMore)}
              </div>
            ) : searchPaused ? (
              <div className="friends-content__footer">
                <button type="button" className="friends-content__ghostBtn" onClick={continueSearch}>
                  {t("explore.loadMore")}
                </button>
              </div>
            ) : null}
          </>
        )}
        {canShowMore ? (
          <span ref={sentinelRef} className="friends-content__sentinel" aria-hidden="true" />
        ) : null}
      </div>
    </div>
  );
}
