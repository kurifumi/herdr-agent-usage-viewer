import { test } from "node:test";
import assert from "node:assert/strict";
import { rowLabel, paceFraction } from "../mods/agent-usage-viewer/model.js";

const g = (name) => ({ name, buckets: [] });

test("rowLabel: Claude は 5-hour / Weekly / Weekly · <モデル>", () => {
  const cc = g("Claude Code");
  assert.equal(rowLabel({ window: "5h", name: "Current session" }, cc, 0), "5-hour");
  assert.equal(rowLabel({ window: "weekly", name: "Current week (all models)" }, cc, 0), "Weekly");
  assert.equal(rowLabel({ window: "weekly", name: "Current week (Fable)" }, cc, 0), "Weekly · Fable");
});

test("rowLabel: グループ名は付けない（グループは小見出しで表す）", () => {
  assert.equal(rowLabel({ window: "weekly", name: "Weekly Limit" }, g("Gemini Models"), 0), "Weekly");
  assert.equal(rowLabel({ window: "5h", name: "Five Hour Limit" }, g("Gemini Models"), 0), "5-hour");
  assert.equal(rowLabel({ window: "weekly", name: "Weekly Limit" }, g("Claude and GPT models"), 1), "Weekly");
});

test("orderBuckets: Weekly を先、5-hour を後に（同じ枠どうしは元の順）", async () => {
  const { orderBuckets } = await import("../mods/agent-usage-viewer/model.js");
  const ids = (bs) => orderBuckets(bs).map((b) => b.id);
  assert.deepEqual(
    ids([{ id: "s", window: "5h" }, { id: "w", window: "weekly" }, { id: "f", window: "weekly" }]),
    ["w", "f", "s"],
  );
  assert.deepEqual(ids([{ id: "m", window: "monthly" }, { id: "s", window: "5h" }, { id: "w", window: "weekly" }]), ["w", "s", "m"]);
});

test("orderBuckets: モデル別の枠（Current week (Fable)）は一番下に", async () => {
  const { orderBuckets } = await import("../mods/agent-usage-viewer/model.js");
  const ids = (bs) => orderBuckets(bs).map((b) => b.id);
  assert.deepEqual(
    ids([
      { id: "s", window: "5h", name: "Current session" },
      { id: "w", window: "weekly", name: "Current week (all models)" },
      { id: "f", window: "weekly", name: "Current week (Fable)" },
    ]),
    ["w", "s", "f"],
  );
});

test("rowLabel: 知らない枠は名前、名前もなければ枠の文字", () => {
  assert.equal(rowLabel({ window: "monthly", name: "Monthly Limit" }, g("X"), 0), "Monthly Limit");
  assert.equal(rowLabel({ window: "monthly", name: "" }, g("X"), 0), "monthly");
});

test("paceFraction: 枠の期間のうち経過した割合（0〜1）", () => {
  const now = new Date("2026-12-03T22:00:00+09:00");
  // 5h window resetting in 2.5h: half elapsed.
  assert.equal(paceFraction({ window: "5h", resetTime: "2026-12-04T00:30:00+09:00" }, now), 0.5);
  // 7d window resetting in 7d: nothing elapsed.
  assert.equal(paceFraction({ window: "weekly", resetTime: "2026-12-10T22:00:00+09:00" }, now), 0);
  // Past the reset: clamped to 1; further than the window: clamped to 0.
  assert.equal(paceFraction({ window: "5h", resetTime: "2026-12-03T21:00:00+09:00" }, now), 1);
  assert.equal(paceFraction({ window: "5h", resetTime: "2026-12-05T00:00:00+09:00" }, now), 0);
});

test("paceFraction: 枠の長さかリセット時刻が不明なら null", () => {
  const now = new Date("2026-12-03T22:00:00+09:00");
  assert.equal(paceFraction({ window: "monthly", resetTime: "2026-12-04T00:00:00+09:00" }, now), null);
  assert.equal(paceFraction({ window: "5h", resetTime: null }, now), null);
});

test("formatResetLabel: Clock は 5h が時刻だけ、それ以外は日付付き。Countdown は残り時間", async () => {
  const { formatResetLabel } = await import("../mods/agent-usage-viewer/model.js");
  const now = new Date("2026-12-03T22:00:00+09:00");
  const five = { window: "5h", resetTime: "2026-12-04T00:20:00+09:00" };
  const week = { window: "weekly", resetTime: "2026-12-08T23:00:00+09:00" };
  assert.equal(formatResetLabel(five, "clock", now), "00:20");
  assert.equal(formatResetLabel(week, "clock", now), "12/8 23:00");
  assert.equal(formatResetLabel(five, "countdown", now), "2h 20m");
  assert.equal(formatResetLabel(week, "countdown", now), "5d 1h");
  assert.equal(formatResetLabel({ window: "5h", resetTime: null }, "clock", now), null);
});
