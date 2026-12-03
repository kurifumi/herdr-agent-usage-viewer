import { test } from "node:test";
import assert from "node:assert/strict";
import { parseConfig, PROVIDERS, PROVIDER_ORDER } from "../mods/agent-usage-viewer/model.js";

test("parseConfig: 設定の順に提供元を返す", () => {
  assert.deepEqual(parseConfig('{"providers":["antigravity","claude"]}'), { providers: ["antigravity", "claude"] });
});

test("parseConfig: 重複と未知の ID は捨てる", () => {
  assert.deepEqual(parseConfig('{"providers":["claude","claude","codex"]}'), { providers: ["claude"] });
});

test("parseConfig: なし・壊れている・有効な ID がない場合は null（自動判定）", () => {
  assert.equal(parseConfig(null), null);
  assert.equal(parseConfig("{broken"), null);
  assert.equal(parseConfig('{"providers":["codex"]}'), null);
  assert.equal(parseConfig('{"providers":[]}'), null);
  assert.equal(parseConfig('{"providers":"claude"}'), null);
});

test("PROVIDERS: Claude のコマンド引数と表示情報", () => {
  assert.equal(PROVIDERS.claude.bin, "claude");
  assert.equal(PROVIDERS.claude.label, "Claude");
  assert.equal(PROVIDERS.claude.icon, "icons/claude.svg");
  assert.deepEqual(PROVIDERS.antigravity.args, ["-p", "/usage", "--output-format", "json"]);
  assert.equal(PROVIDERS.antigravity.bin, "agy");
  assert.equal(PROVIDERS.antigravity.label, "Antigravity");
  assert.equal(PROVIDERS.antigravity.icon, "icons/antigravity.svg");
  assert.deepEqual(PROVIDER_ORDER, ["claude", "antigravity", "copilot"]);
  assert.equal(typeof PROVIDERS.claude.parse, "function");
});
