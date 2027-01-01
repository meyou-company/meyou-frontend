import { useEffect } from "react";
import { usePricingStore } from "../zustand/usePricingStore";

/** Prices of the server, asked again whenever something that shows them opens; null while they are not known. */
export function usePricing() {
  const load = usePricingStore((s) => s.load);
  useEffect(() => {
    void load();
  }, [load]);
  return usePricingStore((s) => s.pricing);
}
