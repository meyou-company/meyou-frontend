import { create } from "zustand";
import { AUTH_SESSION_CLEARED_EVENT } from "../services/api";
import { lunaAssistantApi } from "../services/lunaAssistantApi";
import { LUNA_CONSENT_TEXT_VERSION, consentKey, errorCode, errorDetails, isUnknownOutcome } from "../utils/lunaAssistant";
import { useAuthStore } from "./useAuthStore";

/**
 * State of the Luna personal assistant. In memory only: statistics and reports are private and the server deletes them
 * when a permission is withdrawn, so no copy may stay in the browser.
 */

/** Everything the server derives from the consent. Dropped with every change of the consent. */
const privateData = () => ({
  stats: {},
  statsLoading: false,
  statsError: null,
  reports: null,
  nextCursor: null,
  limits: null,
  reportsLoading: false,
  reportsError: null,
  latest: null,
  report: null,
  reportError: null,
  pendingId: null,
  failedReport: null,
  /** The server returned this earlier report, because nothing changed since. */
  reusedId: null,
});

const initialState = () => ({
  mode: "chat",
  view: "home",
  reportId: null,
  period: "30d",
  assistant: null,
  loading: false,
  error: null,
  /** A change of permissions or a deletion is running. */
  mutating: false,
  actionError: null,
  creating: false,
  createError: null,
  ...privateData(),
});

/** Bumped on sign-out, on another account and on every change of the consent: late answers are thrown away. */
let epoch = 0;
/** Newest request wins. */
let stateRequest = 0;
let statsRequest = 0;
let reportsRequest = 0;
/** One tap on "create". Kept while its outcome is unknown: the same value never starts a second report. */
let attempt = null;

const newNonce = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

const withReport = (items, report) => {
  if (!items) return items;
  const { content: _content, ...item } = report;
  return items.some((r) => r.id === item.id)
    ? items.map((r) => (r.id === item.id ? item : r))
    : [item, ...items];
};

export const useLunaAssistantStore = create((set, get) => {
  /** For an answer that arrives later: is it still about this account and this consent? */
  const guard = () => {
    const started = epoch;
    return () => started === epoch;
  };

  const dropPrivateData = () => {
    epoch += 1;
    attempt = null;
    set({ ...privateData(), creating: false, createError: null });
  };

  const applyState = (assistant) => {
    const previous = get().assistant;
    if (previous && consentKey(previous) !== consentKey(assistant)) {
      dropPrivateData();
      if (get().view === "report") set({ view: "reports", reportId: null });
    }
    set({
      assistant,
      loading: false,
      error: null,
      ...(assistant?.available ? {} : { mode: "chat", view: "home", reportId: null }),
    });
  };

  /** The server no longer allows reading: what is shown here must go as well. Returns true when it was such an error. */
  const handleAccessError = (error) => {
    const code = errorCode(error);
    if (code === "LUNA_ASSISTANT_DISABLED") {
      dropPrivateData();
      applyState({ available: false, status: "OFF", consent: null });
      return true;
    }
    if (code === "LUNA_ASSISTANT_CONSENT_REQUIRED" || code === "LUNA_ASSISTANT_CONSENT_OUTDATED") {
      dropPrivateData();
      void get().load();
      return true;
    }
    return false;
  };

  const forgetReport = (id) => {
    const { reports, latest, report, reportId, pendingId, view } = get();
    set({
      reports: reports?.filter((r) => r.id !== id) ?? null,
      latest: latest?.id === id ? null : latest,
      report: report?.id === id ? null : report,
      pendingId: pendingId === id ? null : pendingId,
      ...(reportId === id ? { reportId: null, ...(view === "report" ? { view: "reports" } : {}) } : {}),
    });
  };

  const receiveReport = (report) => {
    const { pendingId, reportId, reports, latest } = get();
    const newer = !latest || latest.id === report.id || report.createdAt > latest.createdAt;
    set({
      reports: withReport(reports, report),
      pendingId: report.status === "PENDING" ? report.id : pendingId === report.id ? null : pendingId,
      ...(reportId === report.id ? { report, reportError: null } : {}),
      ...(report.status === "READY" && newer ? { latest: report } : {}),
      ...(pendingId === report.id ? { failedReport: report.status === "FAILED" ? report : null } : {}),
    });
  };

  /** Permissions and deletions: one at a time, and the result is always read from the server. */
  const mutate = async (run) => {
    if (get().mutating) return false;
    const current = guard();
    set({ mutating: true, actionError: null });
    try {
      await run(current);
      return true;
    } catch (error) {
      if (!current()) return false;
      const denied = handleAccessError(error);
      set({ actionError: error });
      // It may have been done although the answer got lost.
      if (!denied && isUnknownOutcome(error)) await get().load();
      return false;
    } finally {
      set({ mutating: false });
    }
  };

  return {
    ...initialState(),

    reset() {
      epoch += 1;
      stateRequest += 1;
      attempt = null;
      set(initialState());
    },

    setMode(mode) {
      if (mode === "assistant" && !get().assistant?.available) return;
      set({ mode, actionError: null });
    },
    setView(view) {
      set({ view, reportId: null, report: null, reportError: null, actionError: null });
    },
    setPeriod(period) {
      set({ period, createError: null });
    },
    clearActionError: () => set({ actionError: null }),
    clearCreateError: () => set({ createError: null }),
    dismissFailedReport: () => set({ failedReport: null }),

    /** For the other stores of the assistant: an answer that ends the access ends it everywhere. */
    handleAccessError,

    /** Availability and consent. An older backend has no such route: the assistant simply stays hidden. */
    async load() {
      const request = ++stateRequest;
      set({ loading: true });
      try {
        const assistant = await lunaAssistantApi.getState();
        if (request === stateRequest) applyState(assistant);
      } catch (error) {
        if (request !== stateRequest) return;
        if (error?.response?.status === 404) applyState({ available: false, status: "OFF", consent: null });
        else set({ loading: false, error });
      }
    },

    async loadStats({ force = false } = {}) {
      const { period, stats } = get();
      if (stats[period] && !force) {
        statsRequest += 1;
        set({ statsLoading: false, statsError: null });
        return;
      }
      const current = guard();
      const request = ++statsRequest;
      set({ statsLoading: true, statsError: null });
      try {
        const result = await lunaAssistantApi.getStats(period);
        if (!current() || request !== statsRequest) return;
        set((s) => ({ stats: { ...s.stats, [period]: result }, statsLoading: false }));
      } catch (error) {
        if (!current() || request !== statsRequest) return;
        if (!handleAccessError(error)) set({ statsLoading: false, statsError: error });
      }
    },

    /** History, limits and the newest finished report. Also finds a report that is still being prepared. */
    async loadReports() {
      const current = guard();
      const request = ++reportsRequest;
      set({ reportsLoading: true, reportsError: null });
      try {
        const [list, latest] = await Promise.all([
          lunaAssistantApi.listReports(),
          lunaAssistantApi.latestReport(),
        ]);
        if (!current() || request !== reportsRequest) return;
        set({
          reports: list.items ?? [],
          nextCursor: list.nextCursor ?? null,
          limits: list.limits ?? null,
          latest: latest?.report ?? null,
          pendingId: list.items?.find((r) => r.status === "PENDING")?.id ?? null,
          reportsLoading: false,
        });
      } catch (error) {
        if (!current() || request !== reportsRequest) return;
        if (!handleAccessError(error)) set({ reportsLoading: false, reportsError: error });
      }
    },

    async loadMoreReports() {
      const { nextCursor, reportsLoading } = get();
      if (!nextCursor || reportsLoading) return;
      const current = guard();
      const request = ++reportsRequest;
      set({ reportsLoading: true, reportsError: null });
      try {
        const list = await lunaAssistantApi.listReports(nextCursor);
        if (!current() || request !== reportsRequest) return;
        set((s) => {
          const seen = new Set(s.reports?.map((r) => r.id));
          return {
            reports: [...(s.reports ?? []), ...(list.items ?? []).filter((r) => !seen.has(r.id))],
            nextCursor: list.nextCursor ?? null,
            reportsLoading: false,
          };
        });
      } catch (error) {
        if (!current() || request !== reportsRequest) return;
        if (!handleAccessError(error)) set({ reportsLoading: false, reportsError: error });
      }
    },

    openReport(id) {
      const { latest } = get();
      set({
        view: "report",
        reportId: id,
        report: latest?.id === id ? latest : null,
        reportError: null,
        actionError: null,
      });
      void get().refreshReport(id);
    },

    /** Reads one report again. Returns false when asking again makes no sense. */
    async refreshReport(id) {
      const current = guard();
      try {
        const { report } = await lunaAssistantApi.getReport(id);
        if (!current()) return false;
        const wasPending = get().pendingId === id;
        receiveReport(report);
        // The quota changes only when a report is finished.
        if (wasPending && report.status !== "PENDING") void get().loadReports();
        return report.status === "PENDING";
      } catch (error) {
        if (!current() || handleAccessError(error)) return false;
        if (errorCode(error) === "LUNA_REPORT_NOT_FOUND") {
          const shown = get().reportId === id;
          forgetReport(id);
          if (shown) set({ actionError: error });
          return false;
        }
        if (get().reportId === id) set({ reportError: error });
        return true;
      }
    },

    async createReport(language) {
      if (get().creating || get().pendingId) return false;
      const { period } = get();
      // After a lost answer the same request is sent again; only another choice is another report.
      if (attempt?.period !== period || attempt.language !== language) {
        attempt = { clientNonce: newNonce(), period, language };
      }
      const current = guard();
      set({ creating: true, createError: null, failedReport: null });
      try {
        const { unsure, ...request } = attempt;
        const { report, reused } = await lunaAssistantApi.createReport(request);
        if (!current()) return false;
        attempt = null;
        reportsRequest += 1; // a list asked for before this report does not know it
        // After a lost answer it may simply be the report of that first tap.
        set({ creating: false, reportsLoading: false, reusedId: reused && !unsure ? report.id : null });
        receiveReport(report);
        get().openReport(report.id);
        return true;
      } catch (error) {
        if (!current()) return false;
        attempt = isUnknownOutcome(error) ? { ...attempt, unsure: true } : null;
        set({ creating: false });
        if (handleAccessError(error)) return false;
        const { reportId } = errorDetails(error);
        if (errorCode(error) === "LUNA_REPORT_IN_PROGRESS" && reportId) {
          set({ pendingId: reportId });
          get().openReport(reportId);
          return true;
        }
        set({ createError: error });
        if (errorCode(error) === "LUNA_REPORT_LIMIT_REACHED") void get().loadReports();
        return false;
      }
    },

    deleteReport: (id) =>
      mutate(async (current) => {
        try {
          await lunaAssistantApi.deleteReport(id);
        } catch (error) {
          if (errorCode(error) !== "LUNA_REPORT_NOT_FOUND") throw error; // already gone is fine
        }
        if (!current()) return;
        forgetReport(id);
        void get().loadReports();
      }),

    deleteAllReports: () =>
      mutate(async (current) => {
        await lunaAssistantApi.deleteAllReports();
        if (!current()) return;
        reportsRequest += 1;
        set({
          reports: [], nextCursor: null, latest: null, report: null, reportId: null, pendingId: null, failedReport: null,
        });
        void get().loadReports();
      }),

    /** First consent, or a new one after the text changed: exactly what is on the screen. */
    grant: ({ scopes, restrictedContent }) =>
      mutate(async (current) => {
        const assistant = await lunaAssistantApi.grant({
          scopes, restrictedContent, textVersion: LUNA_CONSENT_TEXT_VERSION,
        });
        if (!current()) return;
        stateRequest += 1;
        dropPrivateData();
        applyState(assistant);
        set({ view: "home" });
      }),

    /**
     * One more permission. The server takes the complete choice, so the newest one is read first: something withdrawn on
     * another device must not come back unnoticed. Then the user sees the real state and decides again.
     */
    allow: (scope) =>
      mutate(async (current) => {
        const shown = consentKey(get().assistant);
        const fresh = await lunaAssistantApi.getState();
        if (!current()) return;
        if (fresh.status !== "ACTIVE" || consentKey(fresh) !== shown) {
          applyState(fresh);
          set({ actionError: { response: { data: { code: "CONSENT_CHANGED_ELSEWHERE" } } } });
          return;
        }
        const { scopes, restrictedContent } = fresh.consent;
        const restricted = scope === "RESTRICTED_CONTENT";
        const assistant = await lunaAssistantApi.grant({
          scopes: restricted ? scopes : [...new Set([...scopes, scope])],
          restrictedContent: restricted || Boolean(restrictedContent),
          textVersion: LUNA_CONSENT_TEXT_VERSION,
        });
        if (!current()) return;
        stateRequest += 1;
        dropPrivateData();
        applyState(assistant);
      }),

    /** `null` withdraws everything. */
    withdraw: (scope) =>
      mutate(async (current) => {
        const assistant = await (scope ? lunaAssistantApi.withdraw(scope) : lunaAssistantApi.withdrawAll());
        if (!current()) return;
        stateRequest += 1;
        dropPrivateData();
        applyState(assistant);
        if (assistant?.status !== "ACTIVE") set({ view: "home" });
      }),
  };
});

// Signing out, an expired session, or a sign-in over another account.
useAuthStore.subscribe((state, prev) => {
  if (prev.user?.id && prev.user.id !== state.user?.id) useLunaAssistantStore.getState().reset();
});
if (typeof window !== "undefined") {
  window.addEventListener(AUTH_SESSION_CLEARED_EVENT, () => useLunaAssistantStore.getState().reset());
}
