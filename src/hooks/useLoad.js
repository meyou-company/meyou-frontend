import { useCallback, useEffect, useRef, useState } from "react";

/**
 * One reading request for `key`. A failed reload keeps the answer that is already shown; another key (or account) starts
 * empty, and an answer that comes too late is dropped. Nothing is repeated by itself.
 */
export function useLoad(key, request) {
  const [state, setState] = useState({ key, data: null, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(request);
  latest.current = request;

  useEffect(() => {
    let current = true;
    setState((s) => ({ key, data: s.key === key ? s.data : null, error: null, loading: true }));
    latest.current().then(
      (data) => current && setState({ key, data, error: null, loading: false }),
      (error) => current && setState((s) => ({ ...s, error, loading: false })),
    );
    return () => {
      current = false;
    };
  }, [key, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const own = state.key === key ? state : { data: null, error: null, loading: true };
  return { data: own.data, error: own.error, loading: own.loading, reload };
}
