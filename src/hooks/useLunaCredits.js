import { useLunaCreditsStore } from "../zustand/useLunaCreditsStore";
import { creditPrice, creditStop } from "../utils/lunaCredits";

/** The balance while Luna Credits are in use, otherwise null. */
export const useCredits = () => useLunaCreditsStore((s) => (s.credits?.available ? s.credits : null));

/**
 * Price and balance, or null when one of them is unknown: then only the server decides. `blocked`: not possible now,
 * because of too few credits (`missing`) or for a reason that has nothing to do with them (`stop`).
 */
export function useCreditCost(operation, size) {
  const credits = useCredits();
  const cost = creditPrice(credits?.prices, operation, size);
  if (cost === null) return null;
  const missing = cost > credits.total;
  const stop = creditStop(credits);
  return { cost, total: credits.total, missing, stop, blocked: missing || Boolean(stop) };
}
