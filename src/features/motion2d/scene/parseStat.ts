/** "120+ Mijozlar" → { value: 120, prefix: "", suffix: "+", label: "Mijozlar" } */
export function parseStat(item: string) {
  const match = /^\s*([^\d\s]*)([\d.,]+)(\S*)\s*(.*)$/.exec(item);
  if (!match) return { value: 0, prefix: "", suffix: "", label: item.trim(), decimals: 0 };
  const raw = match[2].replace(/,/g, ".");
  const value = Number.parseFloat(raw) || 0;
  const decimals = raw.includes(".") ? Math.min(2, raw.split(".")[1].length) : 0;
  return { value, prefix: match[1], suffix: match[3], label: match[4], decimals };
}
