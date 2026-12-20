import type { Clip, TimelineTracks } from "../types";
import { outputLength, sourceOffset } from "../effects/velocity/speedMath.ts";
import { transitionParts, type TransitionPart } from "../effects/transitions/transitions.ts";

/* Timeline hisob-kitoblari: kliplarning joyi, umumiy davomiylik, vaqtni formatlash. */

export type PlacedClip = { clip: Clip; index: number; start: number; end: number };

/** Klipning timeline'dagi uzunligi (tezlik effekti bo'lsa, unga qarab cho'ziladi yoki qisqaradi). */
export function clipDuration(clip: Clip): number {
  return Math.max(0, outputLength(clip.outPoint - clip.inPoint, clip.speed));
}

/** Klip boshidan `local` soniya o'tgan joyga manba videodagi qaysi vaqt to'g'ri keladi. */
export function sourceTimeAt(clip: Clip, local: number): number {
  return clip.inPoint + sourceOffset(clip.speed, local, clipDuration(clip));
}

/** Video yo'lagidagi `index`-klipning o'tish oynalari (klip boshidan soniya). */
export function clipTransitionParts(clips: readonly Clip[], index: number): TransitionPart[] {
  return transitionParts(clips.map(clipDuration), clips.map((clip) => clip.transition), index);
}

/** Kliplar ketma-ket joylashadi: har biri oldingisi tugagan joydan boshlanadi. */
export function layoutTrack(clips: Clip[]): PlacedClip[] {
  let cursor = 0;
  return clips.map((clip, index) => {
    const start = cursor;
    cursor += clipDuration(clip);
    return { clip, index, start, end: cursor };
  });
}

export function trackDuration(clips: Clip[]): number {
  return clips.reduce((sum, clip) => sum + clipDuration(clip), 0);
}

export function totalDuration(tracks: TimelineTracks): number {
  return Math.max(...Object.values(tracks).map(trackDuration));
}

/** `t` vaqtida qaysi klip turganini topadi. */
export function findAt(placed: PlacedClip[], t: number): PlacedClip | null {
  for (const item of placed) {
    if (t >= item.start && t < item.end) return item;
  }
  return null;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 75.3 → "01:15.3" ; showFraction=false → "01:15" */
export function formatTime(seconds: number, showFraction = true): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const minutes = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const base = `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return showFraction ? `${base}.${Math.floor((safe % 1) * 10)}` : base;
}

/** Zoom darajasiga qarab vaqt shkalasidagi belgilar oralig'i (soniya). */
export function rulerStep(pxPerSecond: number): number {
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  return steps.find((step) => step * pxPerSecond >= 70) ?? 600;
}
