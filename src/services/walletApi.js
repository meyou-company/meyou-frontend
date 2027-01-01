import { api, apiPath } from "./api";

const get = (path, params) => api.get(apiPath(`/wallet${path}`), { params }).then((r) => r.data);
const post = (path, body) => api.post(apiPath(`/wallet${path}`), body).then((r) => r.data);

/** My own VIP wallet. Contract: docs/WALLET.md in the backend repository. The server counts everything. */
export const walletApi = {
  overview: () => get(""),
  statistics: (params) => get("/statistics", params),
  entries: (params) => get("/entries", params),
  referral: () => get("/referral"),
  claimReferral: (code) => post("/referral/claim", { code }),
  payoutQuote: (params) => get("/payouts/quote", params),
  requestPayout: (body) => post("/payouts", body),
};
