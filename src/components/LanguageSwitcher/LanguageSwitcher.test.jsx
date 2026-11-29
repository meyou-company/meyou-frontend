import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import LanguageSwitcher from './LanguageSwitcher';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key) => key,
    i18n: { language: 'en', resolvedLanguage: 'en' },
  }),
}));

vi.mock('../../zustand/useLocaleStore', () => ({
  useLocaleStore: (selector) =>
    selector({
      locale: 'en',
      setLocale: vi.fn(),
      isSaving: false,
    }),
}));

describe('LanguageSwitcher public locales', () => {
  it('includes Arabic in the public language menu', () => {
    render(<LanguageSwitcher />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByRole('menuitemradio', { name: /settings\.languages\.ar/ })).toBeTruthy();
  });
});