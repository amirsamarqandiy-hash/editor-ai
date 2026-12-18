/*
 * Lokal 3D render xizmati (9-bosqich): sozlamalarni qabul qiladi, Blender'ni ishga tushiradi,
 * HAQIQIY kadr progressini beradi va tayyor MP4 ni qaytaradi. Faqat shu kompyuterda (localhost).
 *
 * Xavfsizlik (5-bosqichdagi qoidalar o'sha-o'sha):
 * - foydalanuvchi matni faqat params.json ichida MA'LUMOT sifatida boradi, buyruq argumentiga tushmaydi (shell yo'q);
 * - rasm fayllarini server nomlaydi va ichini (PNG/JPEG/WEBP belgisi) tekshiradi;
 * - Blender skriptlarsiz va internetsiz ishga tushadi, chiqish joyini server belgilaydi;
 * - bir vaqtda bitta render (kuchsiz kompyuter), 60 daqiqalik chegara.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, readdirSync } from "node:fs";
import { mkdir, open, rename, rm, stat, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ApiError, checkOrigin, readJson, send } from "./common.ts";

const ROOT = join(tmpdir(), "editora-render");
const TIMEOUT_MS = 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

type JobState = "uploading" | "rendering" | "done" | "error" | "cancelled";
type Job = {
  id: string;
  dir: string;
  images: Map<"logo" | "product", string>;
  state: JobState;
  frame: number;
  total: number;
  seconds: number;
  /** Birinchi kadr tayyor bo'lgan vaqt (u sahnani tayyorlash uchun uzoq ketadi, tezlik hisobiga kirmaydi). */
  firstSeconds?: number;
  error?: string;
  child?: ChildProcess;
  size?: number;
};

const TEMPLATES = ["logo-reveal", "product-spin", "text-promo"];
const CAMERAS = ["static", "push", "orbit"];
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
  return {
    template,
    camera: oneOf(data.camera, CAMERAS),
    headline: text(data.headline, 40, true),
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

// ---------- Render ----------
function startRender(job: Job, blender: string) {
  const output = join(job.dir, "result.mp4");
  const args = ["--background", "--factory-startup", "--disable-autoexec", "--offline-mode", "--python-exit-code", "1", "--python", scriptPath(), "--", join(job.dir, "params.json"), output];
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
    stat(output)
      .then(async (info) => {
        if (info.size < 1024 || !(await hasMp4Header(output))) throw new Error("buzuq fayl");
        job.size = info.size;
        job.state = "done";
      })
      .catch(() => fail("blender-failed", "chiqish fayli yo'q yoki buzilgan"));
  });
}

async function discard(job: Job) {
  job.state = "cancelled";
  job.child?.kill();
  jobs.delete(job.id);
  await rm(job.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => undefined);
}

// ---------- HTTP ----------
async function handle(req: IncomingMessage, res: ServerResponse, path: string) {
  checkOrigin(req);
  const blender = findBlender();

  if (req.method === "GET" && path === "/status") return send(res, 200, { blender: Boolean(blender && existsSync(scriptPath())) });
  if (!blender || !existsSync(scriptPath())) throw new ApiError(503, "blender-missing");

  if (req.method === "POST" && path === "/jobs") {
    if ([...jobs.values()].some((job) => job.state === "rendering")) throw new ApiError(409, "busy");
    await Promise.all([...jobs.values()].map(discard));
    await rm(ROOT, { recursive: true, force: true }).catch(() => undefined);
    const id = randomUUID();
    const job: Job = { id, dir: join(ROOT, id), images: new Map(), state: "uploading", frame: 0, total: 0, seconds: 0 };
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

  if (req.method === "POST" && action === "start") {
    if (job.state !== "uploading") throw new ApiError(400, "bad-request");
    const spec = parseSpec(await readJson(req, 16 * 1024), job);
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
    return send(res, 200, { state: job.state, frame: job.frame, total: job.total, rate, error: job.error, size: job.size });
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
