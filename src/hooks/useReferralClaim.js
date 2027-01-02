import { useEffect } from "react";
import { walletApi } from "../services/walletApi";
import { forgetReferral, pendingReferral } from "../utils/referral";
import { useAuthStore } from "../zustand/useAuthStore";

/**
 * After the first sign-in: says once whose link brought this account. The server decides whether it counts. Nobody is told
 * about a failure; without an answer the code waits for the next visit.
 */
export function useReferralClaim() {
  const userId = useAuthStore((s) => (s.isAuthed ? (s.user?.id ?? null) : null));
  // A new account may have to confirm its age before the server accepts other requests.
  const ageConfirmedAt = useAuthStore((s) => s.user?.ageConfirmedAt);
  useEffect(() => {
    const code = userId && ageConfirmedAt !== null ? pendingReferral() : null;
    if (!code) return;
    walletApi.claimReferral(code).then(forgetReferral, (error) => {
      if (error?.response?.status === 400) forgetReferral();
    });
  }, [userId, ageConfirmedAt]);
}
