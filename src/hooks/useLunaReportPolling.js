import { useEffect } from "react";
import { useLunaAssistantStore } from "../zustand/useLunaAssistantStore";

export const LUNA_REPORT_POLL_MS = 2500;

/**
 * Asks for a report until it is finished. Lives as long as the component that shows the waiting: leaving the screen,
 * closing the panel or another account ends it. A hidden tab asks again only when it is back.
 */
export function useLunaReportPolling(id) {
  useEffect(() => {
    if (!id) return undefined;
    let timer = 0;
    let ended = false;
    let asking = false;
    const ask = async () => {
      window.clearTimeout(timer);
      if (ended || asking || document.hidden) return;
      asking = true;
      const again = await useLunaAssistantStore.getState().refreshReport(id);
      asking = false;
      if (!again) ended = true;
      if (!ended) timer = window.setTimeout(ask, LUNA_REPORT_POLL_MS);
    };
    timer = window.setTimeout(ask, LUNA_REPORT_POLL_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      ended = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [id]);
}
