import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const read = (hash, name) => new URLSearchParams(hash.replace(/^#/, '')).get(name) || '';

/**
 * Secret of a letter link (`#token=…`). It leaves the address bar at once and stays only in the memory of the page:
 * not in the history, not in the storage, not in requests for files or analytics.
 */
export function useHashToken(name) {
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const [token, setToken] = useState(() => read(hash, name));

  // Also when another link is opened in the same tab.
  useEffect(() => {
    if (!hash) return;
    const next = read(hash, name);
    if (next) setToken(next);
    navigate(pathname, { replace: true });
  }, [hash, name, navigate, pathname]);

  return token;
}
