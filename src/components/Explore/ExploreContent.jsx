import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import profileIcons from '../../constants/profileIcons';

import { authApi } from '../../services/auth';
import { subscriptionsApi } from '../../services/subscriptionsApi';

import { getProfileRouteHandle } from '../../utils/profileFriendNav';
import { getOwnerVipEnabled } from '../../utils/profileVipUi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { useUserSearch } from '../../hooks/useUserSearch';
import { useAuthStore } from '../../zustand/useAuthStore';
import { usePresenceStore } from '../../zustand/usePresenceStore';

import OnlineStatus from '../Presence/OnlineStatus';
import UserAvatar from '../UserAvatar/UserAvatar';

import SearchFilterModal from './SearchFilterModal';
import './ExploreContent.scss';

const DEFAULT_AVATAR = '/foon2.png';
const DEFAULT_SORT = 'popular';

/** Without a response (offline, timeout, postponed session refresh) the reason is always the connection. */
const getSearchErrorReason = (error, t) =>
  error?.response ? getApiErrorMessage(error) : t('errors.NETWORK_ERROR');

export default function ExploreContent({ onBack, onOpenProfile }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const userId = useAuthStore((s) => s.user?.id);

  // The search left to fill in the profile (see `openProfileEdit`); never the one of another account.
  const savedSearch = location.state?.savedSearch;
  const [initial] = useState(() => (savedSearch && savedSearch.userId === userId ? savedSearch : {}));

  const [query, setQuery] = useState(initial.query ?? '');
  const [sortBy, setSortBy] = useState(initial.sortBy ?? DEFAULT_SORT);
  const [viewMode, setViewMode] = useState(initial.viewMode ?? 'grid'); // "list" | "grid"
  const [subscribedIds, setSubscribedIds] = useState(new Set());
  const [subscribeLoadingId, setSubscribeLoadingId] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterParams, setFilterParams] = useState(initial.filterParams ?? {});
  const [currentUser, setCurrentUser] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [currentUserError, setCurrentUserError] = useState(null);
  const [currentUserAttempt, setCurrentUserAttempt] = useState(0);

  // Restored once: later visits to this history entry start with an ordinary search.
  const hasSavedSearch = Boolean(savedSearch);
  useEffect(() => {
    if (hasSavedSearch) navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on mount: leaving writes the state too
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadCurrentUser = async () => {
      try {
        const response = await authApi.me();
        if (cancelled) return;
        const user = response?.data ?? response;
        setCurrentUser(user);
        setCurrentUserError(null);
      } catch (error) {
        if (!cancelled) {
          setCurrentUserError(error);
          console.error('GET CURRENT USER ERROR:', error);
        }
      } finally {
        if (!cancelled) setCurrentUserLoading(false);
      }
    };

    loadCurrentUser();

    return () => {
      cancelled = true;
    };
  }, [currentUserAttempt]);

  /** The profile may have been changed meanwhile (another tab) or not loaded at all. */
  const reloadCurrentUser = useCallback(() => {
    setCurrentUserLoading(true);
    setCurrentUserAttempt((n) => n + 1);
  }, []);

  const myCity = currentUser?.city?.trim() || null;
  const myInterests = useMemo(
    () => (Array.isArray(currentUser?.interests) ? currentUser.interests.filter(Boolean) : []),
    [currentUser]
  );

  // Filters taken from my profile: without the data there is nothing to filter by, so nothing is searched.
  const usesProfile = Boolean(filterParams.nearMe || filterParams.interestsEnabled);
  const profileError = usesProfile && !currentUserLoading ? currentUserError : null;
  const needsCity = Boolean(currentUser && filterParams.nearMe && !myCity);
  const needsInterests = Boolean(
    currentUser && filterParams.interestsEnabled && myInterests.length === 0
  );
  const missingProfileData =
    !currentUserLoading && !profileError && (needsCity || needsInterests);
  const canSearch = !currentUserLoading && !profileError && !missingProfileData;

  const TABS = useMemo(
    () => [
      { id: 'popular', label: t('explore.tabs.popular') },
      { id: 'nearby', label: t('explore.tabs.nearby') },
      { id: 'new', label: t('explore.tabs.new') },
      { id: 'vip', label: t('explore.tabs.vip') },
    ],
    [t]
  );

  const searchParams = useMemo(() => {
    const params = {
      sort: sortBy,
    };

    if (query.trim()) {
      params.q = query.trim();
    }
    // додаткові фільтри Advanced Search
    if (filterParams.nearMe) {
      if (myCity) params.city = myCity;
    } else {
      if (filterParams.country) {
        params.country = filterParams.country;
      }

      if (filterParams.city) {
        params.city = filterParams.city;
      }
    }
    if (filterParams.gender) params.gender = filterParams.gender;
    if (filterParams.maritalStatus) params.maritalStatus = filterParams.maritalStatus;
    // Any age bound leaves out profiles without a birth date, so it is sent only when the user has set it.
    if (filterParams.ageMax != null) params.ageMax = filterParams.ageMax;

    const interests = filterParams.interestsEnabled ? myInterests : filterParams.interests;

    if (Array.isArray(interests) && interests.length) {
      params.interests = interests.join(',');
    }

    if (filterParams.online) params.onlyOnline = true;
    if (filterParams.vip || sortBy === 'vip') params.isVip = true;
    if (filterParams.new) params.isNew = true;

    return params;
  }, [query, filterParams, sortBy, myCity, myInterests]);

  const updateSubscribedIds = useCallback((list) => {
    setSubscribedIds((prev) => {
      const next = new Set(prev);

      list.forEach((u) => {
        if (u?.subscriptionStatus?.isSubscribed || u?.isSubscribed) {
          next.add(u.id);
        }
      });

      return next;
    });
  }, []);

  /** Перші 2 інтереси/хобі для чипів + "+N" якщо більше */
  const getChipItems = useCallback(
    (user) => {
      const fromInterests = Array.isArray(user?.interests) && user.interests.length > 0;
      const arr = fromInterests ? user.interests : Array.isArray(user?.hobbies) ? user.hobbies : [];
      const items = arr.slice(0, 2).map((value) => ({ value, label: t(`interests.${value}`) }));
      const more = arr.length > 2 ? arr.length - 2 : 0;
      return { items, more };
    },
    [t]
  );

  const handlePage = useCallback(
    (list) => {
      usePresenceStore.getState().hydrateMany(list);
      updateSubscribedIds(list);
    },
    [updateSubscribedIds]
  );

  const { status, users, total, hasMore, error, moreStatus, moreError, loadMore, retry } =
    useUserSearch(searchParams, { enabled: canSearch, onPage: handlePage });

  const handleSubscribe = useCallback(
    async (user) => {
      const id = user?.id;
      if (!id) return;

      const isSubscribed = subscribedIds.has(id);

      setSubscribeLoadingId(id);
      try {
        if (isSubscribed) {
          await subscriptionsApi.unsubscribe(id);

          setSubscribedIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        } else {
          await subscriptionsApi.subscribe(id);

          setSubscribedIds((prev) => new Set(prev).add(id));
        }
      } catch (e) {
        console.error('Subscribe error:', e);
      } finally {
        setSubscribeLoadingId(null);
      }
    },
    [subscribedIds]
  );

  const handleClear = useCallback(() => {
    setQuery('');
  }, []);

  const handleBack = useCallback(() => {
    if (onBack) onBack();
    else navigate(-1);
  }, [onBack, navigate]);

  /** The search is kept in its own history entry, so going back (or saving the profile) continues it. */
  const openProfileEdit = (section) => {
    navigate(location.pathname, {
      replace: true,
      state: { savedSearch: { userId, query, sortBy, viewMode, filterParams } },
    });
    navigate('/users/profile/edit', { state: { fromSearch: true, section } });
  };

  const handleResetSearch = useCallback(() => {
    setQuery('');
    setSortBy(DEFAULT_SORT);
    setFilterParams({});
    retry();
  }, [retry]);

  const handleResetFilters = useCallback(() => {
    setFilterParams({});
  }, []);

  useEffect(() => {
    let cancelled = false;

    subscriptionsApi
      .getFollowing({ take: 200 })
      .then((res) => {
        if (cancelled) return;
        const data = res?.data ?? res;
        const items = data?.items ?? [];
        const ids = new Set((Array.isArray(items) ? items : []).map((i) => i.id).filter(Boolean));
        setSubscribedIds(ids);
      })
      .catch(() => {
        if (!cancelled) setSubscribedIds(new Set());
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const showResults = users.length > 0;
  const isBlocked = Boolean(missingProfileData || profileError);
  const shownError = profileError ?? (status === 'error' ? error : null);

  return (
    <div className="explore-content">
      <header className="explore-content__header">
        <button
          type="button"
          className="explore-content__backBtn"
          onClick={handleBack}
          aria-label={t('explore.back')}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
        </button>
        <h1 className="contents">
          <button type="button" className="explore-content__pageTitle" onClick={handleResetSearch}>
            {t('explore.pageTitle')}
          </button>
        </h1>
        <div className="explore-content__viewToggle explore-content__viewToggleInHeader">
          <button
            type="button"
            className={`explore-content__viewBtn ${viewMode === 'grid' ? 'explore-content__viewBtnActive' : ''}`}
            onClick={() => setViewMode('grid')}
            aria-label={t('explore.gridView')}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <rect
                x="2"
                y="2"
                width="6"
                height="6"
                rx="1"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <rect
                x="12"
                y="2"
                width="6"
                height="6"
                rx="1"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <rect
                x="2"
                y="12"
                width="6"
                height="6"
                rx="1"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <rect
                x="12"
                y="12"
                width="6"
                height="6"
                rx="1"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
          </button>
          <button
            type="button"
            className={`explore-content__viewBtn ${viewMode === 'list' ? 'explore-content__viewBtnActive' : ''}`}
            onClick={() => setViewMode('list')}
            aria-label={t('explore.listView')}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <rect x="2" y="4" width="16" height="2" rx="1" fill="currentColor" />
              <rect x="2" y="9" width="16" height="2" rx="1" fill="currentColor" />
              <rect x="2" y="14" width="16" height="2" rx="1" fill="currentColor" />
            </svg>
          </button>
        </div>
      </header>
      {/* Пошуковий ряд */}
      <div className="explore-content__searchRow">
        <div className="explore-content__inputWrap">
          <img
            src={profileIcons.search}
            alt=""
            className="explore-content__searchIcon"
            aria-hidden="true"
          />
          <input
            type="search"
            className="explore-content__input"
            placeholder={t('explore.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t('explore.searchAria')}
          />
          {query && (
            <button
              type="button"
              className="explore-content__clearBtn"
              onClick={handleClear}
              aria-label={t('explore.clearSearch')}
            >
              ×
            </button>
          )}
          <button
            type="button"
            className="explore-content__filterBtnInInput"
            aria-label={t('explore.openFilters')}
            onClick={() => setFilterOpen(true)}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M2 4h16M5 10h10M8 16h4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* Вкладки */}
      <div className="explore-content__tabsRow">
        <div className="explore-content__tabs" role="tablist">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={sortBy === tab.id}
              className={`explore-content__tab ${sortBy === tab.id ? 'explore-content__tabActive' : ''}`}
              onClick={() => setSortBy(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="explore-content__content">
        {status === 'loading' && !isBlocked && (
          <div className="explore-content__emptyState">
            <p className="explore-content__emptyText">{t('explore.loading')}</p>
          </div>
        )}

        {missingProfileData && (
          <div className="explore-content__emptyState explore-content__errorState" role="status">
            {needsCity && (
              <>
                <p className="explore-content__emptyText">{t('explore.needCity')}</p>
                <button
                  type="button"
                  className="explore-content__moreBtn"
                  onClick={() => openProfileEdit('location')}
                >
                  {t('explore.fillCity')}
                </button>
              </>
            )}
            {needsInterests && (
              <>
                <p className="explore-content__emptyText">{t('explore.needInterests')}</p>
                <button
                  type="button"
                  className="explore-content__moreBtn"
                  onClick={() => openProfileEdit('interests')}
                >
                  {t('explore.fillInterests')}
                </button>
              </>
            )}
            <button
              type="button"
              className="explore-content__moreBtn explore-content__moreBtn--plain"
              onClick={reloadCurrentUser}
            >
              {t('explore.retry')}
            </button>
          </div>
        )}

        {shownError && (
          <div className="explore-content__emptyState explore-content__errorState" role="alert">
            <p className="explore-content__emptyText">{t('explore.loadError')}</p>
            <p className="explore-content__errorReason">{getSearchErrorReason(shownError, t)}</p>
            <button
              type="button"
              className="explore-content__moreBtn"
              onClick={profileError ? reloadCurrentUser : retry}
            >
              {t('explore.retry')}
            </button>
          </div>
        )}

        {status === 'success' && !showResults && (
          <div className="explore-content__emptyState">
            <p className="explore-content__emptyText">{t('explore.nothingFound')}</p>
          </div>
        )}

        {showResults && typeof total === 'number' && (
          <p className="explore-content__resultCount" role="status">
            {t('search.filters.resultCount', { count: total })}
          </p>
        )}

        {showResults && (
          <ul
            className={`explore-content__results ${
              viewMode === 'grid' ? 'explore-content__resultsGrid' : 'explore-content__resultsList'
            }`}
            role="list"
          >
            {users.map((user) => {
              const chipData = getChipItems(user);

              const displayName =
                [user.firstName, user.lastName].filter(Boolean).join(' ') ||
                user.username ||
                user.name ||
                t('explore.user');
              const locationParts = [user.city, user.country].filter(Boolean);
              const locationStr =
                locationParts.length > 0
                  ? locationParts.join(', ')
                  : user.location || user.subtitle || '';

              return (
                <li key={user.id} className="explore-content__resultItem">
                  <div className="explore-content__userCard">
                    <button
                      type="button"
                      className="explore-content__cardPhotoBtn"
                      onClick={() => {
                        const h = getProfileRouteHandle(user);
                        if (!h) return;
                        if (onOpenProfile) onOpenProfile(h);
                        else navigate(`/profile/${h}`);
                      }}
                    >
                      <div className="explore-content__cardPhoto">
                        <UserAvatar
                          user={user}
                          src={user.avatar || user.avatarUrl || DEFAULT_AVATAR}
                          alt=""
                          className="explore-content__cardPhotoImg"
                          flip
                        />
                        <div className="explore-content__cardPhotoOverlay" />

                        <OnlineStatus
                          userId={user.id}
                          user={user}
                          className="onlineStatus--onAvatar explore-content__cardOnlineDot"
                        />

                        {/* The same meaning as the VIP filter: VIP access to this profile is on. */}
                        {getOwnerVipEnabled(user) && (
                          <span className="explore-content__vipBadge" aria-hidden="true">
                            {t("uiText.vip")}
                          </span>
                        )}

                        <div className="explore-content__cardCaption">
                          <span className="explore-content__username">{displayName}</span>
                          {locationStr && (
                            <span className="explore-content__cardLocation">{locationStr}</span>
                          )}
                        </div>

                        {(chipData.items.length > 0 || chipData.more > 0) && (
                          <div className="explore-content__cardTags explore-content__cardTags--onPhoto">
                            {chipData.items.map(({ value, label }) => (
                              <span key={value} className="explore-content__cardTag">
                                {label}
                              </span>
                            ))}
                            {chipData.more > 0 && (
                              <span className="explore-content__cardTag explore-content__cardTag--more">
                                +{chipData.more}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </button>

                    <div className="explore-content__cardRight">
                      <div className="explore-content__cardActions">
                        <button
                          type="button"
                          className="explore-content__btnPrimary"
                          onClick={() => handleSubscribe(user)}
                          disabled={subscribeLoadingId === user.id}
                        >
                          {subscribeLoadingId === user.id
                            ? '…'
                            : subscribedIds.has(user.id)
                              ? t('explore.unsubscribe')
                              : t('explore.subscribe')}
                        </button>
                        {getOwnerVipEnabled(user) && (
                          <button
                            type="button"
                            className="explore-content__btnSecondary"
                            onClick={() => {
                              const handle = getProfileRouteHandle(user);
                              // The profile knows whether I already have access there.
                              if (handle) navigate(`/profile/${handle}`, { state: { openVip: true } });
                            }}
                          >
                            {t('explore.addToVip')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {showResults && moreStatus === 'error' && (
          <div className="explore-content__more" role="alert">
            <p className="explore-content__errorReason">{getSearchErrorReason(moreError, t)}</p>
            <button type="button" className="explore-content__moreBtn" onClick={loadMore}>
              {t('explore.retry')}
            </button>
          </div>
        )}

        {showResults && hasMore && moreStatus !== 'error' && (
          <div className="explore-content__more">
            <button
              type="button"
              className="explore-content__moreBtn"
              onClick={loadMore}
              disabled={moreStatus === 'loading'}
              aria-busy={moreStatus === 'loading'}
            >
              {moreStatus === 'loading' ? t('explore.loading') : t('explore.loadMore')}
            </button>
          </div>
        )}
      </div>

      <SearchFilterModal
        isOpen={filterOpen}
        onClose={() => setFilterOpen(false)}
        onApply={(params) => {
          setFilterParams(params);
          setFilterOpen(false);
        }}
        onReset={handleResetFilters}
        initialParams={filterParams}
        resultCount={total}
      />
    </div>
  );
}
