/*
 * AI effekt buyruqlari (Effects Engine 3-bosqich).
 *
 * "101 va 102 ni 5-kadrga qo'sh", "302 ni hammasiga", "glitch ni olib tashla" kabi buyruqlardan
 * REJA tuziladi. Reja avval foydalanuvchiga ko'rsatiladi; faqat "Qo'llash" bosilganda timeline'ga
 * bitta "batch" amali (bitta Undo qadami) bo'lib yoziladi. AI hech narsani nazoratsiz qo'llamaydi.
 *
 * "Kadr" = timeline'dagi video klipning tartib raqami (1 dan boshlab).
 * Bu fayl brauzer API'sini ishlatmaydi: Node'da test qilish mumkin.
 */
import { cleanParams, getEffect, MAX_CHAIN, type EffectDef } from "../effects/catalog.ts";
import { chainFor, type EffectInstance } from "../effects/types.ts";
import { buildSpeed } from "../effects/velocity/speedMath.ts";
import { TRANSITION_DEFAULT } from "../effects/transitions/transitions.ts";
import { cleanText, isTextAnimation, newTextItem, type TextItem } from "../effects/text/textTrack.ts";
import { layoutTrack } from "../timeline/timelineMath.ts";
import { KARAOKE_EFFECT } from "../subtitles/karaoke.ts";
import type { EditAction } from "../timeline/timelineReducer";
import type { TimelineTracks } from "../types";

export type ClipTarget = { kind: "all" } | { kind: "last" } | { kind: "clips"; numbers: number[] };
export type EffectGroup = { ids: number[]; target: ClipTarget | null };
export type EffectCommand = {
  op: "add" | "remove";
  groups: EffectGroup[];
  /** Katalogda yo'q raqamlar (foydalanuvchiga halol aytiladi). */
  unknownIds: number[];
  /** "80%" yoki "kuchi 80" — intensity parametri bor effektlarga. */
  intensity: number | null;
  /** "3x" — tezlik effektlari (002/003) uchun. */
  speed: number | null;
  /** Qo'shtirnoq ichidagi matn — matn effektlari (401–404) uchun. */
  text: string | null;
};

/** Qo'shtirnoq ichidagi matn ("..." yoki «...»). O'zbekcha tutuq belgisi (') qo'shtirnoq hisoblanmaydi. */
const QUOTED = /["«“„]([^"«»“”„]{1,120})["»”“]/u;

// ---------- Matnni tushunish ----------

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’ʻʼ`´]/g, "'")
    .replace(/ё/g, "е");
}

/** Effekt nomlari (katalogdagi inglizcha nom + bir nechta aniq mahalliy so'z). */
const NAMES: Array<[RegExp, number]> = [
  [/speed ?ramp/, 1],
  [/slow ?motion|слоу ?мо/, 2],
  [/fast ?motion/, 3],
  [/smooth speed/, 4],
  [/glitch|глитч/, 101],
  [/rgb ?split/, 102],
  [/\bblur\b|блюр|размыт/, 103],
  [/\bshake\b|silkin|тряск/, 104],
  [/\bvhs\b/, 105],
  [/film ?grain|plyonka|зерно/, 106],
  [/zoom ?transition/, 201],
  [/\bflash\b|chaqnash|вспышк/, 202],
  [/\bspin\b/, 203],
  [/\bswipe\b/, 204],
  [/light ?leak/, 205],
  [/teal ?(?:&|and|va|и)? ?orange/, 302],
  [/vintage|vintaj|винтаж/, 303],
  [/black ?(?:&|and)? ?white|oq-? ?qora|черно-? ?бел/, 304],
  [/\bhdr\b/, 305],
  [/karaoke|караоке|animated subtitles?/, 405],
];
/** "cinematic" montaj uslubi ham bo'lishi mumkin: effekt deb faqat "effekt/rang/filtr" so'zi bilan olinadi. */
const CINEMATIC = /cinematic|kinematografik/;
const FX_WORD = /effekt|effect|эффект|filtr|filter|фильтр|\brang|color|colour|цвет/;

const REMOVE = /olib tashla|olib tashlash|o'chir|remove|delete|убер|удал|сними|снять|отключи/;
const TARGET_WORD = /kadr|klip|clip|sahna|scene|shot|кадр|клип|сцен|фрагмент/gu;
const ALL_WORDS = /hamma|barcha|butun video|har bir|\ball\b|every|whole video|все(?:х|м|му)?(?!\p{L})|каждо/gu;
const LAST_WORDS = /oxirgi|\blast\b|последн/gu;
const FIRST_WORDS = /birinchi|\bfirst\b|перв/gu;
/** Klip raqamlari orasidagi bog'lovchilar: "1, 3 va 5", "2-4", "2 dan 4 gacha", "с 2 по 4". */
const TAIL = /(?:[\d\s,\-–]|(?<!\p{L})(?:va|and|dan|gacha|to|chi|inchi|и|до|по|с)(?!\p{L}))*$/u;
const RANGE_SEP = /-|–|dan|до|по|to/u;

type Token = { at: number; kind: "id"; id: number } | { at: number; kind: "target"; target: ClipTarget };

/** Klip raqamlari ro'yxatini "tail" matnidan oladi (oxiridan boshlab, 3 xonali son — effekt — uchraguncha). */
function numbersFromTail(tail: string): number[] {
  const found = [...tail.matchAll(/\d+/g)].map((match) => ({ value: match[0], at: match.index }));
  const chosen: typeof found = [];
  for (let i = found.length - 1; i >= 0 && found[i].value.length <= 2; i -= 1) chosen.unshift(found[i]);
  const result: number[] = [];
  for (let i = 0; i < chosen.length; i += 1) {
    const value = Number(chosen[i].value);
    const prev = chosen[i - 1];
    const between = prev ? tail.slice(prev.at + prev.value.length, chosen[i].at) : "";
    if (prev && RANGE_SEP.test(between) && value > Number(prev.value) && value - Number(prev.value) <= 50) {
      for (let n = Number(prev.value) + 1; n <= value; n += 1) result.push(n);
    } else result.push(value);
  }
  return [...new Set(result)].filter((n) => n >= 1);
}

function targetAt(text: string, at: number, end: number): ClipTarget | null {
  const before = text.slice(Math.max(0, at - 40), at);
  const near = text.slice(Math.max(0, at - 16), at);
  if (new RegExp(ALL_WORDS.source, "u").test(near)) return { kind: "all" };
  if (new RegExp(LAST_WORDS.source, "u").test(near)) return { kind: "last" };
  if (new RegExp(FIRST_WORDS.source, "u").test(near)) return { kind: "clips", numbers: [1] };
  const tail = TAIL.exec(before)?.[0] ?? "";
  const numbers = numbersFromTail(tail);
  if (numbers.length > 0) return { kind: "clips", numbers };
  // "кадр 5", "clip 2-4", "клип №3"
  const after = /^\S*\s*(?:№|#)?\s*(\d{1,2})(?!\d)(?:\s*(?:-|–|до|по|to)\s*(\d{1,2})(?!\d))?/u.exec(text.slice(end, end + 24));
  if (after) {
    const from = Number(after[1]);
    const to = after[2] ? Number(after[2]) : from;
    const list: number[] = [];
    for (let n = from; n <= Math.min(to, from + 50); n += 1) list.push(n);
    if (list.length > 0 && from >= 1) return { kind: "clips", numbers: list };
  }
  return null;
}

/** Buyruqdan effekt topshirig'ini ajratadi. Effekt tilga olinmagan bo'lsa — null. */
export function parseEffectCommand(input: string): EffectCommand | null {
  const quoted = QUOTED.exec(input);
  // Qo'shtirnoq ichi raqam yoki kadr deb o'qilmasligi uchun o'rni bo'sh joy bilan almashtiriladi
  const text = normalize(input).replace(QUOTED, (match) => " ".repeat(match.length));
  const tokens: Token[] = [];
  const unknownIds: number[] = [];

  for (const match of text.matchAll(/(?<![\d.,])(\d{3})(?![\d.,]|\s*(?:p\b|%|x\b|х\b|s\b|soniya|sekund|sek|сек|bpm|fps|mb|мб|kb))/gu)) {
    const id = Number(match[1]);
    if (getEffect(id)) tokens.push({ at: match.index, kind: "id", id });
    else unknownIds.push(id);
  }
  const hasFxWord = FX_WORD.test(text);
  for (const [pattern, id] of hasFxWord ? [...NAMES, [CINEMATIC, 301] as [RegExp, number]] : NAMES) {
    const match = new RegExp(pattern.source, "u").exec(text);
    if (match) tokens.push({ at: match.index, kind: "id", id });
  }
  if (tokens.length === 0 && !(unknownIds.length > 0 && hasFxWord)) return null;

  for (const match of text.matchAll(TARGET_WORD)) {
    const target = targetAt(text, match.index, match.index + match[0].length);
    if (target) tokens.push({ at: match.index, kind: "target", target });
  }
  // "hammasiga", "oxirgisiga" — "kadr" so'zisiz ham
  for (const [pattern, target] of [
    [ALL_WORDS, { kind: "all" }],
    [LAST_WORDS, { kind: "last" }],
  ] as Array<[RegExp, ClipTarget]>) {
    for (const match of text.matchAll(pattern)) {
      const covered = tokens.some((token) => token.kind === "target" && token.at > match.index && token.at - match.index <= 16);
      if (!covered) tokens.push({ at: match.index, kind: "target", target });
    }
  }
  tokens.sort((a, b) => a.at - b.at);

  // Guruhlash: effektlar to'planadi, keyingi nishon ularga beriladi ("101 va 102 ni 5-kadrga, 302 ni hammasiga")
  const groups: EffectGroup[] = [];
  let pending: number[] = [];
  let looseTarget: ClipTarget | null = null;
  for (const token of tokens) {
    if (token.kind === "id") {
      if (!pending.includes(token.id)) pending.push(token.id);
    } else if (pending.length > 0) {
      groups.push({ ids: pending, target: token.target });
      pending = [];
    } else looseTarget = token.target;
  }
  if (pending.length > 0) groups.push({ ids: pending, target: looseTarget });

  const intensity = /(\d{1,3})\s*%/.exec(text) ?? /(?:kuchi|kuch|intensity|сила|силу)\s*(\d{1,3})(?!\d)/u.exec(text);
  const speed = /(\d+(?:[.,]\d+)?)\s*(?:x|х|marta|barobar|раз)(?!\p{L})/u.exec(text);
  return {
    op: REMOVE.test(text) ? "remove" : "add",
    groups,
    unknownIds: [...new Set(unknownIds)],
    intensity: intensity ? Number(intensity[1]) : null,
    speed: speed ? Number(speed[1].replace(",", ".")) : null,
    text: quoted && cleanText(quoted[1]).trim() ? cleanText(quoted[1]).trim() : null,
  };
}

/** OpenAI agentining "effects" amalini (serverda tekshirilgan) shu topshiriq shakliga keltiradi. */
export function commandFromAction(action: Record<string, unknown>): EffectCommand | null {
  if (action.type !== "effects" || !Array.isArray(action.groups)) return null;
  const groups: EffectGroup[] = [];
  const unknownIds: number[] = [];
  for (const raw of action.groups) {
    if (typeof raw !== "object" || raw === null) continue;
    const group = raw as { ids?: unknown; clips?: unknown };
    const ids = Array.isArray(group.ids) ? group.ids.filter((id): id is number => Number.isInteger(id)) : [];
    const known = ids.filter((id) => getEffect(id));
    unknownIds.push(...ids.filter((id) => !getEffect(id)));
    if (known.length === 0) continue;
    const clips = group.clips;
    const target: ClipTarget | null =
      clips === "all" ? { kind: "all" } : clips === "last" ? { kind: "last" } : Array.isArray(clips) ? { kind: "clips", numbers: clips.filter((n): n is number => Number.isInteger(n) && n >= 1) } : null;
    groups.push({ ids: known, target: target?.kind === "clips" && target.numbers.length === 0 ? null : target });
  }
  if (groups.length === 0 && unknownIds.length === 0) return null;
  return {
    op: action.op === "remove" ? "remove" : "add",
    groups,
    unknownIds: [...new Set(unknownIds)],
    intensity: typeof action.intensity === "number" && Number.isFinite(action.intensity) ? action.intensity : null,
    speed: typeof action.speed === "number" && Number.isFinite(action.speed) ? action.speed : null,
    text: typeof action.text === "string" && cleanText(action.text).trim() ? cleanText(action.text).trim() : null,
  };
}

// ---------- Reja ----------

/** Rejadagi qator: nima, qaysi effekt, qayerga ("all" — butun video / hamma joy). */
export type PlanLine = { op: "add" | "remove"; effectId: number; target: "all" | number[]; params: Record<string, number>; /** Matn effektlarida — qo'shiladigan matn. */ text?: string };

export type PlanIssue =
  | { kind: "unknown"; id: number }
  | { kind: "planned"; id: number }
  | { kind: "noVideo" }
  | { kind: "noClip"; numbers: number[]; count: number }
  | { kind: "lastTransition"; id: number }
  | { kind: "duplicate"; id: number; target: "all" | number[] }
  | { kind: "chainFull"; target: "all" | number[] }
  | { kind: "notFound"; id: number; target: "all" | number[] }
  | { kind: "needText"; id: number };

export type EffectPlan = {
  lines: PlanLine[];
  issues: PlanIssue[];
  /** Bitta "batch" amali uchun; bo'sh bo'lsa — qo'llanadigan narsa yo'q. */
  actions: EditAction[];
  /** Reja tuzilgan paytdagi video kliplar: qo'llashdan oldin timeline o'zgarmaganini tekshirish uchun. */
  videoIds: string[];
  /** 405: subtitr uslubi (true — karaoke yoqiladi, false — oddiy uslubga qaytadi). Subtitr sozlamasi, timeline emas. */
  karaoke?: boolean;
};

function paramsFor(effect: EffectDef, command: EffectCommand): Record<string, number> {
  const raw: Record<string, number> = {};
  if (command.intensity !== null) raw.intensity = command.intensity;
  if (command.speed !== null) raw.speed = command.speed;
  return cleanParams(effect, raw);
}

/** Faqat foydalanuvchi aytgan qiymatlar (ko'rsatish uchun). */
function shownParams(effect: EffectDef, params: Record<string, number>, command: EffectCommand): Record<string, number> {
  const shown: Record<string, number> = {};
  if (command.intensity !== null && "intensity" in params && effect.category !== "velocity") shown.intensity = params.intensity;
  if (command.speed !== null && "speed" in params) shown.speed = params.speed;
  return shown;
}

/** Topshiriq(lar) va joriy timeline'dan reja tuzadi (hech narsani o'zgartirmaydi). Bir nechta topshiriq bitta rejaga yig'iladi. */
export function buildEffectPlan(commands: EffectCommand | readonly EffectCommand[], tracks: TimelineTracks, effects: readonly EffectInstance[], texts: readonly TextItem[] = []): EffectPlan {
  const list: readonly EffectCommand[] = Array.isArray(commands) ? commands : [commands];
  const video = tracks.video;
  const count = video.length;
  const lines: PlanLine[] = [];
  const issues: PlanIssue[] = [...new Set(list.flatMap((command) => command.unknownIds))].map((id) => ({ kind: "unknown" as const, id }));
  const actions: EditAction[] = [];
  let karaoke: boolean | undefined;
  const plan = (): EffectPlan => ({ lines, issues, actions, videoIds: video.map((clip) => clip.id), ...(karaoke === undefined ? {} : { karaoke }) });

  if (list.every((command) => command.groups.length === 0)) return plan();
  if (count === 0) {
    issues.push({ kind: "noVideo" });
    return plan();
  }

  // Ish nusxasi: bir buyruq ichidagi qo'shishlar ham zanjir chegarasi va takror tekshiruvida hisobga olinadi
  let working: EffectInstance[] = [...effects];
  const speedClips = new Map<string, number | undefined>(video.map((clip) => [clip.id, clip.speed?.id]));
  const transitionClips = new Map<string, number | undefined>(video.map((clip) => [clip.id, clip.transition?.id]));
  // Matnlar timeline vaqtiga qo'yiladi: klip qayerda turgan bo'lsa, matn ham o'sha oraliqda
  const layout = layoutTrack(video);
  const videoEnd = layout.length > 0 ? layout[layout.length - 1].end : 0;
  let workingTexts: TextItem[] = [...texts];

  for (const command of list)
  for (const group of command.groups) {
    const target = group.target ?? { kind: "all" };
    let indexes: number[] | "all";
    if (target.kind === "all") indexes = "all";
    else if (target.kind === "last") indexes = [count - 1];
    else {
      const missing = target.numbers.filter((n) => n > count);
      if (missing.length > 0) issues.push({ kind: "noClip", numbers: missing, count });
      indexes = target.numbers.filter((n) => n <= count).map((n) => n - 1);
      if (indexes.length === 0) continue;
    }
    const shownTarget = (list: number[] | "all"): "all" | number[] => (list === "all" ? "all" : list.map((i) => i + 1));
    const clipsOf = (list: number[] | "all") => (list === "all" ? video : list.map((i) => video[i]));

    for (const id of group.ids) {
      const effect = getEffect(id);
      if (!effect) continue;
      if (effect.status !== "ready") {
        issues.push({ kind: "planned", id });
        continue;
      }
      const params = paramsFor(effect, command);

      if (id === KARAOKE_EFFECT) {
        // Subtitrlar butun video bo'ylab: kliplar raqami ahamiyatsiz
        const on = command.op === "add";
        if (karaoke !== on) {
          karaoke = on;
          lines.push({ op: command.op, effectId: id, target: "all", params: {} });
        }
        continue;
      }

      if (isTextAnimation(id)) {
        const ranges: Array<[number, number]> = indexes === "all" ? [[0, videoEnd]] : indexes.map((i) => [layout[i].start, layout[i].end]);
        if (command.op === "remove") {
          const gone = workingTexts.filter((item) => item.animation === id && ranges.some(([from, to]) => item.start >= from - 1e-6 && item.start < to));
          if (gone.length === 0) issues.push({ kind: "notFound", id, target: shownTarget(indexes) });
          else {
            gone.forEach((item) => actions.push({ type: "textRemove", id: item.id }));
            workingTexts = workingTexts.filter((item) => !gone.includes(item));
            lines.push({ op: "remove", effectId: id, target: shownTarget(indexes), params: {} });
          }
          continue;
        }
        if (!command.text) {
          issues.push({ kind: "needText", id });
          continue;
        }
        const text = command.text;
        let added = 0;
        for (const [from, to] of ranges) {
          if (workingTexts.some((item) => item.animation === id && item.text === text && Math.abs(item.start - from) < 0.05)) continue;
          const item = newTextItem(crypto.randomUUID(), text, from, id, to);
          workingTexts.push(item);
          actions.push({ type: "textAdd", item });
          added += 1;
        }
        if (added === 0) issues.push({ kind: "duplicate", id, target: shownTarget(indexes) });
        else lines.push({ op: "add", effectId: id, target: shownTarget(indexes), params: {}, text });
        continue;
      }

      if (command.op === "remove") {
        if (effect.category === "velocity") {
          const ids = clipsOf(indexes).filter((clip) => speedClips.get(clip.id) === id).map((clip) => clip.id);
          if (ids.length === 0) issues.push({ kind: "notFound", id, target: shownTarget(indexes) });
          else {
            actions.push({ type: "speed", clipIds: ids, speed: null });
            ids.forEach((clipId) => speedClips.set(clipId, undefined));
            lines.push({ op: "remove", effectId: id, target: shownTarget(indexes), params: {} });
          }
        } else if (effect.category === "transition") {
          const ids = clipsOf(indexes).filter((clip) => transitionClips.get(clip.id) === id).map((clip) => clip.id);
          if (ids.length === 0) issues.push({ kind: "notFound", id, target: shownTarget(indexes) });
          else {
            actions.push({ type: "transition", clipIds: ids, transition: null });
            ids.forEach((clipId) => transitionClips.set(clipId, undefined));
            lines.push({ op: "remove", effectId: id, target: shownTarget(indexes), params: {} });
          }
        } else {
          const chosen = indexes === "all" ? null : new Set(clipsOf(indexes).map((clip) => clip.id));
          const gone = working.filter((item) => item.effectId === id && (chosen === null || (item.scope.kind === "clip" && chosen.has(item.scope.clipId))));
          if (gone.length === 0) issues.push({ kind: "notFound", id, target: shownTarget(indexes) });
          else {
            gone.forEach((item) => actions.push({ type: "effectRemove", id: item.id }));
            working = working.filter((item) => !gone.includes(item));
            lines.push({ op: "remove", effectId: id, target: shownTarget(indexes), params: {} });
          }
        }
        continue;
      }

      // Qo'shish
      if (effect.category === "velocity") {
        const speed = buildSpeed(id, params);
        if (!speed) continue;
        const clips = clipsOf(indexes);
        actions.push({ type: "speed", clipIds: clips.map((clip) => clip.id), speed });
        clips.forEach((clip) => speedClips.set(clip.id, id));
        lines.push({ op: "add", effectId: id, target: shownTarget(indexes), params: shownParams(effect, params, command) });
      } else if (effect.category === "transition") {
        // O'tish klip OXIRIDA: oxirgi klipdan keyin keyingi klip yo'q
        const all = indexes === "all" ? video.map((_, i) => i) : indexes;
        const usable = all.filter((i) => i < count - 1);
        if (usable.length < all.length && indexes !== "all") issues.push({ kind: "lastTransition", id });
        if (usable.length === 0) {
          if (indexes === "all") issues.push({ kind: "lastTransition", id });
          continue;
        }
        actions.push({ type: "transition", clipIds: usable.map((i) => video[i].id), transition: { id, duration: params.duration ?? TRANSITION_DEFAULT } });
        usable.forEach((i) => transitionClips.set(video[i].id, id));
        lines.push({ op: "add", effectId: id, target: indexes === "all" ? "all" : usable.map((i) => i + 1), params: {} });
      } else if (indexes === "all") {
        if (working.some((item) => item.effectId === id && item.scope.kind === "all")) {
          issues.push({ kind: "duplicate", id, target: "all" });
          continue;
        }
        if (video.some((clip) => chainFor(working, clip.id).length >= MAX_CHAIN)) {
          issues.push({ kind: "chainFull", target: "all" });
          continue;
        }
        const instance: EffectInstance = { id: crypto.randomUUID(), effectId: id, scope: { kind: "all" }, params, enabled: true };
        working.push(instance);
        actions.push({ type: "effectAdd", effect: instance });
        lines.push({ op: "add", effectId: id, target: "all", params: shownParams(effect, params, command) });
      } else {
        const added: number[] = [];
        const duplicates: number[] = [];
        const full: number[] = [];
        for (const index of indexes) {
          const clip = video[index];
          const has = working.some((item) => item.effectId === id && (item.scope.kind === "all" || item.scope.clipId === clip.id));
          if (has) duplicates.push(index + 1);
          else if (chainFor(working, clip.id).length >= MAX_CHAIN) full.push(index + 1);
          else {
            const instance: EffectInstance = { id: crypto.randomUUID(), effectId: id, scope: { kind: "clip", clipId: clip.id }, params, enabled: true };
            working.push(instance);
            actions.push({ type: "effectAdd", effect: instance });
            added.push(index + 1);
          }
        }
        if (duplicates.length > 0) issues.push({ kind: "duplicate", id, target: duplicates });
        if (full.length > 0) issues.push({ kind: "chainFull", target: full });
        if (added.length > 0) lines.push({ op: "add", effectId: id, target: added, params: shownParams(effect, params, command) });
      }
    }
  }
  return plan();
}

/** Reja tuzilgandan keyin video kliplar o'zgarganmi (qo'shilgan, o'chirilgan, joyi almashgan). */
export function planIsStale(plan: EffectPlan, tracks: TimelineTracks): boolean {
  const now = tracks.video.map((clip) => clip.id);
  return now.length !== plan.videoIds.length || now.some((id, index) => id !== plan.videoIds[index]);
}
