import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cloudinaryDisplayUrl } from '../utils/cloudinaryDisplayUrl';

/**
 * Optimized src for <img> with a one-time fallback to the canonical URL on error.
 *
 * @param {string | null | undefined} canonicalUrl
 * @param {string} [profile]
 */
export function useCloudinaryImageSrc(canonicalUrl, profile) {
  const canonical = canonicalUrl || '';
  const optimized = useMemo(
    () => cloudinaryDisplayUrl(canonical, profile),
    [canonical, profile],
  );
  const [src, setSrc] = useState(optimized);
  const fellBackRef = useRef(false);

  useEffect(() => {
    fellBackRef.current = false;
    setSrc(cloudinaryDisplayUrl(canonical, profile));
  }, [canonical, profile]);

  const onError = useCallback(() => {
    if (fellBackRef.current) return;
    if (src === canonical) return;
    fellBackRef.current = true;
    setSrc(canonical);
  }, [src, canonical]);

  return { src, onError, canonical, optimized };
}