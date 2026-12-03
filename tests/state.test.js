import { test } from "node:test";
import assert from "node:assert/strict";
import { applyResults, oldestFetchedAt } from "../mods/agent-usage-viewer/model.js";

const usage = { groups: [{ name: "Claude Code", description: "", buckets: [] }], description: "" };

test("applyResults: 自動判定では missing の提供元を表示しない", () => {
  const r = applyResults({
    configured: null,
    prev: {},
    results: { claude: { status: "ok", usage }, antigravity: { status: "missing" } },
    now: 1000,
  });
  assert.deepEqual(r.providers, ["claude"]);
  assert.deepEqual(r.byProvider.claude, { usage: { ...usage, fetchedAt: 1000 }, error: null });
  assert.equal(r.byProvider.antigravity, undefined);
});

test("applyResults: 自動判定で failed の提供元は表示してエラーにする", () => {
  const r = applyResults({ configured: null, prev: {}, results: { claude: { status: "failed" }, antigravity: { status: "missing" } }, now: 1 });
  assert.deepEqual(r.providers, ["claude"]);
  assert.deepEqual(r.byProvider.claude, { usage: null, error: "failed" });
});

test("applyResults: 設定で明示した提供元は missing でも表示してエラーにする", () => {
  const r = applyResults({
    configured: ["antigravity", "claude"],
    prev: {},
    results: { antigravity: { status: "missing" }, claude: { status: "ok", usage } },
    now: 5,
  });
  assert.deepEqual(r.providers, ["antigravity", "claude"]);
  assert.deepEqual(r.byProvider.antigravity, { usage: null, error: "missing" });
});

test("applyResults: 失敗しても前回の値は残す", () => {
  const prev = { claude: { usage: { ...usage, fetchedAt: 1 }, error: null } };
  const r = applyResults({ configured: ["claude"], prev, results: { claude: { status: "failed" } }, now: 9 });
  assert.deepEqual(r.byProvider.claude, { usage: { ...usage, fetchedAt: 1 }, error: "failed" });
});

test("applyResults: 何も見つからなければ providers は空", () => {
  const r = applyResults({ configured: null, prev: {}, results: { claude: { status: "missing" }, antigravity: { status: "missing" } }, now: 1 });
  assert.deepEqual(r.providers, []);
});

test("oldestFetchedAt: 一つでも未取得なら 0、そうでなければ最も古い時刻", () => {
  assert.equal(oldestFetchedAt({ claude: { usage: { fetchedAt: 5 } }, antigravity: { usage: { fetchedAt: 3 } } }, ["claude", "antigravity"]), 3);
  assert.equal(oldestFetchedAt({ claude: { usage: { fetchedAt: 5 } } }, ["claude", "antigravity"]), 0);
  assert.equal(oldestFetchedAt({}, []), 0);
});
