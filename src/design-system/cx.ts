/** CSS klass nomlarini birlashtiradi, bo'sh qiymatlarni tashlab yuboradi. */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
