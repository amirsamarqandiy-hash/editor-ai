/*
 * Topshiriq matnini tushunish (qoidalar asosida, pullik AI ishlatilmaydi).
 * O'zbek, rus va ingliz tilidagi oddiy iboralarni taniydi. Keyinchalik shu joyga
 * haqiqiy AI xizmati (foydalanuvchi ruxsati bilan) ulanishi mumkin: natija shakli o'zgarmaydi.
 */

export type Pace = "fast" | "normal" | "slow";

export type Intent = {
  /** Videoni montaj qilish (musiqa bo'lsa — zarbaga mos). */
  edit: boolean;
  /** Subtitrni yoqish yoki o'chirish; aytilmagan bo'lsa — null. */
  subtitles: "on" | "off" | null;
  pace: Pace;
  /** "30 soniyalik" kabi chegara. */
  maxSeconds: number | null;
  /** Videoning o'z ovozini (past balandlikda) qoldirish. */
  keepSound: boolean;
  /** Hech narsa tanilmadi. */
  unknown: boolean;
};

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’ʻʼ`´]/g, "'")
    .replace(/ё/g, "е");
}

const has = (text: string, patterns: RegExp[]) => patterns.some((pattern) => pattern.test(text));

const EDIT = [/\bedit/, /montaj/, /монтаж/, /\bmusiq/, /ritm/, /zarb/, /\bbeat/, /музык/, /ритм/, /\bmusic/, /reklama/, /реклам/, /dinamik/, /динамич/, /kinemato/, /cinematic/, /кинематограф/, /\bkes\b/, /\bkesib/, /yig'ib ber/, /\bcut\b/, /\bmontage/, /\bvideo(ni)? (yarat|qil)/, /\bcreate\b/, /\bmake\b/];
const SUBTITLE = [/subtitr/, /subtitle/, /субтитр/, /\btitr/, /\bsub\b/];
const OFF = [/o'chir/, /olib tashla/, /olib ?tash/, /yo'q qil/, /kerak emas/, /\bremove/, /\bdisable/, /\boff\b/, /убер/, /выключ/, /отключ/, /без субтитр/];
const FAST = [/tez/, /dinamik/, /energik/, /reklama/, /\bfast/, /быстр/, /динамич/, /реклам/, /\breels?\b/, /tiktok/, /shorts/, /jo'shqin/];
const SLOW = [/sekin/, /sokin/, /kinemato/, /cinematic/, /\bslow/, /медленн/, /спокойн/, /кинематограф/, /romantik/, /lirik/];
const KEEP_SOUND = [/ovozi(ni)? (qolsin|qoldir|saqla)/, /original ovoz/, /asl ovoz/, /videoning ovozi/, /keep (the )?(original )?sound/, /оставь звук/, /оригинальн.* звук/];

/** Aniq montaj so'zlari ("cinematic" kabi uslub so'zlarisiz): effekt buyrug'i bilan birga kelganda montaj shu bilan ajratiladi. */
const STRONG_EDIT = [/\bedit/, /montaj/, /монтаж/, /\bmusiq/, /\bmusic/, /музык/, /ritm/, /ритм/, /zarb/, /\bbeat/, /reklama/, /реклам/, /yig'ib ber/, /\bmontage/];

export function hasStrongEdit(input: string): boolean {
  return has(normalize(input), STRONG_EDIT);
}

export function parseIntent(input: string): Intent {
  const text = normalize(input);
  const wantsSubtitles = has(text, SUBTITLE);
  const subtitles = wantsSubtitles ? (has(text, OFF) ? "off" : "on") : null;
  const edit = has(text, EDIT) && !(wantsSubtitles && subtitles === "off" && !has(text, [/montaj/, /\bedit/, /musiq/, /музык/, /ritm/]));

  const pace: Pace = has(text, SLOW) ? "slow" : has(text, FAST) ? "fast" : "normal";
  const seconds = /(\d{1,3})\s*(?:-?\s*)?(soniya|sekund|sek\b|s\b|sec|second|сек)/.exec(text);
  const maxSeconds = seconds ? Math.min(600, Math.max(3, Number(seconds[1]))) : null;

  return {
    edit,
    subtitles,
    pace,
    maxSeconds,
    keepSound: has(text, KEEP_SOUND),
    unknown: !edit && subtitles === null,
  };
}
