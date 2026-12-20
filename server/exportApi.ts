/*
 * Lokal eksport xizmati: brauzerdan fayllarni oladi va FFmpeg bilan haqiqiy MP4 yasaydi.
 * Faqat shu kompyuterda ishlaydi (localhost). 7-bosqichda to'liq backend'ga ko'chiriladi.
 *
 * Xavfsizlik:
 * - foydalanuvchi matni buyruq argumentiga tushmaydi (shell yo'q, fayl nomlarini server beradi);
 * - faqat localhost manzili va shu sahifadan kelgan so'rovlar qabul qilinadi;
 * - kirish fayllari ffprobe bilan tekshiriladi, faqat oddiy media formatlari o'tadi.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, readdirSync } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { Transform } from "node:stream";
import { chainFilter, parseChain } from "./effectsFfmpeg.ts";
import type { ChainItem } from "../src/features/video-editor/effects/catalog.ts";
import { speedPlan } from "./speedFfmpeg.ts";
import { outputLength, parseSpeed, type SpeedSetting } from "../src/features/video-editor/effects/velocity/speedMath.ts";
import { transitionFilter } from "./transitionsFfmpeg.ts";
import { parseTransition, transitionParts, type TransitionSetting } from "../src/features/video-editor/effects/transitions/transitions.ts";
import { pipeline } from "node:stream/promises";
import { karaokeAss, karaokeWords } from "../src/features/video-editor/subtitles/karaoke.ts";
import { MAX_TEXTS, parseTextItem, textAssEvent, type TextItem } from "../src/features/video-editor/effects/text/textTrack.ts";

const ROOT = join(tmpdir(), "editora-export");
const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_FILES = 50;
const MAX_CLIPS = 100;
const MAX_CUES = 1500;
const MAX_SECONDS = 30 * 60;
const SIZES = new Set([720, 1080, 1280, 1920, 2160, 3840]);
const FORMATS = ["mov,mp4,m4a,3gp,3g2,mj2", "matroska,webm", "mp3", "wav", "aac", "ogg", "flac"];

type JobState = "uploading" | "rendering" | "done" | "error" | "cancelled";
type Job = {
  id: string;
  dir: string;
  fileCount: number;
  state: JobState;
  progress: number;
  error?: string;
  child?: ChildProcess;
  size?: number;
};

type ClipSpec = { file: number; in: number; out: number; volume: number; effects: ChainItem[]; speed: SpeedSetting | null; transition: TransitionSetting | null };
type SubStyle = { preset: "plain" | "pop" | "box" | "glow" | "karaoke"; color: string };
type CueSpec = { start: number; end: number; text: string; /** Pastki cheti: kadr balandligining ulushi */ y?: number };
type Spec = { width: number; height: number; fps: number; quality: "standard" | "high"; video: ClipSpec[]; audio: ClipSpec[][]; subtitles: CueSpec[]; subStyle: SubStyle; texts: TextItem[] };
type Probe = { hasVideo: boolean; hasAudio: boolean };

class ApiError extends Error {
  status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}

const jobs = new Map<string, Job>();

// ---------- FFmpeg'ni topish ----------
export function findTool(name: "ffmpeg" | "ffprobe"): string | null {
  const exe = process.platform === "win32" ? `${name}.exe` : name;
  const custom = process.env.FFMPEG_DIR;
  const dirs = [...(custom ? [custom] : []), join(homedir(), "ffmpeg"), ...(process.env.PATH ?? "").split(process.platform === "win32" ? ";" : ":")];
  const packages = join(process.env.LOCALAPPDATA ?? "", "Microsoft", "WinGet", "Packages");
  if (process.env.LOCALAPPDATA && existsSync(packages)) {
    for (const pkg of readdirSync(packages).filter((entry) => entry.startsWith("Gyan.FFmpeg"))) {
      for (const sub of readdirSync(join(packages, pkg))) dirs.push(join(packages, pkg, sub, "bin"));
    }
  }
  for (const dir of dirs) {
    if (dir && existsSync(join(dir, exe))) return join(dir, exe);
  }
  return null;
}

// ---------- Tekshiruv ----------
function num(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new ApiError(400, "bad-request");
  return value;
}

function list(value: unknown, max: number): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > max || value.some((item) => typeof item !== "object" || item === null)) throw new ApiError(400, "bad-request");
  return value as Record<string, unknown>[];
}

function parseSpec(data: Record<string, unknown>, fileCount: number): Spec {
  const clips = (value: unknown, isVideo = false): ClipSpec[] =>
    list(value, MAX_CLIPS).map((item) => {
      const file = num(item.file, 0, fileCount - 1);
      const start = num(item.in, 0, 86400);
      const end = num(item.out, start + 0.05, 86400);
      if (!Number.isInteger(file)) throw new ApiError(400, "bad-request");
      let effects: ChainItem[];
      try {
        effects = parseChain(item.effects);
      } catch {
        throw new ApiError(400, "bad-request");
      }
      // Tezlik faqat video kliplarda; berilgan bo'lsa-yu noto'g'ri bo'lsa — rad etiladi
      const speed = isVideo && item.speed !== undefined && item.speed !== null ? parseSpeed(item.speed) : null;
      if (isVideo && item.speed && !speed) throw new ApiError(400, "bad-request");
      const transition = isVideo && item.transition !== undefined && item.transition !== null ? parseTransition(item.transition) : null;
      if (isVideo && item.transition && !transition) throw new ApiError(400, "bad-request");
      return { file, in: start, out: end, volume: num(item.volume, 0, 1), effects, speed, transition };
    });
  const audioLanes = (value: unknown): unknown[] => {
    if (!Array.isArray(value) || value.length > 3) throw new ApiError(400, "bad-request");
    return value;
  };
  const width = num(data.width, 1, 3840);
  const height = num(data.height, 1, 3840);
  const fps = num(data.fps, 24, 60);
  if (!SIZES.has(width) || !SIZES.has(height) || ![24, 30, 60].includes(fps)) throw new ApiError(400, "bad-request");
  const quality = data.quality === "high" ? "high" : "standard";
  const subtitles = list(data.subtitles, MAX_CUES).map((item) => {
    const start = num(item.start, 0, MAX_SECONDS);
    const end = num(item.end, start, MAX_SECONDS);
    if (typeof item.text !== "string" || item.text.length > 200) throw new ApiError(400, "bad-request");
    const y = item.y === undefined ? undefined : num(item.y, 0.05, 0.98);
    return { start, end, text: item.text, y };
  });
  const rawStyle = (typeof data.subtitleStyle === "object" && data.subtitleStyle !== null ? data.subtitleStyle : {}) as Record<string, unknown>;
  const presets = ["plain", "pop", "box", "glow", "karaoke"] as const;
  const subStyle: SubStyle = {
    preset: presets.find((preset) => preset === rawStyle.preset) ?? "plain",
    color: typeof rawStyle.color === "string" && /^#[0-9a-f]{6}$/i.test(rawStyle.color) ? rawStyle.color : "#ffd60a",
  };
  // Matn yo'lagi (401–404): har bir element qat'iy tekshiriladi; noto'g'risi bo'lsa — butun so'rov rad etiladi
  const texts = data.texts === undefined ? [] : list(data.texts, MAX_TEXTS).map((raw) => {
    const item = parseTextItem(raw);
    if (!item) throw new ApiError(400, "bad-request");
    return item;
  });
  const spec: Spec = { width, height, fps, quality, video: clips(data.video, true), audio: audioLanes(data.audio).map((lane) => clips(lane)).filter((lane) => lane.length > 0), subtitles, subStyle, texts };
  const total = totalSeconds(spec);
  if (total <= 0 || total > MAX_SECONDS) throw new ApiError(400, "bad-request");
  return spec;
}

/** Klipning yakuniy videodagi uzunligi (tezlik effekti hisobga olinadi). */
const clipSeconds = (clip: ClipSpec) => outputLength(clip.out - clip.in, clip.speed ?? undefined);
const length = (clips: ClipSpec[]) => clips.reduce((sum, clip) => sum + clipSeconds(clip), 0);
const totalSeconds = (spec: Spec) => Math.max(length(spec.video), ...spec.audio.map(length));

// ---------- Subtitr (ASS) ----------
function assTime(seconds: number): string {
  const cs = Math.round(seconds * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor(cs / 6000) % 60;
  const s = Math.floor(cs / 100) % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

/** "#rrggbb" → ASS rangi "&H00BBGGRR&". */
const assColor = (hex: string) => `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}&`.toUpperCase();

/** Har bir qator boshidagi animatsiya teglari (brauzerdagi ko'rinish bilan bir xil). */
function styleTags(style: SubStyle, size: number): string {
  const pop = "\\fscx60\\fscy60\\t(0,90,\\fscx112\\fscy112)\\t(90,160,\\fscx100\\fscy100)";
  if (style.preset === "pop") return `\\1c${assColor(style.color)}\\3c&H000000&\\bord${Math.max(3, Math.round(size * 0.1))}${pop}`;
  if (style.preset === "box") return pop;
  // Karaoke (405): qatorning o'zi faqat qora chegara bilan; so'zlar rangi har so'zning o'z teglarida
  if (style.preset === "karaoke") return `\\3c&H000000&\\bord${Math.max(3, Math.round(size * 0.1))}`;
  if (style.preset === "glow") return `\\1c&HFFFFFF&\\3c${assColor(style.color)}\\bord${Math.max(3, Math.round(size * 0.12))}\\blur${Math.max(3, Math.round(size * 0.16))}\\fad(120,0)`;
  return "";
}

function assDocument(spec: Spec): string {
  const size = Math.round(Math.min(spec.width, spec.height) * 0.065);
  const margin = Math.round(spec.height * 0.07);
  const tags = styleTags(spec.subStyle, size);
  const styleName = spec.subStyle.preset === "box" ? "Box" : "Default";
  const events = spec.subtitles
    .filter((cue) => cue.text.trim() && cue.end > cue.start)
    .map((cue) => {
      // ASS boshqaruv belgilari olib tashlanadi: matn faqat matn bo'lib qoladi
      const text = cue.text.replace(/[{}\\]/g, "").replace(/\r?\n/g, "\\N");
      // Pastki-o'rta tayanch nuqta (\an2): subtitr rasmning ichida, bir qatorda turadi
      const place = `{\\an2\\pos(${Math.round(spec.width / 2)},${Math.round((cue.y ?? 0.93) * spec.height)})${tags}}`;
      const body = spec.subStyle.preset === "karaoke" ? karaokeAss(karaokeWords(cue.text, cue.start, cue.end), cue.start, spec.subStyle.color) : text.replace(/\\N/g, " ");
      return `Dialogue: 0,${assTime(cue.start)},${assTime(cue.end)},${styleName},,0,0,0,,${place}${body}`;
    });
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${spec.width}`,
    `PlayResY: ${spec.height}`,
    "WrapStyle: 2",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Arial,${size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(size * 0.08))},0,2,${margin},${margin},${margin},1`,
    // Quti: BorderStyle 3 — matn orqasida rangli to'rtburchak (TikTok uslubi), matn qora
    `Style: Box,Arial,${size},&H00111111,&H00111111,${assColor(spec.subStyle.color)},&H00000000,-1,0,0,0,100,100,0,0,3,${Math.max(4, Math.round(size * 0.22))},0,2,${margin},${margin},${margin},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
    ...spec.texts.map((item) => textAssEvent(item, spec.width, spec.height)),
    "",
  ].join("\n");
}

// ---------- FFmpeg ishga tushirish ----------
function run(job: Job, tool: string, args: string[], onTime?: (seconds: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    if (job.state === "cancelled") return reject(new Error("cancelled"));
    const child = spawn(tool, args, { cwd: job.dir, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    job.child = child;
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      if (!onTime) {
        out += text;
        return;
      }
      for (const match of text.matchAll(/out_time_us=(\d+)/g)) onTime(Number(match[1]) / 1e6);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      err = (err + chunk.toString()).slice(-2000);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      job.child = undefined;
      if (code === 0) resolve(out);
      else reject(new Error(err || `ffmpeg: ${code}`));
    });
  });
}

const input = (name: string) => ["-protocol_whitelist", "file,pipe", "-i", name];
const common = ["-hide_banner", "-nostdin", "-y", "-loglevel", "error"];
const progressArgs = ["-progress", "pipe:1", "-nostats"];

async function probe(job: Job, ffprobe: string, index: number): Promise<Probe> {
  const out = await run(job, ffprobe, ["-v", "error", "-protocol_whitelist", "file,pipe", "-show_entries", "format=format_name:stream=codec_type", "-of", "json", `input${index}`]).catch(() => {
    throw new Error("bad-file");
  });
  const data = JSON.parse(out) as { format?: { format_name?: string }; streams?: { codec_type?: string }[] };
  if (!FORMATS.includes(data.format?.format_name ?? "")) throw new Error("bad-file");
  const streams = data.streams ?? [];
  return { hasVideo: streams.some((s) => s.codec_type === "video"), hasAudio: streams.some((s) => s.codec_type === "audio") };
}

async function render(job: Job, spec: Spec, ffmpeg: string, ffprobe: string) {
  const total = totalSeconds(spec);
  const videoLength = length(spec.video);
  const pad = total - videoLength;
  const work = total * 2 + spec.audio.reduce((sum, lane) => sum + length(lane), 0);
  let finished = 0;
  const step = async (seconds: number, args: string[]) => {
    await run(job, ffmpeg, [...common, ...progressArgs, ...args], (time) => {
      // FFmpeg vaqti ba'zan orqaga qaytadi: foiz kamaymasin
      job.progress = Math.max(job.progress, Math.min(0.99, (finished + Math.min(time, seconds)) / work));
    });
    finished += seconds;
    job.progress = Math.min(0.99, finished / work);
  };

  const probes = new Map<number, Probe>();
  for (const clip of [...spec.video, ...spec.audio.flat()]) {
    if (!probes.has(clip.file)) probes.set(clip.file, await probe(job, ffprobe, clip.file));
  }

  const { width: w, height: h, fps } = spec;
  const crf = spec.quality === "high" ? "19" : "23";
  const videoCodec = ["-c:v", "libx264", "-preset", "veryfast", "-crf", crf, "-pix_fmt", "yuv420p"];
  const pcm = ["-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2"];
  const silence = ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"];
  const fit = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},tpad=stop_mode=clone:stop_duration=1`;

  // 1) Har bir video klipni bir xil ko'rinishga keltirish (bittadan — xotira tejaladi)
  const segments: string[] = [];
  const durations = spec.video.map(clipSeconds);
  const transitions = spec.video.map((clip) => clip.transition ?? undefined);
  for (const [index, clip] of spec.video.entries()) {
    const info = probes.get(clip.file)!;
    if (!info.hasVideo) throw new Error("bad-file");
    const plan = speedPlan(clip.speed, clip.out - clip.in);
    const seconds = plan.seconds;
    const name = `v${segments.length}.mkv`;
    const parts = transitionParts(durations, transitions, index);
    const videoFilter = [plan.video, fit, clip.effects.length ? chainFilter(clip.effects, w, h) : "", transitionFilter(parts, w, h, fps)].filter(Boolean).join(",");
    const audioFilter = [plan.audio, `volume=${clip.volume.toFixed(3)},aresample=48000,apad`].filter(Boolean).join(",");
    await step(seconds, [
      "-ss", clip.in.toFixed(3),
      ...input(`input${clip.file}`),
      ...(info.hasAudio ? [] : silence),
      "-map", "0:v:0",
      "-map", info.hasAudio ? "0:a:0" : "1:a:0",
      "-vf", videoFilter,
      "-af", audioFilter,
      ...videoCodec, ...pcm,
      "-t", seconds.toFixed(3),
      name,
    ]);
    segments.push(name);
  }
  // Musiqa videodan uzun bo'lsa, qolgan joy qora kadr
  if (pad > 0.05) {
    const name = `v${segments.length}.mkv`;
    await step(pad, ["-f", "lavfi", "-i", `color=c=black:s=${w}x${h}:r=${fps}`, ...silence, ...videoCodec, ...pcm, "-t", pad.toFixed(3), name]);
    segments.push(name);
  }
  await writeFile(join(job.dir, "video.txt"), segments.map((name) => `file '${name}'`).join("\n"));

  // 2) Musiqa yo'lagi
  for (const [lane, list] of spec.audio.entries()) {
    const parts: string[] = [];
    for (const clip of list) {
      if (!probes.get(clip.file)!.hasAudio) throw new Error("bad-file");
      const seconds = clip.out - clip.in;
      const name = `a${lane}-${parts.length}.wav`;
      await step(seconds, ["-ss", clip.in.toFixed(3), ...input(`input${clip.file}`), "-map", "0:a:0", "-af", `volume=${clip.volume.toFixed(3)},aresample=48000,apad`, ...pcm, "-t", seconds.toFixed(3), name]);
      parts.push(name);
    }
    await writeFile(join(job.dir, `audio${lane}.txt`), parts.map((name) => `file '${name}'`).join("\n"));
  }

  // 3) Birlashtirish, musiqani qo'shish, subtitrni yozish
  const burn = spec.subtitles.some((cue) => cue.text.trim() && cue.end > cue.start) || spec.texts.length > 0;
  if (burn) await writeFile(join(job.dir, "subs.ass"), assDocument(spec), "utf8");
  await step(total, [
    "-f", "concat", "-safe", "0", "-i", "video.txt",
    ...spec.audio.flatMap((_, lane) => ["-f", "concat", "-safe", "0", "-i", `audio${lane}.txt`]),
    ...(spec.audio.length
      ? [
          "-filter_complex",
          `[0:a]apad[base];[base]${spec.audio.map((_, lane) => `[${lane + 1}:a]`).join("")}amix=inputs=${spec.audio.length + 1}:duration=longest:normalize=0,alimiter=level=false[a]`,
          "-map", "0:v:0", "-map", "[a]",
        ]
      : ["-map", "0:v:0", "-map", "0:a:0"]),
    ...(burn ? ["-vf", "ass=subs.ass", ...videoCodec] : ["-c:v", "copy"]),
    "-c:a", "aac", "-b:a", "192k",
    "-movflags", "+faststart",
    "-t", total.toFixed(3),
    "result.mp4",
  ]);

  // Natijani tekshirmasdan "tayyor" demaymiz
  const out = await run(job, ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", "result.mp4"]);
  if (!(Math.abs(Number(out.trim()) - total) < 1)) throw new Error("natija davomiyligi noto'g'ri");
  job.size = (await stat(join(job.dir, "result.mp4"))).size;
}

// ---------- HTTP ----------
function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 512 * 1024) throw new ApiError(413, "bad-request");
    chunks.push(chunk as Buffer);
  }
  try {
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof data !== "object" || data === null) throw new Error();
    return data as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "bad-request");
  }
}

function checkOrigin(req: IncomingMessage) {
  const host = req.headers.host ?? "";
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) throw new ApiError(403, "forbidden");
  const origin = req.headers.origin;
  if (origin && origin !== `http://${host}`) throw new ApiError(403, "forbidden");
  // Maxsus sarlavha boshqa saytlarning oddiy so'rovlarini to'sadi
  if (req.method !== "GET" && req.headers["x-editora"] !== "1") throw new ApiError(403, "forbidden");
}

async function discard(job: Job) {
  job.state = "cancelled";
  job.child?.kill();
  jobs.delete(job.id);
  await rm(job.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
}

async function handle(req: IncomingMessage, res: ServerResponse, path: string) {
  checkOrigin(req);
  const ffmpeg = findTool("ffmpeg");
  const ffprobe = findTool("ffprobe");

  if (req.method === "GET" && path === "/status") return send(res, 200, { ffmpeg: Boolean(ffmpeg && ffprobe) });
  if (!ffmpeg || !ffprobe) throw new ApiError(503, "ffmpeg-missing");

  if (req.method === "POST" && path === "/jobs") {
    const data = await readJson(req);
    const fileCount = num(data.files, 1, MAX_FILES);
    // Kuchsiz kompyuter: bir vaqtda bitta render. Eski ishlar tozalanadi.
    if ([...jobs.values()].some((job) => job.state === "rendering")) throw new ApiError(409, "busy");
    await Promise.all([...jobs.values()].map(discard));
    await rm(ROOT, { recursive: true, force: true }).catch(() => undefined);
    const id = randomUUID();
    const job: Job = { id, dir: join(ROOT, id), fileCount, state: "uploading", progress: 0 };
    await mkdir(job.dir, { recursive: true });
    jobs.set(id, job);
    return send(res, 200, { id });
  }

  const match = /^\/jobs\/([0-9a-f-]{36})(\/[a-z]+)?(?:\/(\d{1,2}))?$/.exec(path);
  const job = match ? jobs.get(match[1]) : undefined;
  if (!match || !job) throw new ApiError(404, "not-found");
  const [, , action, index] = match;

  if (req.method === "PUT" && action === "/files" && index !== undefined) {
    if (job.state !== "uploading" || Number(index) >= job.fileCount) throw new ApiError(400, "bad-request");
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(size > MAX_FILE_BYTES ? new ApiError(413, "too-large") : null, chunk);
      },
    });
    await pipeline(req, limit, createWriteStream(join(job.dir, `input${Number(index)}`)));
    return send(res, 200, { size });
  }

  if (req.method === "POST" && action === "/start") {
    if (job.state !== "uploading") throw new ApiError(400, "bad-request");
    const spec = parseSpec(await readJson(req), job.fileCount);
    job.state = "rendering";
    render(job, spec, ffmpeg, ffprobe)
      .then(() => {
        if (job.state !== "rendering") return;
        job.progress = 1;
        job.state = "done";
      })
      .catch((error: Error) => {
        if (job.state !== "rendering") return;
        job.state = "error";
        job.error = error.message === "bad-file" ? "bad-file" : "render-failed";
        console.error("[eksport]", error.message);
      });
    return send(res, 202, { id: job.id });
  }

  if (req.method === "GET" && action === "/result") {
    if (job.state !== "done") throw new ApiError(409, "not-ready");
    res.setHeader("content-type", "video/mp4");
    res.setHeader("content-length", String(job.size));
    res.setHeader("content-disposition", 'attachment; filename="editora-video.mp4"');
    await pipeline(createReadStream(join(job.dir, "result.mp4")), res);
    return;
  }

  if (req.method === "GET" && !action) return send(res, 200, { state: job.state, progress: job.progress, error: job.error, size: job.size });

  if (req.method === "DELETE" && !action) {
    await discard(job);
    return send(res, 200, {});
  }
  throw new ApiError(404, "not-found");
}

/** `/api/export` ostidagi so'rovlarni qayta ishlaydi (yo'l shu prefiks olib tashlangan holda keladi). */
export function exportApi(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url ?? "/").split("?")[0];
  handle(req, res, path).catch((error: unknown) => {
    if (res.headersSent) return res.destroy();
    const status = error instanceof ApiError ? error.status : 500;
    send(res, status, { error: error instanceof ApiError ? error.message : "render-failed" });
  });
}
