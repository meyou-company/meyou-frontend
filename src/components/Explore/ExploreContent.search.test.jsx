/** Explore search: filters sent to the API, pages, totals, errors and outdated answers. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Explore from '../../pages/Explore/Explore';
import EditProfilePage from '../../pages/Users/Profile/EditProfilePage';
import { useAuthStore } from '../../zustand/useAuthStore';

const { search, me, updateProfile, t, locations } = vi.hoisted(() => ({
  search: vi.fn(),
  updateProfile: vi.fn(),
  me: vi.fn(),
  t: (key, options) => (options?.count === undefined ? key : `${key}:${options.count}`),
  locations: {
    countries: [{ value: 'Ukraine', label: 'Ukraine' }],
    cities: [{ value: 'Lviv', label: 'Lviv' }],
    citiesLoading: false,
  },
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));
vi.mock('../../services/usersApi', () => ({ usersApi: { search } }));
vi.mock('../../services/auth', () => ({ authApi: { me } }));
vi.mock('../../services/subscriptionsApi', () => ({
  subscriptionsApi: { getFollowing: () => Promise.resolve({ data: { items: [] } }) },
}));
vi.mock('../../services/profileApi', () => ({ profileApi: { updateProfile } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../Users/Profile/EditProfileForm/EditProfileForm', () => ({
  default: ({ onSave, onBack, initialSection }) => (
    <div data-testid="edit-profile" data-section={initialSection}>
      <button onClick={() => onSave({})}>save</button>
      <button onClick={onBack}>back</button>
    </div>
  ),
}));
vi.mock('../../hooks/useLocationSystem', () => ({ useLocationSystem: () => locations }));
vi.mock('../Presence/OnlineStatus', () => ({ default: () => null }));
vi.mock('../UserAvatar/UserAvatar', () => ({ default: () => null }));
vi.mock('../Users/Profile/EditProfileForm/MultiSelect', () => ({ default: () => null }));
vi.mock('react-select', () => ({
  default: ({ options, value, onChange, placeholder }) => (
    <select
      aria-label={placeholder}
      value={value?.value ?? ''}
      onChange={(e) => onChange(options.find((o) => o.value === e.target.value) ?? null)}
    >
      <option value="" />
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}));

const person = (n, prefix = 'p') => ({
  id: `${prefix}${n}`,
  username: `${prefix}${n}`,
  firstName: `${prefix}${n}`,
});
const people = (from, to, prefix) =>
  Array.from({ length: to - from + 1 }, (_, i) => person(from + i, prefix));
const page = (users, total) => ({ data: { users, total, page: 1, limit: 20 } });

/** A server with `total` people, named after the tab unless told otherwise. */
const serve =
  (total, prefix) =>
  ({ page: n, limit, sort }) =>
    Promise.resolve(page(people((n - 1) * limit + 1, Math.min(n * limit, total), prefix ?? sort), total));

const httpError = (status) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data: { statusCode: status, code: 'INTERNAL_ERROR' } },
  });
const networkError = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

const deferred = () => {
  const d = {};
  d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
  return d;
};

/** Answers already received first (they start the search delay), then the time itself. */
const settle = async (ms = 300) => {
  await act(() => vi.advanceTimersByTimeAsync(0));
  await act(() => vi.advanceTimersByTimeAsync(ms));
};
const cards = () => screen.queryAllByRole('listitem').map((li) => li.querySelector('.explore-content__username').textContent);
const lastParams = () => search.mock.calls.at(-1)[0];
const button = (name) => screen.getByRole('button', { name });
const click = (name) => fireEvent.click(button(name));
const tab = (id) => fireEvent.click(screen.getByRole('tab', { name: `explore.tabs.${id}` }));
const type = (value) =>
  fireEvent.change(screen.getByLabelText('explore.searchAria'), { target: { value } });

const applyFilters = async (edit) => {
  click('explore.openFilters');
  edit(within(screen.getByRole('dialog')));
  click('search.filters.apply');
  await settle();
};
const choose = (dialog, label, value) =>
  fireEvent.change(dialog.getByLabelText(label), { target: { value } });
const GENDER = 'profile.editForm.fields.gender';
const COUNTRY = 'profile.info.country';
const CITY = 'profile.info.city';
const toggle = (dialog, label) =>
  fireEvent.click(
    within(dialog.getByText(label).closest('.visibility-toggle')).getByRole('checkbox'),
  );
const setAge = (dialog, value) =>
  fireEvent.change(dialog.getByRole('slider'), { target: { value: String(value) } });

const open = async () => {
  const view = render(
    <MemoryRouter initialEntries={['/search']}>
      <Routes>
        <Route path="/search" element={<Explore />} />
        <Route path="/users/profile/edit" element={<EditProfilePage />} />
        <Route path="/profile" element={<div data-testid="own-profile" />} />
      </Routes>
    </MemoryRouter>,
  );
  await settle();
  return view;
};

let errorSpy;
beforeEach(() => {
  vi.useFakeTimers();
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  search.mockReset().mockImplementation(serve(3));
  me.mockReset().mockResolvedValue({ id: 'me', city: 'Kyiv', interests: [] });
  updateProfile.mockReset().mockResolvedValue({});
  useAuthStore.setState({ user: { id: 'me' }, refreshMe: () => Promise.resolve() });
});
afterEach(() => {
  errorSpy.mockRestore();
  useAuthStore.setState({ user: null });
});

describe('filters', () => {
  const PAGING = { sort: 'popular', page: 1, limit: 20 };

  it('gender without age', async () => {
    await open();
    expect(lastParams()).toEqual(PAGING);
    await applyFilters((d) => choose(d, GENDER, 'FEMALE'));
    expect(lastParams()).toEqual({ ...PAGING, gender: 'FEMALE' });
  });

  it('country without age', async () => {
    await open();
    await applyFilters((d) => choose(d, COUNTRY, 'Ukraine'));
    expect(lastParams()).toEqual({ ...PAGING, country: 'Ukraine' });
  });

  it('several filters without age', async () => {
    await open();
    await applyFilters((d) => {
      choose(d, GENDER, 'FEMALE');
      choose(d, COUNTRY, 'Ukraine');
      choose(d, CITY, 'Lviv');
      toggle(d, 'search.filters.vip');
      toggle(d, 'search.filters.online');
    });
    expect(lastParams()).toEqual({
      ...PAGING,
      gender: 'FEMALE',
      country: 'Ukraine',
      city: 'Lviv',
      isVip: true,
      onlyOnline: true,
    });
  });

  it('age sends only the changed bound and combines with the other filters', async () => {
    await open();
    await applyFilters((d) => {
      setAge(d, 35);
      choose(d, GENDER, 'MALE');
      choose(d, COUNTRY, 'Ukraine');
      choose(d, CITY, 'Lviv');
      toggle(d, 'search.filters.vip');
    });
    expect(lastParams()).toEqual({
      ...PAGING,
      ageMax: 35,
      gender: 'MALE',
      country: 'Ukraine',
      city: 'Lviv',
      isVip: true,
    });
  });

  it('reset removes the age and searches again from the first page', async () => {
    await open();
    await applyFilters((d) => setAge(d, 35));
    expect(lastParams().ageMax).toBe(35);

    click('explore.openFilters');
    click('search.filters.reset');
    await settle();
    expect(lastParams()).toEqual(PAGING);
    expect(cards()).toHaveLength(3);
  });
});

describe('pages', () => {
  it('loads everyone beyond the first 20, without repeats, and shows the real total', async () => {
    // p20 moves to the second page between the requests
    search.mockImplementation(({ page: n }) =>
      Promise.resolve(
        page(n === 1 ? people(1, 20) : n === 2 ? people(20, 39) : people(40, 45), 45),
      ),
    );
    await open();
    expect(cards()).toHaveLength(20);
    expect(screen.getByRole('status').textContent).toBe('search.filters.resultCount:45');

    click('explore.loadMore');
    await settle(0);
    expect(cards()).toHaveLength(39);

    click('explore.loadMore');
    await settle(0);
    expect(cards()).toEqual(people(1, 45).map((u) => u.id));
    expect(search.mock.calls.map(([p]) => p.page)).toEqual([1, 2, 3]);
    expect(screen.queryByRole('button', { name: 'explore.loadMore' })).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('search.filters.resultCount:45');
  });

  it('a double click asks for the next page once', async () => {
    search.mockImplementation(serve(60));
    await open();
    const more = button('explore.loadMore');
    act(() => {
      more.click();
      more.click();
    });
    await settle(0);
    expect(search.mock.calls.map(([p]) => p.page)).toEqual([1, 2]);
  });

  it('every tab keeps its sort and the filters on the next pages', async () => {
    search.mockImplementation(serve(45));
    await open();
    await applyFilters((d) => {
      choose(d, GENDER, 'FEMALE');
      setAge(d, 40);
    });

    for (const sort of ['popular', 'nearby', 'new', 'vip']) {
      tab(sort);
      await settle();
      click('explore.loadMore');
      await settle(0);
      expect(lastParams()).toEqual({
        sort,
        gender: 'FEMALE',
        ageMax: 40,
        page: 2,
        limit: 20,
        ...(sort === 'vip' && { isVip: true }),
      });
      expect(cards()).toEqual(people(1, 40, sort).map((u) => u.id));
    }
  });
});

describe('errors', () => {
  it.each([
    ['network', networkError],
    ['HTTP 500', () => httpError(500)],
  ])('%s: an error with a manual retry, not "nothing found"', async (_name, makeError) => {
    search.mockRejectedValue(makeError());
    await open();
    expect(screen.getByRole('alert').textContent).toContain('explore.loadError');
    expect(screen.queryByText('explore.nothingFound')).toBeNull();

    await settle(60_000);
    expect(search).toHaveBeenCalledTimes(1);

    search.mockImplementation(serve(3));
    click('explore.retry');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('explore.loading')).toBeTruthy();
    await settle();
    expect(search).toHaveBeenCalledTimes(2);
    expect(cards()).toHaveLength(3);
  });

  it('an empty answer is "nothing found", not an error', async () => {
    search.mockResolvedValue(page([], 0));
    await open();
    expect(screen.getByText('explore.nothingFound')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a failed next page keeps the loaded people and repeats only that page', async () => {
    search.mockImplementation(serve(45));
    await open();
    search.mockRejectedValueOnce(networkError());
    click('explore.loadMore');
    await settle(0);
    expect(cards()).toHaveLength(20);
    expect(screen.getByRole('alert').textContent).toContain('errors.NETWORK_ERROR');
    await settle(60_000);
    expect(search).toHaveBeenCalledTimes(2);

    click('explore.retry');
    await settle(0);
    expect(search.mock.calls.map(([p]) => p.page)).toEqual([1, 2, 2]);
    expect(cards()).toHaveLength(40);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('outdated answers', () => {
  it('a new query during loading wins; fast typing sends one request', async () => {
    const old = deferred();
    search.mockReturnValueOnce(old.promise);
    await open();
    const oldSignal = search.mock.calls[0][1].signal;

    type('a');
    type('an');
    type('anna');
    expect(oldSignal.aborted).toBe(true);
    search.mockImplementation(serve(2, 'anna'));
    await settle();
    expect(search).toHaveBeenCalledTimes(2);
    expect(lastParams().q).toBe('anna');

    old.resolve(page(people(1, 20, 'old'), 99));
    await settle(0);
    expect(cards()).toEqual(['anna1', 'anna2']);

    click('explore.clearSearch');
    expect(cards()).toEqual([]);
    await settle();
    expect(lastParams()).not.toHaveProperty('q');
  });

  it('a late error of the previous search is ignored', async () => {
    const old = deferred();
    search.mockReturnValueOnce(old.promise);
    await open();
    type('anna');
    await settle();
    old.reject(networkError());
    await settle(0);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(cards()).toHaveLength(3);
  });

  it('a next page of the previous tab is not added to the new tab', async () => {
    search.mockImplementation(serve(45));
    await open();
    const late = deferred();
    search.mockReturnValueOnce(late.promise);
    click('explore.loadMore');
    tab('new');
    expect(cards()).toEqual([]);
    await settle();
    late.resolve(page(people(21, 40, 'popular'), 45));
    await settle(0);
    expect(cards()).toEqual(people(1, 20, 'new').map((u) => u.id));

    click('explore.loadMore');
    await settle(0);
    expect(lastParams()).toMatchObject({ sort: 'new', page: 2 });
  });

  it('leaving for another tab and back before the delay starts over', async () => {
    search.mockImplementation(serve(45));
    await open();
    click('explore.loadMore');
    tab('new');
    tab('popular');
    await settle();
    expect(cards()).toEqual(people(1, 20, 'popular').map((u) => u.id));
    expect(button('explore.loadMore').disabled).toBe(false);
  });

  it('another account gets nothing of the previous one', async () => {
    await open();
    await applyFilters((d) => choose(d, GENDER, 'FEMALE'));
    const late = deferred();
    search.mockReturnValueOnce(late.promise);
    type('secret');
    await settle();

    search.mockImplementation(serve(2, 'other'));
    act(() => useAuthStore.setState({ user: { id: 'second' } }));
    expect(cards()).toEqual([]);
    await settle();
    late.resolve(page(people(1, 5, 'secret'), 5));
    await settle(0);

    expect(lastParams()).toEqual({ sort: 'popular', page: 1, limit: 20 });
    expect(cards()).toEqual(['other1', 'other2']);
    expect(me).toHaveBeenCalledTimes(2);
  });

  it('after logout a late answer is not shown', async () => {
    const late = deferred();
    search.mockReturnValueOnce(late.promise);
    const { unmount } = await open();
    const { signal } = search.mock.calls[0][1];
    unmount();
    expect(signal.aborted).toBe(true);
    late.resolve(page(people(1, 20), 20));
    await settle(0);
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe('filters taken from my profile', () => {
  const PAGING = { sort: 'popular', page: 1, limit: 20 };
  const NEAR_ME = 'profile.info.location';
  const MY_INTERESTS = 'search.filters.useMyInterests';
  const myProfile = (data) => me.mockResolvedValue({ id: 'me', city: null, interests: [], ...data });

  it('both are sent when the profile has the data, together with the other filters', async () => {
    myProfile({ city: ' Kyiv ', interests: ['travel', 'music'] });
    await open();
    await applyFilters((d) => toggle(d, NEAR_ME));
    expect(lastParams()).toEqual({ ...PAGING, city: 'Kyiv' });
    await applyFilters((d) => {
      toggle(d, MY_INTERESTS);
      choose(d, GENDER, 'FEMALE');
      setAge(d, 40);
    });
    expect(lastParams()).toEqual({
      ...PAGING,
      city: 'Kyiv',
      interests: 'travel,music',
      gender: 'FEMALE',
      ageMax: 40,
    });
  });

  it.each([
    ['no city', NEAR_ME, 'explore.needCity', 'explore.fillCity', 'location', { city: '  ' }],
    ['no interests', MY_INTERESTS, 'explore.needInterests', 'explore.fillInterests', 'interests', {}],
  ])('%s: explains instead of searching', async (_n, label, text, action, section, data) => {
    myProfile(data);
    await open();
    expect(cards()).toHaveLength(3);
    const before = search.mock.calls.length;
    await applyFilters((d) => {
      toggle(d, label);
      choose(d, GENDER, 'MALE');
    });
    await settle(5000);
    expect(search).toHaveBeenCalledTimes(before);
    expect(cards()).toEqual([]);
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText('explore.loading')).toBeNull();
    expect(screen.queryByText('explore.nothingFound')).toBeNull();
    expect(screen.queryByText(/resultCount/)).toBeNull();

    click(action);
    expect(screen.getByTestId('edit-profile').dataset.section).toBe(section);
  });

  it('a search running when the filter is applied does not bring everyone back', async () => {
    myProfile();
    const late = deferred();
    search.mockReturnValueOnce(late.promise);
    await open();
    await applyFilters((d) => toggle(d, NEAR_ME));
    late.resolve(page(people(1, 3), 3));
    await settle(0);
    expect(cards()).toEqual([]);
    expect(screen.getByText('explore.needCity')).toBeTruthy();
  });

  it('only the missing part is asked for; country and interests work without a city', async () => {
    myProfile({ interests: ['travel'] });
    await open();
    await applyFilters((d) => {
      toggle(d, MY_INTERESTS);
      choose(d, COUNTRY, 'Ukraine');
      choose(d, CITY, 'Lviv');
    });
    expect(lastParams()).toEqual({
      ...PAGING,
      interests: 'travel',
      country: 'Ukraine',
      city: 'Lviv',
    });
    await applyFilters((d) => toggle(d, NEAR_ME));
    expect(screen.getByText('explore.needCity')).toBeTruthy();
    expect(screen.queryByText('explore.needInterests')).toBeNull();
  });

  it('after saving the profile the same search continues with the new data', async () => {
    myProfile();
    await open();
    type('anna');
    tab('new');
    await applyFilters((d) => {
      toggle(d, NEAR_ME);
      toggle(d, MY_INTERESTS);
      setAge(d, 40);
    });
    expect(screen.getByText('explore.needInterests')).toBeTruthy();
    click('explore.fillCity');
    const before = search.mock.calls.length;

    myProfile({ city: 'Lviv', interests: ['music'] });
    click('save');
    await settle();
    expect(updateProfile).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledTimes(before + 1);
    expect(lastParams()).toEqual({
      sort: 'new',
      q: 'anna',
      city: 'Lviv',
      interests: 'music',
      ageMax: 40,
      page: 1,
      limit: 20,
    });
    expect(cards()).toHaveLength(3);

    await applyFilters((d) => expect(d.getByRole('slider').value).toBe('40'));
    click('explore.openFilters');
    click('search.filters.reset');
    await settle();
    expect(lastParams()).toEqual({ sort: 'new', q: 'anna', page: 1, limit: 20 });
  });

  it('a failed save stays on the form; going back returns to the explanation', async () => {
    myProfile();
    await open();
    await applyFilters((d) => toggle(d, NEAR_ME));
    click('explore.fillCity');
    updateProfile.mockRejectedValueOnce(networkError());
    click('save');
    await settle(0);
    expect(screen.getByTestId('edit-profile')).toBeTruthy();
    click('back');
    await settle();
    expect(screen.getByText('explore.needCity')).toBeTruthy();
  });

  it('retry re-reads a profile changed elsewhere; reset drops the explanation', async () => {
    myProfile();
    await open();
    await applyFilters((d) => toggle(d, NEAR_ME));
    myProfile({ city: 'Brno' });
    click('explore.retry');
    await settle();
    expect(lastParams()).toEqual({ ...PAGING, city: 'Brno' });

    myProfile();
    await applyFilters((d) => toggle(d, MY_INTERESTS));
    expect(screen.getByText('explore.needInterests')).toBeTruthy();
    click('explore.openFilters');
    click('search.filters.reset');
    await settle();
    expect(screen.queryByText('explore.needInterests')).toBeNull();
    expect(lastParams()).toEqual(PAGING);
    expect(cards()).toHaveLength(3);
  });

  it('an unavailable profile is an error, not a missing city', async () => {
    me.mockRejectedValue(networkError());
    await open();
    expect(cards()).toHaveLength(3);
    await applyFilters((d) => toggle(d, NEAR_ME));
    expect(search).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('errors.NETWORK_ERROR');
    expect(screen.queryByText('explore.needCity')).toBeNull();

    myProfile({ city: 'Lviv' });
    click('explore.retry');
    await settle();
    expect(lastParams()).toEqual({ ...PAGING, city: 'Lviv' });
  });

  it('a saved search is not restored for another account', async () => {
    myProfile();
    await open();
    await applyFilters((d) => toggle(d, NEAR_ME));
    click('explore.fillCity');
    act(() => useAuthStore.setState({ user: { id: 'second' } }));
    click('back');
    await settle();
    expect(screen.queryByText('explore.needCity')).toBeNull();
    expect(lastParams()).toEqual(PAGING);
  });
});
