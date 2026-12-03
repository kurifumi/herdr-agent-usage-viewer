// Pure logic for agent-usage-viewer. No herdr / gpui imports: tests run it under Node.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 24 * 60 * 60 * 1000;

function parseJsonAfterNoise(stdout) {
  const raw = (stdout ?? "").trim();
  const start = raw.indexOf("{");
  if (start < 0) return null;
  try {
    return JSON.parse(raw.slice(start));
  } catch {
    return null;
  }
}

const MAX_GROUPS = 20;
const MAX_BUCKETS = 20;
const MAX_TEXT = 200;

const text = (v) => (typeof v === "string" ? v.slice(0, MAX_TEXT) : "");

/**
 * Checks and trims a usage object ({ groups: [{ name, description, buckets: [...] }], fetchedAt? })
 * coming from CLI output or the cache: strings only, at most 20 groups / 20 buckets, remaining in 0..1.
 * null when it has no groups.
 */
export function normalizeUsage(usage) {
  if (!Array.isArray(usage?.groups) || usage.groups.length === 0) return null;
  const groups = usage.groups.slice(0, MAX_GROUPS).map((g) => ({
    name: text(g?.name),
    description: text(g?.description),
    buckets: (Array.isArray(g?.buckets) ? g.buckets : []).slice(0, MAX_BUCKETS).map((b) => ({
      id: text(b?.id),
      name: text(b?.name),
      description: text(b?.description),
      window: text(b?.window),
      remaining: typeof b?.remaining === "number" && Number.isFinite(b.remaining) ? Math.max(0, Math.min(1, b.remaining)) : null,
      resetTime: typeof b?.resetTime === "string" ? b.resetTime : null,
    })),
  }));
  const out = { groups };
  if (typeof usage.fetchedAt === "number") out.fetchedAt = usage.fetchedAt;
  return out;
}

/** Parses `agy -p /usage --output-format json`. The Gemini group is moved first (footer source). */
export function parseAgyUsage(stdout) {
  const groups = parseJsonAfterNoise(stdout)?.command?.data?.groups;
  if (!Array.isArray(groups)) return null;
  const usage = normalizeUsage({
    groups: groups.map((g) => ({
      ...g,
      buckets: Array.isArray(g?.buckets)
        ? g.buckets.map((b) => ({ ...b, remaining: b?.remaining_fraction, resetTime: b?.reset_time }))
        : [],
    })),
  });
  if (!usage) return null;
  const gemini = usage.groups.findIndex((g) => /gemini/i.test(g.name));
  if (gemini > 0) usage.groups.unshift(...usage.groups.splice(gemini, 1));
  return usage;
}

/**
 * Parses `gh api /copilot_internal/user` (the same data Copilot's own /usage shows as "Plan").
 * The premium-request quota is one monthly window; unlimited quotas are left out.
 */
export function parseCopilotUsage(stdout) {
  const data = parseJsonAfterNoise(stdout);
  const snapshots = data?.quota_snapshots;
  if (!snapshots || typeof snapshots !== "object") return null;
  // A missing or unreadable quota is a failed fetch (null), so cached values are kept.
  // Only an explicitly unlimited quota is a successful result with no rows.
  const q = snapshots.premium_interactions;
  if (!q || typeof q !== "object") return null;
  const buckets = [];
  if (q.unlimited !== true) {
    const remaining =
      typeof q.percent_remaining === "number" && Number.isFinite(q.percent_remaining)
        ? q.percent_remaining / 100
        : typeof q.remaining === "number" && typeof q.entitlement === "number" && q.entitlement > 0
          ? q.remaining / q.entitlement
          : null;
    if (remaining === null) return null;
    buckets.push({
      id: "copilot-monthly",
      name: "Monthly",
      description: "",
      window: "monthly",
      remaining,
      resetTime: typeof data.quota_reset_date_utc === "string" ? data.quota_reset_date_utc : null,
    });
  }
  return { groups: [{ name: "Copilot", description: "", buckets }] };
}

/**
 * Parses a Claude Code reset phrase ("Dec 4 at 12:19am", "11pm") as local time.
 * Without a date: today, or tomorrow if already past. With a date: this year,
 * or next year if more than a day in the past.
 */
export function parseClaudeReset(text, now) {
  const m = /^(?:([A-Z][a-z]{2}) (\d{1,2}) at )?(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec((text ?? "").trim());
  if (!m) return null;
  let hour = Number(m[3]) % 12;
  if (m[5].toLowerCase() === "pm") hour += 12;
  const minute = m[4] ? Number(m[4]) : 0;
  if (m[1]) {
    const month = MONTHS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase());
    if (month < 0) return null;
    let d = new Date(now.getFullYear(), month, Number(m[2]), hour, minute);
    if (d.getTime() < now.getTime() - DAY_MS) d = new Date(now.getFullYear() + 1, month, Number(m[2]), hour, minute);
    return d.toISOString();
  }
  let d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
  if (d.getTime() < now.getTime()) d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hour, minute);
  return d.toISOString();
}

const CLAUDE_LINE = /^Current (session|week \(([^)]+)\)):\s*(\d+(?:\.\d+)?)% used(?:\s*·\s*resets (.+?))?\s*(?:\([^)]*\))?\s*$/gm;

/** Parses `claude -p /usage --output-format json` (usage lines live in the `result` text). */
export function parseClaudeUsage(stdout, now = new Date()) {
  const text = parseJsonAfterNoise(stdout)?.result;
  if (typeof text !== "string") return null;
  const buckets = [];
  for (const m of text.matchAll(CLAUDE_LINE)) {
    const isSession = m[1] === "session";
    const scope = m[2];
    const id = isSession
      ? "claude-session"
      : scope === "all models"
        ? "claude-week"
        : `claude-week-${scope.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
    buckets.push({
      id,
      name: `Current ${m[1]}`,
      description: "",
      window: isSession ? "5h" : "weekly",
      remaining: 1 - Number(m[3]) / 100,
      resetTime: m[4] ? parseClaudeReset(m[4], now) : null,
    });
  }
  if (buckets.length === 0) return null;
  return { groups: [{ name: "Claude Code", description: "", buckets }], description: "" };
}

/**
 * The buckets shown in the footer, from the first group: the provider's main
 * weekly bucket (claude-week / gemini-weekly) else the first weekly one, and the first 5h one.
 */
export function footerBuckets(groups) {
  const buckets = groups?.[0]?.buckets ?? [];
  const weeklies = buckets.filter((b) => b.window === "weekly");
  return {
    weekly: weeklies.find((b) => b.id === "claude-week" || b.id === "gemini-weekly") ?? weeklies[0] ?? null,
    fiveHour: buckets.find((b) => b.window === "5h") ?? null,
    monthly: buckets.find((b) => b.window === "monthly") ?? null,
  };
}

/**
 * What the footer may show for one provider entry ({ usage, error }).
 * A bucket whose reset time has passed is unknown (null): its cached value is no longer true.
 * stale: the last refresh failed, so the numbers are old.
 */
export function footerView(entry, now = new Date()) {
  const { weekly, fiveHour, monthly } = footerBuckets(entry?.usage?.groups);
  const live = (b) => (isBucketLive(b, now) ? b : null);
  return { weekly: live(weekly), fiveHour: live(fiveHour), monthly: live(monthly), stale: entry?.error === "failed" };
}

/** False once a bucket's reset time has passed: its cached value is no longer true. Unknown reset = live. */
export function isBucketLive(bucket, now = new Date()) {
  if (!bucket) return false;
  const reset = bucket.resetTime ? new Date(bucket.resetTime).getTime() : NaN;
  return !(Number.isFinite(reset) && reset <= now.getTime());
}

/**
 * Sorts an exec rejection: only "cannot run …" (the program is not there) is missing.
 * Timeouts ("took longer than … and was stopped") and anything else are a failed fetch.
 */
export function classifyExecError(err) {
  const msg = String(err?.message ?? err ?? "");
  return /cannot run .*no such file or directory/i.test(msg) ? "missing" : "failed";
}

export function toPercent(bucket, percentMode) {
  if (!bucket || typeof bucket.remaining !== "number" || Number.isNaN(bucket.remaining)) return null;
  const clamped = Math.max(0, Math.min(1, bucket.remaining));
  return Math.round(percentMode === "used" ? (1 - clamped) * 100 : clamped * 100);
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

const hhmm = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

function validDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime()) || d.getUTCFullYear() <= 1970) return null;
  return d;
}

/** Time left until reset: "5d 0h", "1h 52m" or "12m" (never negative). */
export function formatCountdown(iso, now = new Date()) {
  const d = validDate(iso);
  if (!d) return null;
  const diffMin = Math.max(0, Math.round((d.getTime() - now.getTime()) / 60_000));
  if (diffMin >= 24 * 60) return `${Math.floor(diffMin / (24 * 60))}d ${Math.floor((diffMin % (24 * 60)) / 60)}h`;
  if (diffMin >= 60) return `${Math.floor(diffMin / 60)}h ${diffMin % 60}m`;
  return `${diffMin}m`;
}

/** Detail label: "12/8 18:36 (4d 21h)" or "01:34 (4h 55m)". */
export function formatDetailReset(iso, now = new Date()) {
  const d = validDate(iso);
  if (!d) return null;
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const clock = hhmm(d);
  const datePart = sameDay ? clock : `${d.getMonth() + 1}/${d.getDate()} ${clock}`;
  return `${datePart} (${formatCountdown(iso, now)})`;
}

export function formatClock(ms) {
  if (!ms || !Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

const USAGE_ARGS = ["-p", "/usage", "--output-format", "json"];

/**
 * Supported providers. `bin` is tried on PATH, then at ~/.local/bin/<bin>.
 * `detect`: when set, the provider counts as installed only if this CLI runs (`--version`).
 * `windows`: the footer windows the provider has (weekly / fiveHour / monthly).
 */
export const PROVIDERS = {
  claude: {
    id: "claude",
    label: "Claude",
    icon: "icons/claude.svg",
    bin: "claude",
    // No session file, and no user hooks, plugins or MCP servers started on every poll.
    // (--bare is not usable: it switches /usage to API-cost output.)
    args: [...USAGE_ARGS, "--no-session-persistence", "--strict-mcp-config", "--setting-sources", ""],
    parse: (stdout) => parseClaudeUsage(stdout),
    windows: ["weekly", "fiveHour"],
  },
  antigravity: {
    id: "antigravity",
    label: "Antigravity",
    icon: "icons/antigravity.svg",
    bin: "agy",
    args: USAGE_ARGS,
    parse: (stdout) => parseAgyUsage(stdout),
    windows: ["weekly", "fiveHour"],
  },
  copilot: {
    id: "copilot",
    label: "Copilot",
    icon: "icons/copilot.svg",
    // Copilot CLI has no non-interactive /usage, so read the quota GitHub serves to Copilot
    // clients through the GitHub CLI. This endpoint is not a public API and may change.
    bin: "gh",
    args: ["api", "/copilot_internal/user"],
    detect: "copilot",
    tint: true, // Herdr's copilot.svg is a one-colour glyph (currentColor)
    parse: (stdout) => parseCopilotUsage(stdout),
    windows: ["monthly"],
  },
};

export const PROVIDER_ORDER = ["claude", "antigravity", "copilot"];

/** Reads config.json text. Returns null (= auto-detect) when missing, broken or without a known provider. */
export function parseConfig(text) {
  if (typeof text !== "string") return null;
  let cfg;
  try {
    cfg = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(cfg?.providers)) return null;
  const providers = [...new Set(cfg.providers)].filter((id) => Object.hasOwn(PROVIDERS, id));
  return providers.length ? { providers } : null;
}

/**
 * Merges one polling round into per-provider state.
 * configured: ids from config.json, or null when auto-detecting (missing CLIs are then hidden).
 * results: { [id]: { status: "ok" | "missing" | "failed", usage? } }
 * watch: { [id]: false } for paused providers; auto-detect still lists them so they can be resumed.
 */
export function applyResults({ configured, prev, results, now, watch }) {
  // Auto-detect: show what started this round, plus what was shown before and not run (paused).
  const ids =
    configured ??
    PROVIDER_ORDER.filter((id) =>
      results[id] ? results[id].status !== "missing" : Boolean(prev?.[id]) || watch?.[id] === false,
    );
  const byProvider = {};
  for (const id of ids) {
    const res = results[id];
    const old = prev?.[id] ?? { usage: null, error: null };
    if (!res) byProvider[id] = old;
    else if (res.status === "ok") byProvider[id] = { usage: { ...res.usage, fetchedAt: now }, error: null };
    else byProvider[id] = { usage: old.usage, error: res.status };
  }
  return { providers: ids, byProvider };
}

/** Oldest fetch time across shown providers; 0 when any of them has never been fetched or none are shown. */
export function oldestFetchedAt(byProvider, providers) {
  if (!providers.length) return 0;
  let oldest = Infinity;
  for (const id of providers) {
    const at = byProvider?.[id]?.usage?.fetchedAt;
    if (!at) return 0;
    oldest = Math.min(oldest, at);
  }
  return oldest;
}

export const MOD_NAME = "agent-usage-viewer";

/**
 * How a click on the footer should open or close the usage panel, from `layout()`.
 * Looks for a stack holding a block of this mod (like Files / Changes in `panel-body`);
 * the stack's parent is the panel that is shown or hidden.
 * Returns { action: "show" | "hide", on, stack, child, panel } or { action: "popup", on: false }.
 */
export function panelToggle(root) {
  let found = null;
  const walk = (node, parent) => {
    if (found || !node || typeof node !== "object") return;
    if (node.type === "stack" && parent) {
      const child = (node.children ?? []).find((c) => c?.content?.mod === MOD_NAME);
      if (child) {
        found = { stack: node, child, panel: parent };
        return;
      }
    }
    for (const c of node.children ?? []) walk(c, node);
  };
  walk(root, null);
  if (!found) return { action: "popup", on: false };
  const on = !found.panel.hidden && found.stack.active === found.child.id;
  return { action: on ? "hide" : "show", on, stack: found.stack.id, child: found.child.id, panel: found.panel.id };
}

/** Which providers to run this round: configured ones (or all, when auto-detecting) minus the paused ones. */
export function providersToRun(configured, watch) {
  return (configured ?? PROVIDER_ORDER).filter((id) => watch?.[id] !== false);
}

/** Reads the saved watch switches ({ [id]: false } = paused), as an object or JSON text. Anything else means watched. */
export function parseWatch(value) {
  let raw = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return {};
    }
  }
  const out = {};
  for (const id of PROVIDER_ORDER) if (raw?.[id] === false) out[id] = false;
  return out;
}

/** Reads the saved display order: known ids only, no duplicates. */
export function parseOrder(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value)].filter((id) => Object.hasOwn(PROVIDERS, id));
}

/** Sorts shown ids by the saved order; ids it doesn't mention keep their order, after the rest. */
export function orderProviders(ids, order) {
  const rank = (id) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length + ids.indexOf(id) : i;
  };
  return [...ids].sort((a, b) => rank(a) - rank(b));
}

/** Moves one id up (-1) or down (+1) within the shown list; returns the new list to save as the order. */
export function moveProvider(ids, id, delta) {
  const out = [...ids];
  const i = out.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/**
 * The order to save after moving: the reordered shown ids, with saved ids that are not shown
 * right now kept at their old position (so a provider hidden for a moment keeps its place).
 */
export function mergeOrder(saved, moved) {
  const out = [...moved];
  saved.forEach((id, i) => {
    if (!out.includes(id)) out.splice(Math.min(i, out.length), 0, id);
  });
  return out;
}

/** Providers shown in the footer: the displayed ones, minus the paused ones. */
export function footerProviders(ids, watch) {
  return ids.filter((id) => watch?.[id] !== false);
}

/** What the footer shows for each window. Set from the panel's settings view. */
export const FOOTER_DEFAULTS = {
  weekly: { show: true, label: true, percent: true, reset: false },
  fiveHour: { show: true, label: true, percent: true, reset: true },
  monthly: { show: true, label: true, percent: true, reset: false },
};

/** Saved footer settings laid over the defaults; anything that isn't a boolean is ignored. */
export function parseFooterPrefs(value) {
  const out = {};
  for (const [win, defs] of Object.entries(FOOTER_DEFAULTS)) {
    out[win] = { ...defs };
    for (const key of Object.keys(defs)) {
      const v = value?.[win]?.[key];
      if (typeof v === "boolean") out[win][key] = v;
    }
  }
  out.style = FOOTER_STYLES.includes(value?.style) ? value.style : "bar";
  out.resetMode = RESET_MODES.includes(value?.resetMode) ? value.resetMode : "clock";
  return out;
}

/** How the footer draws each window: a bar, a pie, five dots, a text bar of ■ / □, or no gauge at all. */
export const FOOTER_STYLES = ["bar", "pie", "dot", "text", "none"];

/** A copy of prefs with one top-level field (style, resetMode) changed. */
export function setFooterField(prefs, key, value) {
  return { ...prefs, [key]: value };
}

/** How resets show in the footer and the panel: the clock time ("23:00", "12/8 23:00") or the time left ("5d 0h"). Stored in the footer prefs. */
export const RESET_MODES = ["clock", "countdown"];

/** Percentages show what is used ("9% used") or what is left ("91% left"); panel and footer alike. */
export const PERCENT_MODES = ["used", "remaining"];

export function parsePercentMode(value) {
  return PERCENT_MODES.includes(value) ? value : "used";
}

/** Colour band for a percentage: used ≥ 85 / remaining ≤ 15 critical, used ≥ 60 / remaining ≤ 40 warning. */
export function severity(pct, mode) {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return null;
  if (mode === "remaining") return pct <= 15 ? "critical" : pct <= 40 ? "warning" : "normal";
  return pct >= 85 ? "critical" : pct >= 60 ? "warning" : "normal";
}

/** The pie image to show: percent rounded to 5 (pie-0 … pie-100); anything above 0 shows at least 5. */
export function pieStep(pct) {
  if (typeof pct !== "number" || !Number.isFinite(pct) || pct <= 0) return 0;
  return Math.min(100, Math.max(5, Math.round(pct / 5) * 5));
}

/** Cells to fill out of `cells` (dot and text styles); anything above 0 fills at least one. */
export function filledCells(pct, cells = 5) {
  const p = typeof pct === "number" && Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  return p > 0 ? Math.max(1, Math.round((p / 100) * cells)) : 0;
}

/** A copy of prefs with one switch changed. */
export function setFooterPref(prefs, win, key, on) {
  return { ...prefs, [win]: { ...prefs[win], [key]: on } };
}

/** Footer reset label: "12/8 23:00" with the date, "00:20" without. */
export function formatFooterReset(iso, withDate) {
  const d = validDate(iso);
  if (!d) return null;
  const clock = hhmm(d);
  return withDate ? `${d.getMonth() + 1}/${d.getDate()} ${clock}` : clock;
}

/** Polling intervals offered in the settings dropdown (ms). */
export const POLL_OPTIONS = [30_000, 60_000, 120_000, 300_000, 600_000, 1_800_000];
export const DEFAULT_POLL_MS = 60_000;

/** Saved interval, or the default when it is not one of the options. */
export function parsePollMs(value) {
  return POLL_OPTIONS.includes(value) ? value : DEFAULT_POLL_MS;
}

export function pollLabel(ms) {
  return ms < 60_000 ? `${ms / 1000} sec` : `${ms / 60_000} min`;
}

/** Whether a round is due: never fetched (0), or the interval has passed since `lastAt`. */
export function isDue(lastAt, intervalMs, now) {
  return !lastAt || now - lastAt >= intervalMs;
}

/**
 * Whether the next poll round is due. Counted from the later of the last round run (success or not)
 * and the oldest successful fetch (the cache, right after start), so a failing CLI is not re-run
 * on every tick.
 */
export function pollDue({ lastRoundAt, oldestFetchedAt, intervalMs, now }) {
  return isDue(Math.max(lastRoundAt || 0, oldestFetchedAt || 0), intervalMs, now);
}

/**
 * Panel row label: "5-hour" / "Weekly", plus " · <model>" for a model-specific window
 * ("Current week (Fable)"). Groups are shown as subheadings, not in the label.
 */
const WINDOW_LABELS = { "5h": "5-hour", weekly: "Weekly", monthly: "Monthly" };

export function rowLabel(bucket) {
  const base =
    WINDOW_LABELS[bucket?.window] ?? (bucket?.name || bucket?.window || "");
  const parts = [base];
  const model = modelOf(bucket);
  if (model) parts.push(model);
  return parts.join(" · ");
}

/** "Fable" for "Current week (Fable)"; null for "(all models)" or no model. */
function modelOf(bucket) {
  const model = /\(([^)]+)\)/.exec(bucket?.name ?? "")?.[1];
  return model && !/^all models$/i.test(model) ? model : null;
}

const WINDOW_MS = { "5h": 5 * 3_600_000, weekly: 7 * 86_400_000 };

/** How much of the bucket's window has passed (0–1), for the pace mark; null if unknown. */
export function paceFraction(bucket, now = new Date()) {
  const reset = bucket?.resetTime ? new Date(bucket.resetTime).getTime() : NaN;
  if (!Number.isFinite(reset)) return null;
  // A monthly window starts one calendar month before its reset.
  const len =
    bucket?.window === "monthly" ? reset - new Date(reset).setUTCMonth(new Date(reset).getUTCMonth() - 1) : WINDOW_MS[bucket?.window];
  if (!len) return null;
  return Math.max(0, Math.min(1, 1 - (reset - now.getTime()) / len));
}

/**
 * Reset label shared by the footer and the panel (Reset setting): "clock" shows "00:20" for a
 * 5-hour window and "12/8 23:00" for longer ones; "countdown" shows the time left ("5d 1h").
 */
export function formatResetLabel(bucket, mode, now = new Date()) {
  if (mode === "countdown") return formatCountdown(bucket?.resetTime, now);
  return formatFooterReset(bucket?.resetTime, bucket?.window !== "5h");
}

const WINDOW_RANK = { weekly: 0, "5h": 1, monthly: 2 };

/**
 * Panel row order within a group: weekly windows first, then 5-hour, monthly, then others,
 * and model-specific windows ("Current week (Fable)") last (stable).
 */
export function orderBuckets(buckets) {
  const rank = (b) => (modelOf(b) ? 4 : WINDOW_RANK[b?.window] ?? 3);
  return [...(buckets ?? [])].sort((a, b) => rank(a) - rank(b));
}
