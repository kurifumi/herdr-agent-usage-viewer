import { test } from "node:test";
import assert from "node:assert/strict";
import {
  severity,
  mergeOrder,
  setFooterField,
  parseFooterPrefs,
  normalizeUsage,
  parseAgyUsage,
  toPercent,
  formatClock,
  MOD_NAME,
} from "../mods/agent-usage-viewer/model.js";

test("severity: Used は 60/85% で warning/critical、Remaining は 40/15% で反転、null は null", () => {
  assert.equal(severity(59, "used"), "normal");
  assert.equal(severity(60, "used"), "warning");
  assert.equal(severity(85, "used"), "critical");
  assert.equal(severity(41, "remaining"), "normal");
  assert.equal(severity(40, "remaining"), "warning");
  assert.equal(severity(15, "remaining"), "critical");
  assert.equal(severity(null, "used"), null);
});

test("mergeOrder: 並べ替えた結果に、表示されていない提供元を元の位置で残す", () => {
  assert.deepEqual(mergeOrder(["antigravity", "claude"], ["claude"]), ["antigravity", "claude"]);
  assert.deepEqual(mergeOrder([], ["antigravity", "claude"]), ["antigravity", "claude"]);
  assert.deepEqual(mergeOrder(["claude", "antigravity"], ["antigravity", "claude"]), ["antigravity", "claude"]);
});

test("setFooterField: style / resetMode を 1 つの関数で変える", () => {
  const p = parseFooterPrefs(undefined);
  assert.equal(setFooterField(p, "style", "pie").style, "pie");
  assert.equal(setFooterField(p, "resetMode", "countdown").resetMode, "countdown");
  assert.equal(setFooterField(p, "style", "pie").weekly.show, true);
});

test("normalizeUsage: 文字列以外の名前は空文字、長い文字列は切り詰め、グループ・枠の数に上限", () => {
  const u = normalizeUsage({
    groups: [
      { name: { evil: 1 }, description: "x".repeat(1000), buckets: [{ id: 5, name: "ok", window: "5h", remaining: 0.5, resetTime: 7 }] },
      ...Array.from({ length: 50 }, (_, i) => ({ name: `g${i}`, buckets: [] })),
    ],
    fetchedAt: 123,
  });
  assert.equal(u.groups.length, 20);
  assert.equal(u.groups[0].name, "");
  assert.equal(u.groups[0].description.length, 200);
  assert.deepEqual(u.groups[0].buckets[0], { id: "", name: "ok", description: "", window: "5h", remaining: 0.5, resetTime: null });
  assert.equal(u.fetchedAt, 123);
});

test("normalizeUsage: 形が違えば null（壊れたキャッシュを復元しない）", () => {
  assert.equal(normalizeUsage(null), null);
  assert.equal(normalizeUsage({ groups: "x" }), null);
  assert.equal(normalizeUsage({ groups: [] }), null);
});

test("normalizeUsage: remaining は 0〜1 の数値だけ通す", () => {
  const u = normalizeUsage({ groups: [{ name: "g", buckets: [{ remaining: "0.5" }, { remaining: 2 }] }] });
  assert.equal(u.groups[0].buckets[0].remaining, null);
  assert.equal(u.groups[0].buckets[1].remaining, 1);
});

test("parseAgyUsage: 全体の説明文は返さない（表示しないため）", () => {
  const r = parseAgyUsage(JSON.stringify({ command: { data: { description: "x", groups: [{ name: "Gemini", buckets: [] }] } } }));
  assert.equal(r.description, undefined);
  assert.equal(r.groups[0].name, "Gemini");
});

test("toPercent: remaining モードは残量、formatClock は HH:MM:SS", () => {
  assert.equal(toPercent({ remaining: 0.4 }, "remaining"), 40);
  assert.equal(toPercent({ remaining: 0.4 }, "used"), 60);
  assert.equal(formatClock(new Date(2026, 11, 3, 9, 5, 7).getTime()), "09:05:07");
  assert.equal(formatClock(null), null);
});

test("MOD_NAME は model.js から 1 か所で", () => {
  assert.equal(MOD_NAME, "agent-usage-viewer");
});
