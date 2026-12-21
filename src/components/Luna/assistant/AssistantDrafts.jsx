import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { LuArrowLeft, LuSave, LuSquarePen } from "react-icons/lu";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import { useLunaCreationsStore } from "../../../zustand/useLunaCreationsStore";
import { useLunaStore } from "../../../zustand/useLunaStore";
import { usePostComposerTransferStore } from "../../../zustand/usePostComposerTransferStore";
import { formatDate, known } from "../../../utils/lunaAssistant";
import { DRAFT_TEXT_MAX, draftAsText, isDraftTooLong, parseHashtags } from "../../../utils/lunaCreations";
import { countPostChars, formatPostCharCounter } from "../../../utils/postText";
import { Note } from "./AssistantUi";
import {
  BasedNote, CopyButton, CreationDetail, CreationList, CreationProgress, FailedCreation, NewButton, TextField,
} from "./CreationUi";
import NewCreation from "./NewCreation";

const K = "lunaAssistant.creations";

function DraftEditor({ draft }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const saving = useLunaCreationsStore((s) => s.saving);
  const unsaved = useLunaCreationsStore((s) => s.unsaved[draft.id]);
  const { edit, keepUnsaved } = useLunaCreationsStore.getState();
  const saved = { title: draft.content.title, text: draft.content.text, hashtags: draft.content.hashtags.join(" ") };
  const value = unsaved ?? saved;
  const dirty = Object.keys(saved).some((name) => value[name] !== saved[name]);
  // Typed on top of a version that is no longer the saved one.
  const conflict = dirty && unsaved && unsaved.revision !== draft.revision;
  const change = (name) => (next) =>
    keepUnsaved(draft.id, { ...value, revision: dirty && unsaved ? unsaved.revision : draft.revision, [name]: next });
  const tooLong = isDraftTooLong(value.text);
  const whole = draftAsText({ text: value.text, hashtags: parseHashtags(value.hashtags) });

  return (
    <>
      {draft.own || draft.editedAt ? <Note>{t(`${K}.draft.own`)}</Note> : <BasedNote content={draft.content} />}
      {conflict ? (
        <div role="alert">
          <Note tone="warn">
            <p>{t(`${K}.draft.conflict`)}</p>
            <button type="button" className="lunaAs__btn lunaAs__btn--small" onClick={() => keepUnsaved(draft.id, null)}>
              {t(`${K}.draft.useSaved`)}
            </button>
          </Note>
        </div>
      ) : null}
      <section className="lunaAs__card" lang={draft.language}>
        <TextField label={t(`${K}.item.title`)} value={value.title} onChange={change("title")} maxLength={200} disabled={saving} />
        <TextField
          label={t(`${K}.draft.text`)} multiline rows={12} value={value.text} onChange={change("text")} disabled={saving}
          aria-invalid={tooLong}
          hint={<bdi dir="ltr">{formatPostCharCounter(countPostChars(value.text), DRAFT_TEXT_MAX)}</bdi>}
        />
        <TextField label={t(`${K}.item.hashtags`)} value={value.hashtags} onChange={change("hashtags")} disabled={saving} />
        <p className="lunaAs__muted" role="status">
          {t(saving ? "luna.confirming" : dirty ? `${K}.draft.unsaved` : `${K}.draft.saved`)}
        </p>
        <div className="lunaAs__row">
          <button
            type="button" className="lunaAs__btn lunaAs__btn--primary"
            disabled={!dirty || saving || tooLong || !value.text.trim()}
            onClick={() =>
              void edit(draft.id, { title: value.title, text: value.text, hashtags: parseHashtags(value.hashtags) })
            }
          >
            <LuSave size={16} aria-hidden="true" />
            {t(`${K}.save`)}
          </button>
          <CopyButton text={whole} />
        </div>
      </section>
      <section className="lunaAs__card">
        <p>{t(`${K}.draft.toEditorHint`)}</p>
        <button
          type="button" className="lunaAs__btn" disabled={saving || !value.text.trim()}
          onClick={() => {
            usePostComposerTransferStore.getState().offerText(whole);
            useLunaStore.getState().close();
            navigate("/profile");
          }}
        >
          <LuSquarePen size={16} aria-hidden="true" />
          {t(`${K}.draft.toEditor`)}
        </button>
      </section>
    </>
  );
}

/** `ownOnly`: without a consent only drafts that have become the user's own text can be seen. */
export default function AssistantDrafts({ ownOnly }) {
  const { t, i18n } = useTranslation();
  const openId = useLunaCreationsStore((s) => s.openId);
  const setView = useLunaAssistantStore((s) => s.setView);
  const [creating, setCreating] = useState(false);
  // Also after coming back from an opened one: it may have been changed.
  useEffect(() => {
    if (!openId) void useLunaCreationsStore.getState().loadList("DRAFT");
  }, [openId]);
  if (openId) {
    return (
      <CreationDetail key={openId} kind="DRAFT" title={(creation) => creation?.content?.title}>
        {(draft) => <DraftEditor draft={draft} />}
      </CreationDetail>
    );
  }
  return (
    <div className="lunaAs__stack">
      <div className="lunaAs__viewHead">
        {ownOnly ? (
          <button type="button" className="lunaAs__back" aria-label={t("lunaAssistant.back")} onClick={() => setView("home")}>
            <LuArrowLeft size={20} aria-hidden="true" />
          </button>
        ) : null}
        <h2 tabIndex={-1}>{t(`${K}.titles.DRAFT`)}</h2>
      </div>
      {ownOnly ? (
        <Note>{t(`${K}.draft.own`)}</Note>
      ) : (
        <>
          <CreationProgress kind="DRAFT" />
          <FailedCreation kind="DRAFT" />
          <section className="lunaAs__card lunaAs__card--accent">
            <p>{t(`${K}.lead.DRAFT`)}</p>
            <NewButton label={t(`${K}.new.DRAFT`)} onClick={() => setCreating(true)} />
          </section>
        </>
      )}
      <CreationList
        kind="DRAFT"
        describe={({ request, summary, createdAt, editedAt }) => ({
          title: summary?.title || summary?.excerpt,
          details: [known(t, `${K}.types.${request?.type}`), formatDate(i18n.language, editedAt ?? createdAt)]
            .filter(Boolean).join(" · "),
          badge: editedAt ? t(`${K}.draft.edited`) : null,
        })}
      />
      {creating ? <NewCreation kind="DRAFT" onClose={() => setCreating(false)} /> : null}
    </div>
  );
}
