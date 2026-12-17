import type { Clip, TimelineTracks } from "../types";

/* Timeline hisob-kitoblari: kliplarning joyi, umumiy davomiylik, vaqtni formatlash. */

export type PlacedClip = { clip: Clip; index: number; start: number; end: number };

export function clipDuration(clip: Clip): number {
  return Math.max(0, clip.outPoint - clip.inPoint);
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
  return Math.max(trackDuration(tracks.video), trackDuration(tracks.audio));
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
