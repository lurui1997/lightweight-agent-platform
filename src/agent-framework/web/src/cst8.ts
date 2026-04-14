/** 与 server/cst8.ts 一致：展示与客户端写入均使用东八区（Asia/Shanghai）。 */

export const CST8_TIMEZONE = "Asia/Shanghai";

const cst8DateTimeFmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: CST8_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/** 将 API 返回的 ISO 字符串格式化为东八区本地可读时间（任意带时区或 Z 的合法 ISO）。 */
export function formatCst8DateTime(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  return cst8DateTimeFmt.format(t);
}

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

/** 与后端 `nowCst8Iso` 一致，供前端在保存前写入 `updatedAt` 等字段。 */
export function nowCst8Iso(d: Date = new Date()): string {
  const { y, M, D, h, m, s, f } = partsCst8(d, true);
  return `${y}-${M}-${D}T${h}:${m}:${s}.${f ?? "000"}${CST8_OFFSET}`;
}
