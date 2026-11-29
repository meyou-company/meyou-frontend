import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { useLocationSystem } from './useLocationSystem';

vi.mock('../services/locationApi.js', () => ({
  locationApi: {
    getCountries: vi.fn(() => Promise.resolve([{ value: 'Ukraine', label: 'Ukraine' }])),
    getCities: vi.fn(() => Promise.resolve([])),
  },
}));

describe('useLocationSystem', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips countries fetch when loadCountries is false', async () => {
    const { locationApi } = await import('../services/locationApi.js');
    renderHook(() => useLocationSystem('', { loadCountries: false }));
    await waitFor(() => {
      expect(locationApi.getCountries).not.toHaveBeenCalled();
    });
  });

  it('loads countries when loadCountries is true (default)', async () => {
    const { locationApi } = await import('../services/locationApi.js');
    const { result } = renderHook(() => useLocationSystem(''));
    await waitFor(() => {
      expect(locationApi.getCountries).toHaveBeenCalledTimes(1);
      expect(result.current.countries).toHaveLength(1);
    });
  });
});