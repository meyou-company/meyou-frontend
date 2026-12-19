import { useEffect } from "react";
import { useLunaAssistantStore } from "../zustand/useLunaAssistantStore";

export const LUNA_REPORT_POLL_MS = 2500;

const refreshReport = (id) => useLunaAssistantStore.getState().refreshReport(id);

/**
 * Asks for a report (or, with `refresh`, for something else that is being written) until it is finished. Lives as long
 * as the component that shows the waiting: leaving the screen, closing the panel or another account ends it. A hidden
 * tab asks again only when it is back.
 */
export function useLunaReportPolling(id, refresh = refreshReport) {
  useEffect(() => {
    if (!id) return undefined;
    let timer = 0;
    let ended = false;
    let asking = false;
    const ask = async () => {
      window.clearTimeout(timer);
      if (ended || asking || document.hidden) return;
      asking = true;
      const again = await refresh(id);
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
  }, [id, refresh]);
}
