import { useEffect } from "react";
import { useLunaAssistantStore } from "../zustand/useLunaAssistantStore";

/** Asks the server once per opening of the panel; true while the personal assistant is shown instead of the chat. */
export function useLunaAssistantMode() {
  useEffect(() => {
    void useLunaAssistantStore.getState().load();
  }, []);
  return useLunaAssistantStore((s) => s.mode === "assistant" && Boolean(s.assistant?.available));
}
