import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseClaudeUsage,
  parseClaudeReset,
  parseAgyUsage,
  footerBuckets,
  toPercent,
} from "../mods/agent-usage-viewer/model.js";

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const at = (iso) => new Date(iso).getTime();
const usedPct = (b) => Math.round((1 - b.remaining) * 100);

test("parseClaudeUsage: 実出力から session / week / モデル別 week を読む", () => {
  const r = parseClaudeUsage(fixture("claude-usage.json"), new Date("2026-12-03T19:00:00+09:00"));
  assert.equal(r.groups.length, 1);
  assert.equal(r.groups[0].name, "Claude Code");
  const [s, w, f] = r.groups[0].buckets;
  assert.deepEqual([s.id, s.window, s.name], ["claude-session", "5h", "Current session"]);
  assert.equal(usedPct(s), 1);
  assert.equal(at(s.resetTime), at("2026-12-04T00:19:00+09:00"));
  assert.deepEqual([w.id, w.window, w.name], ["claude-week", "weekly", "Current week (all models)"]);
  assert.equal(usedPct(w), 3);
  assert.equal(at(w.resetTime), at("2026-12-08T22:59:00+09:00"));
  assert.deepEqual([f.id, f.window, f.name], ["claude-week-fable", "weekly", "Current week (Fable)"]);
  assert.equal(usedPct(f), 0);
  assert.equal(at(f.resetTime), at("2026-12-08T23:00:00+09:00"));
  assert.equal(r.groups[0].buckets.length, 3);
});

test("parseClaudeReset: 時刻のみは今日、過ぎていれば翌日", () => {
  const now = new Date("2026-12-03T15:30:00+09:00");
  assert.equal(at(parseClaudeReset("3pm", now)), at("2026-12-04T15:00:00+09:00"));
  assert.equal(at(parseClaudeReset("4pm", now)), at("2026-12-03T16:00:00+09:00"));
  assert.equal(at(parseClaudeReset("12am", now)), at("2026-12-04T00:00:00+09:00"));
  assert.equal(at(parseClaudeReset("12:05pm", now)), at("2026-12-04T12:05:00+09:00"));
});

test("parseClaudeReset: 年またぎは翌年", () => {
  const now = new Date("2026-12-31T10:00:00+09:00");
  assert.equal(at(parseClaudeReset("Jan 2 at 1am", now)), at("2027-01-02T01:00:00+09:00"));
});

test("parseClaudeReset: 読めない表記は null", () => {
  assert.equal(parseClaudeReset("sometime soon", new Date()), null);
});

test("parseClaudeUsage: 使用率の行がなければ null", () => {
  assert.equal(parseClaudeUsage(JSON.stringify({ result: "Invalid API key · Please run /login" })), null);
  assert.equal(parseClaudeUsage(JSON.stringify({ result: "" })), null);
  assert.equal(parseClaudeUsage(""), null);
  assert.equal(parseClaudeUsage("not json"), null);
});

test("parseClaudeUsage: JSON の前に余計な出力があっても読める", () => {
  const r = parseClaudeUsage("warning: something\n" + fixture("claude-usage.json"));
  assert.equal(r.groups[0].buckets.length, 3);
});

test("parseAgyUsage: gemini グループを先頭にし、footerBuckets が weekly と 5h を返す", () => {
  const r = parseAgyUsage(fixture("agy-usage.json"));
  assert.equal(r.groups[0].name, "Gemini Models");
  assert.equal(r.groups.length, 2);
  const { weekly, fiveHour } = footerBuckets(r.groups);
  assert.equal(weekly.id, "gemini-weekly");
  assert.equal(fiveHour.id, "gemini-5h");
  assert.equal(toPercent(fiveHour, "used"), 60);
  assert.equal(toPercent(fiveHour, "remaining"), 40);
});

test("footerBuckets: Claude では session と week (all models)", () => {
  const r = parseClaudeUsage(fixture("claude-usage.json"), new Date("2026-12-03T19:00:00+09:00"));
  const { weekly, fiveHour } = footerBuckets(r.groups);
  assert.equal(weekly.id, "claude-week");
  assert.equal(fiveHour.id, "claude-session");
});

test("parseAgyUsage: groups がなければ null", () => {
  assert.equal(parseAgyUsage('{"command":{"data":{}}}'), null);
  assert.equal(parseAgyUsage(""), null);
});
