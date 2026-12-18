/*
 * Video tahlili natijasi: sahna almashuvlari va har bir daqiqaning "yaxshi kadr" bahosi.
 * Kadrlarni o'qish brauzerda (analyze.ts), hisob-kitob esa bu yerda — sof kod, Node'da sinaladi.
 */

/** Videodan olingan bitta kadr haqida xom ma'lumot. */
export type RawSample = {
  /** Videodagi vaqt (soniya). */
  t: number;
  /** Oldingi kadrdan farq: 0 (bir xil) ... 1 (butunlay boshqa). Birinchi kadrda 0. */
  diff: number;
  /** O'rtacha yorqinlik: 0 ... 1. */
  lum: number;
  /** Aniqlik (chegaralar kuchi): 0 ... 1. */
  sharp: number;
};

/** Sahna almashgan oraliq: almashuv `from` va `to` orasida bo'lgan. Kesim shu oraliqni kesib o'tmasligi kerak. */
export type CutRange = { from: number; to: number };

export type ShotSample = { t: number; score: number };

export type VideoInfo = {
  mediaId: string;
  duration: number;
  samples: ShotSample[];
  cuts: CutRange[];
};

/** Sahna almashuvi deb hisoblanadigan eng kichik farq. */
const MIN_CUT_DIFF = 0.22;

/** Qiymatning boshqalar orasidagi o'rni (0 ... 1). Bir xil qiymatlar bir xil o'rin oladi. */
function percentileRanks(values: number[]): number[] {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const ranks = new Array<number>(values.length).fill(0.5);
  if (values.length < 2) return ranks;
  let start = 0;
  while (start < order.length) {
    let end = start;
    while (end + 1 < order.length && order[end + 1].value === order[start].value) end += 1;
    const rank = (start + end) / 2 / (values.length - 1);
    for (let i = start; i <= end; i++) ranks[order[i].index] = rank;
    start = end + 1;
  }
  return ranks;
}

export function buildVideoInfo(mediaId: string, duration: number, raw: RawSample[]): VideoInfo {
  if (raw.length === 0) return { mediaId, duration, samples: [{ t: 0, score: 0.5 }], cuts: [] };

  // Sahna almashuvlari: farq odatiy harakatdan keskin katta bo'lgan joylar
  const diffs = raw.slice(1).map((sample) => sample.diff);
  const mean = diffs.reduce((sum, value) => sum + value, 0) / Math.max(1, diffs.length);
  const std = Math.sqrt(diffs.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, diffs.length));
  const threshold = Math.max(MIN_CUT_DIFF, mean + 3 * std);
  const isCut = raw.map((sample, i) => i > 0 && raw.length >= 4 && sample.diff > threshold);
  const cuts: CutRange[] = [];
  raw.forEach((sample, i) => {
    if (isCut[i]) cuts.push({ from: raw[i - 1].t, to: sample.t });
  });

  // Baho: harakat (qiziqarli), aniqlik va to'g'ri yoritilish. Almashuv kadrlari harakat sifatida hisoblanmaydi.
  const motion = percentileRanks(raw.map((sample, i) => (isCut[i] ? 0 : sample.diff)));
  const sharp = percentileRanks(raw.map((sample) => sample.sharp));
  const samples = raw.map((sample, i) => {
    const exposure = sample.lum < 0.1 || sample.lum > 0.92 ? 0 : 1 - Math.abs(sample.lum - 0.5);
    const score = 0.4 * (isCut[i] ? 0.5 : motion[i]) + 0.35 * sharp[i] + 0.25 * exposure;
    return { t: sample.t, score };
  });
  return { mediaId, duration, samples, cuts };
}
