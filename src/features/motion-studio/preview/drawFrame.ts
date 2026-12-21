import type { MotionSettings } from "../types";

/*
 * Brauzerdagi TAXMINIY ko'rinish: oddiy 2D chizma (canvas) bilan 3D harakatga o'xshatiladi.
 * Bu Blender render EMAS — faqat kompozitsiya, matn, rang va vaqtni oldindan ko'rish uchun.
 * Haqiqiy 3D (yorug'lik, material, soyalar) Blender orqali 5 va 9-bosqichlarda.
 */

export type FrameAssets = { logo?: HTMLImageElement; product?: HTMLImageElement; video?: HTMLVideoElement };

const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';

// ---------- Yordamchi funksiyalar ----------
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
/** p ning [start, end] oralig'idagi o'rni, 0..1. */
const range = (p: number, start: number, end: number) => clamp01((p - start) / (end - start));

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0");
  const value = Number.parseInt(full.slice(0, 6), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Ikki rangni aralashtirish: k=0 → a, k=1 → b. */
function mix(a: string, b: string, k: number, alpha = 1): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const bl = Math.round(b1 + (b2 - b1) * k);
  return `rgb(${r} ${g} ${bl} / ${alpha})`;
}

function withAlpha(hex: string, alpha: number): string {
  return mix(hex, hex, 0, alpha);
}

function isLight(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
}

/** Matnni berilgan kenglikka sig'diradi: kerak bo'lsa shriftni kichraytiradi. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, weight = 800): number {
  let current = size;
  ctx.font = `${weight} ${current}px ${FONT}`;
  while (current > 8 && ctx.measureText(text).width > maxWidth) {
    current -= 1;
    ctx.font = `${weight} ${current}px ${FONT}`;
  }
  return current;
}

/** Material bo'yicha yuza bo'yog'i (matte / glossy / metal). */
function surfaceFill(ctx: CanvasRenderingContext2D, s: MotionSettings, x: number, y: number, w: number, h: number, shade = 0) {
  const base = s.colors.primary;
  const gradient = ctx.createLinearGradient(x, y, x + w * 0.3, y + h);
  if (s.material === "metal") {
    gradient.addColorStop(0, mix(base, "#ffffff", 0.55 - shade * 0.3));
    gradient.addColorStop(0.35, mix(base, "#1a1a1a", 0.25 + shade * 0.2));
    gradient.addColorStop(0.55, mix(base, "#ffffff", 0.35 - shade * 0.2));
    gradient.addColorStop(1, mix(base, "#000000", 0.45 + shade * 0.2));
  } else if (s.material === "glossy") {
    gradient.addColorStop(0, mix(base, "#ffffff", 0.35 - shade * 0.25));
    gradient.addColorStop(0.5, mix(base, "#000000", shade * 0.4));
    gradient.addColorStop(1, mix(base, "#000000", 0.35 + shade * 0.25));
  } else {
    gradient.addColorStop(0, mix(base, "#000000", shade * 0.45));
    gradient.addColorStop(1, mix(base, "#000000", 0.18 + shade * 0.45));
  }
  return gradient;
}

/** Yaltiroq materialda yuzadan o'tadigan yorug'lik chizig'i. */
function drawShine(ctx: CanvasRenderingContext2D, s: MotionSettings, x: number, y: number, w: number, h: number, k: number) {
  if (s.material === "matte" || k <= 0 || k >= 1) return;
  const bandX = x - w + k * w * 3;
  const gradient = ctx.createLinearGradient(bandX, y, bandX + w * 0.6, y + h);
  const strength = s.material === "metal" ? 0.55 : 0.4;
  gradient.addColorStop(0, "rgb(255 255 255 / 0)");
  gradient.addColorStop(0.5, `rgb(255 255 255 / ${strength})`);
  gradient.addColorStop(1, "rgb(255 255 255 / 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, w, h);
}

/** Rasmni berilgan to'rtburchak ichiga nisbatini buzmasdan joylash. */
function drawContain(ctx: CanvasRenderingContext2D, image: HTMLImageElement, cx: number, cy: number, maxW: number, maxH: number) {
  const iw = image.naturalWidth || 512;
  const ih = image.naturalHeight || 512;
  const scale = Math.min(maxW / iw, maxH / ih);
  const w = iw * scale;
  const h = ih * scale;
  ctx.drawImage(image, cx - w / 2, cy - h / 2, w, h);
  return { w, h };
}

function initials(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "E";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function drawBackground(ctx: CanvasRenderingContext2D, s: MotionSettings, w: number, h: number, p: number) {
  ctx.fillStyle = s.colors.background;
  ctx.fillRect(0, 0, w, h);
  const glowX = w * (0.5 + Math.sin(p * Math.PI * 2) * 0.08);
  const glow = ctx.createRadialGradient(glowX, h * 0.45, 0, glowX, h * 0.45, Math.max(w, h) * 0.6);
  glow.addColorStop(0, withAlpha(s.colors.accent, isLight(s.colors.background) ? 0.25 : 0.22));
  glow.addColorStop(1, withAlpha(s.colors.accent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
}

function applyCamera(ctx: CanvasRenderingContext2D, s: MotionSettings, w: number, h: number, p: number) {
  ctx.translate(w / 2, h / 2);
  if (s.camera === "push") {
    ctx.scale(1 + 0.12 * easeInOutCubic(p), 1 + 0.12 * easeInOutCubic(p));
  } else if (s.camera === "orbit") {
    const a = Math.sin(p * Math.PI * 2);
    ctx.translate(a * w * 0.025, 0);
    ctx.rotate(a * 0.025);
    ctx.scale(1.04, 1.04);
  }
  ctx.translate(-w / 2, -h / 2);
}

// ---------- Shablonlar ----------

function drawLogoReveal(ctx: CanvasRenderingContext2D, s: MotionSettings, assets: FrameAssets, w: number, h: number, p: number) {
  const u = Math.min(w, h);
  const size = u * 0.34;
  const cx = w / 2;
  const cy = h / 2 - u * 0.1;

  const appear = range(p, 0.04, 0.42);
  const flip = easeOutBack(appear);
  const scaleX = Math.max(0.02, Math.abs(Math.cos((1 - flip) * (Math.PI / 2))));

  // Soya
  ctx.save();
  ctx.globalAlpha = appear;
  ctx.fillStyle = "rgb(0 0 0 / 0.35)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + size * 0.62, size * 0.45 * scaleX, size * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Kartochka (logo)
  ctx.save();
  ctx.globalAlpha = clamp01(appear * 2);
  ctx.translate(cx, cy);
  ctx.scale(scaleX, 1);
  const x = -size / 2;
  const y = -size / 2;
  roundRect(ctx, x, y, size, size, size * 0.22);
  ctx.fillStyle = surfaceFill(ctx, s, x, y, size, size);
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (assets.logo) {
    drawContain(ctx, assets.logo, 0, 0, size * 0.68, size * 0.68);
  } else {
    const fontSize = fitFont(ctx, initials(s.headline), size * 0.7, size * 0.42, 900);
    ctx.font = `900 ${fontSize}px ${FONT}`;
    ctx.fillStyle = s.colors.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials(s.headline), 0, size * 0.02);
  }
  drawShine(ctx, s, x, y, size, size, range(p, 0.42, 0.62));
  ctx.restore();
  ctx.restore();

  // Sarlavha
  const titleK = easeOutCubic(range(p, 0.45, 0.65));
  if (titleK > 0) {
    ctx.save();
    ctx.globalAlpha = titleK;
    const fontSize = fitFont(ctx, s.headline, w * 0.86, u * 0.1);
    ctx.font = `800 ${fontSize}px ${FONT}`;
    ctx.fillStyle = s.colors.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.headline, cx, cy + size * 0.85 + (1 - titleK) * u * 0.06);
    ctx.restore();
  }

  // Kichik matn
  const subK = easeOutCubic(range(p, 0.6, 0.8));
  if (subK > 0 && s.subtitle) {
    ctx.save();
    ctx.globalAlpha = subK;
    const fontSize = fitFont(ctx, s.subtitle, w * 0.8, u * 0.045, 600);
    ctx.font = `600 ${fontSize}px ${FONT}`;
    ctx.fillStyle = s.colors.accent;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.subtitle, cx, cy + size * 0.85 + u * 0.1 + (1 - subK) * u * 0.04);
    ctx.restore();
  }
}

function drawProductSpin(ctx: CanvasRenderingContext2D, s: MotionSettings, assets: FrameAssets, w: number, h: number, p: number) {
  const u = Math.min(w, h);
  const cx = w / 2;
  const cy = h * 0.56;
  const appear = easeOutBack(range(p, 0, 0.18));
  const angle = p * Math.PI * 2;
  const bob = Math.sin(p * Math.PI * 4) * u * 0.012;

  // Tagkursi (podium)
  ctx.save();
  ctx.fillStyle = mix(s.colors.background, s.colors.primary, 0.25);
  ctx.beginPath();
  ctx.ellipse(cx, cy + u * 0.24, u * 0.3, u * 0.06, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgb(0 0 0 / 0.35)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + u * 0.24, u * 0.16, u * 0.03, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(appear, appear);
  if (assets.product) {
    // Rasm aylanadi: orqa tomoni ko'ringanda xiraroq
    const scaleX = Math.cos(angle);
    ctx.scale(Math.max(0.04, Math.abs(scaleX)) * Math.sign(scaleX || 1), 1);
    ctx.globalAlpha = scaleX < 0 ? 0.75 : 1;
    drawContain(ctx, assets.product, 0, 0, u * 0.48, u * 0.42);
  } else {
    // Rasm yo'q: aylanuvchi quti (namuna)
    const box = u * 0.3;
    const frontW = Math.abs(Math.cos(angle)) * box;
    const sideW = Math.abs(Math.sin(angle)) * box * 0.7;
    const total = frontW + sideW;
    const left = -total / 2;
    const top = -box / 2;
    const frontFirst = Math.cos(angle) * Math.sin(angle) >= 0;
    const faces: Array<{ x: number; width: number; shade: number }> = frontFirst
      ? [{ x: left, width: frontW, shade: 0 }, { x: left + frontW, width: sideW, shade: 0.5 }]
      : [{ x: left, width: sideW, shade: 0.5 }, { x: left + sideW, width: frontW, shade: 0 }];
    for (const face of faces) {
      if (face.width < 0.5) continue;
      ctx.fillStyle = surfaceFill(ctx, s, face.x, top, face.width, box, face.shade);
      ctx.fillRect(face.x, top, face.width, box);
    }
    // Ust tomoni
    ctx.fillStyle = mix(s.colors.primary, "#ffffff", 0.3);
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left + total, top);
    ctx.lineTo(left + total - box * 0.08, top - box * 0.12);
    ctx.lineTo(left + box * 0.08, top - box * 0.12);
    ctx.closePath();
    ctx.fill();
    drawShine(ctx, s, left, top, total, box, (p * 2) % 1);
  }
  ctx.restore();

  // Sarlavha (tepada)
  const titleK = easeOutCubic(range(p, 0.1, 0.3));
  if (titleK > 0) {
    ctx.save();
    ctx.globalAlpha = titleK;
    const fontSize = fitFont(ctx, s.headline, w * 0.86, u * 0.085);
    ctx.font = `800 ${fontSize}px ${FONT}`;
    ctx.fillStyle = s.colors.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.headline, cx, h * 0.14 - (1 - titleK) * u * 0.05);
    ctx.restore();
  }

  // Chegirma belgisi (aylana)
  const badgeK = easeOutBack(range(p, 0.32, 0.48));
  if (badgeK > 0 && s.subtitle) {
    const r = u * 0.11;
    ctx.save();
    ctx.translate(cx + u * 0.27, cy - u * 0.2);
    ctx.rotate(Math.sin(p * Math.PI * 6) * 0.08);
    ctx.scale(badgeK, badgeK);
    ctx.fillStyle = s.colors.accent;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    const fontSize = fitFont(ctx, s.subtitle, r * 1.7, r * 0.42, 800);
    ctx.font = `800 ${fontSize}px ${FONT}`;
    ctx.fillStyle = isLight(s.colors.accent) ? "#111111" : "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.subtitle, 0, 0);
    ctx.restore();
  }

  if (assets.logo) {
    ctx.save();
    ctx.globalAlpha = easeOutCubic(range(p, 0.5, 0.65));
    drawContain(ctx, assets.logo, u * 0.1, h - u * 0.08, u * 0.14, u * 0.08);
    ctx.restore();
  }
}

/** So'zlarni qatorlarga bo'lish. */
function wrapWords(ctx: CanvasRenderingContext2D, words: string[], maxWidth: number): string[][] {
  const lines: string[][] = [];
  let line: string[] = [];
  for (const word of words) {
    const test = [...line, word].join(" ");
    if (line.length > 0 && ctx.measureText(test).width > maxWidth) {
      lines.push(line);
      line = [word];
    } else {
      line.push(word);
    }
  }
  if (line.length) lines.push(line);
  return lines;
}

function drawTextPromo(ctx: CanvasRenderingContext2D, s: MotionSettings, assets: FrameAssets, w: number, h: number, p: number) {
  const u = Math.min(w, h);

  // Harakatlanuvchi qiya chiziqlar
  ctx.save();
  ctx.strokeStyle = withAlpha(s.colors.primary, 0.12);
  ctx.lineWidth = u * 0.05;
  const shift = (p * u * 0.6) % (u * 0.2);
  for (let x = -h; x < w + h; x += u * 0.2) {
    ctx.beginPath();
    ctx.moveTo(x + shift, 0);
    ctx.lineTo(x + shift - h * 0.6, h);
    ctx.stroke();
  }
  ctx.restore();

  const words = s.headline.trim().split(/\s+/).filter(Boolean);
  let fontSize = u * 0.13;
  let lines: string[][] = [];
  for (; fontSize > 10; fontSize -= 2) {
    ctx.font = `900 ${fontSize}px ${FONT}`;
    lines = wrapWords(ctx, words, w * 0.84);
    const widest = Math.max(...lines.map((line) => ctx.measureText(line.join(" ")).width), 0);
    if (lines.length * fontSize * 1.25 <= h * 0.55 && widest <= w * 0.84) break;
  }
  const lineHeight = fontSize * 1.25;
  const blockTop = h * 0.45 - (lines.length * lineHeight) / 2;

  let wordIndex = 0;
  const wordCount = Math.max(1, words.length);
  lines.forEach((line, lineIndex) => {
    const lineText = line.join(" ");
    const lineWidth = ctx.measureText(lineText).width;
    let x = w / 2 - lineWidth / 2;
    const y = blockTop + lineIndex * lineHeight + lineHeight / 2;
    line.forEach((word) => {
      const start = 0.05 + (wordIndex / wordCount) * 0.45;
      const k = range(p, start, start + 0.12);
      const wordWidth = ctx.measureText(word).width;
      if (k > 0) {
        // Har ikkinchi so'z ostida rangli blok
        if (wordIndex % 2 === 1) {
          ctx.save();
          ctx.fillStyle = s.colors.primary;
          roundRect(ctx, x - fontSize * 0.12, y - fontSize * 0.6, (wordWidth + fontSize * 0.24) * easeOutCubic(k), fontSize * 1.2, fontSize * 0.15);
          ctx.fill();
          ctx.restore();
        }
        ctx.save();
        const pop = easeOutBack(k);
        ctx.translate(x + wordWidth / 2, y);
        ctx.scale(pop, pop);
        ctx.globalAlpha = clamp01(k * 2);
        ctx.font = `900 ${fontSize}px ${FONT}`;
        ctx.fillStyle = s.colors.text;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(word, 0, 0);
        ctx.restore();
      }
      x += wordWidth + ctx.measureText(" ").width;
      wordIndex += 1;
    });
  });

  // Pastdagi kichik matn (yorliq)
  const subK = easeOutCubic(range(p, 0.6, 0.75));
  if (subK > 0 && s.subtitle) {
    ctx.save();
    ctx.globalAlpha = subK;
    const size = fitFont(ctx, s.subtitle, w * 0.7, u * 0.05, 700);
    ctx.font = `700 ${size}px ${FONT}`;
    const textW = ctx.measureText(s.subtitle).width;
    const pillW = textW + size * 1.6;
    const pillH = size * 2;
    const y = h * 0.82 + (1 - subK) * u * 0.05;
    ctx.fillStyle = s.colors.accent;
    roundRect(ctx, w / 2 - pillW / 2, y - pillH / 2, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = isLight(s.colors.accent) ? "#111111" : "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.subtitle, w / 2, y);
    ctx.restore();
  }

  if (assets.logo) {
    ctx.save();
    ctx.globalAlpha = easeOutCubic(range(p, 0, 0.12));
    drawContain(ctx, assets.logo, w / 2, h * 0.1, u * 0.22, u * 0.1);
    ctx.restore();
  }
}

/** Tasodifga o'xshash, lekin har kadrda bir xil son (zarralar joyi sakramasin). */
function seeded(index: number, salt: number): number {
  const x = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** "Videoga effekt": video kadri (yoki namuna fon) va uning ustida Blender qatlamiga o'xshash effektlar. */
function drawVideoFx(ctx: CanvasRenderingContext2D, s: MotionSettings, assets: FrameAssets, w: number, h: number, p: number) {
  const u = Math.min(w, h);
  const video = assets.video;
  if (video && video.readyState >= 2 && video.videoWidth > 0) {
    // Kadrni to'ldirib qirqish (render bilan bir xil: scale + crop)
    const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
    const vw = video.videoWidth * scale;
    const vh = video.videoHeight * scale;
    ctx.drawImage(video, (w - vw) / 2, (h - vh) / 2, vw, vh);
  } else {
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, "#2a2d34");
    gradient.addColorStop(1, "#0d0e11");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    // Video belgisi (o'ynatish uchburchagi)
    ctx.save();
    ctx.fillStyle = "rgb(255 255 255 / 0.18)";
    ctx.beginPath();
    ctx.moveTo(w / 2 - u * 0.07, h * 0.32 - u * 0.09);
    ctx.lineTo(w / 2 + u * 0.09, h * 0.32);
    ctx.lineTo(w / 2 - u * 0.07, h * 0.32 + u * 0.09);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Zarralar: pastdan yuqoriga sekin ko'tariladi
  const colors = [s.colors.accent, s.colors.primary, "#ffffff"];
  ctx.save();
  for (let i = 0; i < 48; i += 1) {
    const born = seeded(i, 1) * 0.3;
    const grow = range(p, born, born + 0.08) * (1 - range(p, 0.9, 1));
    if (grow <= 0) continue;
    const x = seeded(i, 2) * w;
    const y = seeded(i, 3) * h - p * (0.1 + seeded(i, 4) * 0.2) * h;
    ctx.fillStyle = colors[i % 3];
    ctx.beginPath();
    ctx.arc(x, y, u * (0.004 + seeded(i, 5) * 0.008) * grow, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Yorug'lik o'tishi
  const sweep = range(p, 0.06, 0.3);
  if (sweep > 0 && sweep < 1) {
    ctx.save();
    const x = -w * 0.3 + sweep * w * 1.6;
    const gradient = ctx.createLinearGradient(x - u * 0.15, 0, x + u * 0.15, 0);
    gradient.addColorStop(0, "rgb(255 255 255 / 0)");
    gradient.addColorStop(0.5, "rgb(255 255 255 / 0.28)");
    gradient.addColorStop(1, "rgb(255 255 255 / 0)");
    ctx.fillStyle = gradient;
    ctx.transform(1, 0, -0.35, 1, h * 0.17, 0);
    ctx.fillRect(x - u * 0.15, 0, u * 0.3, h);
    ctx.restore();
  }

  const titleY = h * 0.5 + h * 0.21;
  // Zarba to'lqini
  const shock = range(p, 0.18, 0.18 + 0.9 / Math.max(1, s.duration));
  if (shock > 0 && shock < 1) {
    ctx.save();
    ctx.strokeStyle = withAlpha(s.colors.accent, 0.9 * (1 - shock));
    ctx.lineWidth = u * 0.008;
    ctx.beginPath();
    ctx.arc(w / 2, titleY, u * 0.02 + shock * u * 0.9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Sarlavha: sakrab chiqadi (oshib ketib, joyiga o'rnashadi)
  const titleK = range(p, 0.08, 0.18);
  if (titleK > 0 && s.headline.trim()) {
    ctx.save();
    const size = fitFont(ctx, s.headline, w * 0.8, u * 0.11, 900);
    const pop = easeOutBack(titleK);
    ctx.translate(w / 2, titleY + (1 - titleK) * u * 0.08);
    ctx.scale(pop, pop);
    ctx.font = `900 ${size}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Hajm: orqada rangli qatlamlar
    for (let depth = 5; depth >= 1; depth -= 1) {
      ctx.fillStyle = mix(s.colors.primary, "#000000", depth * 0.09);
      ctx.fillText(s.headline, depth * size * 0.012, depth * size * 0.012);
    }
    ctx.fillStyle = s.colors.text;
    ctx.fillText(s.headline, 0, 0);
    ctx.restore();
  }

  // Chiziq va shior
  const barK = easeOutCubic(range(p, 0.22, 0.36));
  const barY = titleY + u * 0.12;
  if (barK > 0) {
    ctx.save();
    ctx.fillStyle = s.colors.primary;
    const barW = Math.min(w * 0.62, u * 1.25) * barK;
    roundRect(ctx, w / 2 - barW / 2, barY - u * 0.006, barW, u * 0.012, u * 0.006);
    ctx.fill();
    ctx.restore();
  }
  const subK = range(p, 0.3, 0.42);
  if (subK > 0 && s.subtitle.trim()) {
    ctx.save();
    const size = fitFont(ctx, s.subtitle, w * 0.8, u * 0.055, 700);
    ctx.globalAlpha = clamp01(subK * 2);
    ctx.font = `700 ${size}px ${FONT}`;
    ctx.fillStyle = s.colors.accent;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.subtitle, w / 2, barY + u * 0.075 + (1 - subK) * u * 0.03);
    ctx.restore();
  }

  if (assets.logo) {
    ctx.save();
    ctx.globalAlpha = easeOutCubic(range(p, 0.04, 0.16));
    drawContain(ctx, assets.logo, w - u * 0.14, u * 0.12, u * 0.16, u * 0.12);
    ctx.restore();
  }
}

/** Rasmni kadrga to'ldirib (qirqib) chizadi. */
function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, w: number, h: number, scale = 1) {
  const k = Math.max(w / image.naturalWidth, h / image.naturalHeight) * scale;
  const iw = image.naturalWidth * k;
  const ih = image.naturalHeight * k;
  ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
}

/** "Rasmdan 3D video": rasmning o'zi harakatlanadi (Blender sahnasining taxminiy 2D ko'rinishi). */
function drawImage3d(ctx: CanvasRenderingContext2D, s: MotionSettings, assets: FrameAssets, w: number, h: number, p: number, duration: number) {
  const u = Math.min(w, h);
  const image = assets.product;
  ctx.fillStyle = "#050506";
  ctx.fillRect(0, 0, w, h);
  if (!image) {
    // Rasm hali yuklanmagan: belgi va qisqa yozuv
    ctx.save();
    ctx.strokeStyle = "rgb(255 255 255 / 0.2)";
    ctx.lineWidth = u * 0.008;
    ctx.setLineDash([u * 0.03, u * 0.02]);
    roundRect(ctx, w * 0.3, h * 0.25, w * 0.4, h * 0.5, u * 0.03);
    ctx.stroke();
    ctx.restore();
    return;
  }
  // Orqa fon: shu rasm, qorong'i va xira
  ctx.save();
  ctx.filter = `blur(${Math.round(u * 0.04)}px) brightness(0.3)`;
  drawCover(ctx, image, w, h, 1.15);
  ctx.restore();

  const fit = Math.min((w * 0.74) / image.naturalWidth, (h * 0.74) / image.naturalHeight);
  const pw = image.naturalWidth * fit;
  const ph = image.naturalHeight * fit;
  const ease = easeInOutCubic(p);
  let scale = 1;
  let yaw = 0;
  let pitch = 0;
  let lift = 0;
  if (s.camera === "push") {
    scale = 1 + 0.25 * ease;
    yaw = (-2 + 4 * ease) * (Math.PI / 180);
  } else if (s.camera === "tilt") {
    yaw = (-20 + 40 * ease) * (Math.PI / 180);
    pitch = (8 - 13 * ease) * (Math.PI / 180);
  } else if (s.camera === "orbit") {
    yaw = (-38 + 76 * ease) * (Math.PI / 180);
  } else if (s.camera === "float") {
    const phase = (p * duration * 30) / Math.max(1, 30 * 0.75) * 0.9;
    lift = Math.sin(phase) * u * 0.02;
    yaw = Math.sin(phase * 0.7) * 6 * (Math.PI / 180);
    pitch = Math.sin(phase + 1.2) * 4 * (Math.PI / 180);
  }
  // 3D burilish taxminan: kenglik cos(yaw), balandlik cos(pitch), biroz qiyshayish
  const sx = Math.cos(yaw) * scale;
  const sy = Math.cos(pitch) * scale;
  ctx.save();
  ctx.translate(w / 2, h / 2 - lift);
  ctx.transform(sx, Math.sin(yaw) * 0.12, 0, sy, 0, 0);
  ctx.fillStyle = "rgb(0 0 0 / 0.55)";
  ctx.fillRect(-pw / 2 + pw * 0.035, -ph / 2 + ph * 0.045, pw, ph);
  ctx.fillStyle = "rgb(255 255 255 / 0.18)";
  ctx.fillRect(-pw / 2 - u * 0.006, -ph / 2 - u * 0.006, pw + u * 0.012, ph + u * 0.012);
  ctx.drawImage(image, -pw / 2, -ph / 2, pw, ph);
  // Yorug'lik nuri
  const sweep = range(p, 0.35, 0.7);
  if (sweep > 0 && sweep < 1) {
    const x = -pw * 0.8 + sweep * pw * 1.6;
    const gradient = ctx.createLinearGradient(x - pw * 0.15, 0, x + pw * 0.15, 0);
    gradient.addColorStop(0, "rgb(255 255 255 / 0)");
    gradient.addColorStop(0.5, "rgb(255 255 255 / 0.22)");
    gradient.addColorStop(1, "rgb(255 255 255 / 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
  }
  ctx.restore();

  // Matn faqat foydalanuvchi yozgan bo'lsa
  const titleK = range(p, 0.15, 0.3);
  if (titleK > 0 && s.headline.trim()) {
    ctx.save();
    const size = fitFont(ctx, s.headline, w * 0.85, u * 0.08, 800);
    ctx.globalAlpha = clamp01(titleK * 2);
    ctx.font = `800 ${size}px ${FONT}`;
    ctx.fillStyle = s.colors.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.headline, w / 2, h * 0.9 + (1 - titleK) * u * 0.03);
    ctx.restore();
  }
  const subK = range(p, 0.25, 0.4);
  if (subK > 0 && s.subtitle.trim()) {
    ctx.save();
    const size = fitFont(ctx, s.subtitle, w * 0.85, u * 0.045, 600);
    ctx.globalAlpha = clamp01(subK * 2);
    ctx.font = `600 ${size}px ${FONT}`;
    ctx.fillStyle = s.colors.accent;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.subtitle, w / 2, h * 0.97);
    ctx.restore();
  }

  // Boshida va oxirida qoradan ochilish
  const fade = Math.max(1 - range(p, 0, 0.08), range(p, 0.93, 1));
  if (fade > 0) {
    ctx.fillStyle = `rgb(0 0 0 / ${fade})`;
    ctx.fillRect(0, 0, w, h);
  }
}

/** Shisha karta: rasm + yorug' ramka (Hikoya ko'rinishi uchun). */
function drawCard(ctx: CanvasRenderingContext2D, image: HTMLImageElement, cx: number, cy: number, w: number, h: number, alpha: number, squeeze = 1) {
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(cx, cy);
  ctx.scale(squeeze, 1);
  const pad = Math.min(w, h) * 0.045;
  ctx.fillStyle = "rgb(216 221 230 / 0.12)";
  ctx.fillRect(-w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2);
  ctx.strokeStyle = "rgb(255 255 255 / 0.45)";
  ctx.lineWidth = Math.max(1, pad * 0.22);
  ctx.strokeRect(-w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2);
  ctx.drawImage(image, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/** "Hikoya": Blender'dagi uch sahnali oqimning taxminiy 2D ko'rinishi. */
function drawStory(ctx: CanvasRenderingContext2D, s: MotionSettings, assets: FrameAssets, w: number, h: number, p: number) {
  const u = Math.min(w, h);
  const image = assets.product;
  if (!image) {
    drawImage3d(ctx, s, assets, w, h, p, s.duration);
    return;
  }
  const fit = (sw: number, sh: number) => {
    const k = Math.min((w * sw) / image.naturalWidth, (h * sh) / image.naturalHeight);
    return [image.naturalWidth * k, image.naturalHeight * k] as const;
  };
  if (p < 0.645) {
    // 1-2 sahna: kamera pastga suriladi
    const pan = easeInOutCubic(range(p, 0.3, 0.4)) * h;
    const grey = Math.round(5 + 70 * range(p, 0.36, 0.58));
    ctx.fillStyle = `rgb(${grey} ${grey + 1} ${grey + 3})`;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(0, -pan);
    // Katta shar
    const sphere = ctx.createRadialGradient(w / 2, h * 1.25, u * 0.2, w / 2, h * 1.25, u * 1.1);
    sphere.addColorStop(0, "rgb(70 74 80 / 0.9)");
    sphere.addColorStop(0.92, "rgb(40 43 48 / 0.9)");
    sphere.addColorStop(1, "rgb(200 205 212 / 0)");
    ctx.fillStyle = sphere;
    ctx.fillRect(0, 0, w, h * 1.4);
    const [pw, ph] = fit(0.62, 0.52);
    for (let i = 2; i >= 0; i--) {
      const start = 0.03 + i * 0.03;
      const k = easeInOutCubic(range(p, start, start + 0.14));
      const a = range(p, start, start + 0.04) * (1 - range(p, start + 0.15, start + 0.19)) * 0.55;
      const scale = 0.45 + 0.55 * k;
      drawCard(ctx, image, w / 2 + (1 - k) * u * (0.25 + i * 0.12), h / 2 - (1 - k) * u * (0.3 + i * 0.1), pw * scale, ph * scale, a);
    }
    const mk = easeInOutCubic(range(p, 0.05, 0.2));
    const exit = easeInOutCubic(range(p, 0.3, 0.38)) * h * 0.6;
    drawCard(ctx, image, w / 2 - (1 - mk) * u * 0.2, h / 2 + (1 - mk) * u * 0.25 - exit, pw * (0.5 + 0.5 * mk), ph * (0.5 + 0.5 * mk), range(p, 0.04, 0.1), Math.cos((1 - mk) * 0.5));
    ctx.restore();
    if (p > 0.3) {
      ctx.save();
      ctx.translate(0, h - pan);
      const rise = 1 - easeInOutCubic(range(p, 0.33, 0.44));
      const pedW = w * 0.42;
      const pedTop = h * 0.56 + rise * h * 0.5;
      const ped = ctx.createLinearGradient(w / 2 - pedW / 2, 0, w / 2 + pedW / 2, 0);
      ped.addColorStop(0, "#5d6066");
      ped.addColorStop(0.5, "#a5a8ae");
      ped.addColorStop(1, "#55585e");
      ctx.fillStyle = ped;
      ctx.fillRect(w / 2 - pedW / 2, pedTop, pedW, h);
      const pop = range(p, 0.42, 0.5);
      if (pop > 0) {
        const [sw, sh] = fit(0.42, 0.3);
        const k = pop < 0.62 ? (pop / 0.62) * 1.14 : 1.14 - 0.14 * ((pop - 0.62) / 0.38);
        drawCard(ctx, image, w / 2, pedTop - (sh * k) / 2 - u * 0.02, sw * k, sh * k, 1);
      }
      const stacks: Array<[number, number, number]> = [[0.12, 9, 0.4], [0.88, 11, 0.43], [0.2, 6, 0.46], [0.8, 7, 0.48]];
      for (const [x, count, start] of stacks) {
        const grow = easeInOutCubic(range(p, start, start + 0.1));
        const coin = u * 0.035;
        for (let c = 0; c < Math.round(count * grow); c++) {
          ctx.fillStyle = c % 2 ? "#b9bcc2" : "#d7dade";
          ctx.fillRect(w * x - u * 0.07, h * 0.95 - (c + 1) * coin, u * 0.14, coin * 0.86);
        }
      }
      ctx.restore();
    }
  } else {
    // 3-sahna: oq fon, rasm fokusga keladi, urg'u rangidagi shar yonadi
    ctx.fillStyle = "#f2f3f5";
    ctx.fillRect(0, 0, w, h);
    const [cw, ch] = fit(0.6, 0.42);
    const k = easeInOutCubic(range(p, 0.645, 0.76));
    const blur = Math.round((1 - range(p, 0.68, 0.76) + range(p, 0.93, 1)) * u * 0.03);
    ctx.save();
    if (blur > 0) ctx.filter = `blur(${blur}px)`;
    const cy = h * 0.52;
    drawCard(ctx, image, w / 2, cy, cw * (0.5 + 0.5 * k), ch * (0.5 + 0.5 * k), 1, Math.max(0.05, Math.abs(Math.cos((1 - k) * 2.1))));
    const r = u * 0.065;
    const drop = 1 - easeInOutCubic(range(p, 0.77, 0.83));
    const oy = cy - ch / 2 - r * 2.2 - drop * h * 0.6;
    const lit = range(p, 0.86, 0.9);
    if (lit > 0) {
      const halo = ctx.createRadialGradient(w / 2, oy, r, w / 2, oy, r * 6);
      halo.addColorStop(0, s.colors.accent);
      halo.addColorStop(1, "rgb(255 255 255 / 0)");
      ctx.globalAlpha = lit * 0.6;
      ctx.fillStyle = halo;
      ctx.fillRect(w / 2 - r * 6, oy - r * 6, r * 12, r * 12);
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.arc(w / 2, oy, r, 0, Math.PI * 2);
    ctx.fillStyle = lit > 0 ? s.colors.accent : "#c9ccd1";
    ctx.fill();
    if (s.headline.trim() && p > 0.8) {
      const size = fitFont(ctx, s.headline, w * 0.85, u * 0.07, 800);
      ctx.globalAlpha = range(p, 0.8, 0.88);
      ctx.font = `800 ${size}px ${FONT}`;
      ctx.fillStyle = "#16181b";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.headline, w / 2, cy + ch / 2 + u * 0.1);
    }
    ctx.restore();
  }
  // Chaqnash, boshida qorong'idan, oxirida oqqa erish
  const flash = Math.max(range(p, 0.585, 0.625) * (1 - range(p, 0.665, 0.72)), range(p, 0.95, 1));
  if (flash > 0) {
    ctx.fillStyle = `rgb(255 255 255 / ${flash})`;
    ctx.fillRect(0, 0, w, h);
  }
  const black = 1 - range(p, 0, 0.06);
  if (black > 0) {
    ctx.fillStyle = `rgb(0 0 0 / ${black})`;
    ctx.fillRect(0, 0, w, h);
  }
}

/** Bitta kadrni chizadi. `time` — soniyalarda. */
export function drawFrame(ctx: CanvasRenderingContext2D, settings: MotionSettings, assets: FrameAssets, width: number, height: number, time: number) {
  const p = clamp01(time / settings.duration);
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  if (settings.template === "story") {
    drawStory(ctx, settings, assets, width, height, p);
    ctx.restore();
    return;
  }
  if (settings.template === "image-3d") {
    drawImage3d(ctx, settings, assets, width, height, p, settings.duration);
    ctx.restore();
    return;
  }
  if (settings.template === "video-fx") {
    drawVideoFx(ctx, settings, assets, width, height, p);
    ctx.restore();
    return;
  }
  drawBackground(ctx, settings, width, height, p);
  applyCamera(ctx, settings, width, height, p);
  if (settings.template === "logo-reveal") drawLogoReveal(ctx, settings, assets, width, height, p);
  else if (settings.template === "product-spin") drawProductSpin(ctx, settings, assets, width, height, p);
  else drawTextPromo(ctx, settings, assets, width, height, p);
  ctx.restore();
}

/** Ekran nisbatiga mos kanvas o'lchami (uzun tomoni `longSide`). */
export function canvasSize(ratio: MotionSettings["ratio"], longSide: number): { width: number; height: number } {
  if (ratio === "1:1") return { width: longSide, height: longSide };
  const short = Math.round((longSide * 9) / 16);
  return ratio === "16:9" ? { width: longSide, height: short } : { width: short, height: longSide };
}
