import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFooterPrefs, setFooterPref, FOOTER_DEFAULTS, formatFooterReset } from "../mods/agent-usage-viewer/model.js";

test("FOOTER_DEFAULTS: 今の見た目（7d はリセットなし、5h はリセットあり）", () => {
  assert.deepEqual(FOOTER_DEFAULTS, {
    weekly: { show: true, label: true, percent: true, reset: false },
    fiveHour: { show: true, label: true, percent: true, reset: true },
    monthly: { show: true, label: true, percent: true, reset: false },
  });
});

test("parseFooterPrefs: 保存値を既定値に重ね、真偽値以外は無視", () => {
  assert.deepEqual(parseFooterPrefs(undefined), { ...FOOTER_DEFAULTS, style: "bar", resetMode: "clock" });
  assert.deepEqual(parseFooterPrefs({ weekly: { reset: true }, fiveHour: { show: false, percent: "no" } }), {
    weekly: { show: true, label: true, percent: true, reset: true },
    fiveHour: { show: false, label: true, percent: true, reset: true },
    monthly: { show: true, label: true, percent: true, reset: false },
    style: "bar",
    resetMode: "clock",
  });
  assert.deepEqual(parseFooterPrefs("broken"), { ...FOOTER_DEFAULTS, style: "bar", resetMode: "clock" });
});

test("setFooterPref: 1項目だけ変えた新しい設定を返す（元は変えない）", () => {
  const before = parseFooterPrefs(undefined);
  const after = setFooterPref(before, "weekly", "reset", true);
  assert.equal(after.weekly.reset, true);
  assert.equal(before.weekly.reset, false);
  assert.deepEqual(after.fiveHour, before.fiveHour);
});

test("formatFooterReset: 7d は日付つき、5h は時刻のみ。不正値は null", () => {
  assert.equal(formatFooterReset("2026-12-08T14:00:00Z", true), "12/8 23:00");
  assert.equal(formatFooterReset("2026-12-03T15:20:00Z", false), "00:20");
  assert.equal(formatFooterReset(null, true), null);
  assert.equal(formatFooterReset("1970-01-01T00:00:00Z", false), null);
});

test("parseFooterPrefs: ラベル（7d: / 5h:）を個別に消せる", () => {
  const p = parseFooterPrefs({ weekly: { label: false } });
  assert.equal(p.weekly.label, false);
  assert.equal(p.fiveHour.label, true);
});
