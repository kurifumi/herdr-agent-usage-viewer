import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PERCENT_MODES,
  parsePercentMode,
  RESET_MODES,
  parseFooterPrefs,
  setFooterField,
  formatCountdown,
  formatDetailReset,
} from "../mods/agent-usage-viewer/model.js";

const now = new Date("2026-12-03T22:00:00+09:00");

test("parsePercentMode: used / remaining、それ以外は used", () => {
  assert.deepEqual(PERCENT_MODES, ["used", "remaining"]);
  assert.equal(parsePercentMode("remaining"), "remaining");
  assert.equal(parsePercentMode("used"), "used");
  assert.equal(parsePercentMode(undefined), "used");
  assert.equal(parsePercentMode("left"), "used");
});

test("parseFooterPrefs: resetMode は clock / countdown、既定は clock", () => {
  assert.deepEqual(RESET_MODES, ["clock", "countdown"]);
  assert.equal(parseFooterPrefs(undefined).resetMode, "clock");
  assert.equal(parseFooterPrefs({ resetMode: "countdown" }).resetMode, "countdown");
  assert.equal(parseFooterPrefs({ resetMode: "remaining" }).resetMode, "clock");
});

test("setFooterField (resetMode): resetMode だけ変える", () => {
  const p = setFooterField(parseFooterPrefs({ style: "pie" }), "resetMode", "countdown");
  assert.equal(p.resetMode, "countdown");
  assert.equal(p.style, "pie");
  assert.equal(p.weekly.show, true);
});

test("formatCountdown: 1 日以上は Nd Nh、1 時間以上は Nh Nm、未満は Nm", () => {
  assert.equal(formatCountdown("2026-12-08T22:59:00+09:00", now), "5d 0h");
  assert.equal(formatCountdown("2026-12-03T23:52:00+09:00", now), "1h 52m");
  assert.equal(formatCountdown("2026-12-03T22:12:00+09:00", now), "12m");
  assert.equal(formatCountdown("2026-12-03T21:00:00+09:00", now), "0m");
  assert.equal(formatCountdown(null, now), null);
});

test("formatDetailReset: 括弧内は formatCountdown と同じ", () => {
  assert.equal(formatDetailReset("2026-12-08T22:59:00+09:00", now), "12/8 22:59 (5d 0h)");
  assert.equal(formatDetailReset("2026-12-03T23:52:00+09:00", now), "23:52 (1h 52m)");
});
