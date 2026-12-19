import type { ChainItem } from "./catalog";

/** Qo'llangan effekt qayerga ta'sir qiladi: butun videoga yoki bitta klipga (sahnaga). */
export type EffectScope = { kind: "all" } | { kind: "clip"; clipId: string };

/** Loyihadagi bitta qo'llangan effekt. Tartib — ro'yxatdagi o'rni (birinchisi birinchi qo'llanadi). */
export type EffectInstance = {
  id: string;
  effectId: number;
  scope: EffectScope;
  params: Record<string, number>;
  enabled: boolean;
};

/** Berilgan klip uchun yoqilgan effektlar zanjiri (ro'yxat tartibida: foydalanuvchi tartibni o'zi boshqaradi). */
export function chainFor(effects: readonly EffectInstance[], clipId: string | null): ChainItem[] {
  return effects
    .filter((effect) => effect.enabled && (effect.scope.kind === "all" || (clipId !== null && effect.scope.clipId === clipId)))
    .map((effect) => ({ id: effect.effectId, params: effect.params }));
}
