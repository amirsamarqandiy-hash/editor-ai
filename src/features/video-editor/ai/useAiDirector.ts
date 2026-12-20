import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import { useI18n } from "../../../i18n/i18n-context";
import { errorKeyOf, useAgent } from "../../ai/useAgent";
import type { AgentAction } from "../../../services/aiApi";
import { formatEffectId, getEffect, MAX_CHAIN } from "../effects/catalog";
import type { TextItem } from "../effects/text/textTrack.ts";
import type { EffectInstance } from "../effects/types";
import type { TimelineAction } from "../timeline/timelineReducer";
import { AUDIO_TRACKS, type Clip, type MediaItem, type TimelineTracks } from "../types";
import { analyzeAudio, analyzeVideo, AnalyzeError } from "./analyze";
import type { BeatAnalysis } from "./beats";
import { buildEffectPlan, commandFromAction, parseEffectCommand, planIsStale, type EffectCommand, type EffectPlan, type PlanIssue, type PlanLine } from "./effectCommands";
import { hasStrongEdit, parseIntent, type Intent, type Pace } from "./intent";
import { planEdit, PlanError } from "./planner";
import type { VideoInfo } from "./shots";

/*
 * "AI direktor": topshiriqni tushunadi, musiqa ritmi va videolarni tahlil qiladi,
 * montajni rejalashtiradi va timeline'ga qo'yadi. Hammasi lokal; pullik AI ishlatilmaydi.
 *
 * Effekt buyruqlari ("101 ni 5-kadrga qo'sh") darhol qo'llanmaydi: avval reja ko'rsatiladi,
 * foydalanuvchi "Qo'llash" ni bossa — bitta Undo qadami bo'lib timeline'ga yoziladi.
 */

export type AiMessage = { id: string; role: "user" | "assistant"; text: string };

/** Tasdiq kutayotgan effekt rejasi (ko'rsatish uchun tayyor matnlar bilan). */
export type PendingPlan = { plan: EffectPlan; lines: string[]; notes: string[] };

type Options = {
  media: MediaItem[];
  tracks: TimelineTracks;
  effects: EffectInstance[];
  /** Matn yo'lagi: AI matn effektlarini (401–404) takrorlamasligi va olib tashlay olishi uchun. */
  texts: readonly TextItem[];
  dispatch: Dispatch<TimelineAction>;
  onSubtitles: (on: boolean) => void;
  /** 405: subtitrlarni karaoke uslubiga o'tkazish (true) yoki oddiy uslubga qaytarish (false). */
  onKaraoke: (on: boolean) => void;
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

/** Agentga yuboriladigan qisqa holat: kliplar soni va hozir qo'llangan effektlar. */
function effectsContext(tracks: TimelineTracks, effects: readonly EffectInstance[], texts: readonly TextItem[] = []): string {
  const index = new Map(tracks.video.map((clip, i) => [clip.id, i + 1]));
  const applied = [
    ...effects.map((effect) => `${formatEffectId(effect.effectId)} (${effect.scope.kind === "all" ? "butun video" : `${index.get(effect.scope.clipId) ?? "?"}-klip`})`),
    ...texts.map((item) => `${formatEffectId(item.animation)} matn "${item.text.slice(0, 40)}" (${item.start.toFixed(1)}–${item.end.toFixed(1)} s)`),
    ...tracks.video.flatMap((clip, i) => [clip.speed ? `${formatEffectId(clip.speed.id)} (${i + 1}-klip)` : "", clip.transition ? `${formatEffectId(clip.transition.id)} (${i + 1}-klip oxiri)` : ""]).filter(Boolean),
  ];
  return `Video kliplar: ${tracks.video.length} ta. Qo'llangan effektlar: ${applied.join(", ") || "yo'q"}.`;
}

export function useAiDirector({ media, tracks, effects, texts, dispatch, onSubtitles, onKaraoke, onBeforeEdit }: Options) {
  const { t } = useI18n();
  const agent = useAgent("editor");
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingPlan | null>(null);
  const controller = useRef<AbortController | null>(null);
  const latest = useRef({ media, tracks, effects, texts });
  const beatCache = useRef(new Map<string, BeatAnalysis>());
  const videoCache = useRef(new Map<string, VideoInfo>());

  useEffect(() => {
    latest.current = { media, tracks, effects, texts };
  }, [media, tracks, effects, texts]);

  // Sahifadan chiqilganda ish to'xtatiladi
  useEffect(() => () => controller.current?.abort(), []);

  const say = useCallback((role: AiMessage["role"], text: string) => {
    setMessages((old) => [...old, { id: crypto.randomUUID(), role, text }]);
  }, []);

  // ---------- Reja matnlari ----------
  const effectLabel = useCallback((id: number) => `${formatEffectId(id)} ${getEffect(id)?.name ?? ""}`.trim(), []);
  const targetLabel = useCallback((target: "all" | number[]) => (target === "all" ? t("ai.fx.all") : t("ai.fx.clips", { list: target.join(", ") })), [t]);

  const lineText = useCallback(
    (line: PlanLine) => {
      const extras = [
        line.params.intensity !== undefined ? t("ai.fx.intensity", { n: line.params.intensity }) : "",
        line.params.speed !== undefined ? t("ai.fx.speed", { n: line.params.speed }) : "",
      ].filter(Boolean);
      const effect = line.text ? t("ai.fx.text", { effect: effectLabel(line.effectId), text: line.text }) : effectLabel(line.effectId);
      const base = t(line.op === "add" ? "ai.fx.add" : "ai.fx.remove", { effect, target: targetLabel(line.target) });
      return extras.length > 0 ? `${base} · ${extras.join(", ")}` : base;
    },
    [effectLabel, t, targetLabel],
  );

  const issueText = useCallback(
    (issue: PlanIssue) => {
      switch (issue.kind) {
        case "unknown":
          return t("ai.fx.unknown", { code: formatEffectId(issue.id) });
        case "planned":
          return t("ai.fx.planned", { effect: effectLabel(issue.id) });
        case "noVideo":
          return t("ai.fx.noVideo");
        case "noClip":
          return t("ai.fx.noClip", { list: issue.numbers.join(", "), count: issue.count });
        case "lastTransition":
          return t("ai.fx.lastTransition", { effect: effectLabel(issue.id) });
        case "duplicate":
          return t("ai.fx.duplicate", { effect: effectLabel(issue.id), target: targetLabel(issue.target) });
        case "chainFull":
          return t("ai.fx.chainFull", { target: targetLabel(issue.target), max: MAX_CHAIN });
        case "notFound":
          return t("ai.fx.notFound", { effect: effectLabel(issue.id), target: targetLabel(issue.target) });
        case "needText":
          return t("ai.fx.needText", { effect: effectLabel(issue.id) });
      }
    },
    [effectLabel, t, targetLabel],
  );

  const edit = useCallback(
    async (intent: Intent, signal: AbortSignal): Promise<{ text: string; tracks: TimelineTracks | null }> => {
      const { media: items, tracks: current } = latest.current;
      const videos = items.filter((item) => item.status === "ready" && item.kind === "video");
      if (videos.length === 0) return { text: t("ai.run.noVideo"), tracks: null };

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
      return { text: lines.join("\n"), tracks: next };
    },
    [dispatch, onBeforeEdit, t],
  );

  const run = useCallback(
    async (text: string) => {
      const prompt = text.trim();
      if (!prompt || controller.current) return;
      say("user", prompt);
      // Yangi buyruq eski (tasdiqlanmagan) rejani bekor qiladi
      setPending(null);
      // Effekt buyrug'i lokal ham tushuniladi: agent uni qaytarmasa, xavfsizlik uchun shu ishlatiladi
      const local = parseEffectCommand(prompt);
      let fx: EffectCommand[] | null = local ? [local] : null;
      // OpenAI ulangan bo'lsa, topshiriqni agent tushunadi (xotirasi va vazifasi bilan); aks holda lokal qoidalar
      let intent: Intent;
      let agentReply = "";
      if (agent.configured) {
        try {
          const { media: items, tracks: current, effects: applied, texts: placed } = latest.current;
          const videos = items.filter((item) => item.kind === "video" && item.status === "ready");
          const hasMusic = AUDIO_TRACKS.some((track) => current[track].length > 0);
          const context = `Videolar: ${videos.length} ta (${videos.map((video) => `${Math.round(video.duration)} s`).join(", ") || "yo'q"}). Musiqa: ${hasMusic ? "bor" : "yo'q"}. ${effectsContext(current, applied, placed)}`;
          const result = await agent.send(prompt, context);
          intent = intentFromActions(result.actions);
          // Agent effektlarni bir nechta amalga bo'lib qaytarishi mumkin: hammasi bitta rejaga yig'iladi
          const fromAgent = result.actions.map(commandFromAction).filter((command): command is EffectCommand => command !== null);
          if (fromAgent.length > 0) fx = fromAgent;
          agentReply = result.reply;
          if (!intent.edit && intent.subtitles === null && !fx) {
            say("assistant", agentReply || t("ai.noReply"));
            return;
          }
        } catch (error) {
          // OpenAI xatosi: ochiq aytiladi va lokal qoidalar bilan davom etiladi
          agentReply = t("ai.fallback", { reason: t(errorKeyOf(error)) });
          intent = parseIntent(prompt);
          if (fx && intent.edit && !hasStrongEdit(prompt)) intent.edit = false;
        }
      } else {
        intent = parseIntent(prompt);
        // "cinematic effektini qo'sh" — effekt, montaj emas
        if (fx && intent.edit && !hasStrongEdit(prompt)) intent.edit = false;
      }
      if (intent.unknown && !fx) {
        const help = `${t("ai.run.unknown")}\n${t("ai.run.unknownFx")}`;
        say("assistant", agentReply ? `${agentReply}\n\n${help}` : help);
        return;
      }

      const replies: string[] = [];
      if (intent.subtitles) {
        onSubtitles(intent.subtitles === "on");
        replies.push(intent.subtitles === "on" ? t("ai.run.subOn") : t("ai.run.subOff"));
      }
      let editedTracks: TimelineTracks | null = null;
      if (intent.edit) {
        const abort = new AbortController();
        controller.current = abort;
        setStatus(t("ai.status.start"));
        try {
          const result = await edit(intent, abort.signal);
          editedTracks = result.tracks;
          replies.unshift(result.text);
        } catch (error) {
          if (abort.signal.aborted) replies.unshift(t("ai.run.cancelled"));
          else if (error instanceof PlanError) replies.unshift(t("ai.run.noVideo"));
          else if (error instanceof AnalyzeError) replies.unshift(t(error.key));
          else {
            console.error("[ai]", error);
            replies.unshift(t("ai.run.failed"));
          }
          // Montaj bajarilmadi: effekt rejasi ham tuzilmaydi (kliplar kutilganidek emas)
          fx = null;
        } finally {
          controller.current = null;
          setStatus(null);
        }
      }

      if (fx) {
        // Montajdan keyin effektlar YANGI kliplarga rejalashtiriladi
        const { tracks: current, effects: applied, texts: placed } = latest.current;
        const base = editedTracks ?? current;
        const alive = new Set(base.video.map((clip) => clip.id));
        const baseEffects = editedTracks ? applied.filter((effect) => effect.scope.kind === "all" || alive.has(effect.scope.clipId)) : applied;
        const plan = buildEffectPlan(fx, base, baseEffects, placed);
        const notes = plan.issues.map(issueText);
        if (plan.actions.length > 0 || plan.karaoke !== undefined) {
          setPending({ plan, lines: plan.lines.map(lineText), notes });
          replies.push(t("ai.fx.ask"));
        } else replies.push([...notes, t("ai.fx.nothing")].join("\n"));
      }
      say("assistant", [agentReply, ...replies].filter(Boolean).join("\n\n"));
    },
    [agent, edit, issueText, lineText, onSubtitles, say, t],
  );

  /** Rejani qo'llash: bitta "batch" amali — Ctrl+Z hammasini birga qaytaradi. */
  const applyPlan = useCallback(() => {
    if (!pending) return;
    setPending(null);
    if (planIsStale(pending.plan, latest.current.tracks)) {
      say("assistant", t("ai.fx.stale"));
      return;
    }
    onBeforeEdit();
    if (pending.plan.actions.length > 0) dispatch({ type: "batch", actions: pending.plan.actions });
    if (pending.plan.karaoke !== undefined) onKaraoke(pending.plan.karaoke);
    say("assistant", t("ai.fx.applied", { n: pending.lines.length }));
  }, [dispatch, onBeforeEdit, onKaraoke, pending, say, t]);

  const discardPlan = useCallback(() => {
    if (!pending) return;
    setPending(null);
    say("assistant", t("ai.fx.discarded"));
  }, [pending, say, t]);

  const cancel = useCallback(() => controller.current?.abort(), []);

  return { messages, status, busy: status !== null, run, cancel, agent, pending, applyPlan, discardPlan };
}
