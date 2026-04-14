/** 项目统一：时间戳以东八区（中国标准时间）写入 ISO 8601（+08:00，无夏令时切换）。 */

export const CST8_TIMEZONE = "Asia/Shanghai";
const CST8_OFFSET = "+08:00";

function partsCst8(d: Date, withMs: boolean): { y: string; M: string; D: string; h: string; m: string; s: string; f?: string } {
  const opts: Intl.DateTimeFormatOptions = {
    timeZone: CST8_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    ...(withMs ? { fractionalSecondDigits: 3 as const } : {}),
  };
  const parts = new Intl.DateTimeFormat("en-CA", opts).formatToParts(d);
  const g = (t: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === t)?.value ?? "00";
  const f = withMs ? g("fractionalSecond") : undefined;
  return {
    y: g("year"),
    M: g("month"),
    D: g("day"),
    h: g("hour"),
    m: g("minute"),
    s: g("second"),
    ...(f ? { f: f.padEnd(3, "0").slice(0, 3) } : {}),
  };
}

/** 当前时刻，东八区 civil + 毫秒，带 +08:00（用于事件时间等）。 */
export function nowCst8Iso(d: Date = new Date()): string {
  const { y, M, D, h, m, s, f } = partsCst8(d, true);
  return `${y}-${M}-${D}T${h}:${m}:${s}.${f ?? "000"}${CST8_OFFSET}`;
}

/** 当前时刻，东八区，秒精度（用于 run / 实体 updatedAt 等）。 */
export function nowCst8IsoSeconds(d: Date = new Date()): string {
  const { y, M, D, h, m, s } = partsCst8(d, false);
  return `${y}-${M}-${D}T${h}:${m}:${s}${CST8_OFFSET}`;
}
