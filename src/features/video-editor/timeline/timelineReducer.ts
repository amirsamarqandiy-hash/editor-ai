import { MIN_CLIP_DURATION, TRACKS, type Clip, type TimelineTracks, type Track } from "../types.ts";
import { clamp } from "./timelineMath.ts";
import { splitSpeed, type SpeedSetting } from "../effects/velocity/speedMath.ts";
import type { TransitionSetting } from "../effects/transitions/transitions.ts";
import type { EffectInstance } from "../effects/types";
import { cleanText, TEXT_MIN_DURATION, TEXT_SIZE, TEXT_Y, type TextItem } from "../effects/text/textTrack.ts";

/*
 * Timeline holati va o'zgarishlar tarixi (bekor qilish / qaytarish).
 * Har bir amal yangi holat yaratadi, eski holat tarixda saqlanadi.
 * Keyinchalik AI Director ham shu amallar orqali montajni o'zgartiradi.
 */

const HISTORY_LIMIT = 100;

/** Tarixda saqlanadigan hujjat: kliplar, effektlar va matn yo'lagi (hammasi Ctrl+Z bilan qaytariladi). */
export type EditorDoc = { tracks: TimelineTracks; effects: EffectInstance[]; texts: TextItem[] };

export type TimelineHistory = {
  past: EditorDoc[];
  present: EditorDoc;
  future: EditorDoc[];
  /** Ketma-ket bir xil parametrni surish (slayder) tarixda bitta qadam bo'lishi uchun. */
  lastKey?: string;
};

export type EffectAction =
  | { type: "effectAdd"; effect: EffectInstance }
  /** Bir nechta effektni bitta qadam bilan qo'shish (AI rejasi). */
  | { type: "effectAddMany"; effects: EffectInstance[] }
  | { type: "effectParams"; id: string; params: Record<string, number> }
  | { type: "effectToggle"; id: string }
  | { type: "effectRemove"; id: string }
  | { type: "effectMove"; id: string; direction: -1 | 1 };

/** Matn yo'lagi (401–404). */
export type TextAction =
  | { type: "textAdd"; item: TextItem }
  /** Bir elementning ketma-ket o'zgarishlari (yozish, slayder) tarixda bitta qadam. */
  | { type: "textUpdate"; id: string; patch: Partial<Omit<TextItem, "id">> }
  | { type: "textRemove"; id: string };

/** Oddiy amallar: hujjatni o'zgartiradi, tarixga bitta qadam bo'lib yoziladi va "batch" ichida ham ishlatiladi. */
export type EditAction =
  | { type: "add"; track: Track; clip: Clip; beforeClipId?: string }
  | { type: "remove"; clipId: string }
  | { type: "move"; clipId: string; direction: -1 | 1 }
  | { type: "reorder"; clipId: string; beforeClipId: string | null }
  | { type: "trim"; clipId: string; inPoint: number; outPoint: number; maxDuration: number }
  | { type: "split"; clipId: string; at: number; newId: string }
  | { type: "duplicate"; clipId: string; newId: string }
  /** Bitta klipni bir nechta klipga almashtirish (jimliklarni kesish, sahnalarga bo'lish, yangi fayl bilan almashtirish). */
  | { type: "replace"; clipId: string; clips: Clip[] }
  | { type: "volume"; clipId: string; volume: number }
  /** Butun timeline'ni almashtirish (AI montaj). Bitta amal sifatida tarixga yoziladi: Ctrl+Z bilan qaytariladi. */
  | { type: "set"; tracks: TimelineTracks }
  /** Tezlik effekti: bir yoki bir nechta video klipga (null — oddiy tezlikka qaytarish). */
  | { type: "speed"; clipIds: string[]; speed: SpeedSetting | null }
  /** O'tish: klip(lar) oxiriga (null — olib tashlash). */
  | { type: "transition"; clipIds: string[]; transition: TransitionSetting | null }
  | EffectAction
  | TextAction;

export type TimelineAction =
  | EditAction
  | { type: "removeMedia"; mediaId: string }
  /** Saqlangan loyihani ochish: tarix tozalanadi. */
  | { type: "load"; tracks: TimelineTracks; effects?: EffectInstance[]; texts?: TextItem[] }
  | { type: "undo" }
  | { type: "redo" }
  /** Bir nechta amal ketma-ket, tarixda BITTA qadam (AI effekt rejasi): Ctrl+Z hammasini birga qaytaradi. */
  | { type: "batch"; actions: EditAction[] };

export const EMPTY_TRACKS: TimelineTracks = { video: [], audio1: [], audio2: [], audio3: [] };

export function initialHistory(): TimelineHistory {
  return { past: [], present: { tracks: EMPTY_TRACKS, effects: [], texts: [] }, future: [] };
}

export function findClip(tracks: TimelineTracks, clipId: string): { track: Track; index: number; clip: Clip } | null {
  for (const track of TRACKS) {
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
      let next = tracks;
      for (const track of TRACKS) {
        const list = tracks[track].filter((c) => c.mediaId !== action.mediaId);
        if (list.length !== tracks[track].length) next = updateTrack(next, track, list);
      }
      return next;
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
      // Tezlik egri chizig'i ham ikkiga bo'linadi: har bo'lak o'z qismini saqlaydi, timeline'dagi joy o'zgarmaydi
      const [first, second] = clip.speed ? splitSpeed(clip.speed, clip.outPoint - clip.inPoint, action.at - clip.inPoint) : [undefined, undefined];
      // O'tish klip OXIRIDA turadi: kesilganda ikkinchi bo'lakda qoladi
      const head: Clip = { ...clip, outPoint: action.at, speed: first };
      delete head.transition;
      list.splice(found.index, 1, head, { ...clip, id: action.newId, inPoint: action.at, speed: second });
      return updateTrack(tracks, found.track, list);
    }
    case "duplicate": {
      const found = findClip(tracks, action.clipId);
      if (!found) return tracks;
      const list = [...tracks[found.track]];
      list.splice(found.index + 1, 0, { ...found.clip, id: action.newId });
      return updateTrack(tracks, found.track, list);
    }
    case "replace": {
      const found = findClip(tracks, action.clipId);
      if (!found || action.clips.length === 0) return tracks;
      const list = [...tracks[found.track]];
      list.splice(found.index, 1, ...action.clips);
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
    case "set":
      return action.tracks;
    case "transition": {
      const ids = new Set(action.clipIds);
      let changed = false;
      const video = tracks.video.map((clip) => {
        if (!ids.has(clip.id)) return clip;
        changed = true;
        const next = { ...clip };
        if (action.transition) next.transition = action.transition;
        else delete next.transition;
        return next;
      });
      return changed ? { ...tracks, video } : tracks;
    }
    case "speed": {
      const ids = new Set(action.clipIds);
      let changed = false;
      const video = tracks.video.map((clip) => {
        if (!ids.has(clip.id)) return clip;
        changed = true;
        if (!action.speed) {
          const rest = { ...clip };
          delete rest.speed;
          return rest;
        }
        return { ...clip, speed: action.speed };
      });
      return changed ? { ...tracks, video } : tracks;
    }
    default:
      return tracks;
  }
}

const clipIds = (tracks: TimelineTracks) => new Set(TRACKS.flatMap((track) => tracks[track].map((clip) => clip.id)));

/** Klip o'chirilsa, unga bog'langan effektlar ham olib tashlanadi; bo'linsa yoki nusxalansa, yangi bo'lakka ham o'tadi. */
function syncEffects(effects: EffectInstance[], action: TimelineAction, tracks: TimelineTracks): EffectInstance[] {
  let next = effects;
  if ((action.type === "split" || action.type === "duplicate" || action.type === "replace") && tracks !== undefined) {
    const targets = action.type === "replace" ? action.clips.map((clip) => clip.id).filter((id) => id !== action.clipId) : [action.newId];
    const own = effects.filter((effect) => effect.scope.kind === "clip" && effect.scope.clipId === action.clipId);
    const copies = targets.flatMap((clipId) => own.map((effect) => ({ ...effect, id: crypto.randomUUID(), scope: { kind: "clip" as const, clipId } })));
    if (copies.length) next = [...next, ...copies];
  }
  const alive = clipIds(tracks);
  const kept = next.filter((effect) => effect.scope.kind === "all" || alive.has(effect.scope.clipId));
  return kept.length === next.length ? next : kept;
}

function applyEffect(effects: EffectInstance[], action: EffectAction): EffectInstance[] {
  const index = "id" in action ? effects.findIndex((effect) => effect.id === action.id) : -1;
  switch (action.type) {
    case "effectAdd":
      return [...effects, action.effect];
    case "effectAddMany":
      return action.effects.length ? [...effects, ...action.effects] : effects;
    case "effectParams": {
      if (index < 0) return effects;
      const list = [...effects];
      list[index] = { ...list[index], params: { ...list[index].params, ...action.params } };
      return list;
    }
    case "effectToggle": {
      if (index < 0) return effects;
      const list = [...effects];
      list[index] = { ...list[index], enabled: !list[index].enabled };
      return list;
    }
    case "effectRemove":
      return index < 0 ? effects : effects.filter((effect) => effect.id !== action.id);
    case "effectMove": {
      const target = index + action.direction;
      if (index < 0 || target < 0 || target >= effects.length) return effects;
      const list = [...effects];
      [list[index], list[target]] = [list[target], list[index]];
      return list;
    }
  }
}

const isEffectAction = (action: TimelineAction): action is EffectAction => action.type.startsWith("effect");
const isTextAction = (action: TimelineAction): action is TextAction => action.type.startsWith("text");

/** Matn o'zgarishi: qiymatlar chegaraga keltiriladi, noto'g'ri bo'lsa — o'zgarishsiz. */
function applyText(texts: TextItem[], action: TextAction): TextItem[] {
  if (action.type === "textAdd") return [...texts, action.item];
  const index = texts.findIndex((item) => item.id === action.id);
  if (index < 0) return texts;
  if (action.type === "textRemove") return texts.filter((item) => item.id !== action.id);
  const old = texts[index];
  const next: TextItem = { ...old, ...action.patch, id: old.id };
  next.text = cleanText(next.text);
  next.start = Math.max(0, next.start);
  next.end = Math.max(next.start + TEXT_MIN_DURATION, next.end);
  next.y = Math.min(TEXT_Y.max, Math.max(TEXT_Y.min, next.y));
  next.size = Math.min(TEXT_SIZE.max, Math.max(TEXT_SIZE.min, next.size));
  if ((Object.keys(next) as (keyof TextItem)[]).every((key) => next[key] === old[key])) return texts;
  const list = [...texts];
  list[index] = next;
  return list;
}

/** Bitta oddiy amalni hujjatga qo'llaydi. O'zgarish bo'lmasa, aynan o'sha obyektni qaytaradi. */
function applyDoc(doc: EditorDoc, action: EditAction): EditorDoc {
  if (isTextAction(action)) {
    const texts = applyText(doc.texts, action);
    return texts === doc.texts ? doc : { ...doc, texts };
  }
  if (isEffectAction(action)) {
    const effects = applyEffect(doc.effects, action);
    return effects === doc.effects ? doc : { ...doc, effects };
  }
  const tracks = apply(doc.tracks, action);
  return tracks === doc.tracks ? doc : { ...doc, tracks, effects: syncEffects(doc.effects, action, tracks) };
}

export function timelineReducer(state: TimelineHistory, action: TimelineAction): TimelineHistory {
  if (action.type === "load") return { past: [], present: { tracks: action.tracks, effects: syncEffects(action.effects ?? [], action, action.tracks), texts: action.texts ?? [] }, future: [] };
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
    const purge = (doc: EditorDoc): EditorDoc => {
      const tracks = apply(doc.tracks, action);
      return tracks === doc.tracks ? doc : { ...doc, tracks, effects: syncEffects(doc.effects, action, tracks) };
    };
    return { past: state.past.map(purge), present: purge(state.present), future: state.future.map(purge) };
  }

  const next = action.type === "batch" ? action.actions.reduce(applyDoc, state.present) : applyDoc(state.present, action);
  if (next === state.present) return state;
  // Slayderni surish: bir xil effekt parametrining ketma-ket o'zgarishi bitta qadam
  const key = action.type === "effectParams" ? `params:${action.id}` : action.type === "textUpdate" ? `text:${action.id}` : undefined;
  if (key && key === state.lastKey) return { ...state, present: next, future: [] };
  return {
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
    lastKey: key,
  };
}
