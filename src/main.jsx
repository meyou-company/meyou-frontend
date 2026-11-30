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
import { useThemeStore } from "./zustand/useThemeStore";

useThemeStore.getState().initTheme();
initClientMonitoring();

async function bootstrap() {
  const stored = readStoredLocale();
  try {
    await initI18n(stored ?? undefined);
  } catch (error) {
    console.error("[i18n] bootstrap failed", error);
    await initI18n(DEFAULT_LOCALE);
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