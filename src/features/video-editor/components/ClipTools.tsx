import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, useToast } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { TranslationKey } from "../../../i18n/uz";
import type { TimelineAction } from "../timeline/timelineReducer";
import type { Clip, MediaItem, Track } from "../types";
import { clipWithMedia, cutsToRanges, MediaToolError, mediaToolsStatus, rangesToClips, runMediaTool, type MediaToolName, type ToolStatus } from "../tools/mediaTools";

type Props = {
  clip: Clip;
  track: Track;
  media: MediaItem;
  dispatch: (action: TimelineAction) => void;
  /** Natija faylini kutubxonaga qo'shadi; `onReady` — fayl tekshirilgach (timeline'ga qo'yish uchun). */
  importFile: (file: File, onReady?: (item: MediaItem) => void) => void;
};

type Running = { tool: MediaToolName; progress: number; controller: AbortController };

/** Kuchsiz kompyuterda taxminiy vaqt (1 soniya video uchun soniya). Foydalanuvchiga oldindan aytiladi. */
/**
 * Shu kompyuterda (CPU) bir soniya klipga ketadigan taxminiy vaqt (soniya).
 * stems (Demucs): 12 s klip 10 daqiqadan ko'p ishladi va tugamadi — demak kamida ~50 s/s.
 * bgremove (rembg): har kadr alohida (30 kadr/s gacha), CPU'da bir kadrga ~1–2 s — hali to'liq sinalmagan.
 * Ogohlantirish "kamida" deydi: haqiqiy vaqt bundan uzoq bo'lishi mumkin.
 */
const COST: Partial<Record<MediaToolName, number>> = { stems: 60, bgremove: 45 };
const BACKGROUNDS = ["blur", "black", "white", "green"] as const;

/** Inspektordagi "AI vositalar": jimliklarni kesish, sahnalarga bo'lish, ovozni ajratish, fonni olib tashlash. */
export function ClipTools({ clip, track, media, dispatch, importFile }: Props) {
  const { t } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState<ToolStatus | null>(null);
  const [running, setRunning] = useState<Running | null>(null);
  const [threshold, setThreshold] = useState(-35);
  const [sensitivity, setSensitivity] = useState(27);
  const [keep, setKeep] = useState<"vocals" | "music">("vocals");
  const [background, setBackground] = useState<(typeof BACKGROUNDS)[number]>("blur");
  const [quality, setQuality] = useState<"fast" | "best">("fast");
  const runningRef = useRef(running);

  useEffect(() => {
    runningRef.current = running;
  }, [running]);
  useEffect(() => {
    let alive = true;
    void mediaToolsStatus().then((value) => alive && setStatus(value));
    return () => {
      alive = false;
      runningRef.current?.controller.abort(); // panel yopilsa ish to'xtatiladi
    };
  }, []);

  const length = clip.outPoint - clip.inPoint;
  const isVideo = track === "video";
  const minutes = (tool: MediaToolName) => Math.max(1, Math.round(((COST[tool] ?? 0) * length) / 60));

  async function start(tool: MediaToolName, options: Record<string, string | number>) {
    const controller = new AbortController();
    setRunning({ tool, progress: 0, controller });
    try {
      const result = await runMediaTool(media.file, tool, clip.inPoint, clip.outPoint, options, (progress) => setRunning((old) => (old && old.tool === tool ? { ...old, progress } : old)), controller.signal);
      apply(tool, result.ranges, result.cuts, result.files);
    } catch (error) {
      if (controller.signal.aborted) return;
      toast.show({ title: t("tools.failed"), description: t(error instanceof MediaToolError ? error.key : "tools.errFailed"), tone: "danger" });
    } finally {
      setRunning((old) => (old?.controller === controller ? null : old));
    }
  }

  function apply(tool: MediaToolName, ranges: number[][] | undefined, cuts: number[] | undefined, files: File[]) {
    if (tool === "silence" || tool === "scenes") {
      const parts = tool === "silence" ? (ranges ?? []) : cutsToRanges(clip, cuts ?? []);
      const clips = rangesToClips(clip, parts, () => crypto.randomUUID());
      const kept = clips.reduce((sum, item) => sum + item.outPoint - item.inPoint, 0);
      if (clips.length === 0) return toast.show({ title: t("tools.silenceAll"), tone: "warning" });
      if (clips.length === 1 && length - kept < 0.1) return toast.show({ title: t(tool === "silence" ? "tools.silenceNone" : "tools.scenesNone"), tone: "info" });
      dispatch({ type: "replace", clipId: clip.id, clips });
      toast.show({
        title: tool === "silence" ? t("tools.silenceDone", { s: (length - kept).toFixed(1) }) : t("tools.scenesDone", { n: clips.length }),
        description: t("tools.undoHint"),
        tone: "success",
      });
      return;
    }
    // Yangi fayl: klip manbasi almashtiriladi (bitta Undo qadami), qo'shimcha fayl kutubxonaga tushadi
    const name = (suffix: string) => files.find((file) => file.name.includes(`-${suffix}.`));
    const main = tool === "bgremove" ? name("edit") : isVideo ? name("edit") : name(keep);
    const other = tool === "stems" ? name(keep === "vocals" ? "music" : "vocals") : undefined;
    if (!main) return toast.show({ title: t("tools.failed"), description: t("tools.errFailed"), tone: "danger" });
    importFile(main, (item) => {
      dispatch({ type: "replace", clipId: clip.id, clips: [clipWithMedia(clip, item.id, item.duration)] });
      toast.show({ title: t(tool === "stems" ? "tools.stemsDone" : "tools.bgDone"), description: t("tools.undoHint"), tone: "success" });
    });
    if (other) importFile(other);
  }

  const busy = running !== null;
  const row = (tool: MediaToolName, title: TranslationKey, text: TranslationKey, controls: ReactNode, onRun: () => void, blocked?: TranslationKey) => {
    const installed = status?.[tool] ?? false;
    const active = running?.tool === tool;
    return (
      <div className="ve-tools__row" key={tool}>
        <div className="ve-tools__head">
          <strong>{t(title)}</strong>
          {!installed && status && <span className="ve-tools__badge">{t("tools.notInstalled")}</span>}
        </div>
        <p className="ve-muted">{t(text)}</p>
        {COST[tool] && <p className="ve-tools__warn">{t("tools.slowWarn", { m: minutes(tool) })}</p>}
        {blocked && <p className="ve-tools__warn">{t(blocked)}</p>}
        {controls}
        {active ? (
          <div className="ve-tools__progress">
            <div className="ve-tools__bar">
              <span style={{ width: `${Math.round(running.progress * 100)}%` }} />
            </div>
            <span>{Math.round(running.progress * 100)}%</span>
            <Button size="sm" variant="ghost" icon="close" onClick={() => running.controller.abort()}>
              {t("tools.cancel")}
            </Button>
          </div>
        ) : (
          <Button size="sm" icon="sparkles" disabled={!installed || busy || Boolean(blocked)} onClick={onRun}>
            {t("tools.run")}
          </Button>
        )}
      </div>
    );
  };

  const speedBlock: TranslationKey | undefined = clip.speed ? "tools.speedBlock" : undefined;
  return (
    <div className="ve-tools">
      <h3 className="ve-tools__title">{t("tools.title")}</h3>
      {status === null && <p className="ve-muted">{t("tools.offline")}</p>}
      {row(
        "silence",
        "tools.silence",
        "tools.silenceText",
        <label className="ve-tools__field">
          <span>{t("tools.threshold", { db: threshold })}</span>
          <input type="range" min={-55} max={-20} step={1} value={threshold} onChange={(event) => setThreshold(Number(event.target.value))} />
        </label>,
        () => void start("silence", { threshold, margin: 0.2 }),
        speedBlock,
      )}
      {isVideo &&
        row(
          "scenes",
          "tools.scenes",
          "tools.scenesText",
          <label className="ve-tools__field">
            <span>{t("tools.sensitivity", { n: 60 - sensitivity })}</span>
            <input type="range" min={12} max={48} step={1} value={60 - sensitivity} onChange={(event) => setSensitivity(60 - Number(event.target.value))} />
          </label>,
          () => void start("scenes", { threshold: sensitivity }),
          speedBlock,
        )}
      {row(
        "stems",
        "tools.stems",
        "tools.stemsText",
        <div className="ve-tools__choices" role="radiogroup">
          {(["vocals", "music"] as const).map((value) => (
            <button key={value} type="button" role="radio" aria-checked={keep === value} className="ve-tools__chip" onClick={() => setKeep(value)}>
              {t(value === "vocals" ? "tools.keepVocals" : "tools.keepMusic")}
            </button>
          ))}
        </div>,
        () => void start("stems", { keep }),
        length > 600 ? "tools.errTooLong" : undefined,
      )}
      {isVideo &&
        row(
          "bgremove",
          "tools.bg",
          "tools.bgText",
          <>
            <div className="ve-tools__choices" role="radiogroup" aria-label={t("tools.bgLabel")}>
              {BACKGROUNDS.map((value) => (
                <button key={value} type="button" role="radio" aria-checked={background === value} className="ve-tools__chip" onClick={() => setBackground(value)}>
                  {t(`tools.bg_${value}`)}
                </button>
              ))}
            </div>
            <div className="ve-tools__choices" role="radiogroup" aria-label={t("tools.quality")}>
              {(["fast", "best"] as const).map((value) => (
                <button key={value} type="button" role="radio" aria-checked={quality === value} className="ve-tools__chip" onClick={() => setQuality(value)}>
                  {t(value === "fast" ? "tools.qualityFast" : "tools.qualityBest")}
                </button>
              ))}
            </div>
          </>,
          () => void start("bgremove", { background, quality }),
          length > 120 ? "tools.errTooLong" : undefined,
        )}
    </div>
  );
}
