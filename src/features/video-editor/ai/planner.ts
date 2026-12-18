import type { VideoInfo } from "./shots.ts";

/*
 * Montaj rejasi: musiqa zarbalariga kesimlarni joylashtiradi va har bir kesim uchun
 * videolardan eng yaxshi (va takrorlanmagan) parchani tanlaydi.
 * Sof kod: brauzer ham, Node ham ishlata oladi (tools/ai/check.ts sinaydi).
 */

export type PlanOptions = {
  /** Zarba vaqtlari timeline'da (soniya), tartiblangan. Bo'sh bo'lsa, kesimlar teng oraliqda bo'ladi. */
  beats: number[];
  /** Montajning umumiy uzunligi (soniya). */
  total: number;
  /** Nechta zarbada bir kesim. */
  beatsPerCut: number;
  /** Zarba bo'lmasa, kesimlar orasidagi vaqt (soniya). */
  fallbackInterval?: number;
  videos: VideoInfo[];
  minSegment?: number;
  maxSegment?: number;
};

export type PlanSegment = {
  mediaId: string;
  inPoint: number;
  outPoint: number;
  /** Timeline'dagi boshlanish vaqti. */
  at: number;
};

export type Plan = {
  segments: PlanSegment[];
  total: number;
  /** Rejalashtirilgan kesim chegaralari (zarbaga yoki teng oraliqqa tushgan). */
  boundaries: number[];
  /** Zarbaga tushmagan kesimlar soni (manba kadr qisqa bo'lgani uchun). */
  offBeatCuts: number;
};

export class PlanError extends Error {
  constructor(code: "no-footage") {
    super(code);
  }
}

const SHORTEST_PIECE = 0.2;

// ---------- Kesim chegaralari ----------
function chooseBoundaries(options: Required<Pick<PlanOptions, "beats" | "total" | "beatsPerCut" | "minSegment" | "maxSegment">> & { fallbackInterval: number }): number[] {
  const { total, minSegment, maxSegment } = options;
  let beats = options.beats.filter((beat) => beat > 0 && beat < total);
  if (beats.length < 3) {
    beats = [];
    for (let t = options.fallbackInterval; t < total; t += options.fallbackInterval) beats.push(t);
    options = { ...options, beatsPerCut: 1 };
  }
  const cuts = [0];
  let last = 0;
  let count = 0;
  for (const beat of beats) {
    if (beat <= last + 1e-6) continue;
    if (beat > total - minSegment) break;
    count += 1;
    if (count >= options.beatsPerCut && beat - last >= minSegment) {
      cuts.push(beat);
      last = beat;
      count = 0;
    }
  }
  cuts.push(total);

  // Juda uzun oraliqlar bo'linadi (avval zarbaga, bo'lmasa teng qismlarga)
  const result: number[] = [0];
  for (let i = 1; i < cuts.length; i++) {
    const from = result[result.length - 1];
    const to = cuts[i];
    const parts = Math.ceil((to - from) / maxSegment - 1e-9);
    for (let p = 1; p < parts; p++) {
      const target = from + ((to - from) * p) / parts;
      const near = beats.reduce((best, beat) => (Math.abs(beat - target) < Math.abs(best - target) ? beat : best), target);
      const point = Math.abs(near - target) < (to - from) / parts / 3 && near > result[result.length - 1] + minSegment ? near : target;
      result.push(point);
    }
    result.push(to);
  }
  return result;
}

// ---------- Parcha tanlash ----------
type Candidate = { video: VideoInfo; start: number; length: number; score: number };

function meanScore(video: VideoInfo, start: number, end: number): number {
  let sum = 0;
  let count = 0;
  let nearest = video.samples[0];
  for (const sample of video.samples) {
    if (sample.t >= start - 1e-6 && sample.t <= end + 1e-6) {
      sum += sample.score;
      count += 1;
    }
    if (Math.abs(sample.t - start) < Math.abs(nearest.t - start)) nearest = sample;
  }
  return count > 0 ? sum / count : nearest.score;
}

/** `start` dan boshlab sahna almashuviga tegmasdan qancha davom etish mumkin; boshlash mumkin bo'lmasa — -1. */
function runway(video: VideoInfo, start: number): number {
  let end = video.duration;
  for (const cut of video.cuts) {
    if (start > cut.from + 1e-6 && start < cut.to - 1e-6) return -1;
    if (cut.from >= start - 1e-6) end = Math.min(end, cut.from);
  }
  return end - start;
}

function overlap(used: Array<[number, number]>, start: number, end: number): number {
  return used.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(end, b) - Math.max(start, a)), 0);
}

export function planEdit(options: PlanOptions): Plan {
  const minSegment = options.minSegment ?? 0.7;
  const maxSegment = options.maxSegment ?? 8;
  const videos = options.videos.filter((video) => video.duration >= SHORTEST_PIECE);
  if (videos.length === 0) throw new PlanError("no-footage");

  const boundaries = chooseBoundaries({
    beats: options.beats,
    total: options.total,
    beatsPerCut: options.beatsPerCut,
    fallbackInterval: options.fallbackInterval ?? 2,
    minSegment,
    maxSegment,
  });

  const used = new Map<string, Array<[number, number]>>(videos.map((video) => [video.mediaId, []]));
  const uses = new Map<string, number>(videos.map((video) => [video.mediaId, 0]));
  let previous = "";

  function pick(wanted: number): Candidate {
    let best: Candidate | null = null;
    for (const video of videos) {
      const starts = new Set<number>([0, ...video.samples.map((sample) => sample.t), ...video.cuts.map((cut) => cut.to)]);
      for (const start of starts) {
        if (start > video.duration - SHORTEST_PIECE) continue;
        const room = runway(video, start);
        const length = Math.min(wanted, room);
        if (length < Math.min(wanted, 0.3)) continue;
        const end = start + length;
        const repeated = overlap(used.get(video.mediaId) ?? [], start, end) / length;
        const score =
          meanScore(video, start, end) -
          0.8 * (1 - length / wanted) -
          1.5 * repeated -
          (video.mediaId === previous && videos.length > 1 ? 0.12 : 0) -
          0.04 * (uses.get(video.mediaId) ?? 0);
        if (!best || score > best.score) best = { video, start, length, score };
      }
    }
    if (!best) throw new PlanError("no-footage");
    return best;
  }

  const segments: PlanSegment[] = [];
  let offBeatCuts = 0;
  for (let i = 0; i + 1 < boundaries.length; i++) {
    let at = boundaries[i];
    let remaining = boundaries[i + 1] - boundaries[i];
    while (remaining > 1e-6) {
      const choice = pick(remaining);
      let length = Math.min(remaining, choice.length);
      // Qoldiq juda qisqa bo'lib qolmasin
      const rest = remaining - length;
      if (rest > 1e-6 && rest < SHORTEST_PIECE) length = Math.max(SHORTEST_PIECE, remaining - SHORTEST_PIECE);
      length = Math.min(length, choice.length, remaining);
      segments.push({ mediaId: choice.video.mediaId, inPoint: choice.start, outPoint: choice.start + length, at });
      used.get(choice.video.mediaId)?.push([choice.start, choice.start + length]);
      uses.set(choice.video.mediaId, (uses.get(choice.video.mediaId) ?? 0) + 1);
      previous = choice.video.mediaId;
      at += length;
      remaining -= length;
      if (remaining > 1e-6) offBeatCuts += 1;
    }
  }
  return { segments, total: options.total, boundaries, offBeatCuts };
}
