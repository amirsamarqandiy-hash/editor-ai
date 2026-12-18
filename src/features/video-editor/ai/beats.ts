/*
 * Musiqadan ritmni (tempo va zarba vaqtlari) topish. Pullik AI kerak emas, hammasi shu kompyuterda hisoblanadi.
 *
 * Usul: spektral oqim (onset envelope) -> avtokorrelyatsiya (tempo) -> faza va zarbalarni kuzatish.
 * Bu fayl faqat sof hisob-kitob: brauzer ham, Node ham ishlata oladi (tools/ai/check.ts sinaydi).
 */

export type BeatAnalysis = {
  /** Daqiqadagi zarbalar soni. Ritm topilmasa — 0. */
  bpm: number;
  /** Zarba vaqtlari (soniya), faylning boshidan. */
  beats: number[];
  /** 0 dan 1 gacha: ritm qanchalik aniq. */
  confidence: number;
};

/** Hisoblash uchun yetarli, xotirani tejaydigan chastota. */
export const BEAT_SAMPLE_RATE = 11025;

const FRAME = 512;
const HOP = 128;
const MIN_BPM = 70;
const MAX_BPM = 180;
const NO_RHYTHM: BeatAnalysis = { bpm: 0, beats: [], confidence: 0 };

// ---------- FFT (radix-2) ----------
function createFft(size: number) {
  const bits = Math.log2(size);
  const cos = new Float64Array(size / 2);
  const sin = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / size);
    sin[i] = Math.sin((2 * Math.PI * i) / size);
  }
  const reverse = new Uint32Array(size);
  for (let i = 0; i < size; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    reverse[i] = r;
  }
  return (re: Float64Array, im: Float64Array) => {
    for (let i = 0; i < size; i++) {
      const j = reverse[i];
      if (j > i) {
        const tr = re[i];
        re[i] = re[j];
        re[j] = tr;
        const ti = im[i];
        im[i] = im[j];
        im[j] = ti;
      }
    }
    for (let len = 2; len <= size; len *= 2) {
      const half = len / 2;
      const step = size / len;
      for (let i = 0; i < size; i += len) {
        for (let j = i, k = 0; j < i + half; j++, k += step) {
          const l = j + half;
          const tre = re[l] * cos[k] + im[l] * sin[k];
          const tim = -re[l] * sin[k] + im[l] * cos[k];
          re[l] = re[j] - tre;
          im[l] = im[j] - tim;
          re[j] += tre;
          im[j] += tim;
        }
      }
    }
  };
}

// ---------- 1) Onset envelope ----------
/** Har bir kadr uchun "yangi tovush boshlandi" kuchi. Kadr i ning vaqti: (i*HOP + FRAME/2) / sampleRate. */
function onsetEnvelope(samples: Float32Array, sampleRate: number): Float64Array {
  const frames = Math.floor((samples.length - FRAME) / HOP) + 1;
  if (frames < 8) return new Float64Array(0);
  const fft = createFft(FRAME);
  const window = new Float64Array(FRAME);
  for (let i = 0; i < FRAME; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  const binHz = sampleRate / FRAME;
  const top = Math.min(FRAME / 2 - 1, Math.floor(4000 / binHz));
  // Chastota qatlamlari: past (baraban/bas) eng muhim, yuqori (hi-hat) eng kam ahamiyatli.
  // Shunda ritm barabanga moslashadi, hi-hat'ga emas.
  const bands = [
    { from: 2, to: Math.min(top, Math.floor(400 / binHz)), weight: 1 },
    { from: Math.floor(400 / binHz) + 1, to: Math.min(top, Math.floor(1500 / binHz)), weight: 0.6 },
    { from: Math.floor(1500 / binHz) + 1, to: top, weight: 0.35 },
  ];
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  const prev = new Float64Array(top + 1);
  const raw = bands.map(() => new Float64Array(frames));

  for (let f = 0; f < frames; f++) {
    const start = f * HOP;
    for (let i = 0; i < FRAME; i++) {
      re[i] = samples[start + i] * window[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 2; k <= top; k++) {
      const value = Math.log1p(100 * Math.hypot(re[k], im[k]));
      if (f > 0) {
        const diff = value - prev[k];
        if (diff > 0) bands.forEach((band, b) => void (k >= band.from && k <= band.to && (raw[b][f] += diff)));
      }
      prev[k] = value;
    }
  }

  // Har qatlamda mahalliy o'rtachani ayirib, faqat ko'tarilishlarni qoldiramiz va qatlamlarni tenglashtirib qo'shamiz
  const radius = Math.round((0.35 * sampleRate) / HOP);
  const env = new Float64Array(frames);
  bands.forEach((band, b) => {
    const prefix = new Float64Array(frames + 1);
    for (let i = 0; i < frames; i++) prefix[i + 1] = prefix[i] + raw[b][i];
    const lifted = new Float64Array(frames);
    let sum = 0;
    for (let i = 0; i < frames; i++) {
      const a = Math.max(0, i - radius);
      const c = Math.min(frames, i + radius + 1);
      lifted[i] = Math.max(0, raw[b][i] - (prefix[c] - prefix[a]) / (c - a));
      sum += lifted[i];
    }
    const mean = sum / frames;
    if (mean < 1e-9) return;
    for (let i = 0; i < frames; i++) env[i] += (band.weight * lifted[i]) / mean;
  });
  return env;
}

// ---------- 2) Tempo ----------
function estimateTempo(envelope: Float64Array, fps: number): { period: number; confidence: number } | null {
  const n = envelope.length;
  const minLag = (fps * 60) / MAX_BPM;
  const maxLag = (fps * 60) / MIN_BPM;
  const longest = Math.min(Math.floor(n / 2), Math.ceil(maxLag) * 4 + 2);
  if (longest <= maxLag + 2) return null;

  // Cho'qqilar kengroq bo'lsin: davr butun kadrga to'g'ri kelmasa ham, ikki baravar davr "yutib" qo'ymasligi uchun
  const env = new Float64Array(n);
  const kernel = [1, 2, 3, 2, 1];
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -2; k <= 2; k++) sum += kernel[k + 2] * (envelope[i + k] ?? 0);
    env[i] = sum / 9;
  }

  // Avtokorrelyatsiya (uzunlik farqini hisobga olib normallashtirilgan)
  const r = new Float64Array(longest + 2);
  for (let lag = 1; lag <= longest; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < n; i++) sum += env[i] * env[i + lag];
    r[lag] = sum / (n - lag);
  }
  const at = (x: number) => {
    if (x < 1 || x >= longest) return 0;
    const i = Math.floor(x);
    return r[i] * (1 - (x - i)) + r[i + 1] * (x - i);
  };
  // Asosiy zarba davri ikki va to'rt baravar uzoq davrda ham takrorlanadi: shuni hisobga olamiz
  const comb = (period: number) => at(period) + 0.5 * at(2 * period) + 0.25 * at(4 * period);

  const STEP = 0.25;
  let best = -1;
  let bestScore = 0;
  let total = 0;
  let count = 0;
  for (let period = minLag; period <= maxLag; period += STEP) {
    const bpm = (fps * 60) / period;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.8) ** 2);
    const value = comb(period);
    total += value;
    count += 1;
    if (value * prior > bestScore) {
      bestScore = value * prior;
      best = period;
    }
  }
  if (best < 0 || bestScore <= 0) return null;

  // Parabola bilan aniqlashtirish
  let period = best;
  const a = comb(best - STEP);
  const b = comb(best);
  const c = comb(best + STEP);
  const denominator = a - 2 * b + c;
  if (denominator < 0) period = best + (STEP * 0.5 * (a - c)) / denominator;

  const mean = total / count;
  const confidence = mean > 0 ? Math.min(1, Math.max(0, (b / mean - 1) / 2.5)) : 0;
  return { period, confidence };
}

// ---------- 3) Zarbalar ----------
function trackBeats(env: Float64Array, period: number): number[] {
  const n = env.length;
  const smooth = new Float64Array(n);
  for (let i = 0; i < n; i++) smooth[i] = 0.25 * (env[i - 1] ?? 0) + 0.5 * env[i] + 0.25 * (env[i + 1] ?? 0);

  // Faza: zarbalar to'plami eng ko'p kuch tushadigan joy
  let phase = 0;
  let phaseScore = -1;
  for (let p = 0; p < period; p++) {
    let sum = 0;
    for (let pos = p; pos < n; pos += period) sum += smooth[Math.round(pos)] ?? 0;
    if (sum > phaseScore) {
      phaseScore = sum;
      phase = p;
    }
  }

  const peakOf = (center: number) => {
    const reach = Math.max(1, Math.round(period * 0.12));
    let bestIndex = Math.round(center);
    let bestValue = -1;
    for (let i = Math.round(center) - reach; i <= Math.round(center) + reach; i++) {
      if (i >= 0 && i < n && smooth[i] > bestValue) {
        bestValue = smooth[i];
        bestIndex = i;
      }
    }
    return { index: bestIndex, value: bestValue };
  };

  // Oldinga: haqiqiy cho'qqilarga sekin moslashib boradi (tempo biroz o'zgarsa ham ushlab turadi)
  const positions: number[] = [];
  let loud = 0;
  for (let i = 0; i < n; i++) loud = Math.max(loud, smooth[i]);
  let pos = phase;
  while (pos < n) {
    const peak = peakOf(pos);
    if (peak.value > 0.25 * loud) pos += 0.35 * (peak.index - pos);
    positions.push(pos);
    pos += period;
  }
  // Orqaga: birinchi zarbadan oldingi qism (kirish) ham to'rga kiradi
  for (let back = phase - period; back >= 0; back -= period) positions.unshift(back);
  return positions;
}

/** Mono tovush (har qanday chastota, lekin BEAT_SAMPLE_RATE tavsiya etiladi) -> tempo va zarba vaqtlari. */
export function detectBeats(samples: Float32Array, sampleRate: number): BeatAnalysis {
  const env = onsetEnvelope(samples, sampleRate);
  if (env.length === 0) return NO_RHYTHM;
  let peak = 0;
  for (const value of env) peak = Math.max(peak, value);
  if (peak < 1e-6) return NO_RHYTHM;

  const fps = sampleRate / HOP;
  const tempo = estimateTempo(env, fps);
  if (!tempo) return NO_RHYTHM;

  const beats = trackBeats(env, tempo.period).map((frame) => (frame * HOP + FRAME / 2) / sampleRate);
  return { bpm: Math.round(((fps * 60) / tempo.period) * 10) / 10, beats, confidence: tempo.confidence };
}
