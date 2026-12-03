import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseCopilotUsage,
  normalizeUsage,
  footerBuckets,
  footerView,
  parseFooterPrefs,
  rowLabel,
  orderBuckets,
  paceFraction,
  formatResetLabel,
  PROVIDERS,
  PROVIDER_ORDER,
} from "../mods/agent-usage-viewer/model.js";

const fixture = readFileSync(new URL("./fixtures/copilot-usage.json", import.meta.url), "utf8");

test("parseCopilotUsage: premium_interactions を月間枠 1 本として読む（無制限の枠は出さない）", () => {
  const u = normalizeUsage(parseCopilotUsage(fixture));
  assert.equal(u.groups.length, 1);
  assert.equal(u.groups[0].name, "Copilot");
  const [b, ...rest] = u.groups[0].buckets;
  assert.equal(rest.length, 0);
  assert.equal(b.id, "copilot-monthly");
  assert.equal(b.name, "Monthly");
  assert.equal(b.window, "monthly");
  assert.ok(Math.abs(b.remaining - 0.939) < 1e-9, String(b.remaining));
  assert.equal(b.resetTime, "2027-01-01T00:00:00.000Z");
});

test("parseCopilotUsage: percent_remaining がなければ remaining / entitlement から計算する", () => {
  const u = parseCopilotUsage(
    JSON.stringify({
      quota_reset_date_utc: "2027-01-01T00:00:00.000Z",
      quota_snapshots: { premium_interactions: { unlimited: false, remaining: 250, entitlement: 1000 } },
    }),
  );
  assert.equal(u.groups[0].buckets[0].remaining, 0.25);
});

test("parseCopilotUsage: プレミアムリクエストが無制限なら枠なし、形が違えば null", () => {
  const unlimited = parseCopilotUsage(
    JSON.stringify({ quota_snapshots: { premium_interactions: { unlimited: true, percent_remaining: 100 } } }),
  );
  assert.deepEqual(unlimited.groups[0].buckets, []);
  assert.equal(parseCopilotUsage("Not Found"), null);
  assert.equal(parseCopilotUsage(JSON.stringify({ message: "Not Found" })), null);
});

test("footerBuckets / footerView: 月間枠を monthly として返す", () => {
  const u = parseCopilotUsage(fixture);
  assert.equal(footerBuckets(u.groups).monthly.id, "copilot-monthly");
  const now = new Date("2026-12-04T00:00:00Z");
  const v = footerView({ usage: u, error: null }, now);
  assert.equal(v.monthly.id, "copilot-monthly");
  assert.equal(v.weekly, null);
  assert.equal(v.fiveHour, null);
});

test("parseFooterPrefs: Mo（月間枠）の既定は 表示・ラベル・割合が ON、リセットは OFF", () => {
  assert.deepEqual(parseFooterPrefs(null).monthly, { show: true, label: true, percent: true, reset: false });
  assert.equal(parseFooterPrefs({ monthly: { show: false } }).monthly.show, false);
});

test("rowLabel / orderBuckets: Monthly は Weekly・5-hour の後、モデル別の枠より前", () => {
  assert.equal(rowLabel({ window: "monthly", name: "Monthly" }), "Monthly");
  const ids = orderBuckets([
    { id: "f", window: "weekly", name: "Current week (Fable)" },
    { id: "m", window: "monthly", name: "Monthly" },
    { id: "s", window: "5h", name: "Current session" },
    { id: "w", window: "weekly", name: "Current week (all models)" },
  ]).map((b) => b.id);
  assert.deepEqual(ids, ["w", "s", "m", "f"]);
});

test("paceFraction: 月間枠はリセットの 1 か月前からの経過割合", () => {
  const b = { window: "monthly", resetTime: "2027-01-01T00:00:00.000Z" };
  const p = paceFraction(b, new Date("2026-12-17T00:00:00.000Z"));
  assert.ok(Math.abs(p - 16 / 31) < 1e-9, String(p));
});

test("formatResetLabel: 月間枠の Clock は日付付き", () => {
  const b = { window: "monthly", resetTime: "2027-01-01T00:00:00.000Z" };
  assert.equal(formatResetLabel(b, "clock", new Date("2026-12-04T00:00:00Z")), "1/1 09:00");
});

test("PROVIDERS.copilot: gh で取得し、copilot CLI があるときだけ表示する", () => {
  const p = PROVIDERS.copilot;
  assert.equal(p.label, "Copilot");
  assert.equal(p.bin, "gh");
  assert.deepEqual(p.args, ["api", "/copilot_internal/user"]);
  assert.equal(p.detect, "copilot");
  assert.equal(p.icon, "icons/copilot.svg");
  assert.deepEqual(p.windows, ["monthly"]);
  assert.deepEqual(PROVIDERS.claude.windows, ["weekly", "fiveHour"]);
  assert.deepEqual(PROVIDERS.antigravity.windows, ["weekly", "fiveHour"]);
  assert.deepEqual(PROVIDER_ORDER, ["claude", "antigravity", "copilot"]);
});

test("parseCopilotUsage: プレミアム枠が欠けている・形が違う・残量を出せない応答は null（失敗扱いでキャッシュを残す）", () => {
  const parse = (o) => parseCopilotUsage(JSON.stringify(o));
  assert.equal(parse({ quota_snapshots: {} }), null);
  assert.equal(parse({ quota_snapshots: { premium_interactions: null } }), null);
  assert.equal(parse({ quota_snapshots: { premium_interactions: "x" } }), null);
  assert.equal(parse({ quota_snapshots: { premium_interactions: { unlimited: false } } }), null);
  assert.equal(parse({ quota_snapshots: { premium_interactions: { unlimited: false, remaining: 5, entitlement: 0 } } }), null);
});
