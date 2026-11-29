import { useEffect, useState } from 'react';
import { locationApi } from '../services/locationApi.js';

/**
 * @param {string} country Selected country name for city lookup.
 * @param {{ loadCountries?: boolean }} [options] When false, skips countriesnow /countries/iso until needed (e.g. profile view).
 */
export function useLocationSystem(country, options = {}) {
  const { loadCountries = true } = options;
  const [countries, setCountries] = useState([]);

  const [cities, setCities] = useState([]);

  const [citiesLoading, setCitiesLoading] = useState(false);

  // countries
  useEffect(() => {
    let alive = true;

    if (!loadCountries) {
      setCountries([]);
      return () => {
        alive = false;
      };
    }

    locationApi
      .getCountries()
      .then((res) => {
        if (alive) {
          setCountries(res);
        }
      })
      .catch(() => {
        if (alive) {
          setCountries([]);
        }
      });

    return () => {
      alive = false;
    };
  }, [loadCountries]);

  // cities
  useEffect(() => {
    let alive = true;

    if (!country) {
      setCities([]);
      return;
    }

    async function loadCities() {
      setCitiesLoading(true);

      setCities([]);

      try {
        const result = await locationApi.getCities(country);

        if (alive) {
          setCities(result);
        }
      } catch {
        if (alive) {
          setCities([]);
        }
      } finally {
        if (alive) {
          setCitiesLoading(false);
        }
      }
    }

    loadCities();

    return () => {
      alive = false;
    };
  }, [country]);

  return {
    countries,

    cities,

    citiesLoading,
  };
}
