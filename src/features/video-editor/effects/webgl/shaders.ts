/*
 * Effektlarning WebGL (GLSL) shaderlari — jonli ko'rinish va kartochka namunalari uchun.
 * Har bir formula server/effectsFfmpeg.ts dagi FFmpeg filtri bilan BIR XIL hisoblanadi
 * (siljish kadr eni ulushida, vaqt — klip boshidan soniyada), shuning uchun natijalar bir-biriga yaqin.
 *
 * u_a — effektning birinchi parametri, u_b — ikkinchisi (catalog.ts dagi tartibda), xom qiymat.
 * v_uv — pastki-chap burchakdan (WebGL odati); "tepadan" hisoblash uchun 1.0 - v_uv.y.
 */

export const VERTEX = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const HEADER = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_time;
uniform float u_a;
uniform float u_b;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 tex(vec2 uv) { return texture2D(u_tex, uv).rgb; }
/* FFmpeg colorbalance algoritmi: yorqinlik = eng yorqin kanal; soyalar va yorug' joylar uchun alohida og'irlik */
vec3 balance(vec3 c, vec3 s, vec3 h) {
  float l = max(c.r, max(c.g, c.b));
  float ws = clamp((0.333 - l) * 4.0 + 0.5, 0.0, 1.0) * 0.7;
  float wh = clamp((l + 0.333 - 1.0) * 4.0 + 0.5, 0.0, 1.0) * 0.7;
  return clamp(c + s * ws + h * wh, 0.0, 1.0);
}
/* FFmpeg eq: kontrast va yorqinlik faqat yorug'lik (Y) kanaliga, to'yinganlik rang farqiga qo'llanadi */
vec3 eqf(vec3 c, float contrast, float saturation, float brightness) {
  float l = luma(c);
  float l2 = (l - 0.5) * contrast + 0.5 + brightness;
  return vec3(l2) + (c - vec3(l)) * saturation;
}
`;

/** Video kadrini kadr nisbatiga "sig'dirish" (qora chiziqlar bilan) — eksportdagi scale+pad bilan bir xil. */
export const FIT = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_scale;
void main() {
  vec2 p = (v_uv - 0.5) / u_scale + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  gl_FragColor = vec4(texture2D(u_tex, p).rgb, 1.0);
}`;

const body = (code: string) => `${HEADER}\nvoid main() {\n${code}\n}`;

export const SHADERS: Record<number, string> = {
  // 101 Glitch: R marta/soniya "oyna"; oynaning oxirgi 28% ida buzilish: bir tasma siljiydi + rang ajraladi
  101: body(`
  float k = u_a / 100.0;
  float r = u_b;
  float win = floor(u_time * r);
  float burst = step(0.72, fract(u_time * r));
  float top = mod(win * 0.37, 0.8);
  float y = 1.0 - v_uv.y;
  float inBand = step(top, y) * step(y, top + 0.12);
  float shift = 0.08 * k * (2.0 * mod(win, 2.0) - 1.0) * burst * inBand;
  float s = 0.015 * k * burst;
  vec2 uv = vec2(v_uv.x - shift, v_uv.y);
  gl_FragColor = vec4(tex(uv + vec2(s, 0.0)).r, tex(uv).g, tex(uv - vec2(s, 0.0)).b, 1.0);`),

  // 102 RGB Split: qizil chapga, ko'k o'ngga (kadr enining 2% igacha)
  102: body(`
  float o = u_a / 100.0 * 0.02;
  gl_FragColor = vec4(tex(v_uv + vec2(o, 0.0)).r, tex(v_uv).g, tex(v_uv - vec2(o, 0.0)).b, 1.0);`),

  // 103 Blur: gauss, sigma = kadr balandligining 1.2% igacha
  103: body(`
  float k = u_a / 100.0;
  vec2 s = vec2(k * 0.012 * u_res.y / u_res.x, k * 0.012);
  vec3 acc = vec3(0.0);
  float w = 0.0;
  for (int i = -3; i <= 3; i++) {
    for (int j = -3; j <= 3; j++) {
      vec2 d = vec2(float(i), float(j)) / 1.5;
      float ww = exp(-dot(d, d) * 0.5);
      acc += tex(v_uv + d * s) * ww;
      w += ww;
    }
  }
  gl_FragColor = vec4(acc / w, 1.0);`),

  // 104 Shake: biroz kattalashtirilgan kadr ikki chastotali sinusoida bo'yicha siljiydi
  104: body(`
  float a = u_a / 100.0 * 0.03;
  float f = u_b * 2.0;
  float z = 1.0 / (1.0 - 3.0 * a);
  float m = min(u_res.x, u_res.y);
  float ox = (sin(u_time * f) + 0.5 * sin(u_time * f * 2.3)) * a * m / u_res.x;
  float oy = (cos(u_time * f * 1.37) + 0.5 * sin(u_time * f * 1.9)) * a * m / u_res.y;
  vec2 uv = (v_uv - 0.5) / z + 0.5 + vec2(ox, -oy);
  gl_FragColor = vec4(tex(uv), 1.0);`),

  // 105 VHS: rang (chroma) siljishi, yumshoqlik, rang so'nishi, shovqin, gorizontal chiziqlar
  105: body(`
  float k = u_a / 100.0;
  float cx = k * 0.006;
  float b = (0.5 + 0.8 * k) / u_res.y;
  vec3 c = (tex(v_uv) * 2.0 + tex(v_uv + vec2(b, 0.0)) + tex(v_uv - vec2(b, 0.0)) + tex(v_uv + vec2(0.0, b)) + tex(v_uv - vec2(0.0, b))) / 6.0;
  vec3 cu = tex(v_uv + vec2(cx, 0.0));
  vec3 cv = tex(v_uv - vec2(cx, 0.0));
  float Y = luma(c);
  float U = -0.169 * cu.r - 0.331 * cu.g + 0.5 * cu.b;
  float V = 0.5 * cv.r - 0.419 * cv.g - 0.081 * cv.b;
  vec3 rgb = vec3(Y + 1.402 * V, Y - 0.344 * U - 0.714 * V, Y + 1.772 * U);
  rgb = eqf(rgb, 1.0 + 0.08 * k, 1.0 - 0.25 * k, 0.02 * k);
  float n = (hash(v_uv * u_res + fract(u_time * 13.7) * 91.0) - 0.5) * (18.0 * k) / 255.0 * 2.0;
  rgb += n;
  // Gorizontal chiziqlar: eksportdagi drawgrid bilan bir xil (davr = balandlik/270, qalinlik — davrning chorak qismi)
  float period = max(2.0, floor(u_res.y / 270.0 + 0.5));
  float thick = max(1.0, floor(period * 0.25 + 0.5));
  float row = floor((1.0 - v_uv.y) * u_res.y);
  float line = step(mod(row, period), thick - 0.5);
  rgb *= 1.0 - line * 0.3 * k;
  gl_FragColor = vec4(rgb, 1.0);`),

  // 106 Film Grain: har kadrda yangi donadorlik
  106: body(`
  float k = u_a / 100.0;
  vec2 p = v_uv * u_res + fract(u_time * 7.31) * 113.0;
  vec3 n = vec3(hash(p), hash(p + 17.0), hash(p + 41.0)) - 0.5;
  float g = (n.r * 0.7 + n.g * 0.15 + n.b * 0.15);
  gl_FragColor = vec4(tex(v_uv) + vec3(g) * (40.0 * k) / 255.0 * 2.0, 1.0);`),

  // 301 Cinematic: kontrast, biroz kam to'yinganlik, sovuq soyalar / iliq yorug'lik, chekkalar qorong'i
  301: body(`
  float k = u_a / 100.0;
  float v = u_b / 100.0;
  vec3 c = eqf(tex(v_uv), 1.0 + 0.15 * k, 1.0 - 0.15 * k, 0.0);
  c = balance(c, vec3(-0.08 * k, 0.0, 0.08 * k), vec3(0.08 * k, 0.0, -0.06 * k));
  vec2 d = (v_uv - 0.5) * u_res;
  float r = length(d) / length(u_res * 0.5);
  float vig = pow(cos(min(1.5707, 0.6 * v * r * 1.7)), 4.0);
  gl_FragColor = vec4(c * vig, 1.0);`),

  // 302 Teal & Orange
  302: body(`
  float k = u_a / 100.0;
  vec3 c = balance(tex(v_uv), vec3(-0.2 * k, 0.0, 0.2 * k), vec3(0.2 * k, 0.05 * k, -0.2 * k));
  gl_FragColor = vec4(eqf(c, 1.0, 1.0 + 0.2 * k, 0.0), 1.0);`),

  // 303 Vintage: so'ngan ranglar, ko'tarilgan qora (xira), iliq soyalar va yorug'lik, qorong'i chekkalar
  303: body(`
  float k = u_a / 100.0;
  vec3 c = eqf(tex(v_uv), 1.0 - 0.2 * k, 1.0 - 0.45 * k, 0.03 * k);
  c = balance(c, vec3(0.06 * k, 0.03 * k, -0.05 * k), vec3(0.08 * k, 0.03 * k, -0.1 * k));
  vec2 d = (v_uv - 0.5) * u_res;
  float r = length(d) / length(u_res * 0.5);
  float vig = pow(cos(min(1.5707, 0.6 * k * r)), 4.0);
  gl_FragColor = vec4(c * vig, 1.0);`),

  // 305 HDR: mayda detallar kuchayadi (unsharp, faqat yorug'lik kanali), kontrast va to'yinganlik oshadi
  305: body(`
  float k = u_a / 100.0;
  vec3 c = tex(v_uv);
  vec2 px = 1.0 / u_res;
  float blur = 0.0;
  for (int i = -2; i <= 2; i++) {
    for (int j = -2; j <= 2; j++) blur += luma(tex(v_uv + vec2(float(i), float(j)) * px));
  }
  blur /= 25.0;
  c += vec3((luma(c) - blur) * 1.2 * k);
  gl_FragColor = vec4(eqf(clamp(c, 0.0, 1.0), 1.0 + 0.12 * k, 1.0 + 0.35 * k, 0.0), 1.0);`),

  // 304 Black & White: kontrast 50 = o'zgarmas
  304: body(`
  float c = 0.5 + u_a / 100.0;
  float l = (luma(tex(v_uv)) - 0.5) * c + 0.5;
  gl_FragColor = vec4(vec3(l), 1.0);`),
};

/*
 * O'tish shaderlari: u_a — o'tish kuchi S (0..1, transitions.ts dagi transitionStrength), u_b — yo'nalish (1 chiqish, -1 kirish).
 * FFmpeg versiyasi: server/transitionsFfmpeg.ts (bir xil formulalar).
 */
export const TRANSITION_SHADERS: Record<number, string> = {
  // 201 Zoom: markazga kattalashish (1x → 1.6x)
  201: body(`
  float z = 1.0 + 0.6 * u_a;
  vec2 uv = (v_uv - 0.5) / z + 0.5;
  gl_FragColor = vec4(tex(uv), 1.0);`),

  // 202 Flash: oq chaqnash — tasvir S ulushda oq rangga aralashadi
  202: body(`
  gl_FragColor = vec4(mix(tex(v_uv), vec3(1.0), u_a), 1.0);`),

  // 203 Spin: markaz atrofida 90° gacha aylanish (chiqishda soat yo'nalishida, kirishda teskari), chekkalar qora
  203: body(`
  float a = -u_b * u_a * 1.5707963;
  vec2 p = (v_uv - 0.5) * u_res;
  float cs = cos(a);
  float sn = sin(a);
  vec2 q = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y) / u_res + 0.5;
  float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  gl_FragColor = vec4(tex(q) * inside, 1.0);`),

  // 204 Swipe: chiqishda tasvir chapga ketadi, kirishda o'ngdan keladi; bo'sh joy qora
  204: body(`
  float x = v_uv.x + u_b * u_a;
  float inside = step(0.0, x) * step(x, 1.0);
  gl_FragColor = vec4(tex(vec2(x, v_uv.y)) * inside, 1.0);`),

  // 205 Light Leak: iliq rangli dog' chapdan o'ngga suzadi va tasvir ustiga yarim shaffof qo'yiladi
  205: body(`
  float cx = 0.3 + 0.4 * u_a;
  float d = v_uv.x - cx;
  float alpha = min(1.0, u_a * (exp(-(d * d) / 0.06) + 0.15));
  gl_FragColor = vec4(mix(tex(v_uv), vec3(1.0, 140.0 / 255.0, 51.0 / 255.0), alpha), 1.0);`),
};
