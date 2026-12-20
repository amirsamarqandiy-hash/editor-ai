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

/** Bitta kadrni chizadi. `time` — soniyalarda. */
export function drawFrame(ctx: CanvasRenderingContext2D, settings: MotionSettings, assets: FrameAssets, width: number, height: number, time: number) {
  const p = clamp01(time / settings.duration);
  ctx.save();
  ctx.clearRect(0, 0, width, height);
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
