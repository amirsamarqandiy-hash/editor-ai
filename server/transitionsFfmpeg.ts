import type { TransitionPart } from "../src/features/video-editor/effects/transitions/transitions.ts";

/*
 * O'tishlarning FFmpeg versiyasi. Formulalar src/.../webgl/shaders.ts dagi TRANSITION_SHADERS bilan bir xil,
 * kuch S — transitions.ts dagi transitionStrength (oyna ichida smoothstep, tashqarisida 0).
 * Imkon bo'lgan joyda `enable` bilan filtr faqat o'tish oynasida ishlaydi (kompyuter kuchsiz).
 */

const n = (value: number) => Number(value.toFixed(5)).toString();

/** Kuch ifodasi: `v` — FFmpeg filtridagi vaqt o'zgaruvchisi (t, it yoki T). */
function strength(part: TransitionPart, v: string): string {
  const a = n(part.start);
  const b = n(part.start + part.len);
  const x = `((${v}-${a})/${n(part.len)})`;
  const p = part.dir === 1 ? x : `(1-${x})`;
  return `if(between(${v},${a},${b}),${p}*${p}*(3-2*${p}),0)`;
}

const windowOf = (part: TransitionPart) => `between(t,${n(part.start)},${n(part.start + part.len)})`;

function filterFor(part: TransitionPart, w: number, h: number, fps: number, index: number): string {
  switch (part.id) {
    case 201: {
      // Zoom: markazga 1x → 1.6x (zoompan har kadrga bitta kadr: d=1)
      const z = `1+0.6*${strength(part, "it")}`;
      return `zoompan=z='${z}':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${w}x${h}:fps=${fps}`;
    }
    case 202: {
      // Flash: oqqa aralashish c·(1−S)+S. YUV'da: kontrast 1−S, yorqinlik S/2, to'yinganlik 1−S
      const s = strength(part, "t");
      return `eq=contrast='1-${s}':brightness='0.5*${s}':saturation='1-${s}':eval=frame:enable='${windowOf(part)}'`;
    }
    case 203: {
      // Spin: 90° gacha aylanish, chekkalar qora
      const angle = `${-part.dir}*${strength(part, "t")}*PI/2`;
      return `rotate=a='${angle}':c=black:ow=iw:oh=ih:enable='${windowOf(part)}'`;
    }
    case 204: {
      // Swipe: chiqishda chapga ketadi; kirishda o'ngdan keladi
      const s = strength(part, "t");
      return part.dir === 1
        ? `pad=${w * 2}:${h}:0:0:black,crop=${w}:${h}:x='${w}*${s}':y=0`
        : `pad=${w * 2}:${h}:${w}:0:black,crop=${w}:${h}:x='${w}*(1-${s})':y=0`;
    }
    case 205: {
      // Light Leak: iliq rangli dog' kichik (64x36) shaffof rasmda hisoblanadi, kattalashtirilib ustiga qo'yiladi.
      // Har pikselni to'liq o'lchamda hisoblash (geq) juda sekin edi — bu usul ~20 barobar tez.
      const s = strength(part, "T");
      const alpha = `255*min(1,${s}*(exp(-pow(X/W-(0.3+0.4*${s}),2)/0.06)+0.15))`;
      const main = `tm${index}`;
      const leak = `tl${index}`;
      return `null[${main}];color=c=black:s=64x36:r=${fps},format=rgba,geq=r='255':g='140':b='51':a='${alpha}',scale=${w}:${h}[${leak}];[${main}][${leak}]overlay=eval=frame:shortest=1:enable='${windowOf(part)}'`;
    }
    default:
      throw new Error("bad-transition");
  }
}

/** Klipdagi o'tishlar filtri (effektlardan keyin qo'yiladi); o'tish yo'q bo'lsa — bo'sh satr. */
export function transitionFilter(parts: readonly TransitionPart[], w: number, h: number, fps: number): string {
  return parts.map((part, index) => filterFor(part, w, h, fps, index)).join(",");
}
