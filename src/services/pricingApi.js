import { api, apiPath } from "./api";

/** Prices and the VIP reward, reading only. Contract: docs/PRICING.md in the backend repository. */
export const pricingApi = {
  get: async () => (await api.get(apiPath("/pricing"))).data,
};
