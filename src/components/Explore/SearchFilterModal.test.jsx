import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import SearchFilterModal from './SearchFilterModal';

const { options, t } = vi.hoisted(() => ({ options: [], t: key => key }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));
vi.mock('../../hooks/useProfileFormOptions', () => ({
  useGenderOptions: () => options,
  useMaritalStatusOptions: () => options,
  useInterestOptions: () => options,
}));
vi.mock('../../hooks/useLocationSystem', () => ({ useLocationSystem: () => ({ countries: options, cities: options, citiesLoading: false }) }));
afterEach(cleanup);

it('renders in a body portal, outside page stacking contexts', () => {
  const { container } = render(<SearchFilterModal isOpen onClose={() => {}} />);
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(screen.getByRole('dialog').parentElement).toBe(document.body);
});

it('keeps the age slider active without an on/off toggle and submits the range', () => {
  const onApply = vi.fn();
  render(<SearchFilterModal isOpen onClose={() => {}} onApply={onApply} initialParams={{ ageEnabled: false }} />);
  const slider = screen.getByRole('slider', { name: 'search.filters.ageTo' });
  expect(slider.disabled).toBe(false);
  expect(slider.min).toBe('18');
  expect(slider.max).toBe('100');
  expect(slider.value).toBe('18');
  expect(screen.queryByRole('checkbox', { name: 'search.filters.age', exact: true })).toBeNull();
  fireEvent.change(slider, { target: { value: '45' } });
  fireEvent.click(screen.getByRole('button', { name: 'search.filters.apply' }));
  expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ ageEnabled: true, ageMin: 18, ageMax: 45 }));
  fireEvent.click(screen.getByRole('button', { name: 'search.filters.reset' }));
  expect(slider.value).toBe('18');
});

it('preserves an explicitly selected age when reopening the filter', () => {
  render(<SearchFilterModal isOpen onClose={() => {}} initialParams={{ ageMax: 42 }} />);
  expect(screen.getByRole('slider', { name: 'search.filters.ageTo' }).value).toBe('42');
});
