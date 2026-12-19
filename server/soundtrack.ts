/*
 * Kinematik ovoz dizayni: to'liq dastur ichida sintez qilinadi (tashqi xizmat yo'q, bepul).
 * Zarbalar vaqti 3D shablonlardagi animatsiya bilan bir joyda: davomiylikning ulushlari bilan beriladi.
 * Bu "musiqa" emas, balki ovoz effektlari: past fon, ko'tarilish (riser), zarba, shuvillash, jiringlash.
 */
const RATE = 44100;
const TAU = Math.PI * 2;

/** Takrorlanuvchi tasodif (har safar bir xil ovoz chiqishi uchun). */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296 - 0.5;
  };
}

export function makeSoundtrack(seconds: number): Buffer {
  const total = Math.round(seconds * RATE);
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const noise = random(1234);
  const at = (fraction: number) => fraction * seconds;

  /** Bitta ovozni chap va o'ng kanalga qo'shadi. pan: -1 chap, +1 o'ng. */
  const mix = (start: number, length: number, pan: (progress: number) => number, voice: (t: number, progress: number) => number) => {
    const first = Math.max(0, Math.floor(start * RATE));
    const last = Math.min(total, Math.floor((start + length) * RATE));
    for (let i = first; i < last; i++) {
      const t = (i - first) / RATE;
      const progress = t / length;
      const value = voice(t, progress);
      const p = pan(progress);
      left[i] += value * Math.min(1, 1 - p);
      right[i] += value * Math.min(1, 1 + p);
    }
  };
  const centre = () => 0;

  // 1) Past fon (akkord) — asta kirib keladi, oxirida so'nadi
  for (const [frequency, gain, drift] of [[55, 0.1, 0.17], [82.41, 0.07, 0.23], [110, 0.05, 0.31], [164.81, 0.035, 0.13]] as const) {
    mix(0, seconds, centre, (t, progress) => {
      const fadeIn = Math.min(1, t / at(0.18));
      const fadeOut = progress > 0.84 ? Math.max(0, (1 - progress) / 0.16) : 1;
      const swell = 1 + 0.25 * Math.exp(-Math.pow(t - at(0.2), 2) / 0.8); // zarba paytida biroz kuchayadi
      return Math.sin(TAU * frequency * t) * gain * fadeIn * fadeOut * swell * (0.75 + 0.25 * Math.sin(TAU * drift * t));
    });
  }

  // 2) Ko'tarilish (riser): zarbagacha shovqin va ohang ko'tarilib boradi
  {
    const start = at(0.04);
    const length = at(0.2) - start;
    let low = 0;
    let phase = 0;
    mix(start, length, (progress) => -0.5 + progress, (_t, progress) => {
      low += (noise() * 2 - low) * (0.02 + 0.5 * progress * progress);
      phase += (TAU * (180 + 1900 * progress * progress)) / RATE;
      return (low * 0.9 + Math.sin(phase) * 0.12) * Math.pow(progress, 2.2) * 0.55;
    });
  }

  // 3) Zarba (impact): pastlashuvchi sinus + qisqa shovqin
  {
    const hit = at(0.2);
    let phase = 0;
    let rumble = 0;
    mix(hit, Math.min(2.4, seconds - hit), centre, (t) => {
      phase += (TAU * (34 + 95 * Math.exp(-t * 5.5))) / RATE;
      rumble += (noise() * 2 - rumble) * 0.08;
      return Math.sin(phase) * Math.exp(-t * 2.1) * 0.95 + rumble * Math.exp(-t * 9) * 0.7 + noise() * Math.exp(-t * 60) * 0.5;
    });
  }

  // 4) Chiziq chizilganda shuvillash: chapdan o'ngga
  {
    const start = at(0.24);
    const length = at(0.4) - start;
    let low = 0;
    let band = 0;
    mix(start, length, (progress) => -0.8 + 1.6 * progress, (_t, progress) => {
      const sample = noise() * 2;
      low += (sample - low) * (0.03 + 0.35 * progress);
      band += (low - band) * 0.3;
      return (low - band) * 5 * Math.pow(Math.sin(Math.PI * progress), 2) * 0.55;
    });
  }

  // 5) Yorug'lik o'tganda jiringlash (shimmer): yuqori qo'ng'iroqlar
  [[0.4, 880, -0.6], [0.43, 1318.5, 0.2], [0.465, 1760, -0.2], [0.5, 2093, 0.6], [0.54, 2637, 0]].forEach(([fraction, frequency, pan]) => {
    mix(at(fraction), 1.8, () => pan, (t) => {
      const body = Math.sin(TAU * frequency * t) + 0.4 * Math.sin(TAU * frequency * 2.01 * t) + 0.18 * Math.sin(TAU * frequency * 3.02 * t);
      return body * Math.exp(-t * 2.6) * 0.07 * Math.min(1, t / 0.004);
    });
  });

  // 6) Pastki yozuv chiqqanda qisqa "pop"
  mix(at(0.5), 0.12, centre, (t) => Math.sin(TAU * (1500 - 4000 * t) * t) * Math.exp(-t * 28) * 0.22);

  // 7) Yakunda yumshoq past zarba
  mix(at(0.9), Math.min(1.2, seconds - at(0.9)), centre, (t) => Math.sin(TAU * (48 + 20 * Math.exp(-t * 6)) * t) * Math.exp(-t * 3) * 0.35);

  // Umumiy balans: cho'qqini me'yorlab, yumshoq cheklash
  let peak = 0;
  for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const gain = peak > 0 ? 0.88 / peak : 1;

  const data = Buffer.alloc(44 + total * 4);
  data.write("RIFF", 0, "latin1");
  data.writeUInt32LE(36 + total * 4, 4);
  data.write("WAVEfmt ", 8, "latin1");
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); // PCM
  data.writeUInt16LE(2, 22); // stereo
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 4, 28);
  data.writeUInt16LE(4, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36, "latin1");
  data.writeUInt32LE(total * 4, 40);
  for (let i = 0; i < total; i++) {
    data.writeInt16LE(Math.round(Math.tanh(left[i] * gain * 1.2) * 32000), 44 + i * 4);
    data.writeInt16LE(Math.round(Math.tanh(right[i] * gain * 1.2) * 32000), 46 + i * 4);
  }
  return data;
}
