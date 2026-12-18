import type { TranslationKey } from "../../../i18n/uz";
import type { MediaKind } from "../types";

/*
 * Fayl turini va hajmini tekshirish.
 * Windows ba'zi formatlar (masalan, MKV) uchun turini bermaydi, shuning uchun fayl kengaytmasi ham tekshiriladi.
 */

export const VIDEO_EXTENSIONS = ["mp4", "mov", "webm", "mkv", "m4v"] as const;
export const AUDIO_EXTENSIONS = ["mp3", "wav", "m4a", "aac", "ogg", "oga", "opus", "flac", "weba"] as const;

export const SIZE_LIMITS: Record<MediaKind, number> = {
  video: 2 * 1024 ** 3, // 2 GB
  audio: 300 * 1024 ** 2, // 300 MB
};

export const VIDEO_ACCEPT = ["video/*", ...VIDEO_EXTENSIONS.map((ext) => `.${ext}`)].join(",");
export const AUDIO_ACCEPT = ["audio/*", ...AUDIO_EXTENSIONS.map((ext) => `.${ext}`), VIDEO_ACCEPT].join(",");

export type ValidationResult =
  | { ok: true; kind: MediaKind }
  | { ok: false; errorKey: TranslationKey; vars?: Record<string, string | number> };

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function detectKind(file: File): MediaKind | null {
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  const ext = extensionOf(file.name);
  if ((VIDEO_EXTENSIONS as readonly string[]).includes(ext)) return "video";
  if ((AUDIO_EXTENSIONS as readonly string[]).includes(ext)) return "audio";
  return null;
}

/** `only` berilsa, faqat shu turdagi fayl qabul qilinadi (masalan, "Audio qo'shish" tugmasi). */
export function validateFile(file: File, only?: MediaKind): ValidationResult {
  const detected = detectKind(file);
  // "Audio" uchun video ham tanlash mumkin: undan faqat ovozi olinadi
  const kind = only === "audio" && detected === "video" ? "audio" : detected;
  if (!kind) return { ok: false, errorKey: "import.error.format" };
  if (only && kind !== only) return { ok: false, errorKey: only === "audio" ? "import.error.audioOnly" : "import.error.videoOnly" };
  if (file.size === 0) return { ok: false, errorKey: "import.error.empty" };
  const limit = SIZE_LIMITS[detected ?? kind];
  if (file.size > limit) {
    return { ok: false, errorKey: "import.error.size", vars: { limit: formatBytes(limit) } };
  }
  return { ok: true, kind };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}
