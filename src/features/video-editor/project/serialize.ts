import {
  FPS_OPTIONS,
  MIN_CLIP_DURATION,
  RATIOS,
  RESOLUTIONS,
  TRACKS,
  type Clip,
  type ExportSettings,
  type MediaItem,
  type MediaKind,
  type Ratio,
  type SubtitleCue,
  type SubtitleStyle,
  DEFAULT_SUBTITLE_STYLE,
  SUBTITLE_PRESETS,
  type TimelineTracks,
} from "../types";
import { EMPTY_TRACKS } from "../timeline/timelineReducer";
import { clipDuration } from "../timeline/timelineMath";
import { parseSpeed } from "../effects/velocity/speedMath.ts";
import { cleanParams, getEffect } from "../effects/catalog";
import type { EffectInstance } from "../effects/types";
import { parseTransition } from "../effects/transitions/transitions.ts";
import { parseTextItems, type TextItem } from "../effects/text/textTrack.ts";
import { isObject, MEDIA_ID, MIME, number } from "../../projects/validate";

/*
 * Video loyihasini saqlash va qayta o'qish uchun ma'lumot shakli.
 * Serverdan kelgan ma'lumotga ishonilmaydi: har bir maydon tekshiriladi, noto'g'rilari tashlab yuboriladi.
 */

export const PROJECT_VERSION = 1;

const THUMB = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export type SavedMedia = {
  id: string;
  name: string;
  kind: MediaKind;
  size: number;
  mime: string;
  duration: number;
  width?: number;
  height?: number;
  thumbnail?: string;
};

export type VideoProjectData = {
  version: typeof PROJECT_VERSION;
  ratio: Ratio;
  exportSettings: ExportSettings;
  subtitlesOn: boolean;
  subtitleStyle: SubtitleStyle;
  cues: SubtitleCue[];
  tracks: TimelineTracks;
  effects: EffectInstance[];
  /** Matn yo'lagi (401–404). Eski loyihalarda yo'q — bo'sh ro'yxat. */
  texts: TextItem[];
  media: SavedMedia[];
};

export type VideoProjectState = Omit<VideoProjectData, "version" | "media">;

// ---------- Saqlash ----------
export function buildProjectData(state: VideoProjectState, media: MediaItem[]): VideoProjectData {
  return {
    version: PROJECT_VERSION,
    ...state,
    media: media
      .filter((item) => item.status === "ready")
      .map((item) => ({
        id: item.id,
        name: item.name,
        kind: item.kind,
        size: item.size,
        mime: item.file.type,
        duration: item.duration,
        width: item.width,
        height: item.height,
        thumbnail: item.thumbnail,
      })),
  };
}

/** "Loyihalarim" kartasi uchun qisqa ma'lumot. */
export function buildSummary(data: VideoProjectData) {
  const clips = TRACKS.reduce((sum, track) => sum + data.tracks[track].length, 0);
  const lengths = TRACKS.map((track) => data.tracks[track].reduce((sum, clip) => sum + clipDuration(clip), 0));
  const firstVideo = data.tracks.video[0];
  const cover = data.media.find((item) => item.id === firstVideo?.mediaId) ?? data.media.find((item) => item.kind === "video");
  return {
    clips,
    duration: Math.max(0, ...lengths),
    thumbnail: cover?.thumbnail && cover.thumbnail.length < 150_000 ? cover.thumbnail : undefined,
  };
}

// ---------- O'qish (tekshiruv bilan) ----------
function parseMedia(value: unknown): SavedMedia[] {
  if (!Array.isArray(value)) return [];
  const result: SavedMedia[] = [];
  const seen = new Set<string>();
  for (const item of value.slice(0, 60)) {
    if (!isObject(item)) continue;
    const { id, name, kind } = item;
    const duration = number(item.duration, 0.01, 86400);
    if (typeof id !== "string" || !MEDIA_ID.test(id) || seen.has(id)) continue;
    if (typeof name !== "string" || name.length === 0 || name.length > 260) continue;
    if ((kind !== "video" && kind !== "audio") || duration === null) continue;
    seen.add(id);
    result.push({
      id,
      name,
      kind,
      size: number(item.size, 0, 2 ** 40) ?? 0,
      mime: typeof item.mime === "string" && MIME.test(item.mime) ? item.mime : "",
      duration,
      width: number(item.width, 1, 20000) ?? undefined,
      height: number(item.height, 1, 20000) ?? undefined,
      thumbnail: typeof item.thumbnail === "string" && item.thumbnail.length < 200_000 && THUMB.test(item.thumbnail) ? item.thumbnail : undefined,
    });
  }
  return result;
}

function parseTracks(value: unknown, media: SavedMedia[]): TimelineTracks {
  const durations = new Map(media.map((item) => [item.id, item.duration]));
  const tracks: TimelineTracks = { ...EMPTY_TRACKS };
  if (!isObject(value)) return tracks;
  const ids = new Set<string>();
  for (const track of TRACKS) {
    const list = value[track];
    if (!Array.isArray(list)) continue;
    const clips: Clip[] = [];
    for (const item of list.slice(0, 500)) {
      if (!isObject(item) || typeof item.id !== "string" || item.id.length === 0 || item.id.length > 64 || ids.has(item.id)) continue;
      const maxDuration = typeof item.mediaId === "string" ? durations.get(item.mediaId) : undefined;
      if (maxDuration === undefined) continue;
      const inPoint = number(item.inPoint, 0, maxDuration);
      const outPoint = number(item.outPoint, 0, maxDuration);
      const volume = number(item.volume, 0, 1);
      if (inPoint === null || outPoint === null || volume === null || outPoint - inPoint < MIN_CLIP_DURATION - 1e-6) continue;
      ids.add(item.id);
      const speed = track === "video" ? parseSpeed(item.speed) : null;
      const transition = track === "video" ? parseTransition(item.transition) : null;
      clips.push({ id: item.id, mediaId: item.mediaId as string, inPoint, outPoint, volume, ...(speed ? { speed } : {}), ...(transition ? { transition } : {}) });
    }
    tracks[track] = clips;
  }
  return tracks;
}

/** Effektlar: noma'lum ID tashlanadi, parametrlar chegaraga keltiriladi (eski loyihalarda maydon yo'q — bo'sh ro'yxat). */
function parseEffects(value: unknown): EffectInstance[] {
  if (!Array.isArray(value)) return [];
  const result: EffectInstance[] = [];
  for (const item of value.slice(0, 200)) {
    if (!isObject(item) || typeof item.id !== "string" || typeof item.effectId !== "number" || !isObject(item.scope)) continue;
    const effect = getEffect(item.effectId);
    if (!effect || effect.status !== "ready" || effect.engine !== "webgl+ffmpeg") continue;
    const scope = item.scope.kind === "clip" && typeof item.scope.clipId === "string" ? { kind: "clip" as const, clipId: item.scope.clipId } : { kind: "all" as const };
    result.push({ id: item.id.slice(0, 64), effectId: effect.id, scope, params: cleanParams(effect, item.params), enabled: item.enabled !== false });
  }
  return result;
}

/** Eski loyihalarda bu maydon yo'q: standart ko'rinish olinadi. */
function parseSubtitleStyle(value: unknown): SubtitleStyle {
  if (!isObject(value)) return DEFAULT_SUBTITLE_STYLE;
  const preset = SUBTITLE_PRESETS.find((item) => item === value.preset) ?? DEFAULT_SUBTITLE_STYLE.preset;
  const color = typeof value.color === "string" && /^#[0-9a-f]{6}$/i.test(value.color) ? value.color : DEFAULT_SUBTITLE_STYLE.color;
  return { preset, color };
}

function parseCues(value: unknown): SubtitleCue[] {
  if (!Array.isArray(value)) return [];
  const cues: SubtitleCue[] = [];
  for (const item of value.slice(0, 1500)) {
    if (!isObject(item) || typeof item.id !== "string" || typeof item.text !== "string" || item.text.length > 200) continue;
    const start = number(item.start, 0, 1800);
    const end = number(item.end, 0, 1800);
    if (start === null || end === null || end < start) continue;
    cues.push({ id: item.id.slice(0, 64), start, end, text: item.text });
  }
  return cues;
}

/** Noto'g'ri yoki begona versiyadagi ma'lumot uchun `null`. */
export function parseProjectData(raw: unknown): (VideoProjectState & { media: SavedMedia[] }) | null {
  if (!isObject(raw) || raw.version !== PROJECT_VERSION) return null;
  const media = parseMedia(raw.media);
  const settings = isObject(raw.exportSettings) ? raw.exportSettings : {};
  const resolution = RESOLUTIONS.find((value) => value === settings.resolution) ?? "1080p";
  const fps = FPS_OPTIONS.find((value) => value === settings.fps) ?? 30;
  return {
    ratio: RATIOS.find((value) => value === raw.ratio) ?? "16:9",
    exportSettings: { resolution, fps, quality: settings.quality === "high" ? "high" : "standard" },
    subtitlesOn: raw.subtitlesOn === true,
    subtitleStyle: parseSubtitleStyle(raw.subtitleStyle),
    cues: parseCues(raw.cues),
    tracks: parseTracks(raw.tracks, media),
    effects: parseEffects(raw.effects),
    texts: parseTextItems(raw.texts),
    media,
  };
}

/** Fayli topilmagan media kliplardan tozalanadi. */
export function withoutMedia(tracks: TimelineTracks, missing: Set<string>): TimelineTracks {
  if (missing.size === 0) return tracks;
  const next = { ...tracks };
  for (const track of TRACKS) next[track] = tracks[track].filter((clip) => !missing.has(clip.mediaId));
  return next;
}
