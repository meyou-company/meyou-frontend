import { api, apiPath } from "./api";

const BASE = "/luna/assistant";
const url = (path = "") => apiPath(`${BASE}${path}`);
const body = async (request) => (await request).data;

/** Personal assistant of Luna. Contract: docs/LUNA_PERSONAL_ASSISTANT.md in the backend repository. */
export const lunaAssistantApi = {
  getState: () => body(api.get(url())),
  /** The complete choice, never a change of it. */
  grant: ({ scopes, restrictedContent, textVersion }) =>
    body(api.put(url("/consent"), { scopes, restrictedContent, textVersion })),
  withdrawAll: () => body(api.delete(url("/consent"))),
  withdraw: (scope) => body(api.delete(url(`/consent/${scope}`))),
  getStats: (period) => body(api.get(url("/stats"), { params: { period } })),
  createReport: ({ clientNonce, period, language }) =>
    body(api.post(url("/reports"), { clientNonce, period, language })),
  listReports: (cursor) =>
    body(api.get(url("/reports"), { params: { limit: 20, ...(cursor ? { cursor } : {}) } })),
  latestReport: () => body(api.get(url("/reports/latest"))),
  getReport: (id) => body(api.get(url(`/reports/${id}`))),
  deleteReport: (id) => body(api.delete(url(`/reports/${id}`))),
  deleteAllReports: () => body(api.delete(url("/reports"))),
};
