import { test } from "node:test";
import assert from "node:assert/strict";
import { orderProviders, moveProvider, parseOrder } from "../mods/agent-usage-viewer/model.js";

test("orderProviders: 保存した順に並べ、順番のないものは元の順で後ろに", () => {
  assert.deepEqual(orderProviders(["claude", "antigravity"], ["antigravity", "claude"]), ["antigravity", "claude"]);
  assert.deepEqual(orderProviders(["claude", "antigravity"], ["antigravity"]), ["antigravity", "claude"]);
  assert.deepEqual(orderProviders(["claude"], ["antigravity", "claude"]), ["claude"]);
  assert.deepEqual(orderProviders(["claude", "antigravity"], []), ["claude", "antigravity"]);
});

test("moveProvider: 表示中の並びで1つ上下に動かし、新しい順番を返す", () => {
  assert.deepEqual(moveProvider(["claude", "antigravity"], "antigravity", -1), ["antigravity", "claude"]);
  assert.deepEqual(moveProvider(["claude", "antigravity"], "claude", 1), ["antigravity", "claude"]);
  assert.deepEqual(moveProvider(["claude", "antigravity"], "claude", -1), ["claude", "antigravity"]);
  assert.deepEqual(moveProvider(["claude", "antigravity"], "antigravity", 1), ["claude", "antigravity"]);
});

test("parseOrder: 既知の ID だけを重複なしで読む", () => {
  assert.deepEqual(parseOrder(["antigravity", "codex", "antigravity", "claude"]), ["antigravity", "claude"]);
  assert.deepEqual(parseOrder(undefined), []);
  assert.deepEqual(parseOrder("claude"), []);
});
