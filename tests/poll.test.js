import { test } from "node:test";
import assert from "node:assert/strict";
import { POLL_OPTIONS, DEFAULT_POLL_MS, parsePollMs, pollLabel, isDue } from "../mods/agent-usage-viewer/model.js";

test("POLL_OPTIONS と既定値（1 分）", () => {
  assert.deepEqual(POLL_OPTIONS, [30_000, 60_000, 120_000, 300_000, 600_000, 1_800_000]);
  assert.equal(DEFAULT_POLL_MS, 60_000);
});

test("parsePollMs: 選択肢にない値は既定値", () => {
  assert.equal(parsePollMs(300_000), 300_000);
  assert.equal(parsePollMs(undefined), 60_000);
  assert.equal(parsePollMs(1000), 60_000);
  assert.equal(parsePollMs("300000"), 60_000);
});

test("pollLabel: 表示名", () => {
  assert.equal(pollLabel(30_000), "30 sec");
  assert.equal(pollLabel(60_000), "1 min");
  assert.equal(pollLabel(1_800_000), "30 min");
});

test("isDue: 最後の取得から間隔が経ったら true、未取得（0）も true", () => {
  assert.equal(isDue(0, 60_000, 1_000_000), true);
  assert.equal(isDue(1_000_000, 60_000, 1_059_999), false);
  assert.equal(isDue(1_000_000, 60_000, 1_060_000), true);
});
