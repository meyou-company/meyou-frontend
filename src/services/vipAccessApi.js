import { api, apiPath } from './api';

/** Paid VIP access: what I bought, and decisions of the administration (meyou-api docs/WALLET.md). */
export const vipAccessApi = {
  async mine() {
    const { data } = await api.get(apiPath('/vip/access'));
    return data;
  },

  async appeal(id, message) {
    const { data } = await api.post(apiPath(`/vip/access/${encodeURIComponent(id)}/appeal`), {
      message,
    });
    return data;
  },
};
