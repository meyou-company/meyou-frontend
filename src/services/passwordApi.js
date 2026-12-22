import { SIX_DIGIT_CODE_PARAMS } from "../constants/verificationCode";
import { api } from "./api";

export const passwordApi = {
  async forgotPassword(email) {
    const { data } = await api.post(
      "/auth/forgot-password",
      { email },
      { skipAuth: true, params: SIX_DIGIT_CODE_PARAMS }
    );
    return data;
  },

  async verifyResetCode({ email, code }) {
    const { data } = await api.post(
      "/auth/verify-reset-code",
      { email, code },
      { skipAuth: true }
    );
    return data;
  },

  async resetPassword({ email, code, newPassword }) {
    const { data } = await api.post(
      "/auth/reset-password",
      { email, code, newPassword },
      { skipAuth: true }
    );
    return data;
  },

  /** Does not use the link up. */
  async checkResetLink(token) {
    const { data } = await api.post("/auth/reset-link/check", { token }, { skipAuth: true });
    return data;
  },

  async resetPasswordByLink({ token, newPassword }) {
    const { data } = await api.post(
      "/auth/reset-link/password",
      { token, newPassword },
      { skipAuth: true }
    );
    return data;
  },
};
