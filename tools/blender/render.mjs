// Blender renderini boshqarilgan holda ishga tushiradi va HAQIQIY progressni ko'rsatadi.
// Foydalanish: node tools/blender/render.mjs <params.json> [--still]
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");
const blender = process.env.BLENDER_PATH ?? "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe";
const TIMEOUT_MS = 60 * 60 * 1000;

const [paramsArg, ...flags] = process.argv.slice(2);
if (!paramsArg) fail("Foydalanish: node tools/blender/render.mjs <params.json> [--still]");
const params = resolve(paramsArg);
if (!existsSync(params)) fail(`params fayli topilmadi: ${params}`);
if (!existsSync(blender)) fail(`Blender topilmadi: ${blender} (BLENDER_PATH o'zgaruvchisini bering)`);

const still = flags.includes("--still");
const outDir = join(root, "renders");
mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const output = join(outDir, `logo-${stamp}.${still ? "png" : "mp4"}`);

// Argumentlar massiv sifatida beriladi (shell yo'q) — matn buyruqqa aylana olmaydi.
const args = [
  "--background",
  "--factory-startup",
  "--disable-autoexec",
  "--offline-mode",
  "--python-exit-code",
  "1",
  "--python",
  join(here, "render_scene.py"),
  "--",
  params,
  output,
  ...(still ? ["--still"] : []),
];

const started = Date.now();
const child = spawn(blender, args, { stdio: ["ignore", "pipe", "pipe"] });
let done = false;
let paramError = "";
const tail = [];

const timer = setTimeout(() => {
  child.kill();
  console.error("Vaqt chegarasi (60 daqiqa) tugadi, render to'xtatildi.");
}, TIMEOUT_MS);

for (const stream of [child.stdout, child.stderr]) {
  createInterface({ input: stream }).on("line", (line) => {
    if (line.startsWith("EDITORA_PROGRESS ")) {
      const [, frame, total, seconds] = line.split(" ");
      console.log(`Kadr ${frame}/${total} tayyor (${seconds} s)`);
    } else if (line.startsWith("EDITORA_ERROR ")) {
      paramError = line.slice("EDITORA_ERROR ".length);
    } else if (line === "EDITORA_DONE") {
      done = true;
    } else {
      tail.push(line);
      if (tail.length > 30) tail.shift();
    }
  });
}

child.on("error", (error) => fail(`Blender ishga tushmadi: ${error.message}`));
child.on("close", (code) => {
  clearTimeout(timer);
  if (paramError) fail(`Sozlama xatosi: ${paramError}`);
  if (code !== 0 || !done) fail(`Render tugamadi (kod ${code}).\n${tail.join("\n")}`);
  // Faylni tekshirmasdan "tayyor" demaymiz
  if (!existsSync(output) || !hasExpectedHeader(output)) fail("Chiqish fayli yo'q yoki buzilgan.");
  console.log(`TAYYOR: ${output}`);
  console.log(`Hajmi: ${(statSync(output).size / 1024).toFixed(0)} KB, jami vaqt: ${((Date.now() - started) / 1000).toFixed(1)} s`);
});

function hasExpectedHeader(file) {
  const head = Buffer.alloc(8);
  const fd = openSync(file, "r");
  readSync(fd, head, 0, 8, 0);
  closeSync(fd);
  return still ? head.toString("latin1", 1, 4) === "PNG" : head.toString("latin1", 4, 8) === "ftyp";
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
