/* Serverdan kelgan ma'lumotni tekshirish uchun kichik yordamchilar (ikkala loyiha turi uchun umumiy). */

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Son bo'lsa va oraliqda bo'lsa o'zini, aks holda `null` qaytaradi. */
export function number(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;
}

export const MIME = /^[a-z]+\/[a-z0-9.+-]{1,60}$/i;
export const MEDIA_ID = /^[A-Za-z0-9-]{1,64}$/;
