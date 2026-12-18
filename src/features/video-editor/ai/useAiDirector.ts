import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import { useI18n } from "../../../i18n/i18n-context";
import { errorKeyOf, useAgent } from "../../ai/useAgent";
import type { AgentAction } from "../../../services/aiApi";
import type { TimelineAction } from "../timeline/timelineReducer";
import { AUDIO_TRACKS, type Clip, type MediaItem, type TimelineTracks } from "../types";
import { analyzeAudio, analyzeVideo, AnalyzeError } from "./analyze";
import type { BeatAnalysis } from "./beats";
import { parseIntent, type Intent, type Pace } from "./intent";
import { planEdit, PlanError } from "./planner";
import type { VideoInfo } from "./shots";

/*
 * "AI direktor": topshiriqni tushunadi, musiqa ritmi va videolarni tahlil qiladi,
 * montajni rejalashtiradi va timeline'ga qo'yadi. Hammasi lokal; pullik AI ishlatilmaydi.
 */

export type AiMessage = { id: string; role: "user" | "assistant"; text: string };

type Options = {
  media: MediaItem[];
  tracks: TimelineTracks;
  dispatch: Dispatch<TimelineAction>;
  onSubtitles: (on: boolean) => void;
  /** Timeline o'zgarishidan oldin (masalan, ijroni to'xtatish uchun). */
  onBeforeEdit: () => void;
};

/** Bitta kesimning maqsadli uzunligi (soniya). */
const TARGET_SEGMENT: Record<Pace, number> = { fast: 1, normal: 2, slow: 4 };
const MIN_CONFIDENCE = 0.12;

function beatsPerCut(pace: Pace, bpm: number): number {
  const wanted = (TARGET_SEGMENT[pace] * bpm) / 60;
  return [1, 2, 4, 8].reduce((best, option) => (Math.abs(Math.log2(option / wanted)) < Math.abs(Math.log2(best / wanted)) ? option : best));
}

/** OpenAI agentining amallarini mavjud montaj topshirig'iga aylantiradi (qiymatlar yana tekshiriladi). */
function intentFromActions(actions: AgentAction[]): Intent {
  const intent: Intent = { edit: false, subtitles: null, pace: "normal", maxSeconds: null, keepSound: false, unknown: false };
  for (const action of actions) {
    if (action.type === "edit") {
      intent.edit = true;
      if (action.pace === "fast" || action.pace === "normal" || action.pace === "slow") intent.pace = action.pace;
      if (typeof action.maxSeconds === "number" && Number.isFinite(action.maxSeconds)) intent.maxSeconds = Math.min(600, Math.max(3, Math.round(action.maxSeconds)));
      intent.keepSound = action.keepSound === true;
    } else if (action.type === "subtitles" && typeof action.on === "boolean") intent.subtitles = action.on ? "on" : "off";
  }
  return intent;
}

export function useAiDirector({ media, tracks, dispatch, onSubtitles, onBeforeEdit }: Options) {
  const { t } = useI18n();
  const agent = useAgent("editor");
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const latest = useRef({ media, tracks });
  const beatCache = useRef(new Map<string, BeatAnalysis>());
  const videoCache = useRef(new Map<string, VideoInfo>());

  useEffect(() => {
    latest.current = { media, tracks };
  }, [media, tracks]);

  // Sahifadan chiqilganda ish to'xtatiladi
  useEffect(() => () => controller.current?.abort(), []);

  const say = useCallback((role: AiMessage["role"], text: string) => {
    setMessages((old) => [...old, { id: crypto.randomUUID(), role, text }]);
  }, []);

  const edit = useCallback(
    async (intent: Intent, signal: AbortSignal): Promise<string> => {
      const { media: items, tracks: current } = latest.current;
      const videos = items.filter((item) => item.status === "ready" && item.kind === "video");
      if (videos.length === 0) return t("ai.run.noVideo");

      // Musiqa: audio yo'laklaridagi birinchi klip
      let music: { track: (typeof AUDIO_TRACKS)[number]; clip: Clip; item: MediaItem } | null = null;
      for (const track of AUDIO_TRACKS) {
        const clip = current[track][0];
        const item = clip && items.find((entry) => entry.id === clip.mediaId && entry.status === "ready");
        if (clip && item) {
          music = { track, clip, item };
          break;
        }
      }

      // 1) Ritm
      let rhythm: BeatAnalysis | null = null;
      if (music) {
        const cached = beatCache.current.get(music.item.id);
        if (cached) rhythm = cached;
        else {
          setStatus(t("ai.status.music"));
          rhythm = await analyzeAudio(music.item, signal);
          beatCache.current.set(music.item.id, rhythm);
        }
      }
      const hasRhythm = Boolean(rhythm && rhythm.bpm > 0 && rhythm.confidence >= MIN_CONFIDENCE && rhythm.beats.length >= 4);

      // 2) Videolar
      const infos: VideoInfo[] = [];
      for (const [index, video] of videos.entries()) {
        const cached = videoCache.current.get(video.id);
        if (cached) {
          infos.push(cached);
          continue;
        }
        const info = await analyzeVideo(video, signal, (share) => setStatus(t("ai.status.video", { n: index + 1, count: videos.length, pct: Math.round(share * 100) })));
        videoCache.current.set(video.id, info);
        infos.push(info);
      }

      // 3) Reja
      setStatus(t("ai.status.plan"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal.throwIfAborted();
      const musicLength = music ? music.clip.outPoint - music.clip.inPoint : 0;
      const total = Math.max(1, Math.min(music ? musicLength : (intent.maxSeconds ?? 30), intent.maxSeconds ?? Infinity, 600));
      const interval = TARGET_SEGMENT[intent.pace];
      const beats = hasRhythm && music && rhythm ? rhythm.beats.filter((beat) => beat >= music.clip.inPoint && beat <= music.clip.inPoint + total).map((beat) => beat - music.clip.inPoint) : [];
      const plan = planEdit({
        beats,
        total,
        beatsPerCut: hasRhythm && rhythm ? beatsPerCut(intent.pace, rhythm.bpm) : 1,
        fallbackInterval: interval,
        videos: infos,
      });

      // 4) Timeline'ga qo'yish (bitta amal: Ctrl+Z bilan qaytariladi)
      const volume = intent.keepSound ? 0.3 : 0;
      const next: TimelineTracks = {
        ...current,
        video: plan.segments.map((segment) => ({ id: crypto.randomUUID(), mediaId: segment.mediaId, inPoint: segment.inPoint, outPoint: segment.outPoint, volume })),
      };
      if (music) next[music.track] = [{ ...music.clip, outPoint: music.clip.inPoint + total }];
      onBeforeEdit();
      dispatch({ type: "set", tracks: next });

      const vars = { cuts: plan.segments.length, videos: new Set(plan.segments.map((segment) => segment.mediaId)).size, total: Math.round(total * 10) / 10 };
      const lines: string[] = [];
      if (music && hasRhythm && rhythm) {
        const share = Math.round((1 - plan.offBeatCuts / Math.max(1, plan.segments.length)) * 100);
        lines.push(t("ai.run.doneBeat", { ...vars, bpm: Math.round(rhythm.bpm), share }));
      } else if (music) lines.push(t("ai.run.doneNoRhythm", vars));
      else lines.push(t("ai.run.doneNoMusic", vars));
      lines.push(intent.keepSound ? t("ai.run.kept") : t("ai.run.muted"));
      lines.push(t("ai.run.undo"));
      return lines.join("\n");
    },
    [dispatch, onBeforeEdit, t],
  );

  const run = useCallback(
    async (text: string) => {
      const prompt = text.trim();
      if (!prompt || controller.current) return;
      say("user", prompt);
      // OpenAI ulangan bo'lsa, topshiriqni agent tushunadi (xotirasi va vazifasi bilan); aks holda lokal qoidalar
      let intent: Intent;
      let agentReply = "";
      if (agent.configured) {
        try {
          const { media: items, tracks: current } = latest.current;
          const videos = items.filter((item) => item.kind === "video" && item.status === "ready");
          const hasMusic = AUDIO_TRACKS.some((track) => current[track].length > 0);
          const context = `Videolar: ${videos.length} ta (${videos.map((video) => `${Math.round(video.duration)} s`).join(", ") || "yo'q"}). Musiqa: ${hasMusic ? "bor" : "yo'q"}.`;
          const result = await agent.send(prompt, context);
          intent = intentFromActions(result.actions);
          agentReply = result.reply;
          if (!intent.edit && intent.subtitles === null) {
            say("assistant", agentReply || t("ai.noReply"));
            return;
          }
        } catch (error) {
          // OpenAI xatosi: ochiq aytiladi va lokal qoidalar bilan davom etiladi
          agentReply = t("ai.fallback", { reason: t(errorKeyOf(error)) });
          intent = parseIntent(prompt);
        }
      } else intent = parseIntent(prompt);
      if (intent.unknown) {
        say("assistant", agentReply ? `${agentReply}\n\n${t("ai.run.unknown")}` : t("ai.run.unknown"));
        return;
      }

      const replies: string[] = [];
      if (intent.subtitles) {
        onSubtitles(intent.subtitles === "on");
        replies.push(intent.subtitles === "on" ? t("ai.run.subOn") : t("ai.run.subOff"));
      }
      if (intent.edit) {
        const abort = new AbortController();
        controller.current = abort;
        setStatus(t("ai.status.start"));
        try {
          replies.unshift(await edit(intent, abort.signal));
        } catch (error) {
          if (abort.signal.aborted) replies.unshift(t("ai.run.cancelled"));
          else if (error instanceof PlanError) replies.unshift(t("ai.run.noVideo"));
          else if (error instanceof AnalyzeError) replies.unshift(t(error.key));
          else {
            console.error("[ai]", error);
            replies.unshift(t("ai.run.failed"));
          }
        } finally {
          controller.current = null;
          setStatus(null);
        }
      }
      say("assistant", [agentReply, ...replies].filter(Boolean).join("\n\n"));
    },
    [agent, edit, onSubtitles, say, t],
  );

  const cancel = useCallback(() => controller.current?.abort(), []);

  return { messages, status, busy: status !== null, run, cancel, agent };
}
