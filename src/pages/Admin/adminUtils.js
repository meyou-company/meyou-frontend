export function formatUserLabel(user) {
  if (!user) return '—';
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  if (user.username) return `@${user.username}`;
  return name || user.id;
}

export function formatUserSubline(user) {
  if (!user) return '';
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  if (user.username && name) return name;
  return user.id;
}

export function formatDate(value) {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  } catch {
    return value;
  }
}

export function profilePath(user) {
  const handle = user?.username || user?.id;
  return handle ? `/profile/${handle}` : '/profile';
}

/** Who did it, as the audit log shows it (`row.actor` is null once the account is gone). */
export function auditActorName(row) {
  if (!row.actor) return '—';
  const full = [row.actor.firstName, row.actor.lastName].filter(Boolean).join(' ');
  return row.actor.username ? `@${row.actor.username}` : full || '—';
}

/** Short readable summary of `changes`: `from → to`, the suspension end, the refused attempt. */
export function auditChangesText(t, row) {
  const c = row.changes || {};
  const parts = [];
  if (c.from || c.to) parts.push(`${c.from ?? '—'} → ${c.to ?? '—'}`);
  if (c.until) parts.push(t('admin.audit.until', { date: new Date(c.until).toLocaleString() }));
  if (c.denied) {
    parts.push(
      t('admin.audit.deniedReason', {
        reason: t(`admin.audit.denied.${c.denied}`, { defaultValue: c.denied }),
      }),
    );
  }
  if (c.attempted) {
    parts.push(t(`admin.audit.actions.${c.attempted}`, { defaultValue: c.attempted }));
  }
  return parts.join(' · ');
}
