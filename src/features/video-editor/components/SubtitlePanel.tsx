import { Button, Icon, IconButton, Switch } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import { toSrt } from "../export/srt";
import type { PlaybackStore } from "../timeline/playbackStore";
import type { SubtitleCue } from "../types";

type Props = {
  enabled: boolean;
  onEnabled: (enabled: boolean) => void;
  cues: SubtitleCue[];
  onCues: (cues: SubtitleCue[]) => void;
  store: PlaybackStore;
};

const round = (value: number) => Math.round(value * 10) / 10;

/** Subtitr: standart holatda o'chiq. Hozir matn qo'lda yoziladi; avtomatik tanish — 8-bosqich. */
export function SubtitlePanel({ enabled, onEnabled, cues, onCues, store }: Props) {
  const { t } = useI18n();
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
          <div className="ve-subs__actions">
            <Button size="sm" icon="plus" onClick={add}>
              {t("subtitles.add")}
            </Button>
            <Button size="sm" icon="download" onClick={download} disabled={!toSrt(cues)}>
              {t("subtitles.srt")}
            </Button>
          </div>
          <p className="ve-muted">
            <Icon name="info" size={14} /> {t("subtitles.autoLater")}
          </p>
        </>
      )}
    </section>
  );
}
