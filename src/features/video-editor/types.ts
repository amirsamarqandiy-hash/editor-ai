import type { TransitionSetting } from "./effects/transitions/transitions.ts";
import type { SpeedSetting } from "./effects/velocity/speedMath.ts";
import type { TranslationKey } from "../../i18n/uz";

/* Video Editor'ning asosiy ma'lumot turlari. */

export type MediaKind = "video" | "audio";

/** processing — fayl tekshirilmoqda; ready — ishlatish mumkin; error — ochib bo'lmadi. */
export type MediaStatus = "processing" | "ready" | "error";

export type MediaItem = {
  id: string;
  name: string;
  kind: MediaKind;
  file: File;
  /** Brauzer xotirasidagi vaqtinchalik havola (blob:). Fayl serverga yuborilmaydi. */
  url: string;
  size: number;
  status: MediaStatus;
  errorKey?: TranslationKey;
  /** Soniyada. Tekshiruv tugamaguncha 0. */
  duration: number;
  width?: number;
  height?: number;
  /** Kichik rasm (JPEG data URL). */
  thumbnail?: string;
};

export const AUDIO_TRACKS = ["audio1", "audio2", "audio3"] as const;
export type AudioTrack = (typeof AUDIO_TRACKS)[number];
export type Track = "video" | AudioTrack;
export const TRACKS: readonly Track[] = ["video", ...AUDIO_TRACKS];

/**
 * Timeline'dagi klip. Kliplar har bir yo'lakda ketma-ket, bo'shliqsiz joylashadi.
 * inPoint/outPoint — manba fayldan qaysi qism olinishi (soniyada).
 */
export type Clip = {
  id: string;
  mediaId: string;
  inPoint: number;
  outPoint: number;
  /** 0 dan 1 gacha. */
  volume: number;
  /** Tezlik effekti (001–004), faqat video yo'lagida. Yo'q bo'lsa — oddiy tezlik. */
  speed?: SpeedSetting;
  /** Shu klip OXIRIDAGI o'tish (keyingi klipga), faqat video yo'lagida. */
  transition?: TransitionSetting;
};

export type TimelineTracks = Record<Track, Clip[]>;

export const RATIOS = ["16:9", "9:16", "1:1"] as const;
export type Ratio = (typeof RATIOS)[number];

export const RESOLUTIONS = ["720p", "1080p", "2160p"] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

export const FPS_OPTIONS = [24, 30, 60] as const;
export type Fps = (typeof FPS_OPTIONS)[number];

export type ExportSettings = {
  resolution: Resolution;
  fps: Fps;
  quality: "standard" | "high";
};

/** Klipning eng qisqa uzunligi (soniya). */
export const MIN_CLIP_DURATION = 0.2;

/** Bitta subtitr qatori (vaqt — timeline bo'yicha, soniyada). */
export type SubtitleCue = { id: string; start: number; end: number; text: string };

/** Subtitr ko'rinishi: oddiy, sakrab chiqadigan, rangli quti, neon nur yoki karaoke (405: so'zlar birin-ketin yonadi). */
export type SubtitlePreset = "plain" | "pop" | "box" | "glow" | "karaoke";
export type SubtitleStyle = { preset: SubtitlePreset; color: string };
export const SUBTITLE_PRESETS: SubtitlePreset[] = ["plain", "pop", "box", "glow", "karaoke"];
export const SUBTITLE_COLORS = ["#ffd60a", "#ffffff", "#ff2d55", "#34c759", "#22d3ee", "#a855f7"];
export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = { preset: "plain", color: "#ffd60a" };
