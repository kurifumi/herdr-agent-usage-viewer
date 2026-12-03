import { test } from "node:test";
import assert from "node:assert/strict";
import { panelToggle } from "../mods/agent-usage-viewer/model.js";

const layout = (panelHidden, active, withUsage = true) => ({
  id: "root", type: "row", children: [
    { id: "work", type: "column", children: [
      { id: "panel", type: "column", hidden: panelHidden, children: [
        { id: "panel-body", type: "stack", active, children: [
          { id: "files", type: "block", content: { mod: "files" } },
          ...(withUsage ? [{ id: "usage", type: "block", content: { mod: "agent-usage-viewer", props: { panel: true } } }] : []),
        ] },
      ] },
    ] },
  ],
});

test("panelToggle: 閉じていれば usage を選んで開く", () => {
  assert.deepEqual(panelToggle(layout(true, "files")), { action: "show", on: false, stack: "panel-body", child: "usage", panel: "panel" });
});

test("panelToggle: 別のパネル（Files）が開いていれば usage に切り替える", () => {
  assert.deepEqual(panelToggle(layout(false, "files")), { action: "show", on: false, stack: "panel-body", child: "usage", panel: "panel" });
});

test("panelToggle: usage が開いていれば閉じる", () => {
  assert.deepEqual(panelToggle(layout(false, "usage")), { action: "hide", on: true, stack: "panel-body", child: "usage", panel: "panel" });
});

test("panelToggle: レイアウトに usage がなければポップアップ", () => {
  assert.deepEqual(panelToggle(layout(true, "files", false)), { action: "popup", on: false });
  assert.deepEqual(panelToggle(null), { action: "popup", on: false });
});

test("panelToggle: このmodのブロックなら id が usage でなくても見つける", () => {
  const l = layout(false, "my-usage");
  l.children[0].children[0].children[0].children[1].id = "my-usage";
  assert.equal(panelToggle(l).child, "my-usage");
  assert.equal(panelToggle(l).action, "hide");
});
