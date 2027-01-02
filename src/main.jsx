import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/montserrat.css";
import "./styles/index.scss";
import "./index.css";
import "./styles/rtl.css";
import App from "./App.jsx";
import { DEFAULT_LOCALE, readStoredLocale } from "./i18n/config";
import { initI18n } from "./i18n";
import { initClientMonitoring } from "./monitoring/sentry.js";
import { installVipMediaRenewal } from "./utils/vipMediaLink";
import { useThemeStore } from "./zustand/useThemeStore";

useThemeStore.getState().initTheme();
initClientMonitoring();
installVipMediaRenewal();

async function bootstrap() {
  const stored = readStoredLocale();
  try {
    await initI18n(stored ?? undefined, { allowStaleChunkReload: true });
  } catch (error) {
    console.error("[i18n] bootstrap failed", error);
    try {
      await initI18n(DEFAULT_LOCALE, { allowStaleChunkReload: true });
    } catch (fallbackError) {
      console.error("[i18n] fallback bootstrap failed", fallbackError);
      await initI18n(stored ?? DEFAULT_LOCALE, { skipLocaleChunks: true });
    }
  }

  const rootElement = document.getElementById("root");
  if (!rootElement) return;

  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();