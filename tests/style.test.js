import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFooterPrefs, setFooterField, FOOTER_STYLES, pieStep, filledCells } from "../mods/agent-usage-viewer/model.js";

test("FOOTER_STYLES と既定値（bar）", () => {
  assert.deepEqual(FOOTER_STYLES, ["bar", "pie", "dot", "text", "none"]);
  assert.equal(parseFooterPrefs({ style: "none" }).style, "none");
  assert.equal(parseFooterPrefs({ style: "dot" }).style, "dot");
  assert.equal(parseFooterPrefs(undefined).style, "bar");
  assert.equal(parseFooterPrefs({ style: "pie" }).style, "pie");
  assert.equal(parseFooterPrefs({ style: "donut" }).style, "bar");
});

test("setFooterField: スタイルだけ変える", () => {
  const p = setFooterField(parseFooterPrefs(undefined), "style", "text");
  assert.equal(p.style, "text");
  assert.equal(p.weekly.show, true);
});

test("pieStep: 5% 刻みに丸める（0〜100、null は 0）", () => {
  assert.equal(pieStep(0), 0);
  assert.equal(pieStep(3), 5);
  assert.equal(pieStep(2), 5);
  assert.equal(pieStep(97), 95);
  assert.equal(pieStep(98), 100);
  assert.equal(pieStep(150), 100);
  assert.equal(pieStep(null), 0);
});

test("pieStep: 0% より大きければ最低 5%（使っているのに空に見えないように）", () => {
  assert.equal(pieStep(1), 5);
});

test("filledCells: 塗るマス数（dot / text 共通、0 より大きければ最低 1）", () => {
  assert.equal(filledCells(0), 0);
  assert.equal(filledCells(1), 1);
  assert.equal(filledCells(50), 3);
  assert.equal(filledCells(100), 5);
  assert.equal(filledCells(null), 0);
  assert.equal(filledCells(130), 5);
});
