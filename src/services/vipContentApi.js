import { api } from './api';

/** What the owner leaves open for people without VIP. Contract: meyou-api docs/VIP_CONTENT_VISIBILITY.md */
export const VIP_CONTENT_KINDS = ['posts', 'photos', 'videos'];
export const VIP_CONTENT_MAX = 200;

const chunks = (ids) => {
  const parts = [];
  for (let at = 0; at < ids.length; at += VIP_CONTENT_MAX) parts.push(ids.slice(at, at + VIP_CONTENT_MAX));
  return parts;
};

export const vipContentApi = {
  async overview() {
    const { data } = await api.get('/vip-content');
    return data;
  },

  async items(kind, { page = 1, limit = 40 } = {}) {
    const { data } = await api.get(`/vip-content/${kind}/items`, { params: { page, limit } });
    return data;
  },

  /** @returns the new overview */
  async setMode(kind, body) {
    const { data } = await api.put(`/vip-content/${kind}`, body);
    return data;
  },

  /** @returns the new overview */
  async setItems(kind, body) {
    const { data } = await api.patch(`/vip-content/${kind}/items`, body);
    return data;
  },

  /**
   * Saves what the owner picked. `only`: exactly these ids stay open (everything else was deselected), otherwise the
   * differences. Closing goes first and opening last, so a limit is never exceeded on the way.
   */
  async savePicked(kind, { mode, limit, only, open = [], close = [] }) {
    let overview;
    if (only) {
      const [first = [], ...rest] = chunks(only);
      overview = await this.setMode(kind, { mode, limit, openIds: first });
      for (const ids of rest) overview = await this.setItems(kind, { open: ids });
      return overview;
    }
    for (const ids of chunks(close)) overview = await this.setItems(kind, { close: ids });
    if (mode) overview = await this.setMode(kind, { mode, limit });
    for (const ids of chunks(open)) overview = await this.setItems(kind, { open: ids });
    return overview;
  },
};

/** Who sees what is being published: the owner's settings decide, or the owner answers now. */
export const audiencePayload = (audience) =>
  audience === 'VIP'
    ? { visibility: 'VIP' }
    : { visibility: 'PUBLIC', ...(audience === 'PUBLIC' ? { openToAll: true } : {}) };

/** An API without these settings refuses the unknown field: then the request is repeated without it. */
export async function withoutUnknownField(body, field, send) {
  try {
    return await send(body);
  } catch (error) {
    const refused =
      body[field] !== undefined &&
      error?.response?.status === 400 &&
      JSON.stringify(error.response.data ?? '').includes(field);
    if (!refused) throw error;
    const { [field]: _unknown, ...rest } = body;
    return send(rest);
  }
}
