import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuArrowLeft, LuCheck, LuChevronRight, LuCopy, LuSparkles, LuTrash2, LuX } from "react-icons/lu";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import { useLunaCreationsStore } from "../../../zustand/useLunaCreationsStore";
import { copyText } from "../../../utils/copyText";
import { errorCode, formatCount, formatDateTime, known, usedUpLimit } from "../../../utils/lunaAssistant";
import { creationGroup } from "../../../utils/lunaCreations";
import { Dialog, ErrorNote, Note, Skeleton } from "./AssistantUi";
import { useCredits } from "../../../hooks/useLunaCredits";
import { ReportProgress } from "./AssistantReports";
import { notCharged } from "./assistantText";

const refreshCreation = (id) => useLunaCreationsStore.getState().refresh(id);
const K = "lunaAssistant.creations";

/** Waiting for what the AI writes; `kind` limits it to the screen it belongs to. */
export function CreationProgress({ kind }) {
  const { t } = useTranslation();
  const pending = useLunaCreationsStore((s) => s.pending);
  const openId = useLunaCreationsStore((s) => s.openId);
  if (!pending || (openId && openId !== pending.id) || pending.kind !== kind) return null;
  return (
    <ReportProgress id={pending.id} refresh={refreshCreation} title={t(`${K}.preparing`)} hint={t(`${K}.preparingHint`)} />
  );
}

const failureText = (t, failure, credits) =>
  `${known(t, `${K}.failures.${failure}`) || t(`${K}.failures.AI_UNAVAILABLE`)} ${notCharged(t, credits)}`;

export function FailedCreation({ kind }) {
  const { t } = useTranslation();
  const failed = useLunaCreationsStore((s) => s.failed);
  const dismiss = useLunaCreationsStore((s) => s.dismissFailed);
  const credits = useCredits();
  if (failed?.kind !== kind) return null;
  return (
    <div className="lunaAs__failed" role="alert">
      <Note tone="warn">{failureText(t, failed.failure, credits)}</Note>
      <button type="button" className="lunaAs__iconBtn" aria-label={t("luna.close")} onClick={dismiss}>
        <LuX size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Only what the server has said about the limits. */
export function CreationQuota({ kind }) {
  const { t, i18n } = useTranslation();
  const limits = useLunaCreationsStore((s) => s.limits);
  const group = creationGroup(kind);
  const quota = limits?.available ? limits[group] : null;
  if (!quota) return null;
  const usedUp = usedUpLimit(quota);
  return (
    <div className="lunaAs__quota">
      <p>{t(`${K}.quota.${group}`)}</p>
      <ul>
        {["day", "month"].map((name) =>
          quota[name] ? (
            <li key={name}>
              {t(`lunaAssistant.reports.quota.${name}`, {
                used: formatCount(i18n.language, quota[name].used),
                limit: formatCount(i18n.language, quota[name].limit),
              })}
            </li>
          ) : null,
        )}
      </ul>
      {usedUp ? (
        <p>
          {t(`${K}.errors.${group}_${usedUp.name}`)}{" "}
          {usedUp.resetAt
            ? t("lunaAssistant.errors.again", { date: formatDateTime(i18n.language, usedUp.resetAt) })
            : null}
        </p>
      ) : null}
    </div>
  );
}

/** The button that opens the form. Says why it cannot be used. */
export function NewButton({ label, onClick, small }) {
  const { t } = useTranslation();
  const available = useLunaAssistantStore((s) => Boolean(s.assistant?.creationsAvailable));
  const pending = useLunaCreationsStore((s) => Boolean(s.pending));
  return (
    <>
      <button
        type="button"
        className={`lunaAs__btn lunaAs__btn--primary${small ? " lunaAs__btn--small" : ""}`}
        disabled={!available || pending}
        onClick={onClick}
      >
        <LuSparkles size={16} aria-hidden="true" />
        {label}
      </button>
      {available || small ? null : <p className="lunaAs__muted">{t(`${K}.unavailable`)}</p>}
    </>
  );
}

/** Says openly when the AI had little or nothing personal to work with. */
export function BasedNote({ content }) {
  const { t } = useTranslation();
  return (
    <>
      {content.personal === "ENOUGH" ? null : <Note tone="warn">{t(`${K}.personal.${content.personal}`)}</Note>}
      <p className="lunaAs__muted">{t(`${K}.byAi`)}</p>
    </>
  );
}

export function CopyButton({ text }) {
  const { t } = useTranslation();
  const [result, setResult] = useState(null);
  return (
    <button
      type="button"
      className="lunaAs__btn lunaAs__btn--small"
      onClick={async () => {
        setResult((await copyText(text)) ? "copied" : "copyFailed");
        window.setTimeout(() => setResult(null), 2500);
      }}
    >
      {result === "copied" ? <LuCheck size={14} aria-hidden="true" /> : <LuCopy size={14} aria-hidden="true" />}
      <span aria-live="polite">{t(`${K}.${result ?? "copy"}`)}</span>
    </button>
  );
}

export function Hashtags({ tags }) {
  return tags?.length ? (
    <p className="lunaAs__hashtags" dir="auto">
      {tags.join(" ")}
    </p>
  ) : null;
}

export function TextField({ label, value, onChange, multiline, hint, ...input }) {
  const id = useId();
  const Tag = multiline ? "textarea" : "input";
  return (
    <div className="lunaAs__field">
      <label htmlFor={id}>{label}</label>
      <Tag
        id={id}
        dir="auto"
        className="lunaAs__input"
        value={value}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.value)}
        {...input}
      />
      {hint ? (
        <p id={`${id}-hint`} className="lunaAs__muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function SelectField({ label, value, onChange, options, name, empty, disabled }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="lunaAs__field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className="lunaAs__input"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {empty ? <option value="">{empty}</option> : null}
        {options.map((code) => (
          <option key={code} value={code}>
            {t(`${K}.${name}.${code}`)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function DeleteDialog({ title, body, onConfirm, onClose }) {
  const { t } = useTranslation();
  const saving = useLunaCreationsStore((s) => s.saving);
  return (
    <Dialog
      alert
      busy={saving}
      title={title}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="lunaAs__btn" onClick={onClose} disabled={saving}>
            {t("luna.cancel")}
          </button>
          <button
            type="button"
            className="lunaAs__btn lunaAs__btn--danger"
            disabled={saving}
            onClick={async () => {
              await onConfirm();
              onClose();
            }}
          >
            {t(saving ? "luna.confirming" : "lunaAssistant.reports.deleteConfirm")}
          </button>
        </>
      }
    >
      <p>{body}</p>
    </Dialog>
  );
}

/** Saved ones of one kind, newest first. `describe` gives the two lines of an entry. */
export function CreationList({ kind, describe }) {
  const { t } = useTranslation();
  const list = useLunaCreationsStore((s) => s.lists[kind]);
  const loading = useLunaCreationsStore((s) => Boolean(s.listLoading[kind]));
  const error = useLunaCreationsStore((s) => s.listError[kind]);
  const saveError = useLunaCreationsStore((s) => s.saveError);
  const { open, loadList, removeAll } = useLunaCreationsStore.getState();
  const [deleting, setDeleting] = useState(false);
  const items = list?.items.filter((item) => item.status === "READY");

  return (
    <>
      <ErrorNote error={saveError} area="creations" />
      <ErrorNote error={error} area="creations" onRetry={() => void loadList(kind)} />
      {!items && !error ? <Skeleton cards={2} /> : null}
      {items && !items.length ? <p className="lunaAs__empty">{t(`${K}.empty.${kind}`)}</p> : null}
      {items?.length ? (
        <ul className="lunaAs__history" aria-label={t(`${K}.saved.${kind}`)}>
          {items.map((item) => {
            const { title, details, badge } = describe(item);
            return (
              <li key={item.id}>
                <button type="button" onClick={() => open(item.id)}>
                  <span>
                    <strong dir="auto" className="lunaAs__clamp">
                      {title}
                    </strong>
                    <small>{details}</small>
                  </span>
                  {badge ? <em>{badge}</em> : null}
                  <LuChevronRight size={18} aria-hidden="true" className="lunaAs__flip" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {list?.nextCursor ? (
        <button type="button" className="lunaAs__btn" disabled={loading} onClick={() => void loadList(kind, { more: true })}>
          {t("lunaAssistant.reports.more")}
        </button>
      ) : null}
      {items?.length ? (
        <button type="button" className="lunaAs__btn lunaAs__btn--dangerText" onClick={() => setDeleting(true)}>
          <LuTrash2 size={16} aria-hidden="true" />
          {t(`${K}.deleteAll.${kind}`)}
        </button>
      ) : null}
      {deleting ? (
        <DeleteDialog
          title={t(`${K}.deleteAll.${kind}`)}
          body={t(`${K}.deleteBody`)}
          onConfirm={() => removeAll(kind)}
          onClose={() => setDeleting(false)}
        />
      ) : null}
    </>
  );
}

/** Frame of an opened one: back, title, delete, loading and errors. `children` gets the finished one. */
export function CreationDetail({ kind, title, children }) {
  const { t, i18n } = useTranslation();
  const openId = useLunaCreationsStore((s) => s.openId);
  const creation = useLunaCreationsStore((s) => s.current);
  const error = useLunaCreationsStore((s) => s.currentError);
  // A draft keeps the text of the user after a change elsewhere and explains it itself.
  const saveError = useLunaCreationsStore((s) =>
    s.current?.kind === "DRAFT" && s.unsaved[s.current.id] && errorCode(s.saveError) === "LUNA_CREATION_CHANGED"
      ? null
      : s.saveError,
  );
  const credits = useCredits();
  const { close, refresh, remove } = useLunaCreationsStore.getState();
  const [deleting, setDeleting] = useState(false);
  return (
    <div className="lunaAs__stack">
      <div className="lunaAs__viewHead">
        <button type="button" className="lunaAs__back" aria-label={t("lunaAssistant.back")} onClick={close}>
          <LuArrowLeft size={20} aria-hidden="true" />
        </button>
        <h2 tabIndex={-1} dir="auto">
          {title(creation) || t(`${K}.titles.${kind}`)}
        </h2>
        {creation ? (
          <button
            type="button"
            className="lunaAs__iconBtn"
            aria-label={t(`${K}.deleteOne.${kind}`)}
            onClick={() => setDeleting(true)}
          >
            <LuTrash2 size={18} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {creation ? (
        <p className="lunaAs__muted">
          {t("lunaAssistant.report.created", { date: formatDateTime(i18n.language, creation.createdAt) })}
        </p>
      ) : null}
      <ErrorNote error={saveError} area="creations" />
      <ErrorNote error={error} area="creations" onRetry={() => void refresh(openId)} />
      {!creation && !error ? <Skeleton cards={3} /> : null}
      {creation?.status === "PENDING" ? <CreationProgress kind={kind} /> : null}
      {creation?.status === "FAILED" ? <Note tone="warn">{failureText(t, creation.failure, credits)}</Note> : null}
      {creation?.status === "READY" && creation.content ? children(creation) : null}
      {deleting ? (
        <DeleteDialog
          title={t(`${K}.deleteOne.${kind}`)}
          body={t(`${K}.deleteBody`)}
          onConfirm={() => remove(openId)}
          onClose={() => setDeleting(false)}
        />
      ) : null}
    </div>
  );
}
