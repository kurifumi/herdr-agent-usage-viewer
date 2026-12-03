import { test } from "node:test";
import assert from "node:assert/strict";
import { applyResults, providersToRun, parseWatch } from "../mods/agent-usage-viewer/model.js";

const usage = { groups: [], description: "" };

test("providersToRun: 止めた提供元は実行しない（自動判定でも）", () => {
  assert.deepEqual(providersToRun(null, { antigravity: false }), ["claude", "copilot"]);
  assert.deepEqual(providersToRun(["antigravity", "claude"], { antigravity: false }), ["claude"]);
  assert.deepEqual(providersToRun(null, {}), ["claude", "antigravity", "copilot"]);
  assert.deepEqual(providersToRun(["claude"], { claude: false }), []);
});

test("applyResults: 自動判定でも、止めた提供元は前回表示していれば残す", () => {
  const prev = { antigravity: { usage: { ...usage, fetchedAt: 1 }, error: null } };
  const r = applyResults({ configured: null, prev, results: { claude: { status: "ok", usage } }, now: 2 });
  assert.deepEqual(r.providers, ["claude", "antigravity"]);
  assert.deepEqual(r.byProvider.antigravity, prev.antigravity);
});

test("applyResults: 自動判定で一度も見つかっていない提供元は、実行しなければ出さない", () => {
  const r = applyResults({ configured: null, prev: {}, results: { claude: { status: "ok", usage } }, now: 2 });
  assert.deepEqual(r.providers, ["claude"]);
});

test("parseWatch: 保存値を読む。壊れていれば全部監視", () => {
  assert.deepEqual(parseWatch('{"antigravity":false}'), { antigravity: false });
  assert.deepEqual(parseWatch('{"antigravity":false,"codex":false,"claude":"x"}'), { antigravity: false });
  assert.deepEqual(parseWatch("{broken"), {});
  assert.deepEqual(parseWatch(null), {});
});

test("applyResults: 止めた提供元は自動判定でも常に表示する（再開できるように）", () => {
  const r = applyResults({ configured: null, prev: {}, results: { claude: { status: "ok", usage } }, now: 2, watch: { antigravity: false } });
  assert.deepEqual(r.providers, ["claude", "antigravity"]);
  assert.deepEqual(r.byProvider.antigravity, { usage: null, error: null });
});

test("parseWatch: shared() から来たオブジェクトもそのまま読む", () => {
  assert.deepEqual(parseWatch({ antigravity: false, claude: true }), { antigravity: false });
  assert.deepEqual(parseWatch(undefined), {});
});

test("footerProviders: 止めた提供元はフッターに出さない（順番は保つ）", async () => {
  const { footerProviders } = await import("../mods/agent-usage-viewer/model.js");
  assert.deepEqual(footerProviders(["antigravity", "claude"], { antigravity: false }), ["claude"]);
  assert.deepEqual(footerProviders(["antigravity", "claude"], {}), ["antigravity", "claude"]);
  assert.deepEqual(footerProviders(["claude"], { claude: false }), []);
});
