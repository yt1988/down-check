// Time text for engines that predate Intl's relative and unit styles. Safari 12–13 and Chrome 70 have no
// Intl.RelativeTimeFormat at all, and the page used to build one at the top of its script: the constructor threw before
// anything was drawn, so the whole page was dead (7 of them in a week on the page's own error report). Older engines
// also accept `style: "unit"` without doing anything, answering "2" for two minutes.
//
// Both formatters are built on first use, guarded, and fall back to the page's own strings (ago_minute…, unit_minute…),
// so such an engine gets "5 min ago" instead of nothing. The strings are {n} templates, which keeps plurals out of it.

const isFn = x => typeof x === "function";
const fill = (s, n) => String(s).replace("{n}", n);

// (n, unit) → "-5, minute" → "5 minutes ago", or "5 min ago" without the constructor.
export function agoFormatter(lang, L = {}) {
  let fmt = null;
  try {
    if (typeof Intl !== "undefined" && isFn(Intl.RelativeTimeFormat))
      fmt = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  } catch { fmt = null; }
  // Same shape as Intl.RelativeTimeFormat: the caller only ever uses .format(n, unit).
  return {
    format(n, unit) {
      if (fmt) { try { return fmt.format(n, unit); } catch {} }
      return fill(L["ago_" + unit] || "{n} " + unit, Math.abs(n));
    },
  };
}

// (n, unit) → 5, "minute" → "5 minutes", or "5 min" without unit support.
export function unitFormatter(lang, L = {}) {
  const cache = new Map();
  let usable = null;                       // decided once, on the first call
  return (n, unit) => {
    if (usable === null) {
      usable = false;
      try {
        if (typeof Intl !== "undefined" && isFn(Intl.NumberFormat)) {
          // An engine that ignores the option answers "2"; a working one answers "2 minutes" (or 「2 分钟」).
          usable = new Intl.NumberFormat(lang, { style: "unit", unit: "minute", unitDisplay: "long" }).format(2) !== "2";
        }
      } catch { usable = false; }
    }
    if (usable) {
      try {
        if (!cache.has(unit)) cache.set(unit, new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: "long" }));
        return cache.get(unit).format(n);
      } catch {}
    }
    return fill(L["unit_" + unit] || "{n} " + unit, n);
  };
}
