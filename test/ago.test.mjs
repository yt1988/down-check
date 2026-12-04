// Old engines must still get a page. Safari 12–13 and Chrome 70 have no Intl.RelativeTimeFormat, and the page built one
// at the top of its script, so the constructor threw and nothing was drawn (7 of them in a week on the page's own
// error report). These tests run the real code with Intl deliberately missing those pieces, and finally boot the built
// bundle in a context that has no Intl.RelativeTimeFormat at all.
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import vm from "node:vm";
import { agoFormatter, unitFormatter } from "../src/ago.mjs";

const en = (await import("../src/i18n/en.mjs")).default;
const zh = (await import("../src/i18n/zh-CN.mjs")).default;
const real = globalThis.Intl;

// Run fn with globalThis.Intl replaced (an old engine's Intl); always put the real one back.
function withIntl(replacement, fn) {
  try {
    globalThis.Intl = replacement;
    return fn();
  } finally {
    globalThis.Intl = real;
  }
}

test("with a modern Intl, the text is Intl's own", () => {
  assert.equal(agoFormatter("en", en).format(-5, "minute"), "5 minutes ago");
  assert.equal(agoFormatter("en", en).format(-1, "day"), "yesterday");
  assert.equal(unitFormatter("en", en)(5, "minute"), "5 minutes");
});

test("without Intl.RelativeTimeFormat, the page still gets readable time", () => {
  withIntl({ NumberFormat: real.NumberFormat, DateTimeFormat: real.DateTimeFormat }, () => {
    assert.equal(agoFormatter("en", en).format(-5, "minute"), "5 min ago");
    assert.equal(agoFormatter("en", en).format(-7, "hour"), "7 h ago");
    assert.equal(agoFormatter("zh-CN", zh).format(-3, "day"), "3 天前");
  });
});

test("an engine that ignores style:unit reports a number instead of \"5 minutes\"", () => {
  class IgnoresUnit { format(n) { return String(n); } }
  withIntl({ RelativeTimeFormat: real.RelativeTimeFormat, NumberFormat: IgnoresUnit, DateTimeFormat: real.DateTimeFormat }, () => {
    assert.equal(unitFormatter("en", en)(5, "minute"), "5 min");
    assert.equal(unitFormatter("zh-CN", zh)(2, "hour"), "2 小时");
  });
});

test("without Intl at all, neither formatter throws", () => {
  withIntl(undefined, () => {
    assert.equal(agoFormatter("en", en).format(-2, "minute"), "2 min ago");
    assert.equal(unitFormatter("en", en)(2, "day"), "2 d");
  });
});

/* ---------- the built bundle, booted in an engine without Intl.RelativeTimeFormat ---------- */

const pub = new URL("../public/assets/", import.meta.url);
const bundle = (await readdir(pub)).find(f => /^app\.[a-z0-9]+\.js$/.test(f));
const pageData = { lang: "en", type: "svc", paths: { en: "/" }, service: "chatgpt", cat: "ai" };

function element() {
  const el = {
    textContent: "", innerHTML: "", hidden: false, title: "", value: "", scrollTop: 0, offsetWidth: 0,
    dataset: {}, style: { setProperty() {}, removeProperty() {} },
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {},
    getAttribute: () => null, appendChild() {}, insertBefore() {}, remove() {},
    querySelector: () => element(), querySelectorAll: () => [], closest: () => null,
    focus() {}, blur() {}, click() {}, select() {},
  };
  return el;
}

test("the page boots on an engine without Intl.RelativeTimeFormat", async () => {
  assert.ok(bundle, "the built app bundle is there (npm test builds first)");
  const shared = element();                       // every querySelector answers the same node, so we can look at it after
  const ctx = vm.createContext({
    Intl: { NumberFormat: real.NumberFormat, DateTimeFormat: real.DateTimeFormat },   // no RelativeTimeFormat
    document: {
      getElementById: id => (id === "data" ? { textContent: JSON.stringify(pageData) } : element()),
      querySelector: () => shared, querySelectorAll: () => [], addEventListener() {},
      documentElement: element(), body: element(), hidden: false, activeElement: null,
    },
    window: { L: en, LANG: "en" },
    location: { href: "", origin: "https://down.1ms.dog", pathname: "/", search: "", hash: "" },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: { languages: ["en"], language: "en" },
    fetch: () => new Promise(() => {}),          // the data request stays pending; the boot itself is what is on trial
    AbortSignal: globalThis.AbortSignal,
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener() {}, setTimeout, clearTimeout, console,
  });
  const code = await readFile(new URL(bundle, pub), "utf8");
  assert.doesNotThrow(() => vm.runInContext(code, ctx));
  // The script reached its header wiring with real strings: the theme button got its label and its handler.
  assert.equal(shared.title, "System theme");
  assert.equal(typeof shared.onclick, "function");
});
