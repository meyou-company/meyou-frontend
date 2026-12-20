import { useEffect, useRef } from 'react';

/** `rearm`: when it changes, the sentinel is checked again (a short page may leave it in view). */
export function useInfiniteScroll(callback, enabled = true, rearm = undefined) {
  const ref = useRef(null);

  useEffect(() => {
    if (!enabled) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          callback();
        }
      },
      { threshold: 0.2 }
    );

    const el = ref.current;
    if (el) observer.observe(el);

    return () => observer.disconnect();
  }, [callback, enabled, rearm]);

  return ref;
}
