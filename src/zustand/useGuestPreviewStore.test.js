import { afterEach, expect, it } from 'vitest';
import { getGuestPreviewProfilePath, useGuestPreviewStore } from './useGuestPreviewStore';

afterEach(() => useGuestPreviewStore.getState().setEnabled(false));

it('keeps another user as the target of guest preview', () => {
  const store = useGuestPreviewStore.getState();
  store.setEnabled(true, '/profile/another-user');
  expect(useGuestPreviewStore.getState()).toMatchObject({ enabled: true, profilePath: '/profile/another-user' });
  store.setEnabled(false);
  expect(useGuestPreviewStore.getState()).toMatchObject({ enabled: false, profilePath: null });
});

it('preserves the selected profile from its photos or friends pages', () => {
  expect(getGuestPreviewProfilePath('/profile/someone/photos')).toBe('/profile/someone');
  expect(getGuestPreviewProfilePath('/profile/someone/friends')).toBe('/profile/someone');
  expect(getGuestPreviewProfilePath('/profile/someone/')).toBe('/profile/someone');
});

it('keeps the existing own-profile default from non-profile pages', () => {
  for (const path of ['/profile', '/profile/', '/search', '/profile/photos', '/settings/account']) {
    expect(getGuestPreviewProfilePath(path)).toBe('/profile');
  }
  useGuestPreviewStore.getState().setEnabled(true);
  expect(useGuestPreviewStore.getState().profilePath).toBe('/profile');
});

it('clears the target when toggling off or resetting the session', () => {
  useGuestPreviewStore.getState().toggle('/profile/another-user');
  expect(useGuestPreviewStore.getState().profilePath).toBe('/profile/another-user');
  useGuestPreviewStore.getState().toggle();
  expect(useGuestPreviewStore.getState()).toMatchObject({ enabled: false, profilePath: null });
});
