import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import { useLunaCreationsStore } from "../../../zustand/useLunaCreationsStore";
import { formatCount, reportLanguage, usedUpLimit } from "../../../utils/lunaAssistant";
import {
  CREATION_FORMATS, CREATION_GOALS, CREATION_STYLES, DRAFT_TYPES, IDEA_COUNTS, PLAN_DAYS, TOPIC_MAX, WISH_MAX,
  creationGroup, localDay, planItemCount,
} from "../../../utils/lunaCreations";
import { periodName } from "./assistantText";
import { Dialog, ErrorNote, Note, ScopeChips } from "./AssistantUi";
import { useCreditCost } from "../../../hooks/useLunaCredits";
import { CreditCost } from "./CreditsUi";
import { CreationQuota, SelectField, TextField } from "./CreationUi";

const K = "lunaAssistant.creations";

function Segments({ label, options, value, onChange, disabled, multiple }) {
  const on = (code) => (multiple ? value.includes(code) : value === code);
  return (
    <div className="lunaAs__field">
      <strong>{label}</strong>
      <div className="lunaAs__segments" role="group" aria-label={label}>
        {options.map(([code, text]) => (
          <button key={code} type="button" aria-pressed={on(code)} disabled={disabled} onClick={() => onChange(code)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** What a kind needs from the form. Empty when something required is missing. */
function requestOf(kind, form) {
  const goal = form.goal && {
    goal: form.goal, ...(form.goal === "CUSTOM" ? { customGoal: form.customGoal.trim() } : {}),
  };
  const style = form.style && {
    style: form.style, ...(form.style === "CUSTOM" ? { customStyle: form.customStyle.trim() } : {}),
  };
  const topic = form.topic.trim() ? { topic: form.topic.trim() } : null;
  if (form.goal === "CUSTOM" && !form.customGoal.trim()) return null;
  if (form.style === "CUSTOM" && !form.customStyle.trim()) return null;
  switch (kind) {
    case "STRATEGY":
      return goal && form.formats.length ? { kind, ...goal, formats: form.formats } : null;
    case "PLAN":
      return goal && form.formats.length && form.startDate
        ? {
            kind, ...goal, ...topic, formats: form.formats, days: form.days, perWeek: form.perWeek,
            startDate: form.startDate,
          }
        : null;
    case "IDEAS":
      return { kind, ...goal, ...style, ...topic, ...(form.format ? { format: form.format } : {}), count: form.count };
    default:
      return style && topic ? { kind, ...goal, ...style, ...topic, type: form.type } : null;
  }
}

/** The last step before anything is sent to the AI: wishes, used data, limits. */
export default function NewCreation({ kind, preset, onClose }) {
  const { t, i18n } = useTranslation();
  const consent = useLunaAssistantStore((s) => s.assistant?.consent);
  const limits = useLunaCreationsStore((s) => s.limits);
  const creating = useLunaCreationsStore((s) => s.creating);
  const createError = useLunaCreationsStore((s) => s.createError);
  const pending = useLunaCreationsStore((s) => Boolean(s.pending));
  const { create, clearCreateError, loadList } = useLunaCreationsStore.getState();
  const [form, setForm] = useState(() => ({
    goal: kind === "PLAN" || kind === "STRATEGY" ? "INTERESTING_CONTENT" : "",
    customGoal: "", topic: "", format: "", formats: ["POST", "PHOTO", "STORY"], days: 7, perWeek: 3,
    startDate: localDay(1), style: kind === "DRAFT" ? "FRIENDLY" : "", customStyle: "", count: 5, type: "POST_TEXT",
    ...preset,
  }));
  useEffect(() => {
    if (!limits) void loadList(kind);
    return clearCreateError;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, []);
  const entries = planItemCount(form.days, form.perWeek);
  const size = { PLAN: entries, IDEAS: form.count }[kind];
  const operation = kind === "DRAFT" && form.type === "VIDEO_SCRIPT" ? "VIDEO_SCRIPT" : kind;
  const price = useCreditCost(operation, size);
  if (!consent) return null;

  const change = (name) => (value) => setForm((old) => ({ ...old, [name]: value }));
  const toggleFormat = (code) =>
    setForm((old) => ({
      ...old, formats: CREATION_FORMATS.filter((f) => (f === code ? !old.formats.includes(f) : old.formats.includes(f))),
    }));
  const formats = CREATION_FORMATS.map((code) => [code, t(`${K}.formats.${code}`)]);
  const tooLarge = kind === "PLAN" && limits?.maxPlanItems !== undefined && entries > limits.maxPlanItems;
  const request = requestOf(kind, form);
  const blocked =
    limits?.available === false || pending || Boolean(usedUpLimit(limits?.[creationGroup(kind)])) || tooLarge || price?.blocked;

  return (
    <Dialog
      title={t(`${K}.new.${kind}`)}
      busy={creating}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="lunaAs__btn" onClick={onClose} disabled={creating}>
            {t("luna.cancel")}
          </button>
          <button
            type="button"
            className="lunaAs__btn lunaAs__btn--primary"
            disabled={creating || blocked || !request}
            onClick={async () => {
              if (await create({ ...request, language: reportLanguage(i18n.language) })) onClose();
            }}
          >
            {t(creating ? "luna.confirming" : `${K}.create`)}
          </button>
        </>
      }
    >
      {kind === "DRAFT" ? (
        <SelectField
          label={t(`${K}.form.type`)} name="types" options={DRAFT_TYPES} value={form.type} onChange={change("type")}
          disabled={creating}
        />
      ) : (
        <SelectField
          label={t(`${K}.form.goal`)} name="goals" options={CREATION_GOALS} value={form.goal} onChange={change("goal")}
          empty={kind === "IDEAS" ? t(`${K}.form.any`) : undefined} disabled={creating}
        />
      )}
      {form.goal === "CUSTOM" ? (
        <TextField
          label={t(`${K}.form.customGoal`)} value={form.customGoal} onChange={change("customGoal")} maxLength={WISH_MAX}
          disabled={creating}
        />
      ) : null}
      {kind === "PLAN" ? (
        <>
          <Segments
            label={t(`${K}.form.days`)} value={form.days} onChange={change("days")} disabled={creating}
            options={PLAN_DAYS.map((days) => [days, periodName(i18n.language, `${days}d`)])}
          />
          <Segments
            label={t(`${K}.form.perWeek`)} value={form.perWeek} onChange={change("perWeek")} disabled={creating}
            options={[1, 2, 3, 4, 5, 6, 7].map((n) => [n, formatCount(i18n.language, n)])}
          />
          <p className="lunaAs__muted" aria-live="polite">
            {t(tooLarge ? `${K}.form.tooLarge` : `${K}.form.entries`, {
              entries: formatCount(i18n.language, entries), max: formatCount(i18n.language, limits?.maxPlanItems ?? 0),
            })}
          </p>
          <TextField
            label={t(`${K}.form.startDate`)} type="date" value={form.startDate} onChange={change("startDate")}
            min={localDay()} max={localDay(59)} hint={t(`${K}.form.datesHint`)} disabled={creating}
          />
        </>
      ) : null}
      {kind === "PLAN" || kind === "STRATEGY" ? (
        <Segments
          label={t(`${K}.form.formats`)} multiple value={form.formats} onChange={toggleFormat} options={formats}
          disabled={creating}
        />
      ) : null}
      {kind === "IDEAS" ? (
        <>
          <SelectField
            label={t(`${K}.form.format`)} name="formats" options={CREATION_FORMATS} value={form.format}
            onChange={change("format")} empty={t(`${K}.form.any`)} disabled={creating}
          />
          <Segments
            label={t(`${K}.form.count`)} value={form.count} onChange={change("count")} disabled={creating}
            options={IDEA_COUNTS.map((n) => [n, formatCount(i18n.language, n)])}
          />
        </>
      ) : null}
      {kind === "STRATEGY" ? null : (
        <TextField
          label={t(kind === "DRAFT" ? `${K}.form.topic` : `${K}.form.topicOptional`)} multiline rows={3}
          value={form.topic} onChange={change("topic")} maxLength={TOPIC_MAX} placeholder={t(`${K}.form.topicHint`)}
          disabled={creating}
        />
      )}
      {kind === "DRAFT" || kind === "IDEAS" ? (
        <SelectField
          label={t(`${K}.form.style`)} name="styles" options={CREATION_STYLES} value={form.style}
          onChange={change("style")} empty={kind === "IDEAS" ? t(`${K}.form.any`) : undefined} disabled={creating}
        />
      ) : null}
      {form.style === "CUSTOM" ? (
        <TextField
          label={t(`${K}.form.customStyle`)} value={form.customStyle} onChange={change("customStyle")}
          maxLength={WISH_MAX} disabled={creating}
        />
      ) : null}
      <div className="lunaAs__field">
        <strong>{t("lunaAssistant.reports.usedData")}</strong>
        <ScopeChips scopes={consent.scopes} restrictedContent={consent.restrictedContent} />
      </div>
      <p>{t(`${K}.form.sent`)}</p>
      <CreationQuota kind={kind} />
      {limits?.available === false || tooLarge ? null : (
        <CreditCost operation={operation} size={size} onLeave={onClose} />
      )}
      {limits?.available === false ? <Note>{t(`${K}.unavailable`)}</Note> : null}
      {pending && !createError ? <Note>{t(`${K}.errors.LUNA_CREATION_IN_PROGRESS`)}</Note> : null}
      {price?.blocked ? null : <ErrorNote error={createError} area="creations" />}
    </Dialog>
  );
}
