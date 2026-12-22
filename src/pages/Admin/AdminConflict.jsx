/**
 * Conflict of interest (ADMIN-MODERATION-STAGE-02 F): the server marks a report or a track with
 * `conflictOfInterest` when the asking admin filed it, is its subject or owns the track. The panel then shows
 * «another administrator needed» instead of the decision buttons; the server refuses the change anyway
 * (409 MODERATION_CONFLICT_OF_INTEREST).
 */
export function ConflictBadge({ t }) {
  return (
    <span className="adminStatus adminStatus--CONFLICT" data-testid="admin-conflict-badge">
      {t('admin.conflict.label')}
    </span>
  );
}

export function ConflictNotice({ t, text }) {
  return (
    <p className="adminConflictNotice" role="note" data-testid="admin-conflict-notice">
      {text ?? t('admin.conflict.notice')}
    </p>
  );
}
