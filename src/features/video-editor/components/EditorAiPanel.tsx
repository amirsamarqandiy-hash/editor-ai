import { useEffect, useRef, useState, type Dispatch } from "react";
import { Badge, Button, Icon, IconButton, Notice, Spinner } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { TranslationKey } from "../../../i18n/uz";
import { AgentMemory } from "../../ai/AgentMemory";
import { useAiDirector } from "../ai/useAiDirector";
import type { EffectInstance } from "../effects/types";
import type { TextItem } from "../effects/text/textTrack.ts";
import type { TimelineAction } from "../timeline/timelineReducer";
import type { MediaItem, TimelineTracks } from "../types";

import "../video-editor.css";

const SUGGESTIONS: TranslationKey[] = ["ai.suggestion.music", "ai.suggestion.ad", "ai.suggestion.cinematic", "ai.suggestion.subtitles", "ai.suggestion.fx"];

type Props = {
  media: MediaItem[];
  tracks: TimelineTracks;
  effects: EffectInstance[];
  texts: readonly TextItem[];
  dispatch: Dispatch<TimelineAction>;
  onSubtitles: (on: boolean) => void;
  onKaraoke: (on: boolean) => void;
  onBeforeEdit: () => void;
};

/**
 * Video Editor'ning AI yordamchisi (8-bosqich): musiqaga mos montaj va subtitrni boshqarish.
 * Hammasi shu kompyuterda hisoblanadi; pullik AI ulanmagan va buni ochiq aytadi.
 */
export function EditorAiPanel({ media, tracks, effects, texts, dispatch, onSubtitles, onKaraoke, onBeforeEdit }: Props) {
  const { t } = useI18n();
  const [prompt, setPrompt] = useState("");
  const director = useAiDirector({ media, tracks, effects, texts, dispatch, onSubtitles, onKaraoke, onBeforeEdit });
  const planRef = useRef<HTMLDivElement>(null);
  // Reja paydo bo'lganda ko'rinadigan joyga suriladi (telefonda u ko'rish oynasi ostida qolib ketmasin)
  useEffect(() => {
    if (director.pending) planRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [director.pending]);

  function send() {
    const text = prompt.trim();
    if (!text || director.busy) return;
    setPrompt("");
    void director.run(text);
  }

  return (
    <section className="ve-panel ve-ai" aria-label={t("ai.title")}>
      <div className="ve-panel__head">
        <div>
          <h2 className="ve-panel__title">
            <Icon name="sparkles" size={18} /> {t("ai.title")}
          </h2>
          <p className="ve-panel__sub">{t("ai.subtitle")}</p>
        </div>
        <Badge tone="success" dot>
          {director.agent.configured ? "OpenAI" : t("ai.local")}
        </Badge>
      </div>

      <Notice tone="info">{director.agent.configured ? t("ai.privacy") : t("ai.localNotice")}</Notice>
      {director.agent.configured && <p className="ai-role">{t("editor.ai.role")}</p>}

      <div className="ve-ai__messages" aria-live="polite">
        {director.messages.length === 0 ? (
          <div className="ve-ai__welcome">
            <p className="ve-ai__welcome-title">{t("ai.welcomeTitle")}</p>
            <p className="ve-muted">{t("ai.welcomeText")}</p>
            {SUGGESTIONS.map((key) => (
              <button key={key} type="button" className="ve-ai__suggestion" onClick={() => setPrompt(t(key))}>
                {t(key)}
              </button>
            ))}
          </div>
        ) : (
          director.messages.map((message) => (
            <div key={message.id} className={message.role === "user" ? "ve-ai__message" : "ve-ai__system ve-ai__system--ok"}>
              {message.role === "assistant" && <Icon name="sparkles" size={14} />}
              {message.text}
            </div>
          ))
        )}
        {director.pending && (
          <div ref={planRef} className="ve-ai__plan" role="group" aria-label={t("ai.fx.planTitle")}>
            <p className="ve-ai__plan-title">
              <Icon name="palette" size={14} /> {t("ai.fx.planTitle")}
            </p>
            <ol className="ve-ai__plan-lines">
              {director.pending.lines.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ol>
            {director.pending.notes.length > 0 && (
              <ul className="ve-ai__plan-notes">
                {director.pending.notes.map((note, index) => (
                  <li key={index}>{note}</li>
                ))}
              </ul>
            )}
            <div className="ve-ai__plan-actions">
              <Button size="sm" variant="primary" onClick={director.applyPlan}>
                {t("ai.fx.apply")}
              </Button>
              <Button size="sm" variant="ghost" onClick={director.discardPlan}>
                {t("ai.fx.discard")}
              </Button>
            </div>
          </div>
        )}
        {director.status && (
          <div className="ve-ai__working" role="status">
            <Spinner size={16} />
            <span>{director.status}</span>
            <Button size="sm" variant="ghost" onClick={director.cancel}>
              {t("ai.cancel")}
            </Button>
          </div>
        )}
      </div>

      {director.agent.configured && <AgentMemory facts={director.agent.facts} onForget={(id) => void director.agent.forget(id)} onClear={() => void director.agent.clear()} />}

      <div className="ve-ai__composer">
        <textarea
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder={t("ai.placeholder")}
          aria-label={t("ai.placeholder")}
          rows={2}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
        />
        <IconButton icon="send" label={t("ai.send")} variant="primary" onClick={send} disabled={!prompt.trim() || director.busy} />
      </div>
    </section>
  );
}
