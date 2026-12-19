import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPenLine } from "react-icons/lu";
import { useLunaCreationsStore } from "../../../zustand/useLunaCreationsStore";
import { formatCount, formatDate, known } from "../../../utils/lunaAssistant";
import { draftAsText, draftFromIdea } from "../../../utils/lunaCreations";
import {
  BasedNote, CopyButton, CreationDetail, CreationList, CreationProgress, FailedCreation, Hashtags, NewButton,
} from "./CreationUi";
import FormatBadge from "./FormatBadge";
import NewCreation from "./NewCreation";

const K = "lunaAssistant.creations";

function IdeasDetail() {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(null);
  return (
    <CreationDetail kind="IDEAS" title={({ request } = {}) => request?.topic}>
      {({ content, language }) => (
        <>
          <BasedNote content={content} />
          <div className="lunaAs__grid">
            {content.ideas.map((idea, i) => (
              <article key={i} className="lunaAs__card" lang={language}>
                <FormatBadge format={idea.format} />
                <h3 dir="auto">{idea.title}</h3>
                <p className="lunaAs__muted" dir="auto">
                  {idea.topic}
                </p>
                <p dir="auto">{idea.idea}</p>
                <p dir="auto">
                  <strong>{t(`${K}.item.callToAction`)}:</strong> {idea.callToAction}
                </p>
                <Hashtags tags={idea.hashtags} />
                <div className="lunaAs__row">
                  <button
                    type="button" className="lunaAs__btn lunaAs__btn--small"
                    onClick={() => setDraft(draftFromIdea(idea))}
                  >
                    <LuPenLine size={14} aria-hidden="true" />
                    {t(`${K}.toDraft`)}
                  </button>
                  <CopyButton
                    text={draftAsText({
                      text: [idea.title, idea.idea, idea.callToAction].join("\n\n"), hashtags: idea.hashtags,
                    })}
                  />
                </div>
              </article>
            ))}
          </div>
          {draft ? <NewCreation kind="DRAFT" preset={draft} onClose={() => setDraft(null)} /> : null}
        </>
      )}
    </CreationDetail>
  );
}

export default function AssistantIdeas() {
  const { t, i18n } = useTranslation();
  const openId = useLunaCreationsStore((s) => s.openId);
  const [creating, setCreating] = useState(false);
  // Also after coming back from an opened one: it may have been changed.
  useEffect(() => {
    if (!openId) void useLunaCreationsStore.getState().loadList("IDEAS");
  }, [openId]);
  if (openId) return <IdeasDetail key={openId} />;
  return (
    <div className="lunaAs__stack">
      <h2 tabIndex={-1}>{t(`${K}.titles.IDEAS`)}</h2>
      <CreationProgress kind="IDEAS" />
      <FailedCreation kind="IDEAS" />
      <section className="lunaAs__card lunaAs__card--accent">
        <p>{t(`${K}.lead.IDEAS`)}</p>
        <NewButton label={t(`${K}.new.IDEAS`)} onClick={() => setCreating(true)} />
      </section>
      <CreationList
        kind="IDEAS"
        describe={({ request, summary, createdAt }) => ({
          title: request.topic || summary?.title,
          details: [
            formatDate(i18n.language, createdAt), known(t, `${K}.formats.${request.format}`),
          ].filter(Boolean).join(" · "),
          badge: formatCount(i18n.language, summary?.items ?? 0),
        })}
      />
      {creating ? <NewCreation kind="IDEAS" onClose={() => setCreating(false)} /> : null}
    </div>
  );
}
