/*
 * AI montaj hisob-kitoblarini sinash (ritm aniqligi, montaj rejasi, topshiriqni tushunish).
 * Ishga tushirish: npm run check:ai
 * Haqiqiy musiqa o'rniga sun'iy musiqa ishlatiladi: to'g'ri javob oldindan ma'lum.
 */
import { detectBeats, BEAT_SAMPLE_RATE } from "../../src/features/video-editor/ai/beats.ts";
import { hasStrongEdit, parseIntent } from "../../src/features/video-editor/ai/intent.ts";
import { buildEffectPlan, commandFromAction, parseEffectCommand, planIsStale, type EffectCommand } from "../../src/features/video-editor/ai/effectCommands.ts";
import { timelineReducer, initialHistory } from "../../src/features/video-editor/timeline/timelineReducer.ts";
import { planEdit } from "../../src/features/video-editor/ai/planner.ts";
import { KARAOKE_EFFECT, karaokeAss, karaokeState, karaokeWords } from "../../src/features/video-editor/subtitles/karaoke.ts";
import { newTextItem, parseTextItem, parseTextItems, popScale, textAssEvent, textFrame, typeStep } from "../../src/features/video-editor/effects/text/textTrack.ts";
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

// ---------- Effekt buyruqlari (Effects Engine 3-bosqich) ----------
console.log("\nEffekt buyruqlari:");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const fxCases: Array<[string, (c: EffectCommand | null) => boolean, string]> = [
  ["101 va 102 ni 5-kadrga qo'sh", (c) => same(c?.groups, [{ ids: [101, 102], target: { kind: "clips", numbers: [5] } }]), "ikki effekt, 5-kadr"],
  ["101 ni 2-kadrga, 302 ni butun videoga qo'sh", (c) => c?.groups.length === 2 && same(c.groups[1].target, { kind: "all" }), "aralash guruhlar"],
  ["1, 3 va 4-kadrlarga 104 qo'sh", (c) => same(c?.groups[0].target, { kind: "clips", numbers: [1, 3, 4] }), "kadrlar ro'yxati"],
  ["2-4 kadrlarga glitch qo'sh 80%", (c) => same(c?.groups[0], { ids: [101], target: { kind: "clips", numbers: [2, 3, 4] } }) && c?.intensity === 80, "oraliq, nom, kuch"],
  ["добавь 101 на кадр 3", (c) => same(c?.groups[0].target, { kind: "clips", numbers: [3] }), "ruscha"],
  ["add vhs to clip 2", (c) => c?.groups[0].ids[0] === 105, "inglizcha nom"],
  ["201 ni oxirgi kadrga qo'sh", (c) => c?.groups[0].target?.kind === "last", "oxirgi kadr"],
  ["003 ni 2-kadrga 4x", (c) => c?.speed === 4 && c.groups[0].ids[0] === 3, "tezlik"],
  ["101 ni olib tashla", (c) => c?.op === "remove", "olib tashlash"],
  ["убери vhs со всех клипов", (c) => c?.op === "remove" && c.groups[0].target?.kind === "all", "ruscha olib tashlash"],
  ["999 effektini qo'sh", (c) => same(c?.unknownIds, [999]) && c?.groups.length === 0, "noma'lum raqam"],
  ["videoni musiqaga mos montaj qil", (c) => c === null, "effekt yo'q"],
  ["cinematic qil", (c) => c === null, "uslub, effekt emas"],
  ["720p da eksport", (c) => c === null, "720p effekt emas"],
];
for (const [text, test, label] of fxCases) check(`"${text}"`, test(parseEffectCommand(text)), label);
check("cinematic effekti montajni ishga tushirmaydi", !hasStrongEdit("cinematic effektini qo'sh") && hasStrongEdit("musiqaga edit qil va 101 qo'sh"));

const clipOf = (id: string) => ({ id, mediaId: "m", inPoint: 0, outPoint: 3, volume: 1 });
const fxTracks = { video: ["a", "b", "c", "d", "e"].map(clipOf), audio1: [], audio2: [], audio3: [] };
const planOf = (text: string, effects: Parameters<typeof buildEffectPlan>[2] = []) => buildEffectPlan(parseEffectCommand(text)!, fxTracks, effects);
{
  const p = planOf("101 va 102 ni 5-kadrga qo'sh");
  check("reja: 2 effekt 5-klipga", p.actions.length === 2 && p.actions.every((a) => a.type === "effectAdd" && a.effect.scope.kind === "clip" && a.effect.scope.clipId === "e"));
  check("reja: yo'q klip halol aytiladi", same(planOf("101 ni 7-kadrga qo'sh").issues, [{ kind: "noClip", numbers: [7], count: 5 }]));
  check("reja: o'tish oxirgi klipga qo'yilmaydi", planOf("201 ni 5-kadrga qo'sh").issues[0]?.kind === "lastTransition");
  const all = planOf("201 ni hammasiga qo'sh").actions[0];
  check("reja: o'tish hammasiga = oxirgisidan boshqa", all?.type === "transition" && same(all.clipIds, ["a", "b", "c", "d"]));
  check("reja: takror qo'shilmaydi", planOf("302 ni hammasiga qo'sh", [{ id: "x", effectId: 302, scope: { kind: "all" }, params: {}, enabled: true }]).issues[0]?.kind === "duplicate");
  check("reja: matnsiz matn effekti", planOf("401 va 101 ni 1-kadrga").issues[0]?.kind === "needText");
  check("reja: tezlik klipga yoziladi", planOf("003 ni 2-kadrga 4x").actions[0]?.type === "speed");

  // Bitta Undo qadami: reja qo'llanadi, Ctrl+Z hammasini birga qaytaradi
  const start = timelineReducer(initialHistory(), { type: "set", tracks: fxTracks });
  const mixed = planOf("101 ni 2-kadrga, 302 ni butun videoga, 201 ni 1-kadrga qo'sh");
  const after = timelineReducer(start, { type: "batch", actions: mixed.actions });
  check("batch: hammasi qo'llandi", after.present.effects.length === 2 && after.present.tracks.video[0].transition?.id === 201);
  check("batch: tarixda bitta qadam", after.past.length === start.past.length + 1);
  const undone = timelineReducer(after, { type: "undo" });
  check("batch: Ctrl+Z hammasini qaytaradi", undone.present.effects.length === 0 && !undone.present.tracks.video[0].transition);
  check("reja eskirganini aniqlash", planIsStale(mixed, { ...fxTracks, video: fxTracks.video.slice(1) }) && !planIsStale(mixed, fxTracks));
  const two = buildEffectPlan([parseEffectCommand("101 va 102 ni 2-kadrga qo'sh")!, parseEffectCommand("302 ni hammasiga qo'sh")!], fxTracks, []);
  check("bir nechta topshiriq bitta rejaga yig'iladi", two.lines.length === 3 && two.actions.length === 3);
  const fromAgent = commandFromAction({ type: "effects", op: "add", groups: [{ ids: [101, 555], clips: [2] }], intensity: 50, speed: null });
  check("OpenAI amali o'qiladi", same(fromAgent?.groups, [{ ids: [101], target: { kind: "clips", numbers: [2] } }]) && same(fromAgent?.unknownIds, [555]) && fromAgent?.intensity === 50);
}

console.log("\nMatn yo'lagi (401–404):");
{
  const kin = newTextItem("k", "Salom dunyo", 2, 401, 5);
  const f0 = textFrame(kin, 2);
  check("401: boshida so'zlar ko'rinmaydi", f0 !== null && f0.parts[0].opacity === 0 && f0.parts[0].scale === 0.6);
  const f1 = textFrame(kin, 2.2);
  check("401: so'zlar birin-ketin chiqadi", f1 !== null && f1.parts[0].opacity > f1.parts[2].opacity && f1.parts[2].opacity > 0);
  check("401: vaqtdan tashqarida chizilmaydi", textFrame(kin, 1.9) === null && textFrame(kin, 5) === null);
  const type = newTextItem("t", "ABCDE", 0, 402, 10);
  const step = typeStep(type);
  check("402: harflar soni vaqt bilan o'sadi", textFrame(type, 0)!.parts[0].text === "A" && textFrame(type, step * 2.5)!.parts[0].text === "ABC" && textFrame(type, 9)!.parts.length === 1);
  check("403: 0 → 115% → 100%", popScale(0) === 0 && Math.abs(popScale(0.18) - 1.15) < 1e-9 && popScale(0.5) === 1);
  const fade = newTextItem("f", "Hi", 0, 404, 3);
  check("404: asta paydo bo'ladi va yo'qoladi", textFrame(fade, 0)!.opacity === 0 && textFrame(fade, 1.5)!.opacity === 1 && textFrame(fade, 2.9)!.opacity < 0.5);

  const ass401 = textAssEvent(kin, 1920, 1080);
  check("ASS 401: har so'zga alohida animatsiya", ass401.startsWith("Dialogue: 1,0:00:02.00,0:00:05.00,Default") && ass401.includes("\\t(0,250,") && ass401.includes("\\t(120,370,"));
  check("ASS joylashuv: markaz va o'lcham", ass401.includes("\\an5\\pos(960,540)") && ass401.includes("\\fs97"));
  check("ASS 403 va 404", textAssEvent({ ...kin, animation: 403 }, 1080, 1920).includes("\\fscx0\\fscy0\\t(0,180,\\fscx115\\fscy115)") && textAssEvent(fade, 1280, 720).includes("\\fad(400,400)"));
  const evil = textAssEvent(newTextItem("e", "a{\\b0}b\nc", 0, 404, 2), 640, 360);
  check("ASS: boshqaruv belgilari matndan tozalanadi", evil.endsWith("ab0b\\Nc") && !evil.includes("{\\b0}"));

  check("tekshiruv: noto'g'ri elementlar rad etiladi", parseTextItem({ id: "x", text: "  ", start: 0, end: 2, animation: 401 }) === null && parseTextItem({ id: "x", text: "a", start: 0, end: 2, animation: 101 }) === null);
  const fixed = parseTextItem({ id: "x", text: "a", start: 0, end: 2, animation: 404, y: 5, size: -1, color: "red" });
  check("tekshiruv: qiymatlar chegaraga keltiriladi", fixed !== null && fixed.y === 0.92 && fixed.size === 0.04 && fixed.color === "#ffffff");
  check("tekshiruv: takror id tashlab yuboriladi", parseTextItems([kin, kin, fade]).length === 2);

  const base = timelineReducer(timelineReducer(initialHistory(), { type: "set", tracks: fxTracks }), { type: "textAdd", item: kin });
  const typed = timelineReducer(timelineReducer(base, { type: "textUpdate", id: "k", patch: { text: "Sal" } }), { type: "textUpdate", id: "k", patch: { text: "Salom" } });
  check("reducer: matn qo'shiladi va o'zgaradi", typed.present.texts.length === 1 && typed.present.texts[0].text === "Salom");
  check("reducer: ketma-ket yozish — bitta Ctrl+Z", timelineReducer(typed, { type: "undo" }).present.texts[0].text === "Salom dunyo");
  check("reducer: chegaradan tashqari qiymat tuzatiladi", timelineReducer(base, { type: "textUpdate", id: "k", patch: { end: 0, size: 9 } }).present.texts[0].end === 2.3);
  check("reducer: o'chirish va qaytarish", timelineReducer(timelineReducer(base, { type: "textRemove", id: "k" }), { type: "undo" }).present.texts.length === 1);

  const c1 = parseEffectCommand("\"Yangi kolleksiya\" matnini 2-kadrga 401 bilan qo'sh");
  check("AI: qo'shtirnoqdagi matn o'qiladi", c1?.text === "Yangi kolleksiya" && same(c1.groups[0], { ids: [401], target: { kind: "clips", numbers: [2] } }));
  check("AI: «» qo'shtirnoq, matndagi raqam effekt emas", same(parseEffectCommand("«Chegirma 50%» ni 403 bilan qo'sh")?.groups[0]?.ids, [403]) && parseEffectCommand("«Chegirma 50%» ni 403 bilan qo'sh")?.intensity === null);
  const tp = buildEffectPlan(c1!, fxTracks, []);
  const added = tp.actions[0];
  check("AI reja: matn klip vaqtiga qo'yiladi", added?.type === "textAdd" && added.item.start === 3 && added.item.end === 6 && added.item.animation === 401);
  check("AI reja: matnsiz so'ralsa halol aytiladi", buildEffectPlan(parseEffectCommand("402 ni hammasiga qo'sh")!, fxTracks, []).issues[0]?.kind === "needText");
  const placed = timelineReducer(base, { type: "batch", actions: tp.actions }).present.texts;
  check("AI reja: matn takror qo'shilmaydi", buildEffectPlan(c1!, fxTracks, [], placed).issues[0]?.kind === "duplicate");
  check("AI reja: olib tashlash", buildEffectPlan(parseEffectCommand("401 ni olib tashla")!, fxTracks, [], placed).actions.length === 2);
  check("OpenAI amali: matn o'qiladi", commandFromAction({ type: "effects", op: "add", groups: [{ ids: [404], clips: "all" }], text: "Salom" })?.text === "Salom");
}

console.log("\nKaraoke subtitr (405):");
{
  const words = karaokeWords("Bugun  yangi kolleksiyamiz", 1, 4);
  check("so'zlar ketma-ket, uzun so'z uzoqroq", words.length === 3 && words[0].start === 1 && Math.abs(words[1].start - words[0].end) < 1e-9 && words[2].end - words[2].start > words[1].end - words[1].start);
  check("oxirgi so'z qator tugashidan oldin yonadi", words[2].end < 4 && words[2].end > 3.5);
  const at = karaokeState(words, words[1].start + 0.1);
  check("hozirgi so'z yonadi va kattalashadi", at[0].on && at[1].on && !at[2].on && at[1].scale > 1 && at[0].scale === 1);
  check("oxirgi so'z qator oxirigacha katta", karaokeState(words, 3.99)[2].scale === 1.12);
  const ass = karaokeAss(words, 1, "#ffd60a");
  check("ASS: har so'z o'z vaqtida rangga kiradi", ass.startsWith("{\\1c&HFFFFFF&") && ass.includes("\\t(0,1,\\1c&H000AD6FF&)") && ass.split("{").length === 4);
  check("ASS: matndagi boshqaruv belgilari tozalanadi", !karaokeAss(karaokeWords("a{\\b1}b", 0, 1), 0, "#ffffff").includes("{\\b1}"));
  check("bo'sh qator", karaokeWords("   ", 0, 2).length === 0 && karaokeWords("a", 2, 2).length === 0);
  const kp = buildEffectPlan(parseEffectCommand("karaoke subtitr qo'sh")!, fxTracks, []);
  check("AI: «karaoke» = 405, subtitr uslubi", kp.karaoke === true && kp.actions.length === 0 && kp.lines[0]?.effectId === KARAOKE_EFFECT);
  check("AI: 405 ni olib tashlash", buildEffectPlan(parseEffectCommand("405 ni olib tashla")!, fxTracks, []).karaoke === false);
}

console.log(`\nNatija: ${passed} o'tdi, ${failed} xato.`);
process.exit(failed === 0 ? 0 : 1);
