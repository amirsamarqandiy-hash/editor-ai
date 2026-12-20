import { outputLength, sourceOffset, type SpeedSetting } from "../src/features/video-editor/effects/velocity/speedMath.ts";

/*
 * Tezlik effektining FFmpeg versiyasi. Jonli ko'rinish bilan bir xil speedMath.ts hisobidan foydalanadi.
 *
 * Video: setpts — manba vaqtini timeline vaqtiga aylantiruvchi bo'lakli-chiziqli funksiya (K tugun).
 *        Keyin keladigan fps filtri kadrlarni doimiy tezlikka keltiradi (sekinlashganda kadr takrorlanadi).
 * Ovoz:  egri chiziq bo'lsa — ovoz N bo'lakka bo'linib, har biri o'z o'rtacha tezligida atempo bilan cho'ziladi
 *        (atempo vaqt o'tishi bilan o'zgarmaydi, shuning uchun bo'laklarga ajratiladi). Ovoz balandligi (pitch) saqlanadi.
 */

const VIDEO_KNOTS = 32;
const AUDIO_PIECES = 16;
const n = (value: number) => Number(value.toFixed(5)).toString();

const isConstant = (speed: SpeedSetting) => speed.points.every(([, s]) => Math.abs(s - speed.points[0][1]) < 1e-6);

/** atempo bir filtrda 0.5…100 oralig'ida ishlaydi: kerak bo'lsa zanjir qilinadi. */
function atempo(factor: number): string {
  const parts: string[] = [];
  let rest = factor;
  while (rest < 0.5) {
    parts.push("atempo=0.5");
    rest /= 0.5;
  }
  while (rest > 100) {
    parts.push("atempo=100");
    rest /= 100;
  }
  parts.push(`atempo=${n(rest)}`);
  return parts.join(",");
}

/** Timeline tugunlari: [timeline vaqti, manba vaqti] (klip boshidan). */
function knots(speed: SpeedSetting, sourceLength: number, count: number) {
  const total = outputLength(sourceLength, speed);
  return Array.from({ length: count + 1 }, (_, k) => {
    const out = (total * k) / count;
    return [out, sourceOffset(speed, out, total)] as const;
  });
}

export type SpeedPlan = {
  /** Timeline'dagi uzunlik (soniya) — segmentning -t qiymati. */
  seconds: number;
  /** Video filtri (fit'dan OLDIN qo'yiladi); tezlik yo'q bo'lsa — bo'sh. */
  video: string;
  /** Ovoz filtri (volume'dan oldin); tezlik yo'q bo'lsa — bo'sh. */
  audio: string;
};

export function speedPlan(speed: SpeedSetting | null, sourceLength: number): SpeedPlan {
  if (!speed) return { seconds: sourceLength, video: "", audio: "" };
  const seconds = outputLength(sourceLength, speed);

  if (isConstant(speed)) {
    const s = speed.points[0][1];
    return { seconds, video: `setpts=PTS-STARTPTS,setpts=(PTS)/${n(s)}`, audio: `asetpts=PTS-STARTPTS,${atempo(s)}` };
  }

  // Video: X — manba vaqti; har oraliqda chiziqli: out = o_k + (X - s_k) * slope_k
  const points = knots(speed, sourceLength, VIDEO_KNOTS);
  let expr = "";
  for (let k = VIDEO_KNOTS - 1; k >= 0; k--) {
    const [o0, s0] = points[k];
    const [o1, s1] = points[k + 1];
    const slope = s1 > s0 ? (o1 - o0) / (s1 - s0) : 0;
    const segment = `${n(o0)}+(T-${n(s0)})*${n(slope)}`;
    expr = k === VIDEO_KNOTS - 1 ? segment : `if(lt(T,${n(s1)}),${segment},${expr})`;
  }
  const video = `setpts=PTS-STARTPTS,setpts='(${expr})/TB'`;

  // Ovoz: bo'laklarga ajratib, har birini o'z tezligida
  const pieces = knots(speed, sourceLength, AUDIO_PIECES);
  const split = Array.from({ length: AUDIO_PIECES }, (_, i) => `[sa${i}]`).join("");
  const chains = Array.from({ length: AUDIO_PIECES }, (_, i) => {
    const [o0, s0] = pieces[i];
    const [o1, s1] = pieces[i + 1];
    const tempo = o1 > o0 ? (s1 - s0) / (o1 - o0) : 1;
    return `[sa${i}]atrim=start=${n(s0)}:end=${n(s1)},asetpts=PTS-STARTPTS,${atempo(tempo)}[sb${i}]`;
  });
  const joined = Array.from({ length: AUDIO_PIECES }, (_, i) => `[sb${i}]`).join("");
  const audio = `asetpts=PTS-STARTPTS,asplit=${AUDIO_PIECES}${split};${chains.join(";")};${joined}concat=n=${AUDIO_PIECES}:v=0:a=1`;
  return { seconds, video, audio };
}
