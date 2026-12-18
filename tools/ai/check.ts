/*
 * AI montaj hisob-kitoblarini sinash (ritm aniqligi, montaj rejasi, topshiriqni tushunish).
 * Ishga tushirish: npm run check:ai
 * Haqiqiy musiqa o'rniga sun'iy musiqa ishlatiladi: to'g'ri javob oldindan ma'lum.
 */
import { detectBeats, BEAT_SAMPLE_RATE } from "../../src/features/video-editor/ai/beats.ts";
import { parseIntent } from "../../src/features/video-editor/ai/intent.ts";
import { planEdit } from "../../src/features/video-editor/ai/planner.ts";
import { buildVideoInfo, type RawSample, type VideoInfo } from "../../src/features/video-editor/ai/shots.ts";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? "  OK  " : " XATO "} ${name}${detail ? `  (${detail})` : ""}`);
}

// Takrorlanadigan "tasodif"
let seed = 12345;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

// ---------- Sun'iy musiqa ----------
function synthMusic(bpm: number, seconds: number, options: { drift?: number; hats?: boolean; noise?: number } = {}) {
  const sr = BEAT_SAMPLE_RATE;
  const out = new Float32Array(Math.floor(seconds * sr));
  const trueBeats: number[] = [];
  let t = 0.31; // birinchi zarba 0 da emas
  let period = 60 / bpm;
  while (t < seconds - 0.2) {
    trueBeats.push(t);
    const start = Math.floor(t * sr);
    for (let i = 0; i < 0.14 * sr && start + i < out.length; i++) {
      const time = i / sr;
      out[start + i] += Math.sin(2 * Math.PI * (55 + 70 * Math.exp(-time * 30)) * time) * Math.exp(-time * 22) * 0.9;
    }
    if (options.hats !== false) {
      const half = Math.floor((t + period / 2) * sr);
      for (let i = 0; i < 0.02 * sr && half + i < out.length; i++) out[half + i] += (random() * 2 - 1) * 0.25 * Math.exp(-i / (0.006 * sr));
    }
    period *= 1 + (options.drift ?? 0);
    t += period;
  }
  if (options.noise) for (let i = 0; i < out.length; i++) out[i] += (random() * 2 - 1) * options.noise;
  return { samples: out, trueBeats };
}

function nearest(sorted: number[], value: number): number {
  let best = sorted[0] ?? Infinity;
  for (const item of sorted) if (Math.abs(item - value) < Math.abs(best - value)) best = item;
  return best;
}

console.log("\n== Ritm aniqligi ==");
const offsets: number[] = [];
for (const bpm of [90, 100, 120, 128, 140, 150]) {
  const { samples, trueBeats } = synthMusic(bpm, 32);
  const started = Date.now();
  const result = detectBeats(samples, BEAT_SAMPLE_RATE);
  const ms = Date.now() - started;
  const tempoOk = Math.abs(result.bpm - bpm) / bpm < 0.02;
  const matched = trueBeats.filter((beat) => Math.abs(nearest(result.beats, beat) - beat) < 0.04).length;
  const share = matched / trueBeats.length;
  for (const beat of trueBeats) offsets.push(nearest(result.beats, beat) - beat);
  check(`${bpm} BPM: tempo`, tempoOk, `topildi ${result.bpm}`);
  check(`${bpm} BPM: zarbalar 40 ms ichida`, share >= 0.9, `${Math.round(share * 100)}%, ${ms} ms`);
}
offsets.sort((a, b) => a - b);
console.log(`  (o'rtacha siljish: ${(offsets[Math.floor(offsets.length / 2)] * 1000).toFixed(1)} ms)`);

{
  const { samples, trueBeats } = synthMusic(120, 40, { drift: 0.0015 });
  const result = detectBeats(samples, BEAT_SAMPLE_RATE);
  const matched = trueBeats.filter((beat) => Math.abs(nearest(result.beats, beat) - beat) < 0.06).length / trueBeats.length;
  check("Tempo sekin o'zgaradigan musiqa", matched >= 0.8, `${Math.round(matched * 100)}% zarba 60 ms ichida`);
}
{
  const { samples, trueBeats } = synthMusic(110, 32, { noise: 0.15 });
  const result = detectBeats(samples, BEAT_SAMPLE_RATE);
  const matched = trueBeats.filter((beat) => Math.abs(nearest(result.beats, beat) - beat) < 0.05).length / trueBeats.length;
  check("Shovqinli musiqa", Math.abs(result.bpm - 110) < 3 && matched >= 0.85, `${result.bpm} BPM, ${Math.round(matched * 100)}%`);
}
{
  const silence = detectBeats(new Float32Array(BEAT_SAMPLE_RATE * 10), BEAT_SAMPLE_RATE);
  check("Sukunat: ritm yo'q deb aytadi", silence.bpm === 0 && silence.beats.length === 0);
  const noise = new Float32Array(BEAT_SAMPLE_RATE * 20).map(() => random() * 2 - 1);
  const flat = detectBeats(noise, BEAT_SAMPLE_RATE);
  check("Bir tekis shovqin: ishonch past", flat.confidence < 0.5, `ishonch ${flat.confidence.toFixed(2)}`);
  check("Juda qisqa tovush: xato bermaydi", detectBeats(new Float32Array(100), BEAT_SAMPLE_RATE).bpm === 0);
}

// ---------- Sahna tahlili ----------
console.log("\n== Sahna tahlili ==");
{
  const raw: RawSample[] = [];
  for (let i = 0; i < 20; i++) raw.push({ t: i * 0.5, diff: i === 0 ? 0 : i === 8 ? 0.7 : 0.05 + random() * 0.05, lum: 0.5, sharp: 0.3 });
  const info = buildVideoInfo("a", 10, raw);
  check("Bitta sahna almashuvi topildi", info.cuts.length === 1, `${info.cuts.length} ta`);
  check("Almashuv to'g'ri oraliqda", info.cuts[0]?.from === 3.5 && info.cuts[0]?.to === 4);
  const dark = buildVideoInfo("d", 4, [0, 1, 2, 3].map((t) => ({ t, diff: 0.05, lum: t === 2 ? 0.02 : 0.5, sharp: 0.3 })));
  check("Qorong'i kadr past baho oladi", dark.samples[2].score < dark.samples[1].score);
  check("Bo'sh ma'lumot xato bermaydi", buildVideoInfo("e", 5, []).samples.length === 1);
}

// ---------- Montaj rejasi ----------
console.log("\n== Montaj rejasi ==");
function makeVideo(id: string, duration: number, cutTimes: number[]): VideoInfo {
  const raw: RawSample[] = [];
  for (let t = 0; t <= duration; t += 0.5) {
    const cut = cutTimes.some((c) => Math.abs(t - c) < 0.01);
    raw.push({ t, diff: t === 0 ? 0 : cut ? 0.6 : 0.04 + random() * 0.1, lum: 0.3 + random() * 0.4, sharp: random() });
  }
  return buildVideoInfo(id, duration, raw);
}

function verify(name: string, videos: VideoInfo[], beats: number[], total: number, beatsPerCut: number, options: { expectNoReuse?: boolean; shortFootage?: boolean } = {}) {
  const plan = planEdit({ beats, total, beatsPerCut, videos });
  const lengths = plan.segments.reduce((sum, s) => sum + (s.outPoint - s.inPoint), 0);
  check(`${name}: jami uzunlik musiqaga teng`, Math.abs(lengths - total) < 1e-6, `${lengths.toFixed(3)} / ${total}`);
  let contiguous = true;
  plan.segments.forEach((s, i) => {
    const expected = i === 0 ? 0 : plan.segments[i - 1].at + (plan.segments[i - 1].outPoint - plan.segments[i - 1].inPoint);
    if (Math.abs(s.at - expected) > 1e-6) contiguous = false;
  });
  check(`${name}: bo'shliqsiz`, contiguous);
  const byId = new Map(videos.map((video) => [video.mediaId, video]));
  const inside = plan.segments.every((s) => {
    const video = byId.get(s.mediaId)!;
    return s.inPoint >= -1e-6 && s.outPoint <= video.duration + 1e-6 && s.outPoint - s.inPoint >= 0.19;
  });
  check(`${name}: kesimlar video ichida va 0.2 s dan uzun`, inside);
  const noCrossing = plan.segments.every((s) => byId.get(s.mediaId)!.cuts.every((c) => !(s.inPoint < c.to - 1e-6 && s.outPoint > c.from + 1e-6) || s.outPoint <= c.from + 1e-6 || s.inPoint >= c.to - 1e-6));
  check(`${name}: sahna almashuvini kesib o'tmaydi`, noCrossing);
  const onBeat = plan.segments.slice(1).filter((s) => beats.some((b) => Math.abs(b - s.at) < 0.01) || Math.abs(s.at - plan.boundaries.find((x) => Math.abs(x - s.at) < 0.01)!) < 0.01 && beats.length < 3).length;
  const share = onBeat / Math.max(1, plan.segments.length - 1);
  if (options.shortFootage) {
    // Manba kadr segmentdan qisqa: zarbaga tushmagan kesimlar bo'lishi tabiiy, lekin hisobot ularni sanashi kerak
    check(`${name}: zarbaga tushmagan kesimlar sanaladi`, plan.offBeatCuts > 0, `${plan.offBeatCuts} ta`);
  } else {
    check(`${name}: kesimlarning ko'pi zarbada`, beats.length < 3 || share >= 0.8, `${Math.round(share * 100)}%`);
  }
  if (options.expectNoReuse) {
    let reuse = 0;
    for (const video of videos) {
      const parts = plan.segments.filter((s) => s.mediaId === video.mediaId).sort((a, b) => a.inPoint - b.inPoint);
      for (let i = 1; i < parts.length; i++) reuse += Math.max(0, parts[i - 1].outPoint - parts[i].inPoint);
    }
    check(`${name}: bir kadr takrorlanmaydi`, reuse < 1e-6, `${reuse.toFixed(2)} s`);
  }
  return plan;
}

{
  const beats: number[] = [];
  for (let t = 0.31; t < 30; t += 0.5) beats.push(t); // 120 BPM
  const videos = [makeVideo("a", 40, [10, 25]), makeVideo("b", 30, [12]), makeVideo("c", 20, [])];
  const plan = verify("120 BPM, 2 zarbada kesim, ko'p kadr", videos, beats, 30, 2, { expectNoReuse: true });
  check("Kesimlar soni mantiqiy", plan.segments.length >= 20 && plan.segments.length <= 40, `${plan.segments.length} ta`);
  const used = new Set(plan.segments.map((s) => s.mediaId));
  check("Barcha videolardan foydalanildi", used.size === 3);
}
{
  const beats: number[] = [];
  for (let t = 0.2; t < 20; t += 0.4) beats.push(t); // 150 BPM
  verify("150 BPM, har zarbada kesim, kam kadr (takror kerak)", [makeVideo("a", 8, [4])], beats, 20, 1);
}
{
  const beats: number[] = [];
  for (let t = 0.5; t < 45; t += 0.75) beats.push(t); // 80 BPM
  verify("80 BPM, 4 zarbada kesim (sekin)", [makeVideo("a", 60, []), makeVideo("b", 25, [8, 16])], beats, 45, 4, { expectNoReuse: true });
}
verify("Zarba yo'q: teng oraliqli kesim", [makeVideo("a", 30, [10]), makeVideo("b", 20, [])], [], 24, 1, { expectNoReuse: true });
verify("Juda qisqa kadrlar (0.5-1 s)", [makeVideo("a", 1, []), makeVideo("b", 0.8, [])], [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], 4, 2, { shortFootage: true });
{
  let threw = false;
  try {
    planEdit({ beats: [], total: 10, beatsPerCut: 1, videos: [] });
  } catch {
    threw = true;
  }
  check("Video bo'lmasa, aniq xato beradi", threw);
}

// ---------- Topshiriqni tushunish ----------
console.log("\n== Topshiriqni tushunish ==");
const intents: Array<[string, (i: ReturnType<typeof parseIntent>) => boolean, string]> = [
  ["Videoni musiqaga mos qilib edit qil", (i) => i.edit && i.subtitles === null && i.pace === "normal", "musiqaga mos edit"],
  ["30 soniyalik dinamik reklama yarat", (i) => i.edit && i.maxSeconds === 30 && i.pace === "fast", "dinamik reklama, 30 s"],
  ["Videoni kinematografik qil", (i) => i.edit && i.pace === "slow", "kinematografik"],
  ["videoga subtitr qo'sh", (i) => !i.edit && i.subtitles === "on", "subtitr qo'sh"],
  ["Subtitrni o'chir", (i) => !i.edit && i.subtitles === "off", "subtitrni o'chir"],
  ["musiqaga mos edit qil va subtitr qo'sh", (i) => i.edit && i.subtitles === "on", "ikkalasi"],
  ["Сделай монтаж под музыку, быстро", (i) => i.edit && i.pace === "fast", "ruscha"],
  ["Edit to the music, 20 seconds", (i) => i.edit && i.maxSeconds === 20, "inglizcha"],
  ["videoning ovozi qolsin, musiqaga edit qil", (i) => i.edit && i.keepSound, "asl ovoz"],
  ["salom, ob-havo qanday?", (i) => i.unknown, "begona matn"],
  ["", (i) => i.unknown, "bo'sh matn"],
];
for (const [text, test, label] of intents) check(`"${text || "(bo'sh)"}"`, test(parseIntent(text)), label);

console.log(`\nNatija: ${passed} o'tdi, ${failed} xato.`);
process.exit(failed === 0 ? 0 : 1);
