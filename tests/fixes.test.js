import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyExecError, footerBuckets, footerView, PROVIDERS } from "../mods/agent-usage-viewer/model.js";

// Real messages captured from herdr.exec (Herdr app 0.1.18).
const TIMEOUT = "`herdr.exec`: sleep took longer than 0.1 s and was stopped";
const MISSING = "`herdr.exec`: cannot run definitely-not-a-cmd-xyz: No such file or directory (os error 2)";

test("classifyExecError: タイムアウトは failed、起動できないものだけ missing", () => {
  assert.equal(classifyExecError(new Error(TIMEOUT)), "failed");
  assert.equal(classifyExecError(new Error(MISSING)), "missing");
  assert.equal(classifyExecError(MISSING), "missing");
  assert.equal(classifyExecError(new Error("machine unreachable")), "failed");
});

test("footerBuckets: 週枠は id が claude-week のものを優先する", () => {
  const groups = [{ buckets: [
    { id: "claude-session", window: "5h" },
    { id: "claude-week-opus", window: "weekly" },
    { id: "claude-week", window: "weekly" },
  ] }];
  assert.equal(footerBuckets(groups).weekly.id, "claude-week");
});

test("footerView: 取得失敗中は stale", () => {
  const usage = { groups: [{ buckets: [{ id: "claude-session", window: "5h", remaining: 0.05, resetTime: "2026-12-03T14:00:00Z" }] }] };
  const now = new Date("2026-12-03T13:00:00Z");
  assert.equal(footerView({ usage, error: "failed" }, now).stale, true);
  assert.equal(footerView({ usage, error: null }, now).stale, false);
});

test("footerView: リセット時刻を過ぎた枠は値を出さない（null）", () => {
  const usage = { groups: [{ buckets: [
    { id: "claude-session", window: "5h", remaining: 0.05, resetTime: "2026-12-03T14:00:00Z" },
    { id: "claude-week", window: "weekly", remaining: 0.5, resetTime: "2026-12-08T14:00:00Z" },
  ] }] };
  const v = footerView({ usage, error: null }, new Date("2026-12-03T15:00:00Z"));
  assert.equal(v.fiveHour, null);
  assert.equal(v.weekly.id, "claude-week");
});

test("PROVIDERS.claude.args: フック・プラグイン・MCP を読み込まない", () => {
  assert.deepEqual(PROVIDERS.claude.args, [
    "-p", "/usage", "--output-format", "json", "--no-session-persistence",
    "--strict-mcp-config", "--setting-sources", "",
  ]);
});
