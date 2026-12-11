const cache = new Map<string, Intl.NumberFormat>();

function fmt(locale: string, decimals: number): Intl.NumberFormat {
  const key = `${locale}|${decimals}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    cache.set(key, f);
  }
  return f;
}

/** "6 420 ₪", "312,40 ₪" — symbol after the number in every UI language, as in the app. */
export function money(amount: number, locale: string, opts: { sign?: boolean; symbol?: boolean } = {}): string {
  const rounded = Math.round(amount * 100) / 100;
  const decimals = Number.isInteger(rounded) ? 0 : 2;
  const body = fmt(locale, decimals).format(Math.abs(rounded));
  const sign = rounded < 0 ? "−" : opts.sign && rounded > 0 ? "+" : "";
  // LTR isolate: keeps "−312,40 ₪" in that order inside Hebrew (RTL) text.
  return `\u2066${sign}${body}${opts.symbol === false ? "" : " ₪"}\u2069`;
}

/** Flutter stores colors as ARGB ints (0xFF81C784). */
export function argbToHex(v: number): string {
  return `#${(v & 0xffffff).toString(16).padStart(6, "0")}`;
}

/** Dark ink on light pastels, white on darker fills (design-system rule: luminance > 0.55). */
export function onColor(v: number): string {
  const r = ((v >> 16) & 255) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return lum > 0.55 ? "#1c2a24" : "#ffffff";
}

/** Agorot (v2 integer money) → display string. */
export const ils = (agorot: number, locale: string, opts: { sign?: boolean; symbol?: boolean } = {}) => money(agorot / 100, locale, opts);

/** "312,4" / "312.40" typed by a person → agorot, or null when not a positive amount. */
export function parseAmount(input: string): number | null {
  const v = Number(input.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null;
}
