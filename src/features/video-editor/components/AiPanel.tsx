import { useState } from "react";
import { Badge, Icon, IconButton, Notice } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { TranslationKey } from "../../../i18n/uz";

import "../video-editor.css";

type Message = { id: string; role: "user" | "system"; text: string };

const SUGGESTIONS: TranslationKey[] = ["ai.suggestion.music", "ai.suggestion.ad", "ai.suggestion.cinematic"];

type Props = {
  suggestions?: TranslationKey[];
  subtitleKey?: TranslationKey;
  noticeKey?: TranslationKey;
  replyKey?: TranslationKey;
};

/**
 * AI yordamchi paneli (Video Editor va Motion Studio uchun umumiy).
 * AI hali ulanmagan — buni ochiq aytadi va topshiriqni bajarilgandek ko'rsatmaydi.
 */
export function AiPanel({ suggestions = SUGGESTIONS, subtitleKey = "ai.subtitle", noticeKey = "ai.notConnected", replyKey = "ai.notConnectedReply" }: Props) {
  const { t } = useI18n();
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);

  function send() {
    const text = prompt.trim();
    if (!text) return;
    setMessages((old) => [
      ...old,
      { id: crypto.randomUUID(), role: "user", text },
      { id: crypto.randomUUID(), role: "system", text: t(replyKey) },
    ]);
    setPrompt("");
  }

  return (
    <section className="ve-panel ve-ai" aria-label={t("ai.title")}>
      <div className="ve-panel__head">
        <div>
          <h2 className="ve-panel__title">
            <Icon name="sparkles" size={18} /> {t("ai.title")}
          </h2>
          <p className="ve-panel__sub">{t(subtitleKey)}</p>
        </div>
        <Badge tone="danger">{t("common.notConnected")}</Badge>
      </div>

      <Notice tone="warning">{t(noticeKey)}</Notice>

      <div className="ve-ai__messages" aria-live="polite">
        {messages.length === 0 ? (
          <div className="ve-ai__welcome">
            <p className="ve-ai__welcome-title">{t("ai.welcomeTitle")}</p>
            <p className="ve-muted">{t("ai.welcomeText")}</p>
            {suggestions.map((key) => (
              <button key={key} type="button" className="ve-ai__suggestion" onClick={() => setPrompt(t(key))}>
                {t(key)}
              </button>
            ))}
          </div>
        ) : (
          messages.map((message) => (
            <div key={message.id} className={message.role === "user" ? "ve-ai__message" : "ve-ai__system"}>
              {message.role === "system" && <Icon name="info" size={14} />}
              {message.text}
            </div>
          ))
        )}
      </div>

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
        <IconButton icon="send" label={t("ai.send")} variant="primary" onClick={send} disabled={!prompt.trim()} />
      </div>
    </section>
  );
}
