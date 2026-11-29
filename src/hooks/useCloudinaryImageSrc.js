import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  cloudinaryDisplaySrcSet,
  cloudinaryDisplayUrl,
} from '../utils/cloudinaryDisplayUrl';

/**
 * Optimized src for <img> with a one-time fallback to the canonical URL on error.
 *
 * @param {string | null | undefined} canonicalUrl
 * @param {string} [profile]
 * @param {{ srcSetWidths?: number[]; sizes?: string }} [responsive]
 */
export function useCloudinaryImageSrc(canonicalUrl, profile, responsive) {
  const canonical = canonicalUrl || '';
  const srcSetWidths = responsive?.srcSetWidths;
  const sizes = responsive?.sizes;
  const optimized = useMemo(
    () => cloudinaryDisplayUrl(canonical, profile),
    [canonical, profile],
  );
  const srcSet = useMemo(
    () => cloudinaryDisplaySrcSet(canonical, srcSetWidths),
    [canonical, srcSetWidths],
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

  return { src, srcSet, sizes, onError, canonical, optimized };
}