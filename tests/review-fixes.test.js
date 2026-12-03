import { test } from "node:test";
import assert from "node:assert/strict";
import { pollDue, isBucketLive, footerView } from "../mods/agent-usage-viewer/model.js";

const now = Date.parse("2026-12-03T22:00:00+09:00");

test("pollDue: 一度も成功していなくても、前回試した時刻から間隔が過ぎるまでは実行しない", () => {
  // Failing provider: oldest success is 0, but a round ran 20 s ago.
  assert.equal(pollDue({ lastRoundAt: now - 20_000, oldestFetchedAt: 0, intervalMs: 60_000, now }), false);
  assert.equal(pollDue({ lastRoundAt: now - 60_000, oldestFetchedAt: 0, intervalMs: 60_000, now }), true);
});

test("pollDue: 起動直後（未実行）はキャッシュの取得時刻で判断する", () => {
  assert.equal(pollDue({ lastRoundAt: 0, oldestFetchedAt: now - 10_000, intervalMs: 60_000, now }), false);
  assert.equal(pollDue({ lastRoundAt: 0, oldestFetchedAt: now - 70_000, intervalMs: 60_000, now }), true);
  assert.equal(pollDue({ lastRoundAt: 0, oldestFetchedAt: 0, intervalMs: 60_000, now }), true);
});

test("pollDue: 失敗が続いて成功時刻が古くても、前回の実行が新しければ待つ", () => {
  assert.equal(pollDue({ lastRoundAt: now - 5_000, oldestFetchedAt: now - 3_600_000, intervalMs: 300_000, now }), false);
});

test("isBucketLive: リセット時刻を過ぎた枠は無効、未来・時刻不明は有効", () => {
  assert.equal(isBucketLive({ resetTime: "2026-12-03T21:59:00+09:00" }, new Date(now)), false);
  assert.equal(isBucketLive({ resetTime: "2026-12-03T22:01:00+09:00" }, new Date(now)), true);
  assert.equal(isBucketLive({ resetTime: null }, new Date(now)), true);
  assert.equal(isBucketLive(null, new Date(now)), false);
});

test("footerView: isBucketLive と同じ判定で、過ぎた枠を null にする", () => {
  const usage = {
    groups: [
      {
        name: "Claude Code",
        buckets: [
          { id: "claude-session", window: "5h", remaining: 0.1, resetTime: "2026-12-03T21:00:00+09:00" },
          { id: "claude-week", window: "weekly", remaining: 0.9, resetTime: "2026-12-08T23:00:00+09:00" },
        ],
      },
    ],
  };
  const v = footerView({ usage, error: null }, new Date(now));
  assert.equal(v.fiveHour, null);
  assert.equal(v.weekly.id, "claude-week");
});
