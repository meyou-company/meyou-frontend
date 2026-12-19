import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuCalendarDays, LuCheck, LuList, LuPencil, LuPenLine, LuTrash2 } from "react-icons/lu";
import { useLunaCreationsStore } from "../../../zustand/useLunaCreationsStore";
import { formatCount, formatDate, formatDay, known } from "../../../utils/lunaAssistant";
import {
  CREATION_FORMATS, ITEM_PURPOSES, draftAsText, draftFromIdea, localDay, parseHashtags, planWeeks, sortItems,
} from "../../../utils/lunaCreations";
import { Dialog, ErrorNote, Note } from "./AssistantUi";
import {
  BasedNote, CopyButton, CreationDetail, CreationList, CreationProgress, DeleteDialog, FailedCreation, Hashtags,
  NewButton, SelectField, TextField,
} from "./CreationUi";
import FormatBadge from "./FormatBadge";
import NewCreation from "./NewCreation";

const K = "lunaAssistant.creations";
const longDay = (language, day) =>
  formatDate(language, `${day}T00:00:00Z`, { timeZone: "UTC", weekday: "long", month: "long" });

function ItemDialog({ planId, item, onClose }) {
  const { t } = useTranslation();
  const saving = useLunaCreationsStore((s) => s.saving);
  const error = useLunaCreationsStore((s) => s.saveError);
  const { editItem, clearSaveError } = useLunaCreationsStore.getState();
  const [form, setForm] = useState({ ...item, hashtags: item.hashtags.join(" ") });
  const change = (name) => (value) => setForm((old) => ({ ...old, [name]: value }));
  const text = (name, more) => (
    <TextField label={t(`${K}.item.${name}`)} value={form[name]} onChange={change(name)} disabled={saving} {...more} />
  );
  const close = () => {
    clearSaveError();
    onClose();
  };
  const changed = () => {
    const next = { ...form, hashtags: parseHashtags(form.hashtags) };
    return Object.fromEntries(
      ["date", "format", "topic", "idea", "title", "description", "purpose", "designTip", "callToAction", "hashtags"]
        .filter((name) => String(next[name]) !== String(item[name]))
        .map((name) => [name, next[name]]),
    );
  };
  return (
    <Dialog
      title={t(`${K}.item.edit`)}
      busy={saving}
      onClose={close}
      actions={
        <>
          <button type="button" className="lunaAs__btn" onClick={close} disabled={saving}>
            {t("luna.cancel")}
          </button>
          <button
            type="button" className="lunaAs__btn lunaAs__btn--primary"
            disabled={saving || !form.topic.trim() || !form.date}
            onClick={async () => {
              const change = changed();
              if (!Object.keys(change).length || (await editItem(planId, item.id, change))) close();
            }}
          >
            {t(saving ? "luna.confirming" : `${K}.save`)}
          </button>
        </>
      }
    >
      {text("date", {
        type: "date", min: localDay(-365), max: localDay(365), hint: t(`${K}.form.datesHint`), dir: undefined,
      })}
      <SelectField
        label={t(`${K}.form.format`)} name="formats" options={CREATION_FORMATS} value={form.format}
        onChange={change("format")} disabled={saving}
      />
      {text("topic", { maxLength: 200 })}
      {text("title", { maxLength: 200 })}
      {text("idea", { maxLength: 1000, multiline: true, rows: 3 })}
      {text("description", { maxLength: 2000, multiline: true, rows: 4 })}
      <SelectField
        label={t(`${K}.item.purpose`)} name="purposes" options={ITEM_PURPOSES} value={form.purpose}
        onChange={change("purpose")} disabled={saving}
      />
      {text("designTip", { maxLength: 1000, multiline: true, rows: 2 })}
      {text("callToAction", { maxLength: 500, multiline: true, rows: 2 })}
      {text("hashtags")}
      <ErrorNote error={error} area="creations" />
    </Dialog>
  );
}

function PlanItem({ plan, item, open, onToggle, onDraft }) {
  const { t, i18n } = useTranslation();
  const saving = useLunaCreationsStore((s) => s.saving);
  const { editItem, deleteItem } = useLunaCreationsStore.getState();
  const [dialog, setDialog] = useState(null);
  const bodyId = `luna-plan-${item.id}`;
  return (
    <article className={`lunaAs__item${item.done ? " is-done" : ""}`}>
      <button
        type="button" className="lunaAs__check" role="checkbox" aria-checked={item.done} disabled={saving}
        aria-label={t(`${K}.item.done`, { title: item.title || item.topic })}
        onClick={() => void editItem(plan.id, item.id, { done: !item.done })}
      >
        {item.done ? <LuCheck size={16} aria-hidden="true" /> : null}
      </button>
      <button type="button" className="lunaAs__itemHead" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <small>
          {formatDay(i18n.language, item.date)} <FormatBadge format={item.format} />
        </small>
        <strong dir="auto" lang={plan.language}>
          {item.title || item.topic}
        </strong>
      </button>
      {open ? (
        <div id={bodyId} className="lunaAs__itemBody">
          <dl lang={plan.language}>
            {["topic", "idea", "description", "designTip", "callToAction"].map((name) =>
              item[name] ? (
                <div key={name}>
                  <dt lang={i18n.language}>{t(`${K}.item.${name}`)}</dt>
                  <dd dir="auto">{item[name]}</dd>
                </div>
              ) : null,
            )}
            <div>
              <dt lang={i18n.language}>{t(`${K}.item.purpose`)}</dt>
              <dd lang={i18n.language}>{known(t, `${K}.purposes.${item.purpose}`)}</dd>
            </div>
          </dl>
          <Hashtags tags={item.hashtags} />
          <div className="lunaAs__row">
            <button type="button" className="lunaAs__btn lunaAs__btn--small" onClick={() => setDialog("edit")}>
              <LuPencil size={14} aria-hidden="true" />
              {t(`${K}.edit`)}
            </button>
            <button
              type="button" className="lunaAs__btn lunaAs__btn--small" onClick={() => onDraft(draftFromIdea(item))}
            >
              <LuPenLine size={14} aria-hidden="true" />
              {t(`${K}.toDraft`)}
            </button>
            <CopyButton
              text={draftAsText({
                text: [item.title, item.description, item.callToAction].filter(Boolean).join("\n\n"),
                hashtags: item.hashtags,
              })}
            />
            <button
              type="button" className="lunaAs__btn lunaAs__btn--small lunaAs__btn--dangerText"
              onClick={() => setDialog("delete")}
            >
              <LuTrash2 size={14} aria-hidden="true" />
              {t("lunaAssistant.reports.deleteConfirm")}
            </button>
          </div>
        </div>
      ) : null}
      {dialog === "edit" ? <ItemDialog planId={plan.id} item={item} onClose={() => setDialog(null)} /> : null}
      {dialog === "delete" ? (
        <DeleteDialog
          title={t(`${K}.item.delete`)} body={t(`${K}.deleteBody`)} onConfirm={() => deleteItem(plan.id, item.id)}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </article>
  );
}

function Calendar({ items, day, onDay }) {
  const { t, i18n } = useTranslation();
  const weeks = useMemo(() => planWeeks(items), [items]);
  const today = localDay();
  const number = new Intl.DateTimeFormat(i18n.language, { day: "numeric", timeZone: "UTC" });
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: "short", timeZone: "UTC" });
  return (
    <div className="lunaAs__calendar" role="group" aria-label={t(`${K}.plan.calendar`)}>
      {weeks[0]?.map(({ day: name }) => (
        <span key={name} className="lunaAs__weekday" aria-hidden="true">
          {weekday.format(new Date(`${name}T00:00:00Z`))}
        </span>
      ))}
      {weeks.flat().map((cell) => (
        <button
          key={cell.day} type="button" aria-pressed={cell.day === day} disabled={!cell.items.length}
          className={cell.day === today ? "is-today" : undefined}
          aria-label={`${longDay(i18n.language, cell.day)}: ${t(`${K}.plan.entries`, {
            entries: formatCount(i18n.language, cell.items.length),
          })}`}
          onClick={() => onDay(cell.day)}
        >
          {number.format(new Date(`${cell.day}T00:00:00Z`))}
          <i aria-hidden="true">
            {cell.items.slice(0, 2).map((item) => (
              <FormatBadge key={item.id} format={item.format} iconOnly />
            ))}
            {cell.items.length > 2 ? "+" : null}
          </i>
        </button>
      ))}
    </div>
  );
}

function PlanBody({ plan }) {
  const { t, i18n } = useTranslation();
  const items = useMemo(() => sortItems(plan.content.items), [plan.content.items]);
  const [mode, setMode] = useState("calendar");
  const [chosen, setChosen] = useState(null);
  const [openItem, setOpenItem] = useState(null);
  const [draft, setDraft] = useState(null);
  const days = [...new Set(items.map((item) => item.date))];
  const today = localDay();
  // The chosen day may be empty after an entry was moved or deleted.
  const day = days.includes(chosen) ? chosen : (days.find((d) => d >= today) ?? days[0]);
  const shown = mode === "calendar" ? items.filter((item) => item.date === day) : items;
  const done = items.filter((item) => item.done).length;

  return (
    <>
      <BasedNote content={plan.content} />
      <Note>{t(`${K}.plan.notPublished`)}</Note>
      {items.length ? (
        <>
          <div>
            <p>
              {t(`${K}.plan.progress`, {
                done: formatCount(i18n.language, done), total: formatCount(i18n.language, items.length),
              })}
            </p>
            <div className="lunaAs__meter" aria-hidden="true">
              <i style={{ width: `${(done / items.length) * 100}%` }} />
            </div>
          </div>
          <div className="lunaAs__segments" role="group" aria-label={t(`${K}.plan.view`)}>
            <button type="button" aria-pressed={mode === "calendar"} onClick={() => setMode("calendar")}>
              <LuCalendarDays size={14} aria-hidden="true" /> {t(`${K}.plan.calendar`)}
            </button>
            <button type="button" aria-pressed={mode === "list"} onClick={() => setMode("list")}>
              <LuList size={14} aria-hidden="true" /> {t(`${K}.plan.list`)}
            </button>
          </div>
          {mode === "calendar" ? (
            <>
              <Calendar items={items} day={day} onDay={setChosen} />
              <h3 aria-live="polite">{longDay(i18n.language, day)}</h3>
            </>
          ) : null}
          <div className="lunaAs__items">
            {shown.map((item) => (
              <PlanItem
                key={item.id} plan={plan} item={item} onDraft={setDraft}
                open={openItem === item.id || (mode === "calendar" && shown.length === 1 && openItem !== `-${item.id}`)}
                onToggle={() => {
                  const isOpen =
                    openItem === item.id || (mode === "calendar" && shown.length === 1 && openItem !== `-${item.id}`);
                  setOpenItem(isOpen ? `-${item.id}` : item.id);
                }}
              />
            ))}
          </div>
        </>
      ) : (
        <p className="lunaAs__empty">{t(`${K}.plan.empty`)}</p>
      )}
      <p className="lunaAs__muted">{t(`${K}.plan.autoSaved`)}</p>
      {draft ? <NewCreation kind="DRAFT" preset={draft} onClose={() => setDraft(null)} /> : null}
    </>
  );
}

export default function AssistantPlans() {
  const { t, i18n } = useTranslation();
  const openId = useLunaCreationsStore((s) => s.openId);
  const [creating, setCreating] = useState(false);
  // Also after coming back from an opened one: it may have been changed.
  useEffect(() => {
    if (!openId) void useLunaCreationsStore.getState().loadList("PLAN");
  }, [openId]);
  if (openId) {
    return (
      <CreationDetail key={openId} kind="PLAN" title={(creation) => creation?.content?.title}>
        {(plan) => <PlanBody plan={plan} />}
      </CreationDetail>
    );
  }
  return (
    <div className="lunaAs__stack">
      <h2 tabIndex={-1}>{t(`${K}.titles.PLAN`)}</h2>
      <CreationProgress kind="PLAN" />
      <FailedCreation kind="PLAN" />
      <section className="lunaAs__card lunaAs__card--accent">
        <p>{t(`${K}.lead.PLAN`)}</p>
        <NewButton label={t(`${K}.new.PLAN`)} onClick={() => setCreating(true)} />
      </section>
      <CreationList
        kind="PLAN"
        describe={({ summary }) => ({
          title: summary?.title,
          details: summary?.from
            ? `${formatDay(i18n.language, summary.from)} – ${formatDay(i18n.language, summary.to)}`
            : t(`${K}.plan.empty`),
          badge: `${formatCount(i18n.language, summary?.done ?? 0)} / ${formatCount(i18n.language, summary?.items ?? 0)}`,
        })}
      />
      {creating ? <NewCreation kind="PLAN" onClose={() => setCreating(false)} /> : null}
    </div>
  );
}
