import { api, apiPath } from './api';

export const adminApi = {
  async getReportsOverview() {
    const { data } = await api.get(apiPath('/admin/reports'));
    return data;
  },

  async listUserReports({ status, username, userId, page = 1, limit = 20 } = {}) {
    const { data } = await api.get(apiPath('/admin/reports/users'), {
      params: {
        ...(status ? { status } : {}),
        ...(username?.trim() ? { username: username.trim() } : {}),
        ...(userId ? { userId } : {}),
        page,
        limit,
      },
    });
    return data;
  },

  async getUserReport(reportId) {
    const { data } = await api.get(
      apiPath(`/admin/reports/users/${encodeURIComponent(reportId)}`),
    );
    return data;
  },

  async updateUserReportStatus(reportId, status) {
    const { data } = await api.patch(
      apiPath(`/admin/reports/users/${encodeURIComponent(reportId)}/status`),
      { status },
    );
    return data;
  },

  /**
   * Content report queues (`kind`: 'stories' | 'messages' | 'posts' | 'comments' | 'luna-messages'). Only the reported item comes back.
   */
  async listContentReports(kind, { status, userId, page = 1, limit = 20 } = {}) {
    const { data } = await api.get(apiPath(`/admin/reports/${kind}`), {
      params: {
        ...(status ? { status } : {}),
        ...(userId ? { userId } : {}),
        page,
        limit,
      },
    });
    return data;
  },

  async getContentReport(kind, reportId) {
    const { data } = await api.get(
      apiPath(`/admin/reports/${kind}/${encodeURIComponent(reportId)}`),
    );
    return data;
  },

  async updateContentReportStatus(kind, reportId, status) {
    const { data } = await api.patch(
      apiPath(`/admin/reports/${kind}/${encodeURIComponent(reportId)}/status`),
      { status },
    );
    return data;
  },

  /**
   * Act on a reported story, message, post or comment (STAGE-02 G, FINAL-RELEASE-BLOCKERS-01B): `action`
   * HIDE | RESTORE | DELETE | DISMISS, `reason` 10–500 characters, `hideDays` 1 | 3 | 7 | 30 or null (until restored) for HIDE. Returns the report as it is now.
   */
  async actOnContentReport(kind, reportId, { action, reason, hideDays }) {
    const { data } = await api.post(
      apiPath(`/admin/reports/${kind}/${encodeURIComponent(reportId)}/actions`),
      { action, reason, ...(action === 'HIDE' ? { hideDays: hideDays ?? null } : {}) },
    );
    return data;
  },

  async getFeedbackOverview() {
    const { data } = await api.get(apiPath('/admin/feedback/overview'));
    return data;
  },

  async listFeedback({ status, type, userId, page = 1, limit = 20 } = {}) {
    const { data } = await api.get(apiPath('/admin/feedback'), {
      params: {
        ...(status ? { status } : {}),
        ...(type ? { type } : {}),
        ...(userId ? { userId } : {}),
        page,
        limit,
      },
    });
    return data;
  },

  async getFeedbackScreenshotDelivery(feedbackId) {
    const { data } = await api.get(
      apiPath(
        `/admin/feedback/${encodeURIComponent(feedbackId)}/screenshot-delivery`,
      ),
    );
    return data;
  },

  async getFeedback(feedbackId) {
    const { data } = await api.get(
      apiPath(`/admin/feedback/${encodeURIComponent(feedbackId)}`),
    );
    return data;
  },

  async updateFeedbackStatus(feedbackId, status) {
    const { data } = await api.patch(
      apiPath(`/admin/feedback/${encodeURIComponent(feedbackId)}/status`),
      { status },
    );
    return data;
  },

  async replyToFeedback(feedbackId, message) {
    const { data } = await api.post(
      apiPath(`/admin/feedback/${encodeURIComponent(feedbackId)}/replies`),
      { message },
    );
    return data;
  },

  async getUsersStats() {
    const { data } = await api.get(apiPath('/admin/users/stats'));
    return data;
  },

  async listUsers({ q, status, role, vip, page = 1, limit = 25, sort } = {}) {
    const { data } = await api.get(apiPath('/admin/users'), {
      params: {
        ...(q?.trim() ? { q: q.trim() } : {}),
        ...(status ? { status } : {}),
        ...(role ? { role } : {}),
        ...(vip != null && vip !== '' ? { vip: String(vip) } : {}),
        ...(sort ? { sort } : {}),
        page,
        limit,
      },
    });
    return data;
  },

  async getUser(userId) {
    const { data } = await api.get(
      apiPath(`/admin/users/${encodeURIComponent(userId)}`),
    );
    return data;
  },

  async listUserModerationActions(userId, { page = 1, limit = 20 } = {}) {
    const { data } = await api.get(
      apiPath(`/admin/users/${encodeURIComponent(userId)}/actions`),
      { params: { page, limit } },
    );
    return data;
  },

  async warnUser(userId, body) {
    const { data } = await api.post(
      apiPath(`/admin/users/${encodeURIComponent(userId)}/warn`),
      body,
    );
    return data;
  },

  async suspendUser(userId, body) {
    const { data } = await api.post(
      apiPath(`/admin/users/${encodeURIComponent(userId)}/suspend`),
      body,
    );
    return data;
  },

  async banUser(userId, body) {
    const { data } = await api.post(
      apiPath(`/admin/users/${encodeURIComponent(userId)}/ban`),
      body,
    );
    return data;
  },

  async listMusicTracks(params) {
    const { data } = await api.get(apiPath('/admin/music/tracks'), { params });
    return data;
  },

  /** `expectedUpdatedAt`: the version the moderator looked at; the server answers 409 when the track changed since. */
  async moderateMusicTrack(trackId, action, reason, expectedUpdatedAt) {
    const { data } = await api.post(apiPath(`/admin/music/tracks/${encodeURIComponent(trackId)}/moderate`), {
      action,
      reason,
      expectedUpdatedAt,
    });
    return data;
  },

  /** A short-lived link to the file of a track in any status (moderators only). */
  async getMusicTrackAudio(trackId) {
    const { data } = await api.get(apiPath(`/admin/music/tracks/${encodeURIComponent(trackId)}/audio`));
    return data;
  },

  async listMusicReports({ status, page = 1, limit = 20 } = {}) {
    const { data } = await api.get(apiPath('/admin/music/reports'), { params: { status, page, limit } });
    return data;
  },

  async updateMusicReportStatus(reportId, status, note) {
    const { data } = await api.patch(
      apiPath(`/admin/music/reports/${encodeURIComponent(reportId)}/status`),
      { status, note: note || undefined },
    );
    return data;
  },

  /** Append-only admin audit log (ADMIN only). */
  async listAuditLog({ action, targetType, targetId, actorId, from, to, page = 1, limit = 30 } = {}) {
    const { data } = await api.get(apiPath('/admin/audit'), {
      params: { action, targetType, targetId, actorId, from, to, page, limit },
    });
    return data;
  },

  async getAuditIntegrity() {
    const { data } = await api.get(apiPath('/admin/audit/integrity'));
    return data;
  },

  /**
   * Moderation evidence (STAGE-02 C, ADMIN with 2FA). Every call is audit-logged on the server; links live 5 minutes
   * and must never be stored, shared or downloaded.
   */
  async getEvidence(evidenceId) {
    const { data } = await api.get(apiPath(`/admin/evidence/${encodeURIComponent(evidenceId)}`));
    return data;
  },

  async openEvidenceMedia(evidenceId, mediaId) {
    const { data } = await api.post(
      apiPath(
        `/admin/evidence/${encodeURIComponent(evidenceId)}/media/${encodeURIComponent(mediaId)}/open`,
      ),
    );
    return data;
  },

  async setEvidenceHold(evidenceId, { days, reason }) {
    const { data } = await api.put(
      apiPath(`/admin/evidence/${encodeURIComponent(evidenceId)}/hold`),
      { days: days ?? null, reason },
    );
    return data;
  },

  async unbanUser(userId, body) {
    const { data } = await api.post(
      apiPath(`/admin/users/${encodeURIComponent(userId)}/unban`),
      body,
    );
    return data;
  },

  // Pre-launch: early-access requests and personal beta invitations.
  async getEarlyAccessStats() {
    const { data } = await api.get(apiPath('/admin/early-access/stats'));
    return data;
  },

  async listEarlyAccess(params) {
    const { data } = await api.get(apiPath('/admin/early-access'), { params });
    return data;
  },

  async deleteEarlyAccess(id) {
    const { data } = await api.delete(apiPath(`/admin/early-access/${encodeURIComponent(id)}`));
    return data;
  },

  /** `{ results: [{ applicationId, outcome }] }` */
  async inviteApplicants(applicationIds, expiresInDays) {
    const { data } = await api.post(apiPath('/admin/early-access/invite'), {
      applicationIds,
      expiresInDays,
    });
    return data;
  },

  async listBetaInvitations(params) {
    const { data } = await api.get(apiPath('/admin/beta-invitations'), { params });
    return data;
  },

  async createBetaInvitation(body) {
    const { data } = await api.post(apiPath('/admin/beta-invitations'), body);
    return data;
  },

  async resendBetaInvitation(id, expiresInDays) {
    const { data } = await api.post(
      apiPath(`/admin/beta-invitations/${encodeURIComponent(id)}/resend`),
      { expiresInDays },
    );
    return data;
  },

  async revokeBetaInvitation(id) {
    const { data } = await api.post(
      apiPath(`/admin/beta-invitations/${encodeURIComponent(id)}/revoke`),
    );
    return data;
  },

  // VIP finance (docs/WALLET.md of the backend).
  async getFinance(params) {
    const { data } = await api.get(apiPath('/admin/finance'), { params });
    return data;
  },

  async listVipPurchases(params) {
    const { data } = await api.get(apiPath('/admin/finance/purchases'), { params });
    return data;
  },

  async listPayouts(params) {
    const { data } = await api.get(apiPath('/admin/finance/payouts'), { params });
    return data;
  },

  async listVipAccess(params) {
    const { data } = await api.get(apiPath('/admin/vip-access'), { params });
    return data;
  },

  async decideVipAccess(id, decision) {
    const { data } = await api.post(
      apiPath(`/admin/vip-access/${encodeURIComponent(id)}/actions`),
      decision,
    );
    return data;
  },

  async rejectPayout(id, reason) {
    const { data } = await api.post(
      apiPath(`/admin/finance/payouts/${encodeURIComponent(id)}/reject`),
      { reason },
    );
    return data;
  },

  async adjustWallet(body) {
    const { data } = await api.post(apiPath('/admin/finance/adjustments'), body);
    return data;
  },
};
