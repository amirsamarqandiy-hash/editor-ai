import { cleanParams, getEffect, MAX_CHAIN, type ChainItem } from "../src/features/video-editor/effects/catalog.ts";

/*
 * Effektlarning yakuniy render (FFmpeg) versiyasi.
 * Formulalar src/features/video-editor/effects/webgl/shaders.ts dagi WebGL shaderlari bilan bir xil:
 * siljish — kadr enining ulushi, vaqt `t` — klip boshidan soniya (har klip alohida segment bo'lib render qilinadi).
 * 100% piksel-piksel bir xillik kafolatlanmaydi (shovqin tasodifiy, colorbalance algoritmi farq qiladi), lekin ko'rinish mos.
 */

const n = (value: number, digits = 4) => Number(value.toFixed(digits)).toString();
const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/** Mijozdan kelgan zanjirni tekshiradi: faqat katalogdagi tayyor effektlar, parametrlar chegarada. */
export function parseChain(value: unknown): ChainItem[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_CHAIN) throw new Error("bad-effects");
  return value.map((item) => {
    const effect = typeof item === "object" && item !== null && typeof (item as ChainItem).id === "number" ? getEffect((item as ChainItem).id) : undefined;
    if (!effect || effect.status !== "ready" || effect.engine !== "webgl+ffmpeg") throw new Error("bad-effects");
    return { id: effect.id, params: cleanParams(effect, (item as ChainItem).params) };
  });
}

function filterFor(item: ChainItem, w: number, h: number, index: number): string {
  const p = item.params;
  const k = (p.intensity ?? 0) / 100;
  switch (item.id) {
    case 101: {
      // Glitch: R marta/soniya oynaning oxirgi 28% ida bir tasma siljiydi va ranglar ajraladi
      const r = n(p.speed);
      const on = `gt(mod(t*${r},1),0.72)`;
      const win = `floor(t*${r})`;
      const top = `mod(${win}*0.37,0.8)`;
      const s = Math.round(0.015 * k * w);
      const a = `g${index}a`;
      const b = `g${index}b`;
      const band = `g${index}c`;
      const out = [
        `split[${a}][${b}]`,
        `[${b}]crop=w=iw:h=${even(0.12 * h)}:x=0:y='ih*${top}'[${band}]`,
        `[${a}][${band}]overlay=x='${n(0.08 * k * w, 2)}*(2*mod(${win},2)-1)':y='H*${top}':eval=frame:enable='${on}'`,
      ].join(";");
      return s > 0 ? `${out},rgbashift=rh=${-s}:bh=${s}:enable='${on}'` : out;
    }
    case 102: {
      const s = Math.round(0.02 * k * w);
      return `rgbashift=rh=${-s}:bh=${s}`;
    }
    case 103:
      return `gblur=sigma=${n(Math.max(0.01, k * 0.012 * h), 3)}`;
    case 104: {
      // Shake: kadr biroz kattalashtiriladi va ikki chastotali sinusoida bo'yicha suriladi
      const a = k * 0.03;
      const f = n(p.speed * 2);
      const amp = n(a * Math.min(w, h), 2);
      const cw = even(w * (1 - 3 * a));
      const ch = even(h * (1 - 3 * a));
      return `crop=w=${cw}:h=${ch}:x='(iw-ow)/2+(sin(t*${f})+0.5*sin(t*${f}*2.3))*${amp}':y='(ih-oh)/2+(cos(t*${f}*1.37)+0.5*sin(t*${f}*1.9))*${amp}',scale=${w}:${h},setsar=1`;
    }
    case 105: {
      // chromashift rang tekisligi pikselida siljitadi (yuv420p da u ikki marta kichik), shuning uchun yarmi
      const c = Math.max(0, Math.round(0.003 * k * w));
      const period = Math.max(2, Math.round(h / 270));
      const thick = Math.max(1, Math.round(period * 0.25));
      return [
        `chromashift=cbh=${-c}:crh=${c}`,
        `gblur=sigma=${n((0.5 + 0.8 * k) * 0.8, 3)}`,
        `eq=contrast=${n(1 + 0.08 * k)}:saturation=${n(1 - 0.25 * k)}:brightness=${n(0.02 * k)}`,
        `noise=alls=${Math.round(18 * k)}:allf=t`,
        // Chiziqlar to'liq rang aniqligida (yuv444p) chiziladi: yuv420p da drawgrid rangni ham so'ndirib yuboradi
        `format=yuv444p,drawgrid=w=iw:h=${period}:t=${thick}:color=black@${n(0.3 * k, 3)},format=yuv420p`,
      ].join(",");
    }
    case 106:
      return `noise=c0s=${Math.round(40 * k)}:c0f=t+u`;
    case 301: {
      const v = (p.vignette ?? 0) / 100;
      const parts = [
        `eq=contrast=${n(1 + 0.15 * k)}:saturation=${n(1 - 0.15 * k)}`,
        `colorbalance=rs=${n(-0.08 * k)}:bs=${n(0.08 * k)}:rh=${n(0.08 * k)}:bh=${n(-0.06 * k)}`,
      ];
      if (v > 0) parts.push(`vignette=angle=${n(1.02 * v)}`);
      return parts.join(",");
    }
    case 302:
      return `colorbalance=rs=${n(-0.2 * k)}:bs=${n(0.2 * k)}:rh=${n(0.2 * k)}:gh=${n(0.05 * k)}:bh=${n(-0.2 * k)},eq=saturation=${n(1 + 0.2 * k)}`;
    case 303: {
      const parts = [
        `eq=contrast=${n(1 - 0.2 * k)}:saturation=${n(1 - 0.45 * k)}:brightness=${n(0.03 * k)}`,
        `colorbalance=rs=${n(0.06 * k)}:gs=${n(0.03 * k)}:bs=${n(-0.05 * k)}:rh=${n(0.08 * k)}:gh=${n(0.03 * k)}:bh=${n(-0.1 * k)}`,
      ];
      if (k > 0) parts.push(`vignette=angle=${n(0.6 * k)}`);
      return parts.join(",");
    }
    case 305:
      // unsharp 5x5 faqat yorug'lik (luma) kanaliga, keyin kontrast va to'yinganlik
      return `unsharp=luma_msize_x=5:luma_msize_y=5:luma_amount=${n(1.2 * k)}:chroma_amount=0,eq=contrast=${n(1 + 0.12 * k)}:saturation=${n(1 + 0.35 * k)}`;
    case 304:
      return `hue=s=0,eq=contrast=${n(0.5 + (p.contrast ?? 50) / 100)}`;
    default:
      throw new Error("bad-effects");
  }
}

/** Kadrga sig'dirilgan segmentdan keyin qo'shiladigan filtrlar (bo'sh zanjir — bo'sh satr). */
export function chainFilter(chain: readonly ChainItem[], w: number, h: number): string {
  return chain.map((item, index) => filterFor(item, w, h, index)).join(",");
}
