import { api } from "./api";

export const profileApi = {
  async getProfileStatus() {
    const { data } = await api.get("/users/profile/status");
    return data;
  },

  async completeProfile(payload) {
    const { data } = await api.post("/users/profile/complete", payload);
    return data;
  },

  async updateProfile(payload) {
    const { data } = await api.put("/users/profile", payload);
    return data;
  },

  async updateLanguage(language) {
    const { data } = await api.patch("/users/me/language", { language });
    return data;
  },

  /** One-time 18+ self-confirmation; idempotent, a stored one is kept. */
  async confirmAge() {
    const { data } = await api.patch("/users/me/age-confirmation", { ageConfirmed: true });
    return data;
  },

  async acceptTerms() {
    const { data } = await api.patch("/users/me/accept-terms", { acceptedTerms: true });
    return data;
  },
};
