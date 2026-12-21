/*
 * Lokal 3D render xizmati (9-bosqich): sozlamalarni qabul qiladi, Blender'ni ishga tushiradi,
 * HAQIQIY kadr progressini beradi va tayyor MP4 ni qaytaradi. Faqat shu kompyuterda (localhost).
 *
 * Xavfsizlik (5-bosqichdagi qoidalar o'sha-o'sha):
 * - foydalanuvchi matni faqat params.json ichida MA'LUMOT sifatida boradi, buyruq argumentiga tushmaydi (shell yo'q);
 * - rasm fayllarini server nomlaydi va ichini (PNG/JPEG/WEBP belgisi) tekshiradi;
 * - Blender skriptlarsiz va internetsiz ishga tushadi, chiqish joyini server belgilaydi;
 * - bir vaqtda bitta render (kuchsiz kompyuter), 60 daqiqalik chegara.
 *
 * GPU rejimi (pullik, RunPod Serverless): kalit va endpoint faqat shu serverda saqlanadi; brauzerga qaytarilmaydi.
 * GPU ishi foydalanuvchi aniq tasdiqlagandan keyingina boshlanadi (brauzerda), har ishga vaqt chegarasi qo'yiladi
 * va bekor qilinsa, RunPod'ga ham bekor qilish yuboriladi (pul yechilishi to'xtashi uchun).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, readdirSync } from "node:fs";
import { chmod, mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ApiError, checkOrigin, readJson, send } from "./common.ts";
import { findTool } from "./exportApi.ts";
import { makeSoundtrack } from "./soundtrack.ts";

const ROOT = join(tmpdir(), "editora-render");
const TIMEOUT_MS = 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** "Videoga effekt" shabloni: foydalanuvchi videosi (faqat shu kompyuterda qayta ishlanadi). */
const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const SHORT_SIDE: Record<string, number> = { "360p": 360, "720p": 720, "1080p": 1080, "2160p": 2160 };
const GPU_DIR = join(process.env.EDITORA_DATA_DIR || join(homedir(), "editora-data"), "render");
const GPU_FILE = join(GPU_DIR, "gpu.json");
const RUNPOD = (process.env.RUNPOD_BASE_URL || "https://api.runpod.ai").replace(/\/+$/, "");
const DEFAULT_GPU_MINUTES = 20;
const SAMPLES = { draft: 32, final: 128 } as const;

type JobState = "uploading" | "rendering" | "done" | "error" | "cancelled";
type Job = {
  id: string;
  dir: string;
  images: Map<"logo" | "product", string>;
  state: JobState;
  frame: number;
  total: number;
  seconds: number;
  target: "local" | "gpu";
  /** Videoga ovoz qo'shiladimi va video necha soniya. */
  sound?: boolean;
  duration?: number;
  /** GPU rejimi: RunPod ish raqami va holati. */
  remoteId?: string;
  phase?: "queued" | "running";
  /** Birinchi kadr tayyor bo'lgan vaqt (u sahnani tayyorlash uchun uzoq ketadi, tezlik hisobiga kirmaydi). */
  firstSeconds?: number;
  error?: string;
  child?: ChildProcess;
  size?: number;
  /** "video-fx": yuklangan video fayl nomi va effekt qatlamini qo'yish o'lchamlari. */
  video?: string;
  compose?: { width: number; height: number; fps: number; duration: number };
};

const TEMPLATES = ["logo-reveal", "product-spin", "text-promo", "video-fx", "image-3d", "story"];
const CAMERAS = ["static", "push", "orbit", "tilt", "float"];
const MATERIALS = ["matte", "glossy", "metal"];
const RATIOS = ["16:9", "9:16", "1:1"];
const RESOLUTIONS = ["360p", "720p", "1080p", "2160p"];
const FPS = [24, 30, 60];
const COLOR_KEYS = ["background", "primary", "accent", "text"] as const;

const jobs = new Map<string, Job>();

// ---------- Blender'ni topish ----------
function findBlender(): string | null {
  const custom = process.env.BLENDER_PATH;
  if (custom && existsSync(custom)) return custom;
  const candidates: string[] = [];
  const foundation = join(process.env.ProgramFiles ?? "C:\\Program Files", "Blender Foundation");
  if (existsSync(foundation)) {
    // Eng yangi versiya birinchi
    for (const dir of readdirSync(foundation).sort().reverse()) candidates.push(join(foundation, dir, "blender.exe"));
  }
  candidates.push("/Applications/Blender.app/Contents/MacOS/Blender", "/usr/bin/blender", "/snap/bin/blender");
  return candidates.find((path) => existsSync(path)) ?? null;
}

const scriptPath = () => join(process.cwd(), "tools", "blender", "render_scene.py");

// ---------- Tekshiruv ----------
function text(value: unknown, limit: number, required: boolean): string {
  if (value === undefined && !required) return "";
  if (typeof value !== "string" || value.length > limit || (required && !value.trim())) throw new ApiError(400, "bad-request");
  if (Array.from(value).some((ch) => ch.charCodeAt(0) < 32)) throw new ApiError(400, "bad-request");
  return value;
}

function oneOf<T extends string | number>(value: unknown, options: readonly T[]): T {
  const found = options.find((option) => option === value);
  if (found === undefined) throw new ApiError(400, "bad-request");
  return found;
}

function parseSpec(data: Record<string, unknown>, job: Job) {
  const colors = data.colors;
  if (typeof colors !== "object" || colors === null) throw new ApiError(400, "bad-request");
  const cleanColors: Record<string, string> = {};
  for (const name of COLOR_KEYS) {
    const value = (colors as Record<string, unknown>)[name];
    if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)) throw new ApiError(400, "bad-request");
    cleanColors[name] = value;
  }
  const duration = data.duration;
  if (typeof duration !== "number" || !Number.isInteger(duration) || duration < 1 || duration > 15) throw new ApiError(400, "bad-request");
  const template = oneOf(data.template, TEMPLATES);
  if (template === "product-spin" && !job.images.has("product")) throw new ApiError(400, "product-required");
  if (template === "video-fx" && !job.video) throw new ApiError(400, "video-required");
  if ((template === "image-3d" || template === "story") && !job.images.has("product")) throw new ApiError(400, "image-required");
  // Rasm va video rejimida matn ixtiyoriy: foydalanuvchi yozmasa, videoda matn bo'lmaydi
  const optionalText = template === "image-3d" || template === "story" || template === "video-fx";
  return {
    template,
    camera: oneOf(data.camera, CAMERAS),
    headline: text(data.headline, 40, !optionalText),
    subtitle: text(data.subtitle, 50, false),
    colors: cleanColors,
    material: oneOf(data.material, MATERIALS),
    duration,
    ratio: oneOf(data.ratio, RATIOS),
    resolution: oneOf(data.resolution, RESOLUTIONS),
    fps: oneOf(data.fps, FPS),
    ...(job.images.has("logo") ? { logo: job.images.get("logo") } : {}),
    ...(job.images.has("product") ? { product: job.images.get("product") } : {}),
  };
}

/** Rasm turini fayl ichidan aniqlaydi (nomiga ishonmaydi). */
async function imageExtension(file: string): Promise<"png" | "jpg" | "webp" | null> {
  const handle = await open(file, "r");
  try {
    const head = Buffer.alloc(12);
    await handle.read(head, 0, 12, 0);
    if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
    if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpg";
    if (head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP") return "webp";
    return null;
  } finally {
    await handle.close();
  }
}

/** Video turini fayl ichidan aniqlaydi: MP4/MOV ("ftyp") yoki WebM/MKV (EBML belgisi). */
async function videoExtension(file: string): Promise<"mp4" | "webm" | null> {
  const handle = await open(file, "r");
  try {
    const head = Buffer.alloc(12);
    await handle.read(head, 0, 12, 0);
    if (head.toString("latin1", 4, 8) === "ftyp") return "mp4";
    if (head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return "webm";
    return null;
  } finally {
    await handle.close();
  }
}

/** Blender skripti bilan bir xil o'lcham hisobi (qisqa tomon + nisbat). */
function outputSize(resolution: string, ratio: string) {
  const short = SHORT_SIDE[resolution];
  if (ratio === "1:1") return { width: short, height: short };
  const long = Math.round((short * 16) / 9 / 2) * 2;
  return ratio === "16:9" ? { width: long, height: short } : { width: short, height: long };
}

/** Shaffof effekt kadrlarini foydalanuvchi videosi ustiga qo'yadi; videoning o'z ovozi saqlanadi. */
async function composeVideo(job: Job): Promise<void> {
  const ffmpeg = findTool("ffmpeg");
  if (!ffmpeg || !job.video || !job.compose) throw new Error("ffmpeg yo'q");
  const { width, height, fps, duration } = job.compose;
  const args = [
    "-v", "error", "-y",
    "-i", join(job.dir, job.video),
    "-framerate", String(fps), "-start_number", "1", "-i", join(job.dir, "frames", "f_%04d.png"),
    "-filter_complex",
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${fps}[bg];[bg][1:v]overlay=format=auto:eof_action=pass,format=yuv420p[v]`,
    "-map", "[v]", "-map", "0:a?",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-c:a", "aac", "-b:a", "160k",
    "-t", String(duration), "-movflags", "+faststart",
    join(job.dir, "result.mp4"),
  ];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    job.child = child;
    let errors = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      errors = (errors + chunk.toString()).slice(-2000);
    });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${errors}`))));
  });
}

async function hasMp4Header(file: string): Promise<boolean> {
  const handle = await open(file, "r");
  try {
    const head = Buffer.alloc(8);
    await handle.read(head, 0, 8, 0);
    return head.toString("latin1", 4, 8) === "ftyp";
  } finally {
    await handle.close();
  }
}

// ---------- GPU sozlamalari (RunPod) ----------
type GpuConfig = { apiKey?: string; endpointId?: string; timeoutMinutes: number };

async function loadGpu(): Promise<GpuConfig> {
  try {
    const data = JSON.parse(await readFile(GPU_FILE, "utf8")) as Partial<GpuConfig>;
    return {
      apiKey: typeof data.apiKey === "string" ? data.apiKey : undefined,
      endpointId: typeof data.endpointId === "string" ? data.endpointId : undefined,
      timeoutMinutes: Number.isInteger(data.timeoutMinutes) && (data.timeoutMinutes as number) >= 5 && (data.timeoutMinutes as number) <= 60 ? (data.timeoutMinutes as number) : DEFAULT_GPU_MINUTES,
    };
  } catch {
    return { timeoutMinutes: DEFAULT_GPU_MINUTES };
  }
}

async function saveGpu(config: GpuConfig) {
  await mkdir(GPU_DIR, { recursive: true });
  const tmp = `${GPU_FILE}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(config), { encoding: "utf8", mode: 0o600 });
  await rename(tmp, GPU_FILE);
  await chmod(GPU_FILE, 0o600).catch(() => undefined);
}

const gpuReady = (config: GpuConfig) => Boolean(config.apiKey && config.endpointId);
const publicGpu = (config: GpuConfig) => ({ configured: gpuReady(config), hasKey: Boolean(config.apiKey), endpointId: config.endpointId ?? "", timeoutMinutes: config.timeoutMinutes });

async function runpod<T>(config: GpuConfig, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${RUNPOD}/v2/${config.endpointId}${path}`, {
      method: body === undefined && !path.startsWith("/cancel") ? "GET" : "POST",
      headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new ApiError(502, "gpu-unreachable");
  }
  if (response.status === 401 || response.status === 403) throw new ApiError(401, "gpu-bad-key");
  if (response.status === 404) throw new ApiError(404, "gpu-bad-endpoint");
  if (!response.ok) {
    console.error("[render] RunPod javobi:", response.status);
    throw new ApiError(502, "gpu-failed");
  }
  return (await response.json().catch(() => ({}))) as T;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** RunPod ishini kuzatadi: navbat, kadr progressi, natija. Bekor qilinsa yoki tugasa to'xtaydi. */
async function trackRemote(job: Job, config: GpuConfig) {
  const deadline = Date.now() + (config.timeoutMinutes + 10) * 60_000;
  let failures = 0;
  while (job.state === "rendering" && Date.now() < deadline) {
    await sleep(3000);
    if (job.state !== "rendering") return;
    try {
      const data = await runpod<{ status?: string; output?: unknown; error?: string }>(config, `/status/${job.remoteId}`);
      failures = 0;
      if (data.status === "IN_QUEUE") job.phase = "queued";
      else if (data.status === "IN_PROGRESS") {
        job.phase = "running";
        const match = typeof data.output === "string" ? /^EDITORA_PROGRESS (\d+) (\d+) ([\d.]+)/.exec(data.output) : null;
        if (match) {
          job.frame = Number(match[1]);
          job.total = Number(match[2]);
          job.seconds = Number(match[3]);
          if (job.firstSeconds === undefined && job.frame > 0) job.firstSeconds = job.seconds;
        }
      } else if (data.status === "COMPLETED") {
        const output = (data.output ?? {}) as { video_b64?: unknown; error?: unknown };
        if (typeof output.error === "string") throw new ApiError(502, /^[a-z-]{3,30}$/.test(output.error) ? output.error : "gpu-failed");
        if (typeof output.video_b64 !== "string") throw new ApiError(502, "gpu-failed");
        const video = Buffer.from(output.video_b64, "base64");
        const file = join(job.dir, "result.mp4");
        await writeFile(file, video);
        if (video.length < 1024 || !(await hasMp4Header(file))) throw new ApiError(502, "gpu-failed");
        job.size = await addSound(job, file).catch(() => video.length);
        job.state = "done";
        return;
      } else if (data.status === "FAILED" || data.status === "CANCELLED" || data.status === "TIMED_OUT") {
        throw new ApiError(502, data.status === "TIMED_OUT" ? "timeout" : "gpu-failed");
      }
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 404 || error.message === "timeout" || error.message === "too-large" || error.message === "bad-params" || error.message === "blender-failed" || error.message === "bad-image" || error.message === "gpu-failed")) {
        job.state = "error";
        job.error = error.message;
        return;
      }
      // Tarmoq vaqtincha uzilishi: bir necha marta qayta urinamiz
      failures += 1;
      if (failures >= 10) {
        job.state = "error";
        job.error = "gpu-unreachable";
        return;
      }
    }
  }
  if (job.state === "rendering") {
    job.state = "error";
    job.error = "timeout";
  }
}

async function startRemote(job: Job, spec: ReturnType<typeof parseSpec>, quality: "draft" | "final") {
  const config = await loadGpu();
  if (!gpuReady(config)) throw new ApiError(503, "gpu-not-configured");
  const images: Record<string, string> = {};
  for (const [name, file] of job.images) {
    if (!file.endsWith(".png")) throw new ApiError(400, "bad-image");
    images[name] = (await readFile(join(job.dir, file))).toString("base64");
  }
  // Rasm nomlarini ishchining o'zi qo'yadi
  const { logo: _logo, product: _product, ...rest } = spec as typeof spec & { logo?: string; product?: string };
  void _logo;
  void _product;
  const params = { ...rest, engine: "cycles", samples: SAMPLES[quality], gpu: true };
  const started = await runpod<{ id?: string }>(config, "/run", {
    input: { params, images },
    policy: { executionTimeout: config.timeoutMinutes * 60_000, ttl: (config.timeoutMinutes + 10) * 60_000 },
  });
  if (typeof started.id !== "string" || !/^[A-Za-z0-9-]{8,80}$/.test(started.id)) throw new ApiError(502, "gpu-failed");
  job.remoteId = started.id;
  job.phase = "queued";
  void trackRemote(job, config);
}

async function cancelRemote(job: Job) {
  if (job.target !== "gpu" || !job.remoteId) return;
  const config = await loadGpu();
  if (gpuReady(config)) await runpod(config, `/cancel/${job.remoteId}`, {}).catch(() => undefined);
}


/** Tayyor videoga (ovozsiz) sintez qilingan ovoz dizaynini qo'shadi. Ovoz qo'shib bo'lmasa, video ovozsiz qoladi va shu aytiladi. */
async function addSound(job: Job, file: string): Promise<number> {
  const ffmpeg = findTool("ffmpeg");
  if (!job.sound || !job.duration || !ffmpeg) return (await stat(file)).size;
  const wav = join(job.dir, "sound.wav");
  const mixed = join(job.dir, "with-sound.mp4");
  await writeFile(wav, makeSoundtrack(job.duration));
  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpeg, ["-v", "error", "-y", "-i", file, "-i", wav, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", mixed], { stdio: "ignore", windowsHide: true });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}`))));
  });
  await rename(mixed, file);
  return (await stat(file)).size;
}

// ---------- Render ----------
function startRender(job: Job, blender: string) {
  const output = join(job.dir, "result.mp4");
  // "video-fx": Blender shaffof kadrlarni papkaga yozadi, keyin FFmpeg ularni video ustiga qo'yadi
  const blenderOutput = job.video ? join(job.dir, "frames") : output;
  const args = ["--background", "--factory-startup", "--disable-autoexec", "--offline-mode", "--python-exit-code", "1", "--python", scriptPath(), "--", join(job.dir, "params.json"), blenderOutput];
  const child = spawn(blender, args, { stdio: ["ignore", "pipe", "pipe"] });
  job.child = child;
  let done = false;
  let paramError = "";
  const tail: string[] = [];

  const timer = setTimeout(() => {
    job.error = "timeout";
    child.kill();
  }, TIMEOUT_MS);

  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on("line", (line) => {
      if (line.startsWith("EDITORA_PROGRESS ")) {
        const [, frame, total, seconds] = line.split(" ");
        job.frame = Number(frame) || job.frame;
        job.total = Number(total) || job.total;
        job.seconds = Number(seconds) || job.seconds;
        if (job.firstSeconds === undefined && job.frame > 0) job.firstSeconds = job.seconds;
      } else if (line.startsWith("EDITORA_ERROR ")) paramError = line.slice("EDITORA_ERROR ".length);
      else if (line === "EDITORA_DONE") done = true;
      else {
        tail.push(line);
        if (tail.length > 30) tail.shift();
      }
    });
  }

  const fail = (code: string, detail?: string) => {
    if (job.state !== "rendering") return;
    job.state = "error";
    job.error = job.error ?? code;
    console.error("[render]", detail ?? code);
  };
  child.on("error", (error) => {
    clearTimeout(timer);
    fail("blender-failed", error.message);
  });
  child.on("close", (code) => {
    clearTimeout(timer);
    if (job.state !== "rendering") return; // bekor qilingan
    if (paramError) return fail("bad-params", paramError);
    if (code !== 0 || !done) return fail("blender-failed", `kod ${code}\n${tail.join("\n")}`);
    // Faylni tekshirmasdan "tayyor" demaymiz
    (job.video ? composeVideo(job) : Promise.resolve())
      .then(() => stat(output))
      .then(async (info) => {
        if (info.size < 1024 || !(await hasMp4Header(output))) throw new Error("buzuq fayl");
        job.size = await addSound(job, output).catch(() => info.size);
        job.state = "done";
      })
      .catch((error: unknown) => fail("blender-failed", error instanceof Error ? error.message : "chiqish fayli yo'q yoki buzilgan"));
  });
}

async function discard(job: Job) {
  job.state = "cancelled";
  job.child?.kill();
  await cancelRemote(job);
  jobs.delete(job.id);
  await rm(job.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => undefined);
}

// ---------- HTTP ----------
async function handle(req: IncomingMessage, res: ServerResponse, path: string) {
  checkOrigin(req);
  const blender = findBlender();
  const localReady = Boolean(blender && existsSync(scriptPath()));

  if (req.method === "GET" && path === "/status") return send(res, 200, { blender: localReady, gpu: gpuReady(await loadGpu()) });

  if (path === "/gpu") {
    if (req.method === "GET") return send(res, 200, publicGpu(await loadGpu()));
    if (req.method === "PUT") {
      const data = await readJson(req, 4 * 1024);
      const config = await loadGpu();
      if (data.apiKey === "") {
        // Faqat kalitni o'chirish (endpoint va vaqt chegarasi qoladi)
        delete config.apiKey;
      } else if (data.apiKey !== undefined) {
        if (typeof data.apiKey !== "string" || !/^[A-Za-z0-9_-]{16,200}$/.test(data.apiKey.trim())) throw new ApiError(400, "bad-key-format");
        config.apiKey = data.apiKey.trim();
      }
      if (data.endpointId !== undefined) {
        if (typeof data.endpointId !== "string" || !/^[a-z0-9]{8,40}$/.test(data.endpointId.trim())) throw new ApiError(400, "bad-endpoint-format");
        config.endpointId = data.endpointId.trim();
      }
      if (data.timeoutMinutes !== undefined) {
        if (typeof data.timeoutMinutes !== "number" || !Number.isInteger(data.timeoutMinutes) || data.timeoutMinutes < 5 || data.timeoutMinutes > 60) throw new ApiError(400, "bad-request");
        config.timeoutMinutes = data.timeoutMinutes;
      }
      await saveGpu(config);
      return send(res, 200, publicGpu(config));
    }
    if (req.method === "DELETE") {
      await rm(GPU_FILE, { force: true });
      return send(res, 200, {});
    }
    throw new ApiError(404, "not-found");
  }

  if (req.method === "POST" && path === "/jobs") {
    const body = await readJson(req, 1024);
    const target = body.target === "gpu" ? "gpu" : "local";
    if (target === "local" && !localReady) throw new ApiError(503, "blender-missing");
    if (target === "gpu" && !gpuReady(await loadGpu())) throw new ApiError(503, "gpu-not-configured");
    if ([...jobs.values()].some((job) => job.state === "rendering")) throw new ApiError(409, "busy");
    await Promise.all([...jobs.values()].map(discard));
    await rm(ROOT, { recursive: true, force: true }).catch(() => undefined);
    const id = randomUUID();
    const job: Job = { id, dir: join(ROOT, id), images: new Map(), state: "uploading", frame: 0, total: 0, seconds: 0, target };
    await mkdir(job.dir, { recursive: true });
    jobs.set(id, job);
    return send(res, 200, { id });
  }

  const match = /^\/jobs\/([0-9a-f-]{36})(?:\/([a-z]+))?(?:\/([a-z]+))?$/.exec(path);
  const job = match ? jobs.get(match[1]) : undefined;
  if (!match || !job) throw new ApiError(404, "not-found");
  const [, , action, name] = match;

  if (req.method === "PUT" && action === "images" && (name === "logo" || name === "product")) {
    if (job.state !== "uploading") throw new ApiError(400, "bad-request");
    const raw = join(job.dir, `${name}.upload`);
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(size > MAX_IMAGE_BYTES ? new ApiError(413, "too-large") : null, chunk);
      },
    });
    await pipeline(req, limit, createWriteStream(raw));
    const extension = await imageExtension(raw);
    if (!extension) {
      await rm(raw, { force: true });
      throw new ApiError(400, "bad-image");
    }
    // Fayl nomini server beradi, kengaytma esa ichidagi haqiqiy turdan olinadi
    await rename(raw, join(job.dir, `${name}.${extension}`));
    job.images.set(name, `${name}.${extension}`);
    return send(res, 200, { size });
  }

  if (req.method === "PUT" && action === "video" && !name) {
    if (job.state !== "uploading") throw new ApiError(400, "bad-request");
    if (job.target === "gpu") throw new ApiError(400, "video-local-only");
    const raw = join(job.dir, "source.upload");
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(size > MAX_VIDEO_BYTES ? new ApiError(413, "video-too-large") : null, chunk);
      },
    });
    await pipeline(req, limit, createWriteStream(raw));
    const extension = await videoExtension(raw);
    if (!extension) {
      await rm(raw, { force: true });
      throw new ApiError(400, "bad-video");
    }
    await rename(raw, join(job.dir, `source.${extension}`));
    job.video = `source.${extension}`;
    return send(res, 200, { size });
  }

  if (req.method === "POST" && action === "start") {
    if (job.state !== "uploading") throw new ApiError(400, "bad-request");
    const body = await readJson(req, 16 * 1024);
    const spec = parseSpec(body, job);
    // Video ustiga effektda videoning o'z ovozi qoladi: sintez ovoz qo'shilmaydi
    job.sound = spec.template !== "video-fx" && body.sound !== false;
    job.duration = spec.duration;
    if (spec.template === "video-fx") {
      if (job.target === "gpu") throw new ApiError(400, "video-local-only");
      job.compose = { ...outputSize(spec.resolution, spec.ratio), fps: spec.fps, duration: spec.duration };
    }
    if (job.target === "gpu") {
      job.state = "rendering";
      try {
        await startRemote(job, spec, body.quality === "final" ? "final" : "draft");
      } catch (error) {
        job.state = "error";
        throw error;
      }
      return send(res, 202, { id: job.id });
    }
    if (!blender) throw new ApiError(503, "blender-missing");
    await writeFile(join(job.dir, "params.json"), JSON.stringify(spec), "utf8");
    job.state = "rendering";
    startRender(job, blender);
    return send(res, 202, { id: job.id });
  }

  if (req.method === "GET" && action === "result") {
    if (job.state !== "done") throw new ApiError(409, "not-ready");
    res.setHeader("content-type", "video/mp4");
    res.setHeader("content-length", String(job.size));
    res.setHeader("content-disposition", 'attachment; filename="editora-3d.mp4"');
    await pipeline(createReadStream(join(job.dir, "result.mp4")), res);
    return;
  }

  if (req.method === "GET" && !action) {
    // Kadr tezligi: birinchi kadrdan keyingi kadrlar bo'yicha (kamida 3 kadr tayyor bo'lganda)
    const rate = job.firstSeconds !== undefined && job.frame >= 3 ? (job.seconds - job.firstSeconds) / (job.frame - 1) : null;
    return send(res, 200, { state: job.state, frame: job.frame, total: job.total, rate, phase: job.phase, target: job.target, error: job.error, size: job.size });
  }

  if (req.method === "DELETE" && !action) {
    await discard(job);
    return send(res, 200, {});
  }
  throw new ApiError(404, "not-found");
}

/** `/api/render` ostidagi so'rovlarni qayta ishlaydi. */
export function renderApi(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url ?? "/").split("?")[0];
  handle(req, res, path).catch((error: unknown) => {
    if (res.headersSent) return res.destroy();
    const status = error instanceof ApiError ? error.status : 500;
    if (!(error instanceof ApiError)) console.error("[render]", error);
    send(res, status, { error: error instanceof ApiError ? error.message : "render-failed" });
  });
}
