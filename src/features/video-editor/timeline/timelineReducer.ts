import { MIN_CLIP_DURATION, type Clip, type TimelineTracks, type Track } from "../types";
import { clamp } from "./timelineMath";

/*
 * Timeline holati va o'zgarishlar tarixi (bekor qilish / qaytarish).
 * Har bir amal yangi holat yaratadi, eski holat tarixda saqlanadi.
 * Keyinchalik AI Director ham shu amallar orqali montajni o'zgartiradi.
 */

const HISTORY_LIMIT = 100;

export type TimelineHistory = {
  past: TimelineTracks[];
  present: TimelineTracks;
  future: TimelineTracks[];
};

export type TimelineAction =
  | { type: "add"; track: Track; clip: Clip; beforeClipId?: string }
  | { type: "remove"; clipId: string }
  | { type: "removeMedia"; mediaId: string }
  | { type: "move"; clipId: string; direction: -1 | 1 }
  | { type: "reorder"; clipId: string; beforeClipId: string | null }
  | { type: "trim"; clipId: string; inPoint: number; outPoint: number; maxDuration: number }
  | { type: "split"; clipId: string; at: number; newId: string }
  | { type: "duplicate"; clipId: string; newId: string }
  | { type: "volume"; clipId: string; volume: number }
  | { type: "undo" }
  | { type: "redo" };

export const EMPTY_TRACKS: TimelineTracks = { video: [], audio: [] };

export function initialHistory(): TimelineHistory {
  return { past: [], present: EMPTY_TRACKS, future: [] };
}

export function findClip(tracks: TimelineTracks, clipId: string): { track: Track; index: number; clip: Clip } | null {
  for (const track of ["video", "audio"] as const) {
    const index = tracks[track].findIndex((clip) => clip.id === clipId);
    if (index >= 0) return { track, index, clip: tracks[track][index] };
  }
  return null;
}

function updateTrack(tracks: TimelineTracks, track: Track, clips: Clip[]): TimelineTracks {
  return { ...tracks, [track]: clips };
}

/** Bitta amalni bajaradi. O'zgarish bo'lmasa, aynan o'sha obyektni qaytaradi. */
function apply(tracks: TimelineTracks, action: TimelineAction): TimelineTracks {
  switch (action.type) {
    case "add": {
      const list = [...tracks[action.track]];
      const at = action.beforeClipId ? list.findIndex((c) => c.id === action.beforeClipId) : -1;
      list.splice(at >= 0 ? at : list.length, 0, action.clip);
      return updateTrack(tracks, action.track, list);
    }
    case "remove": {
      const found = findClip(tracks, action.clipId);
      if (!found) return tracks;
      return updateTrack(tracks, found.track, tracks[found.track].filter((c) => c.id !== action.clipId));
    }
    case "removeMedia": {
      const video = tracks.video.filter((c) => c.mediaId !== action.mediaId);
      const audio = tracks.audio.filter((c) => c.mediaId !== action.mediaId);
      if (video.length === tracks.video.length && audio.length === tracks.audio.length) return tracks;
      return { video, audio };
    }
    case "move": {
      const found = findClip(tracks, action.clipId);
      if (!found) return tracks;
      const next = found.index + action.direction;
      const list = [...tracks[found.track]];
      if (next < 0 || next >= list.length) return tracks;
      [list[found.index], list[next]] = [list[next], list[found.index]];
      return updateTrack(tracks, found.track, list);
    }
    case "reorder": {
      const found = findClip(tracks, action.clipId);
      if (!found || action.clipId === action.beforeClipId) return tracks;
      const list = tracks[found.track].filter((c) => c.id !== action.clipId);
      const at = action.beforeClipId ? list.findIndex((c) => c.id === action.beforeClipId) : -1;
      list.splice(at >= 0 ? at : list.length, 0, found.clip);
      return updateTrack(tracks, found.track, list);
    }
    case "trim": {
      const found = findClip(tracks, action.clipId);
      if (!found) return tracks;
      const inPoint = clamp(action.inPoint, 0, action.maxDuration - MIN_CLIP_DURATION);
      const outPoint = clamp(action.outPoint, inPoint + MIN_CLIP_DURATION, action.maxDuration);
      if (inPoint === found.clip.inPoint && outPoint === found.clip.outPoint) return tracks;
      const list = [...tracks[found.track]];
      list[found.index] = { ...found.clip, inPoint, outPoint };
      return updateTrack(tracks, found.track, list);
    }
    case "split": {
      const found = findClip(tracks, action.clipId);
      if (!found) return tracks;
      const { clip } = found;
      if (action.at <= clip.inPoint + MIN_CLIP_DURATION || action.at >= clip.outPoint - MIN_CLIP_DURATION) return tracks;
      const list = [...tracks[found.track]];
      list.splice(found.index, 1, { ...clip, outPoint: action.at }, { ...clip, id: action.newId, inPoint: action.at });
      return updateTrack(tracks, found.track, list);
    }
    case "duplicate": {
      const found = findClip(tracks, action.clipId);
      if (!found) return tracks;
      const list = [...tracks[found.track]];
      list.splice(found.index + 1, 0, { ...found.clip, id: action.newId });
      return updateTrack(tracks, found.track, list);
    }
    case "volume": {
      const found = findClip(tracks, action.clipId);
      if (!found) return tracks;
      const volume = clamp(action.volume, 0, 1);
      if (volume === found.clip.volume) return tracks;
      const list = [...tracks[found.track]];
      list[found.index] = { ...found.clip, volume };
      return updateTrack(tracks, found.track, list);
    }
    case "undo":
    case "redo":
      return tracks;
  }
}

export function timelineReducer(state: TimelineHistory, action: TimelineAction): TimelineHistory {
  if (action.type === "undo") {
    if (state.past.length === 0) return state;
    return {
      past: state.past.slice(0, -1),
      present: state.past[state.past.length - 1],
      future: [state.present, ...state.future],
    };
  }
  if (action.type === "redo") {
    if (state.future.length === 0) return state;
    return {
      past: [...state.past, state.present],
      present: state.future[0],
      future: state.future.slice(1),
    };
  }
  if (action.type === "removeMedia") {
    // Fayl kutubxonadan butunlay olib tashlanganda, uni tarixdan ham tozalaymiz:
    // aks holda "bekor qilish" mavjud bo'lmagan faylga ishora qiluvchi klipni qaytarib qo'yardi.
    const purge = (tracks: TimelineTracks) => apply(tracks, action);
    return { past: state.past.map(purge), present: purge(state.present), future: state.future.map(purge) };
  }
  const next = apply(state.present, action);
  if (next === state.present) return state;
  return {
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
  };
}
