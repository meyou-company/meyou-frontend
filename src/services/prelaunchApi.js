import { api } from './api';

/** Public pre-launch routes: no session is needed, and none is sent. */
const OPEN = Object.freeze({ skipAuth: true, skipBearer: true });
const post = async (url, body) => (await api.post(url, body, OPEN)).data;

export const prelaunchApi = {
  /** `{ mode: 'CLOSED' | 'INVITE_ONLY' | 'PUBLIC', telegramUrl: string | null }` */
  async status() {
    const { data } = await api.get('/public/registration-status', { ...OPEN, timeout: 8000 });
    return data;
  },
  requestEarlyAccess: (payload) => post('/public/early-access', payload),
  confirmEarlyAccess: (token) => post('/public/early-access/confirm', { token }),
  /** `{ email (masked), confirmed, marketing }` */
  getRequest: (token) => post('/public/early-access/manage', { token }),
  withdrawNews: (token) => post('/public/early-access/withdraw-marketing', { token }),
  deleteRequest: (token) => post('/public/early-access/delete', { token }),
  /** `{ email, name }` of a valid invitation; does not use it. */
  checkInvitation: (token) => post('/public/invitations/check', { token }),
};
