import type { ChainItem } from "../catalog";
import { FxRenderer } from "../webgl/renderer";
import type { TransitionPart } from "../transitions/transitions";

/** O'tish namunasi: 3 soniyalik siklning o'rtasida chiqish va darhol kirish. */
export function demoParts(id: number, duration: number): TransitionPart[] {
  const half = duration / 2;
  return [
    { id, start: 1.5 - half, len: half, dir: 1 },
    { id, start: 1.5, len: half, dir: -1 },
  ];
}

/*
 * Kartochka namunalari uchun YAGONA WebGL dvigateli (brauzerda WebGL oynalari soni cheklangan, kompyuter ham kuchsiz).
 * Namuna sahnasi o'zimiz chizadigan harakatli manzara: tashqi material yo'q, litsenziya muammosi yo'q.
 * Faqat ekranda ko'rinib turgan kartochkalar chiziladi, ~20 kadr/soniya, 3 soniyalik takrorlanuvchi sikl.
 */

export const LOOP_SECONDS = 3;
const FRAME_MS = 1000 / 20;

type Slot = { target: HTMLCanvasElement; chain: () => readonly ChainItem[]; parts: () => readonly TransitionPart[] };

/** Binolar: o'lchamdan qat'i nazar bir xil (tasodifiy emas — har kadrda miltillamasligi uchun). */
const BUILDINGS = [
  [0.0, 0.1, 0.42], [0.09, 0.08, 0.3], [0.16, 0.12, 0.52], [0.27, 0.07, 0.36], [0.33, 0.11, 0.6],
  [0.43, 0.09, 0.4], [0.51, 0.13, 0.66], [0.63, 0.08, 0.34], [0.7, 0.12, 0.5], [0.81, 0.09, 0.44], [0.89, 0.11, 0.56],
] as const;

/**
 * Namuna sahnasi: kechki shahar — iliq osmon, chiziqli quyosh, chiroqli binolar, harakatlanuvchi mashina chirog'i.
 * Rang, yorug'lik va harakat effektlari yaxshi ko'rinadigan qilib tanlangan. Istalgan nisbatda (kvadrat, 16:9) chiziladi.
 */
export function drawScene(ctx: CanvasRenderingContext2D, width: number, height: number, t: number) {
  const loop = (t / LOOP_SECONDS) % 1;
  const phase = loop * Math.PI * 2;
  const horizon = height * 0.62;

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#1a1046");
  sky.addColorStop(0.45, "#7b2d8e");
  sky.addColorStop(0.8, "#ff6a5b");
  sky.addColorStop(1, "#ffb36b");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, horizon);

  // Quyosh (gorizontal tirqishlar bilan)
  const r = Math.min(width, height) * 0.24;
  const cx = width * 0.5;
  const cy = horizon - r * 1.05 + Math.sin(phase) * r * 0.05;
  const sun = ctx.createLinearGradient(0, cy - r, 0, cy + r);
  sun.addColorStop(0, "#fff3a8");
  sun.addColorStop(1, "#ff4f7a");
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff6a5b";
  for (let i = 0; i < 4; i++) {
    const y = cy + r * (0.15 + i * 0.2);
    ctx.fillRect(cx - r, y, r * 2, r * (0.03 + i * 0.025));
  }

  // Binolar va derazalar
  for (const [x0, bw, bh] of BUILDINGS) {
    const x = x0 * width;
    const w = bw * width;
    // O'rtadagi binolar pastroq — quyosh ko'rinib tursin
    const middle = 1 - 0.55 * Math.max(0, 1 - Math.abs(x0 + bw / 2 - 0.5) * 4);
    const top = horizon - bh * height * 0.5 * middle;
    ctx.fillStyle = "#140c2a";
    ctx.fillRect(x, top, w + 1, horizon - top);
    ctx.fillStyle = "#ffd36b";
    const step = Math.max(3, w / 4);
    for (let wy = top + step * 0.6; wy < horizon - step; wy += step * 1.3) {
      for (let wx = x + step * 0.5; wx < x + w - step * 0.4; wx += step) {
        if ((Math.floor(wx * 7 + wy * 3) % 5) < 2) ctx.fillRect(wx, wy, step * 0.4, step * 0.45);
      }
    }
  }

  // Yo'l
  const road = ctx.createLinearGradient(0, horizon, 0, height);
  road.addColorStop(0, "#2b1d4a");
  road.addColorStop(1, "#07050f");
  ctx.fillStyle = road;
  ctx.fillRect(0, horizon, width, height - horizon);
  ctx.fillStyle = "rgba(255, 120, 200, 0.55)";
  for (let i = 0; i < 6; i++) {
    const y = horizon + (height - horizon) * Math.pow((i + loop) / 6, 1.6);
    ctx.fillRect(0, y, width, Math.max(1, height * 0.006));
  }

  // Harakatlanuvchi mashina chiroqlari (harakat effektlari aniq ko'rinishi uchun)
  const carX = width * (-0.1 + 1.2 * loop);
  const carY = horizon + (height - horizon) * 0.45;
  const glow = ctx.createRadialGradient(carX, carY, 0, carX, carY, height * 0.12);
  glow.addColorStop(0, "rgba(255,255,255,0.95)");
  glow.addColorStop(0.25, "rgba(120,220,255,0.7)");
  glow.addColorStop(1, "rgba(120,220,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(carX - height * 0.12, carY - height * 0.12, height * 0.24, height * 0.24);
}

class PreviewEngine {
  private slots = new Set<Slot>();
  private renderer: FxRenderer | null = null;
  private failed = false;
  private gl = document.createElement("canvas");
  private scene = document.createElement("canvas");
  private frame = 0;
  private last = 0;

  register(target: HTMLCanvasElement, chain: () => readonly ChainItem[], parts: () => readonly TransitionPart[] = () => []) {
    const slot = { target, chain, parts };
    this.slots.add(slot);
    if (this.slots.size === 1) this.frame = requestAnimationFrame(this.tick);
    return () => {
      this.slots.delete(slot);
      if (this.slots.size === 0) cancelAnimationFrame(this.frame);
    };
  }

  get unavailable() {
    return this.failed;
  }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    if (now - this.last < FRAME_MS) return;
    this.last = now;
    if (!this.renderer && !this.failed) {
      try {
        this.renderer = new FxRenderer(this.gl);
      } catch {
        this.failed = true;
      }
    }
    const t = (now / 1000) % LOOP_SECONDS;
    for (const slot of this.slots) {
      const { target } = slot;
      const width = target.width;
      const height = target.height;
      if (!width || !height) continue;
      if (this.scene.width !== width || this.scene.height !== height) {
        this.scene.width = width;
        this.scene.height = height;
      }
      const sceneCtx = this.scene.getContext("2d");
      const out = target.getContext("2d");
      if (!sceneCtx || !out) continue;
      drawScene(sceneCtx, width, height, t);
      if (!this.renderer) {
        out.drawImage(this.scene, 0, 0);
        continue;
      }
      if (this.gl.width !== width || this.gl.height !== height) {
        this.gl.width = width;
        this.gl.height = height;
      }
      try {
        this.renderer.render(this.scene, width, height, slot.chain(), t, slot.parts());
        out.drawImage(this.gl, 0, 0);
      } catch (error) {
        console.error("[effects preview]", error);
        out.drawImage(this.scene, 0, 0);
      }
    }
  };
}

let engine: PreviewEngine | null = null;
export const previewEngine = () => (engine ??= new PreviewEngine());
