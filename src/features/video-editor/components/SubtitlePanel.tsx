import { useState } from "react";
import { Button, Icon, IconButton, Notice, Select, Switch } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { toSrt } from "../export/srt";
import type { PlaybackStore } from "../timeline/playbackStore";
import { AUTO_PREFIX, type SubtitleMode } from "../subtitles/autoSubtitles";
import type { useAutoSubtitles } from "../subtitles/useAutoSubtitles";
import { SUBTITLE_COLORS, SUBTITLE_PRESETS, type SubtitleCue, type SubtitlePreset, type SubtitleStyle } from "../types";

type Props = {
  enabled: boolean;
  onEnabled: (enabled: boolean) => void;
  cues: SubtitleCue[];
  onCues: (cues: SubtitleCue[]) => void;
  store: PlaybackStore;
  /** Avtomatik tanish sahifa darajasida turadi: bo'limlar almashganda to'xtab qolmaydi. */
  auto: ReturnType<typeof useAutoSubtitles>;
  subtitleStyle: SubtitleStyle;
  onSubtitleStyle: (style: SubtitleStyle) => void;
};

const round = (value: number) => Math.round(value * 10) / 10;

/** Subtitr: standart holatda o'chiq. Matnni qo'lda yozish yoki Whisper (shu kompyuterda) bilan avtomatik tanitish mumkin. */
export function SubtitlePanel({ enabled, onEnabled, cues, onCues, store, auto, subtitleStyle, onSubtitleStyle }: Props) {
  const { t } = useI18n();
  const [language, setLanguage] = useState("auto");
  const [mode, setMode] = useState<SubtitleMode>("words");
  const working = auto.state.phase === "preparing" || auto.state.phase === "transcribing";
  const progress = "progress" in auto.state ? auto.state.progress : 0;

  async function generate() {
    const found = await auto.start(language, mode);
    if (!found) return;
    // Avvalgi avtomatik qatorlar almashtiriladi, qo'lda yozilganlar saqlanadi
    onCues([...cues.filter((cue) => !cue.id.startsWith(AUTO_PREFIX)), ...found].sort((a, b) => a.start - b.start));
  }
  const patch = (id: string, change: Partial<SubtitleCue>) => onCues(cues.map((cue) => (cue.id === id ? { ...cue, ...change } : cue)));

  function add() {
    const start = round(store.getTime());
    onCues([...cues, { id: crypto.randomUUID(), start, end: start + 2, text: "" }].sort((a, b) => a.start - b.start));
  }

  function download() {
    const url = URL.createObjectURL(new Blob([toSrt(cues)], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "editora-subtitr.srt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="ve-panel ve-subs" aria-label={t("subtitles.title")}>
      <Switch checked={enabled} onChange={onEnabled} label={t("subtitles.title")} description={t("subtitles.hint")} />
      {enabled && (
        <>
          <div className="ve-subs__style">
            <Select
              label={t("subtitles.style")}
              value={subtitleStyle.preset}
              onChange={(event) => onSubtitleStyle({ ...subtitleStyle, preset: event.target.value as SubtitlePreset })}
              options={SUBTITLE_PRESETS.map((preset) => ({ value: preset, label: t(`subtitles.style.${preset}`) }))}
            />
            {subtitleStyle.preset !== "plain" && (
              <div className="ve-subs__colors" role="group" aria-label={t("subtitles.color")}>
                {SUBTITLE_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className="ve-subs__color"
                    style={{ background: color }}
                    aria-label={`${t("subtitles.color")} ${color}`}
                    aria-pressed={subtitleStyle.color === color}
                    onClick={() => onSubtitleStyle({ ...subtitleStyle, color })}
                  />
                ))}
              </div>
            )}
          </div>
          {cues.map((cue, index) => (
            <div className="ve-cue" key={cue.id}>
              <textarea
                className="ds-control ds-control--textarea"
                rows={2}
                maxLength={200}
                value={cue.text}
                placeholder={t("subtitles.placeholder")}
                aria-label={t("subtitles.cue", { n: index + 1 })}
                onChange={(event) => patch(cue.id, { text: event.target.value })}
              />
              <div className="ve-cue__times">
                {(["start", "end"] as const).map((key) => (
                  <label key={key}>
                    <span>{t(`subtitles.${key}`)}</span>
                    <input
                      className="ds-control"
                      type="number"
                      min={0}
                      step={0.1}
                      value={cue[key]}
                      onChange={(event) => patch(cue.id, { [key]: Math.max(0, Number(event.target.value) || 0) })}
                    />
                  </label>
                ))}
                <IconButton icon="trash" size="sm" label={t("subtitles.remove")} onClick={() => onCues(cues.filter((item) => item.id !== cue.id))} />
              </div>
              {cue.end <= cue.start && <p className="ve-cue__warn">{t("subtitles.badTime")}</p>}
            </div>
          ))}
          <div className="ve-subs__auto">
            <Select
              label={t("subtitles.language")}
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              disabled={working}
              options={[
                { value: "auto", label: t("subtitles.lang.auto") },
                { value: "uz", label: t("subtitles.lang.uz") },
                { value: "en", label: t("subtitles.lang.en") },
                { value: "ru", label: t("subtitles.lang.ru") },
              ]}
            />
            <Select
              label={t("subtitles.mode")}
              value={mode}
              onChange={(event) => setMode(event.target.value as SubtitleMode)}
              disabled={working}
              options={[
                { value: "words", label: t("subtitles.mode.words") },
                { value: "lines", label: t("subtitles.mode.lines") },
              ]}
            />
            {working ? (
              <>
                <p className="ve-muted" role="status">
                  {t(auto.state.phase === "preparing" ? "subtitles.preparing" : "subtitles.transcribing", { percent: Math.round(progress * 100) })}
                </p>
                <Button size="sm" variant="ghost" onClick={auto.cancel}>
                  {t("subtitles.cancel")}
                </Button>
              </>
            ) : (
              <Button size="sm" variant="primary" icon="sparkles" onClick={() => void generate()} disabled={auto.ready !== true}>
                {t("subtitles.auto")}
              </Button>
            )}
            {auto.ready === false && <Notice tone="warning">{t("subtitles.notReady")}</Notice>}
            {auto.state.phase === "error" && <Notice tone="warning">{t(auto.state.key)}</Notice>}
            {auto.state.phase === "done" && <Notice tone="success">{auto.state.count > 0 ? t("subtitles.done", { n: auto.state.count }) : t("subtitles.noSpeech")}</Notice>}
          </div>
          <div className="ve-subs__actions">
            <Button size="sm" icon="plus" onClick={add}>
              {t("subtitles.add")}
            </Button>
            <Button size="sm" icon="download" onClick={download} disabled={!toSrt(cues)}>
              {t("subtitles.srt")}
            </Button>
          </div>
          <p className="ve-muted">
            <Icon name="info" size={14} /> {t("subtitles.privacy")}
          </p>
        </>
      )}
    </section>
  );
}
