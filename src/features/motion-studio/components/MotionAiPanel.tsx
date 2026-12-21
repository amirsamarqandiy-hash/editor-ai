import { useState } from "react";
import { Badge, Button, Icon, IconButton, Notice, Spinner } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { TranslationKey } from "../../../i18n/uz";
import type { AgentAction } from "../../../services/aiApi";
import { AgentMemory } from "../../ai/AgentMemory";
import { errorKeyOf, useAgent } from "../../ai/useAgent";
import { CAMERA_MOVES, DURATION_MAX, DURATION_MIN, MATERIALS, MOTION_RATIOS, type MotionColors, type MotionSettings, type TemplateId } from "../types";
import { TEMPLATES } from "../templates";

import "../../video-editor/video-editor.css";

type Message = { id: string; role: "user" | "assistant"; text: string };

const SUGGESTIONS: TranslationKey[] = ["motion.ai.suggestion.logo", "motion.ai.suggestion.product", "motion.ai.suggestion.sale"];
const HEX = /^#[0-9a-fA-F]{6}$/;

export type MotionChanges = Partial<Omit<MotionSettings, "colors">> & { colors?: Partial<MotionColors> };

/** Server javobini yana bir bor tekshiradi: faqat to'g'ri qiymatlar o'tadi. */
function toChanges(action: AgentAction): MotionChanges | null {
  if (action.type !== "motion" || typeof action.changes !== "object" || action.changes === null) return null;
  const c = action.changes as Record<string, unknown>;
  const out: MotionChanges = {};
  const template = TEMPLATES.find((item) => item.id === c.template);
  if (template) out.template = template.id as TemplateId;
  if (typeof c.headline === "string" && c.headline.trim()) out.headline = c.headline.slice(0, 40);
  if (typeof c.subtitle === "string") out.subtitle = c.subtitle.slice(0, 50);
  const material = MATERIALS.find((item) => item === c.material);
  if (material) out.material = material;
  const camera = CAMERA_MOVES.find((item) => item === c.camera);
  if (camera) out.camera = camera;
  const ratio = MOTION_RATIOS.find((item) => item === c.ratio);
  if (ratio) out.ratio = ratio;
  if (typeof c.duration === "number" && Number.isFinite(c.duration)) out.duration = Math.min(DURATION_MAX, Math.max(DURATION_MIN, Math.round(c.duration)));
  if (typeof c.colors === "object" && c.colors !== null) {
    const colors: Partial<MotionColors> = {};
    for (const name of ["background", "primary", "accent", "text"] as const) {
      const value = (c.colors as Record<string, unknown>)[name];
      if (typeof value === "string" && HEX.test(value)) colors[name] = value;
    }
    if (Object.keys(colors).length > 0) out.colors = colors;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Qaysi fayllar yuklangan (faqat nomi): AI shablonni to'g'ri tanlashi uchun. */
export type MotionAiAssets = { logo?: string; product?: string; video?: string };

/** AI uchun oddiy so'z bilan: qaysi joyga fayl yuklangan, qaysi biri bo'sh. */
function describeAssets(assets: MotionAiAssets): string {
  const slot = (label: string, name?: string) => `${label}: ${name ? `YUKLANGAN (${name.slice(0, 80)})` : "bo'sh"}`;
  return [slot("Mahsulot surati", assets.product), slot("Logo", assets.logo), slot("Video", assets.video)].join("; ");
}

type Props = {
  settings: MotionSettings;
  assets: MotionAiAssets;
  onApply: (changes: MotionChanges) => void;
  canUndo: boolean;
  onUndo: () => void;
};

/**
 * 3D Motion Studio'ning AI rejissyori (OpenAI). Vazifasi: shablon va sozlamalarni tanlash.
 * U faqat sozlamalarni o'zgartiradi; renderni foydalanuvchi o'zi boshlaydi.
 */
export function MotionAiPanel({ settings, assets, onApply, canUndo, onUndo }: Props) {
  const { t } = useI18n();
  const agent = useAgent("motion");
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);

  const say = (role: Message["role"], text: string) => setMessages((old) => [...old, { id: crypto.randomUUID(), role, text }]);

  async function send() {
    const text = prompt.trim();
    if (!text || busy) return;
    setPrompt("");
    say("user", text);
    setBusy(true);
    try {
      const context = JSON.stringify({ template: settings.template, headline: settings.headline, subtitle: settings.subtitle, colors: settings.colors, material: settings.material, camera: settings.camera, duration: settings.duration, ratio: settings.ratio, yuklangan: describeAssets(assets) });
      const result = await agent.send(text, context);
      const changes = result.actions.map(toChanges).filter((item): item is MotionChanges => item !== null);
      if (changes.length > 0) {
        // Bir javobdagi barcha o'zgarishlar bitta amal bo'lib qo'llanadi (ranglar birlashtiriladi)
        const merged = changes.reduce<MotionChanges>((all, change) => ({ ...all, ...change, colors: { ...all.colors, ...change.colors } }), {});
        onApply(merged);
      }
      const lines = [result.reply || t("ai.noReply")];
      if (changes.length > 0) lines.push(t("motion.ai.applied"));
      say("assistant", lines.join("\n"));
    } catch (error) {
      say("assistant", t(errorKeyOf(error)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ve-panel ve-ai" aria-label={t("ai.title")}>
      <div className="ve-panel__head">
        <div>
          <h2 className="ve-panel__title">
            <Icon name="sparkles" size={18} /> {t("motion.ai.agentTitle")}
          </h2>
          <p className="ve-panel__sub">{t("motion.ai.role")}</p>
        </div>
        <Badge tone="success" dot>
          OpenAI
        </Badge>
      </div>

      <Notice tone="info">{t("ai.privacy")}</Notice>

      <div className="ve-ai__messages" aria-live="polite">
        {messages.length === 0 ? (
          <div className="ve-ai__welcome">
            <p className="ve-ai__welcome-title">{t("ai.welcomeTitle")}</p>
            <p className="ve-muted">{t("motion.ai.subtitle")}</p>
            {SUGGESTIONS.map((key) => (
              <button key={key} type="button" className="ve-ai__suggestion" onClick={() => setPrompt(t(key))}>
                {t(key)}
              </button>
            ))}
          </div>
        ) : (
          messages.map((message) => (
            <div key={message.id} className={message.role === "user" ? "ve-ai__message" : "ve-ai__system ve-ai__system--ok"}>
              {message.role === "assistant" && <Icon name="sparkles" size={14} />}
              {message.text}
            </div>
          ))
        )}
        {busy && (
          <div className="ve-ai__working" role="status">
            <Spinner size={16} />
            <span>{t("ai.thinking")}</span>
          </div>
        )}
        {canUndo && !busy && (
          <Button size="sm" variant="ghost" onClick={onUndo}>
            {t("motion.ai.undo")}
          </Button>
        )}
      </div>

      <AgentMemory facts={agent.facts} onForget={(id) => void agent.forget(id)} onClear={() => void agent.clear()} />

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
              void send();
            }
          }}
        />
        <IconButton icon="send" label={t("ai.send")} variant="primary" onClick={() => void send()} disabled={!prompt.trim() || busy} />
      </div>
    </section>
  );
}
