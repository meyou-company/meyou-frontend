import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import SearchFilterModal from './SearchFilterModal';

const { options, t, location } = vi.hoisted(() => ({ options: [], t: key => key, location: { countries: [] } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));
vi.mock('../../hooks/useProfileFormOptions', () => ({
  useGenderOptions: () => options,
  useMaritalStatusOptions: () => options,
  useInterestOptions: () => options,
}));
vi.mock('../../hooks/useLocationSystem', () => ({ useLocationSystem: () => ({ countries: location.countries, cities: options, citiesLoading: false }) }));
afterEach(() => {
  cleanup();
  location.countries = [];
});

it('renders in a body portal, outside page stacking contexts', () => {
  const { container } = render(<SearchFilterModal isOpen onClose={() => {}} />);
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(screen.getByRole('dialog').parentElement).toBe(document.body);
});

const ageSlider = () => screen.getByRole('slider', { name: 'search.filters.ageTo' });
const apply = () => fireEvent.click(screen.getByRole('button', { name: 'search.filters.apply' }));

it('keeps the age slider active without an on/off toggle; untouched means no limit', () => {
  const onApply = vi.fn();
  render(<SearchFilterModal isOpen onClose={() => {}} onApply={onApply} />);
  const slider = ageSlider();
  expect(slider.disabled).toBe(false);
  expect(slider.min).toBe('18');
  expect(slider.max).toBe('100');
  expect(slider.value).toBe('100');
  expect(screen.queryByRole('checkbox', { name: 'search.filters.age', exact: true })).toBeNull();
  apply();
  const payload = onApply.mock.calls[0][0];
  expect(payload.ageMax).toBeUndefined();
  expect(payload.ageMin).toBeUndefined();
});

it('submits only the bound the user has set, and nothing after a reset', () => {
  const onApply = vi.fn();
  const onReset = vi.fn();
  render(<SearchFilterModal isOpen onClose={() => {}} onApply={onApply} onReset={onReset} />);
  fireEvent.change(ageSlider(), { target: { value: '45' } });
  apply();
  expect(onApply.mock.calls[0][0].ageMax).toBe(45);
  expect(onApply.mock.calls[0][0].ageMin).toBeUndefined();

  fireEvent.click(screen.getByRole('button', { name: 'search.filters.reset' }));
  expect(onReset).toHaveBeenCalledTimes(1);
  expect(ageSlider().value).toBe('100');
  apply();
  expect(onApply.mock.calls[1][0].ageMax).toBeUndefined();
});

it('an explicit 18 is a real limit; moving back to the end of the scale removes the limit', () => {
  const onApply = vi.fn();
  render(<SearchFilterModal isOpen onClose={() => {}} onApply={onApply} initialParams={{ ageMax: 18 }} />);
  expect(ageSlider().value).toBe('18');
  apply();
  expect(onApply.mock.calls[0][0].ageMax).toBe(18);
  fireEvent.change(ageSlider(), { target: { value: '100' } });
  apply();
  expect(onApply.mock.calls[1][0].ageMax).toBeUndefined();
});

it('preserves an explicitly selected age when reopening the filter', () => {
  render(<SearchFilterModal isOpen onClose={() => {}} initialParams={{ ageMax: 42 }} />);
  expect(ageSlider().value).toBe('42');
});

it('keeps unsaved choices when the country list arrives, and a saved place without any list', () => {
  const onApply = vi.fn();
  const props = {
    isOpen: true,
    onClose: () => {},
    onApply,
    initialParams: { country: 'Ukraine', city: 'Lviv' },
  };
  const { rerender } = render(<SearchFilterModal {...props} />);
  fireEvent.change(ageSlider(), { target: { value: '30' } });
  location.countries = [{ value: 'Ukraine', label: 'Ukraine' }];
  rerender(<SearchFilterModal {...props} />);
  expect(ageSlider().value).toBe('30');
  apply();
  expect(onApply).toHaveBeenCalledWith(
    expect.objectContaining({ country: 'Ukraine', city: 'Lviv', ageMax: 30 }),
  );
});
