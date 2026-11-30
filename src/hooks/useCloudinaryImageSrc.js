import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  cloudinaryDisplaySrcSet,
  cloudinaryDisplayUrl,
  cloudinaryDisplayUrlForWidth,
} from '../utils/cloudinaryDisplayUrl';

/**
 * Optimized src for <img> with a one-time fallback to the canonical URL on error.
 *
 * @param {string | null | undefined} canonicalUrl
 * @param {string} [profile]
 * @param {{ srcSetWidths?: number[]; sizes?: string; primarySrcWidth?: number }} [responsive]
 */
export function useCloudinaryImageSrc(canonicalUrl, profile, responsive) {
  const canonical = canonicalUrl || '';
  const srcSetWidths = responsive?.srcSetWidths;
  const sizes = responsive?.sizes;
  const primarySrcWidth = responsive?.primarySrcWidth;
  const optimized = useMemo(() => {
    if (primarySrcWidth) {
      return (
        cloudinaryDisplayUrlForWidth(canonical, primarySrcWidth) ||
        cloudinaryDisplayUrl(canonical, profile)
      );
    }
    return cloudinaryDisplayUrl(canonical, profile);
  }, [canonical, profile, primarySrcWidth]);
  const srcSet = useMemo(
    () => cloudinaryDisplaySrcSet(canonical, srcSetWidths),
    [canonical, srcSetWidths],
  );
  const [src, setSrc] = useState(optimized);
  const fellBackRef = useRef(false);

  useEffect(() => {
    fellBackRef.current = false;
    setSrc(optimized);
  }, [canonical, profile, optimized]);

  const onError = useCallback(() => {
    if (fellBackRef.current) return;
    if (src === canonical) return;
    fellBackRef.current = true;
    setSrc(canonical);
  }, [src, canonical]);

  return { src, srcSet, sizes, onError, canonical, optimized };
}