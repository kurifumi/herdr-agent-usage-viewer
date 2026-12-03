import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex, Popover } from "gpui-base";
import {
  spaces,
  agents,
  theme,
  run,
  window,
  keys,
  exec,
  home,
  appHome,
  readTextFile,
  checking,
  props,
  openOverlay,
  closeOverlay,
  shared,
  setShared,
  layout,
  nextCommand,
} from "herdr";
import {
  PROVIDERS,
  PROVIDER_ORDER,
  parseConfig,
  applyResults,
  oldestFetchedAt,
  footerView,
  classifyExecError,
  panelToggle,
  providersToRun,
  parseWatch,
  parseOrder,
  orderProviders,
  moveProvider,
  footerProviders,
  parseFooterPrefs,
  setFooterPref,
  setFooterField,
  FOOTER_STYLES,
  pieStep,
  filledCells,
  toPercent as toPercentMode,
  formatResetLabel,
  RESET_MODES,
  PERCENT_MODES,
  parsePercentMode,
  formatDetailReset,
  formatClock,
  POLL_OPTIONS,
  parsePollMs,
  pollLabel,
  pollDue,
  severity,
  mergeOrder,
  normalizeUsage,
  MOD_NAME,
  isBucketLive,
  rowLabel,
  orderBuckets,
  paceFraction,
} from "./model.js";

// The poll timer ticks this often and refreshes once the chosen interval has passed.
const POLL_TICK_MS = 10_000;
const MIN_REFRESH_GAP_MS = 10_000;
const EXEC_TIMEOUT_MS = 25_000;
const CACHE_PREFIX = "agent-usage-viewer.usage.v2.";
// Settings live in Herdr shared(), not localStorage: localStorage is separate per props, so the
// footer copy (which polls) would never see a change made in the panel copy.
// { [providerId]: false } = paused: its CLI is never run (set from the panel switch).
const WATCH_KEY = "agent-usage-viewer.watch";
// Display order set with the ↑ / ↓ buttons in the panel.
const ORDER_KEY = "agent-usage-viewer.order";
// What the footer shows (settings view): 7d / 5h switches, style, resetMode.
const FOOTER_KEY = "agent-usage-viewer.footer";
// Polling interval (settings view), one of POLL_OPTIONS.
const POLL_KEY = "agent-usage-viewer.poll";
// Panel-and-footer display options (settings view): { percent: "used" | "remaining" }.
const DISPLAY_KEY = "agent-usage-viewer.display";

/** Reads a shared value through its parser (which also supplies the default). */
function readShared(key, parse) {
  let value;
  try {
    value = shared(key);
  } catch {}
  return parse(value);
}

function writeShared(key, value) {
  try {
    setShared(key, value);
  } catch {}
}

const footerPrefs = () => readShared(FOOTER_KEY, parseFooterPrefs);
const setFooter = (win, key, on) => writeShared(FOOTER_KEY, setFooterPref(footerPrefs(), win, key, on));
const setStyle = (style) => writeShared(FOOTER_KEY, setFooterField(footerPrefs(), "style", style));
const setResetMode = (mode) => writeShared(FOOTER_KEY, setFooterField(footerPrefs(), "resetMode", mode));
const pollMs = () => readShared(POLL_KEY, parsePollMs);
const setPoll = (ms) => writeShared(POLL_KEY, parsePollMs(ms));
const percentMode = () => readShared(DISPLAY_KEY, (v) => parsePercentMode(v?.percent));
const setPercentMode = (mode) => writeShared(DISPLAY_KEY, { percent: parsePercentMode(mode) });

const BAR_WIDTH = 44;

// Shared live state across all copies of this mod (panel, compact bar, popup).
const store = {
  // ids shown, in order (restored from cache until the first round finishes)
  providers: [],
  // ids from config.json; null = auto-detect; undefined = not read yet
  configured: undefined,
  detecting: true,
  byProvider: {},
  loading: false,
  task: null,
  leader: null,
  version: 0,
  refreshRequestSeq: 0,
  waiters: new Set(),
  restored: false,
  watch: {},
  // When the last round started (ms), success or not: the poll interval is counted from it.
  lastRoundAt: 0,
  // A forced refresh asked for while a round was running: run it when that round ends.
  pendingForce: false,
};

function notifyStore() {
  store.version += 1;
  const current = [...store.waiters];
  store.waiters.clear();
  for (const resolve of current) resolve();
}

function waitStoreChange() {
  return new Promise((resolve) => {
    store.waiters.add(resolve);
  });
}

function requestStoreRefresh() {
  store.refreshRequestSeq += 1;
  notifyStore();
}

/** Shown providers in display order (saved order first, then the rest). */
function shownProviders() {
  return orderProviders(store.providers, readShared(ORDER_KEY, parseOrder));
}

function moveInOrder(id, delta) {
  writeShared(ORDER_KEY, mergeOrder(readShared(ORDER_KEY, parseOrder), moveProvider(shownProviders(), id, delta)));
}

function isWatched(id) {
  return store.watch[id] !== false;
}

function loadWatch() {
  store.watch = readShared(WATCH_KEY, parseWatch);
}

/** Pauses or resumes one provider; resuming fetches it right away. */
function setWatch(id, on) {
  loadWatch();
  if (on) delete store.watch[id];
  else store.watch[id] = false;
  writeShared(WATCH_KEY, { ...store.watch });
  if (on) requestStoreRefresh();
  else notifyStore();
}

function restoreCache() {
  if (store.restored) return;
  store.restored = true;
  loadWatch();
  for (const id of PROVIDER_ORDER) {
    try {
      const usage = normalizeUsage(JSON.parse(localStorage.getItem(CACHE_PREFIX + id) ?? "null"));
      if (usage) {
        store.byProvider[id] = { usage, error: null };
        store.providers.push(id);
      }
    } catch {}
  }
}

/** Runs a CLI from PATH, then from ~/.local/bin. Resolves { res } or { status: "missing" | "failed" }. */
async function execCli(bin, args) {
  const opts = { timeout: EXEC_TIMEOUT_MS };
  try {
    return { res: await exec(bin, args, opts) };
  } catch (first) {
    // Only retry at ~/.local/bin when the program was not found; a timeout is a failed fetch.
    if (classifyExecError(first) !== "missing") return { status: "failed" };
    try {
      return { res: await exec(`${home()}/.local/bin/${bin}`, args, opts) };
    } catch (second) {
      return { status: classifyExecError(second) };
    }
  }
}

/** Providers whose `detect` CLI was found once; checked again only until it is found. */
const detected = new Set();

/** Runs one provider's CLI. A provider with `detect` counts as missing while that CLI is not installed. */
async function runProvider(id) {
  const p = PROVIDERS[id];
  if (p.detect && !detected.has(id)) {
    const found = await execCli(p.detect, ["--version"]);
    if (found.status === "missing") return { status: "missing" };
    detected.add(id);
  }
  const { res, status } = await execCli(p.bin, p.args);
  if (!res) return { status };
  const usage = res.code === 0 ? normalizeUsage(p.parse(res.stdout)) : null;
  return usage ? { status: "ok", usage } : { status: "failed" };
}

const toPercent = (bucket) => toPercentMode(bucket, percentMode());

function popupTitle() {
  const ids = shownProviders();
  return ids.length === 1 ? `${PROVIDERS[ids[0]].label} Usage` : "Agent Usage";
}

/** A provider's icon: a picture, or a one-colour glyph (`tint`) drawn in the text colour. */
function providerIcon(id, size, t) {
  const p = PROVIDERS[id];
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(t.foreground) : image(p.icon).w(size).h(size).flex_none();
}

/** Footer tag per window. */
const FOOTER_TAGS = { weekly: "Wk", fiveHour: "5h", monthly: "Mo" };

function errorText(id, error) {
  const p = PROVIDERS[id];
  if (error === "missing") return `${p.label}: CLI not found (${p.detect ? `${p.detect} / ${p.bin}` : p.bin})`;
  return `${p.label}: Failed to refresh usage. Showing cached values.`;
}

function barColor(pct, t) {
  const band = severity(pct, percentMode());
  if (band === "critical") return t.blocked ?? t.ansi1;
  if (band === "warning") return t.ansi3 ?? t.working;
  if (band === "normal") return t.done ?? t.ansi2 ?? t.accent;
  return t.dim;
}

/** One copy polls: take over when there is no live leader, or when only a popup leads and this copy stays. */
function shouldLead(view) {
  const l = store.leader;
  return !l || l.closed || (l.isOverlay && !view.isOverlay);
}

let lastToggleAt = 0;

/** Opens or closes the usage panel like Files / Changes; without one in the layout, opens the popup. */
function togglePanel() {
  // A palette command may reach several copies at once: act once.
  if (Date.now() - lastToggleAt < 300) return;
  lastToggleAt = Date.now();
  const t = panelToggle(layout());
  if (t.action === "hide") run("layout.hide", { id: t.panel });
  else if (t.action === "show") {
    run("layout.select", { stack: t.stack, child: t.child });
    run("layout.show", { id: t.panel });
  } else openOverlay({ mod: MOD_NAME, kind: "popup", width: 450, height: 480, props: { detail: true } });
}

/** Hides the docked panel this view sits in (the panel's close button). */
function hidePanel() {
  const t = panelToggle(layout());
  if (t.action === "hide") run("layout.hide", { id: t.panel });
}

function resolveMode(p) {
  if (p?.detail || p?.overlay) return "popup";
  if (p?.mode === "status-bar") return "status-bar";
  if (p?.mode === "status" || p?.compact) return "status";
  return "panel";
}

export default class AgentUsageViewer extends View {
  init(_props, cx) {
    const p = props();
    this.mode = resolveMode(p);
    this.isOverlay = this.mode === "popup";
    this.closed = false;
    this.wasVisible = true;
    this.handledRefreshSeq = store.refreshRequestSeq;
    this.showSettings = false;

    restoreCache();

    if (checking()) return;

    if (shouldLead(this)) store.leader = this;

    // Shared watcher keeps all copies (panel, compact bar, popup) in sync.
    cx.spawn(async (cx) => {
      let seenVersion = store.version;
      while (!this.closed) {
        if (shouldLead(this)) store.leader = this;
        if (store.leader === this && this.handledRefreshSeq !== store.refreshRequestSeq) {
          this.handledRefreshSeq = store.refreshRequestSeq;
          this.refresh(cx, true);
        }
        if (seenVersion !== store.version) {
          seenVersion = store.version;
          cx.notify();
        }
        await waitStoreChange();
      }
    });

    // Palette: "Toggle Usage panel" (agent-usage-viewer.toggle-panel).
    if (!this.isOverlay) {
      cx.spawn(async (cx) => {
        while (!this.closed) {
          const c = await nextCommand();
          // Using cx here ends this loop if the mod was reloaded meanwhile,
          // so an old build never handles (and swallows) a command.
          cx.notify();
          if (c === "toggle-panel") togglePanel();
          // pause-<id> / resume-<id>: idempotent, so it doesn't matter how many copies get it.
          const m = /^(pause|resume)-(\w+)$/.exec(c ?? "");
          if (m && Object.hasOwn(PROVIDERS, m[2])) setWatch(m[2], m[1] === "resume");
        }
      });
    }

    if (!this.isOverlay) {
      cx.timer.every(POLL_TICK_MS, (cx) => {
        if (store.leader !== this) return;
        if (window()?.visible === false) return;
        if (this.isStale(pollMs())) this.refresh(cx, false);
      });
    }

    if (this.isStale(pollMs())) {
      if (store.leader === this) this.refresh(cx, false);
      else requestStoreRefresh();
    }
  }

  close() {
    this.closed = true;
    if (store.leader === this) store.leader = null;
    notifyStore();
  }

  isStale(ms) {
    const watched = store.providers.filter(isWatched);
    if (store.configured === undefined) return true;
    return pollDue({
      lastRoundAt: store.lastRoundAt,
      oldestFetchedAt: oldestFetchedAt(store.byProvider, watched),
      intervalMs: ms,
      now: Date.now(),
    });
  }

  refresh(cx, force) {
    if (store.loading && store.task && !store.task.is_done()) {
      if (force) store.pendingForce = true;
      return;
    }
    if (!force && !this.isStale(MIN_REFRESH_GAP_MS)) return;
    store.loading = true;
    store.lastRoundAt = Date.now();
    try {
      const task = cx.spawn(async (cx) => {
        try {
          notifyStore();
          cx.notify();
          // Read every round so edits to config.json apply on the next poll or Refresh.
          let text = null;
          try {
            text = await readTextFile(`${appHome()}/mods/${MOD_NAME}/config.json`);
          } catch {}
          store.configured = parseConfig(text)?.providers ?? null;
          // Paused providers are never run, not even to detect them. Re-read the switches:
          // another copy (or an older build of this mod) may have changed them.
          loadWatch();
          const ids = providersToRun(store.configured, store.watch);
          const results = {};
          // One CLI at a time, never in parallel.
          for (const id of ids) {
            // A provider paused while an earlier one was running is skipped.
            loadWatch();
            if (isWatched(id)) results[id] = await runProvider(id);
          }
          const next = applyResults({
            configured: store.configured,
            prev: store.byProvider,
            results,
            now: Date.now(),
            watch: store.watch,
          });
          store.providers = next.providers;
          store.byProvider = next.byProvider;
          for (const id of next.providers) {
            if (results[id]?.status !== "ok") continue;
            try {
              localStorage.setItem(CACHE_PREFIX + id, JSON.stringify(next.byProvider[id].usage));
            } catch {}
          }
        } catch {
          for (const id of store.providers) {
            store.byProvider[id] = { usage: store.byProvider[id]?.usage ?? null, error: "failed" };
          }
        } finally {
          store.detecting = false;
          if (store.task === task) {
            store.loading = false;
            store.task = null;
          }
          if (store.pendingForce) {
            store.pendingForce = false;
            requestStoreRefresh();
          }
          notifyStore();
          cx.notify();
        }
      });
      store.task = task;
    } catch {
      store.loading = false;
      store.task = null;
    }
  }

  headerIcon(t) {
    const ids = shownProviders();
    if (ids.length === 1) return providerIcon(ids[0], 15, t);
    return svg(`mods/${MOD_NAME}/usage.svg`).size(15).flex_none().text_color(t.muted);
  }

  errorBanner(text, t) {
    return div()
      .flex_none()
      .px(10)
      .py(7)
      .rounded(6)
      .bg(t.raised)
      .border_1()
      .border_color(t.blocked ?? t.ansi1)
      .text_size(11.2)
      .text_color(t.blocked ?? t.ansi1)
      .child(text);
  }

  // Footer gauge in the chosen style: bar (44×6), pie (12×12 image, 5% steps), dot (5 dots) or text (■■■□□).
  // "none" never gets here.
  renderIndicator(pct, style, t) {
    const color = barColor(pct, t);
    if (style === "pie") {
      return svg(`mods/${MOD_NAME}/pie/pie-${pieStep(pct)}.svg`).size(12).flex_none().text_color(color);
    }
    if (style === "dot") {
      // Five 6px dots: filled in the threshold colour, empty in the track colour.
      const filled = filledCells(pct);
      return h_flex()
        .flex_none()
        .gap(2)
        .items_center()
        .children([0, 1, 2, 3, 4].map((i) => div().size(6).rounded(3).bg(i < filled ? color : t.border)));
    }
    if (style === "text") {
      // Filled cells in the threshold colour, empty ones in the footer's dim text colour.
      const filled = filledCells(pct);
      return h_flex()
        .flex_none()
        .child(div().text_color(color).child("■".repeat(filled)))
        .child(div().text_color(t.dim).child("□".repeat(5 - filled)));
    }
    return this.renderProgressBar(pct, t);
  }

  // Segmented control row: label on the left, one button per option on the right.
  renderSegmentRow(id, label, options, labels, current, pick, t) {
    return h_flex()
      .flex_none()
      .h(30)
      .px(10)
      .gap(8)
      .items_center()
      .child(div().flex_1().text_size(12.5).font_medium().text_color(t.foreground).child(label))
      .child(
        h_flex()
          .flex_none()
          .p(2)
          .gap(2)
          .rounded(6)
          .bg(t.raised)
          .children(
            options.map((value) =>
              div()
                .id(`${id}-${value}`)
                .px(8)
                .py(2)
                .rounded(4)
                .text_size(11.5)
                .cursor_pointer()
                .text_color(value === current ? t.foreground : t.muted)
                .when(value === current, (el) => el.bg(t.selected))
                .when(value !== current, (el) => el.hover((s) => s.bg(t.hover)))
                .on_click(() => pick(value))
                .child(labels[value]),
            ),
          ),
      );
  }

  renderStyleRow(t) {
    const labels = { bar: "Bar", pie: "Pie", dot: "Dot", text: "Text", none: "None" };
    return this.renderSegmentRow("footer-style", "Style", FOOTER_STYLES, labels, footerPrefs().style, setStyle, t);
  }

  renderResetModeRow(t) {
    const labels = { clock: "Clock", countdown: "Countdown" };
    return this.renderSegmentRow("footer-reset-mode", "Reset", RESET_MODES, labels, footerPrefs().resetMode, setResetMode, t);
  }

  // Settings card "Display": options that apply to the panel, popup and footer alike.
  renderDisplayCard(t) {
    const labels = { used: "Used", remaining: "Remaining" };
    return v_flex()
      .flex_none()
      .p(6)
      .gap(2)
      .rounded(8)
      .bg(t.surface)
      .border_1()
      .border_color(t.border)
      .child(div().px(10).pt(4).pb(6).text_size(12.8).font_semibold().text_color(t.foreground).child("Display"))
      .child(this.renderSegmentRow("display-percent", "Percentage", PERCENT_MODES, labels, percentMode(), setPercentMode, t))
      .child(this.renderResetModeRow(t));
  }

  // 24×14 switch: green track with the knob right when on, grey with the knob left when off.
  renderSwitch(on, t) {
    const knob = div().size(10).rounded(5).bg(on ? t.background : t.muted);
    return h_flex()
      .w(24)
      .h(14)
      .px(2)
      .rounded(7)
      .flex_none()
      .items_center()
      .bg(on ? (t.done ?? t.ansi2 ?? t.accent) : t.border)
      .when(on, (el) => el.justify_end())
      .child(knob);
  }

  // Settings card "Update": how often the CLIs are run, chosen from a dropdown.
  renderPollCard(t) {
    const current = pollMs();
    const close = (cx) => {
      this.pollOpen = false;
      cx.notify();
    };
    const trigger = h_flex()
      .id("poll-interval-trigger")
      .flex_none()
      .h(22)
      .pl(8)
      .pr(6)
      .gap(6)
      .items_center()
      .rounded(6)
      .bg(t.raised)
      .border_1()
      .border_color(t.border)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .text_size(11.5)
      .text_color(t.foreground)
      .child(pollLabel(current))
      .child(div().text_size(9).text_color(t.muted).child("▼"));
    const menu = v_flex()
      .id("poll-interval-menu")
      .min_w(96)
      .p(4)
      .gap(1)
      .rounded(6)
      .bg(t.surface)
      .border_1()
      .border_color(t.border)
      .shadow_md()
      .children(
        POLL_OPTIONS.map((ms) =>
          h_flex()
            .id(`poll-interval-${ms}`)
            .h(24)
            .px(8)
            .gap(6)
            .items_center()
            .rounded(4)
            .cursor_pointer()
            .text_size(11.5)
            .text_color(ms === current ? t.foreground : t.muted)
            .when(ms === current, (el) => el.bg(t.selected))
            .when(ms !== current, (el) => el.hover((s) => s.bg(t.hover)))
            .on_click((e, cx) => {
              setPoll(ms);
              close(cx);
            })
            .child(pollLabel(ms)),
        ),
      );
    return v_flex()
      .flex_none()
      .p(6)
      .gap(2)
      .rounded(8)
      .bg(t.surface)
      .border_1()
      .border_color(t.border)
      .child(div().px(10).pt(4).pb(6).text_size(12.8).font_semibold().text_color(t.foreground).child("Update"))
      .child(
        h_flex()
          .flex_none()
          .h(30)
          .px(10)
          .gap(8)
          .items_center()
          .child(div().flex_1().text_size(12.5).font_medium().text_color(t.foreground).child("Interval"))
          .child(
            Popover.new("poll-interval")
              .anchor("top_right")
              .open(!!this.pollOpen)
              .on_open_change((open, cx) => {
                this.pollOpen = open;
                cx.notify();
              })
              .trigger(trigger)
              .content(menu),
          ),
      );
  }

  // Panel settings view: what the footer shows.
  renderSettings(t) {
    const prefs = footerPrefs();
    const row = (win, key, label, child) => {
      const parentOn = key === "show" || prefs[win].show;
      const on = prefs[win][key];
      return h_flex()
        .id(`footer-${win}-${key}`)
        .flex_none()
        .h(30)
        .pl(child ? 22 : 10)
        .pr(10)
        .gap(8)
        .items_center()
        .rounded(6)
        .when(!parentOn, (el) => el.opacity(0.4))
        .when(parentOn, (el) =>
          el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => setFooter(win, key, !on)),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(child ? 12 : 12.5)
            .text_color(child ? t.muted : t.foreground)
            .when(!child, (el) => el.font_medium())
            .child(label),
        )
        .child(this.renderSwitch(on, t));
    };
    return v_flex()
      .flex_none()
      .p(6)
      .gap(2)
      .rounded(8)
      .bg(t.surface)
      .border_1()
      .border_color(t.border)
      .child(div().px(10).pt(4).pb(6).text_size(12.8).font_semibold().text_color(t.foreground).child("Footer"))
      .child(this.renderStyleRow(t))
      .child(div().h(1).mx(10).my(4).bg(t.border))
      .child(row("weekly", "show", "Wk (weekly limit)", false))
      .child(row("weekly", "label", "Label (Wk:)", true))
      .child(row("weekly", "percent", "Percentage", true))
      .child(row("weekly", "reset", "Reset date & time", true))
      .child(div().h(1).mx(10).my(4).bg(t.border))
      .child(row("fiveHour", "show", "5h (session limit)", false))
      .child(row("fiveHour", "label", "Label (5h:)", true))
      .child(row("fiveHour", "percent", "Percentage", true))
      .child(row("fiveHour", "reset", "Reset time", true))
      .child(div().h(1).mx(10).my(4).bg(t.border))
      .child(row("monthly", "show", "Mo (monthly limit)", false))
      .child(row("monthly", "label", "Label (Mo:)", true))
      .child(row("monthly", "percent", "Percentage", true))
      .child(row("monthly", "reset", "Reset date & time", true));
  }

  // ↑ / ↓: change the display order (panel, footer and popup follow it).
  moveButtons(id, ids, t) {
    const i = ids.indexOf(id);
    const btn = (dir, glyph, enabled) =>
      div()
        .id(`move-${dir}-${id}`)
        .size(20)
        .flex()
        .items_center()
        .justify_center()
        .rounded(4)
        .text_size(11)
        .text_color(enabled ? t.muted : t.border)
        .when(enabled, (el) =>
          el
            .cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip(dir === "up" ? "Move up" : "Move down")
            .on_click(() => moveInOrder(id, dir === "up" ? -1 : 1)),
        )
        .child(glyph);
    return h_flex().gap(1).items_center().child(btn("up", "↑", i > 0)).child(btn("down", "↓", i < ids.length - 1));
  }

  // Provider heading in the panel: icon, name, "Paused", ↑ / ↓ and the watch switch.
  renderProviderHeader(id, t, ids) {
    const on = isWatched(id);
    const track = this.renderSwitch(on, t);
    return h_flex()
      .flex_none()
      .px(2)
      .gap(7)
      .items_center()
      .child(providerIcon(id, 14, t))
      .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(PROVIDERS[id].label))
      .when(!on, (el) =>
        el.child(div().text_size(11).text_color(t.dim).child("Paused")),
      )
      .child(div().flex_1())
      .when(ids.length > 1, (el) => el.child(this.moveButtons(id, ids, t)))
      .child(
        h_flex()
          .id(`watch-${id}`)
          .gap(6)
          .items_center()
          .px(6)
          .py(2)
          .rounded(5)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .tooltip(on ? `Stop running ${PROVIDERS[id].bin} in the background` : `Start watching ${PROVIDERS[id].label}`)
          .on_click(() => setWatch(id, !on))
          .child(track),
      );
  }

  renderProviderPill(id, t) {
    const { usage, error } = store.byProvider[id] ?? {};
    const icon = providerIcon(id, 13, t);
    if (error === "missing") {
      return h_flex().gap(6).items_center().child(icon).child(div().text_color(t.dim).child("not installed"));
    }
    const view = footerView({ usage, error });
    const { stale } = view;
    const prefs = footerPrefs();
    const pctText = (pct) => (pct === null ? (store.loading ? "…" : "--%") : `${pct}%`);
    // One window: "Wk:" / "5h:" / "Mo:" + gauge, then the percentage and reset label if switched on.
    const part = (tag, bucket, pref) => {
      const pct = toPercent(bucket);
      const reset = pref.reset ? formatResetLabel(bucket, prefs.resetMode) : null;
      return h_flex()
        .gap(4)
        .items_center()
        .when(pref.label, (el) => el.child(div().text_color(t.muted).child(`${tag}:`)))
        .when(prefs.style !== "none", (el) => el.child(this.renderIndicator(pct, prefs.style, t)))
        // The percentage takes the footer's own text colour (like "This computer"), so it follows the theme.
        .when(pref.percent, (el) =>
          el.child(div().when(pct === null, (d) => d.text_color(t.dim)).child(pctText(pct))),
        )
        .when(Boolean(reset), (el) => el.child(div().text_size(10.5).text_color(t.dim).child(`(${reset})`)));
    };
    // Only the windows this provider has (Copilot: monthly; Claude / Antigravity: weekly and 5h).
    const parts = PROVIDERS[id].windows
      .filter((win) => prefs[win].show)
      .map((win) => part(FOOTER_TAGS[win], view[win], prefs[win]));
    // Last refresh failed: dim the numbers and mark them, so old values never pass as current.
    return parts
      .reduce(
        (row, el, i) => (i > 0 ? row.child(div().text_color(t.dim).child("/")) : row).child(el),
        h_flex().gap(6).items_center().when(stale, (el) => el.opacity(0.45)).child(icon),
      )
      .when(stale, (el) => el.child(div().text_color(t.blocked ?? t.ansi1).font_semibold().child("!")));
  }

  renderCompactBar(t) {
    const all = shownProviders();
    const ids = footerProviders(all, store.watch);
    const { on } = panelToggle(layout());
    // The usage icon is always there, so the panel can be opened even with every provider paused.
    const pill = h_flex()
      .id("agent-usage")
      .gap(10)
      .items_center()
      .cursor_pointer()
      .px(6)
      .py(2)
      .rounded(4)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .tooltip(on ? "Hide usage panel" : "Show usage panel")
      .on_click(() => togglePanel())
      .child(svg(`mods/${MOD_NAME}/usage.svg`).size(13).flex_none().text_color(on ? t.foreground : t.muted));
    if (all.length === 0) {
      return pill.child(div().text_color(t.dim).child(store.detecting ? "…" : "No agent CLI found"));
    }
    return ids.reduce(
      (row, id, i) =>
        (i > 0 ? row.child(div().text_color(t.dim).child("|")) : row).child(this.renderProviderPill(id, t)),
      pill,
    );
  }

  renderDetail(asPanel) {
    const t = theme();
    const p = props();
    const ids = shownProviders();
    const updatedClock = formatClock(
      Math.max(0, ...ids.map((id) => store.byProvider[id]?.usage?.fetchedAt ?? 0)),
    );

    const root = v_flex()
      .id(asPanel ? "agent-usage-panel" : "agent-usage-detail")
      .min_h(0)
      .text_color(t.foreground)
      .text_size(12)
      .when(asPanel, (el) =>
        el.size_full().rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border),
      )
      .when(!asPanel, (el) => el.w_full().h(460).bg(t.popover));

    const body = v_flex()
      .id("agent-usage-body")
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .px(12)
      .py(10)
      .gap(10)
      .when(ids.length === 0, (el) =>
        el.child(
          div()
            .flex_none()
            .p(12)
            .text_size(12)
            .text_color(t.dim)
            .child(
              store.loading || store.detecting
                ? "Fetching usage…"
                : "No agent CLI found (claude / agy / copilot). See README to configure providers.",
            ),
        ),
      )
      .children(
        ids.flatMap((id, i) => {
          const { usage, error } = store.byProvider[id] ?? {};
          const watched = isWatched(id);
          const section = v_flex().flex_none().gap(2).child(this.renderProviderHeader(id, t, ids));
          const rows = [];
          if (error && watched) rows.push(this.errorBanner(errorText(id, error), t));
          // Paused: only the heading row (name … switch); the last values are hidden.
          if (watched) {
            // Several groups (Antigravity): a small subheading per group, its windows under it.
            const groups = usage?.groups ?? [];
            for (const g of groups) {
              if (groups.length > 1) {
                rows.push(div().pt(4).text_size(11).font_medium().text_color(t.muted).child(g.name || "Models"));
              }
              for (const b of orderBuckets(g.buckets)) rows.push(this.renderUsageRow(b, g, t));
            }
            if (!error && !usage?.groups?.length) {
              rows.push(
                div()
                  .py(4)
                  .text_size(12)
                  .text_color(t.dim)
                  .child(store.loading ? "Fetching usage…" : "No usage data yet."),
              );
            }
          }
          // Providers are separated by a thin line instead of cards.
          const divider = div().flex_none().h(1).bg(t.border);
          return [...(i > 0 ? [divider] : []), section.children(rows)];
        }),
      );

    return root
      .child(
        h_flex()
          .h(42)
          .flex_none()
          .px(14)
          .gap(8)
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(this.headerIcon(t))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(13)
              .font_semibold()
              .child(asPanel ? "Usage" : popupTitle()),
          )
          .when(Boolean(updatedClock) && !store.loading, (el) =>
            el.child(div().flex_none().text_size(11).text_color(t.dim).child(updatedClock)),
          )
          .child(
            h_flex()
              .id("agy-detail-refresh")
              .size(24)
              .flex_none()
              .items_center()
              .justify_center()
              .rounded(5)
              .tooltip(store.loading ? "Updating…" : "Refresh")
              .when(!store.loading, (el) =>
                el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => requestStoreRefresh()),
              )
              .child(
                svg(`mods/${MOD_NAME}/refresh.svg`)
                  .size(13)
                  .flex_none()
                  .text_color(store.loading ? t.working : t.muted)
                  .when(store.loading, (el) => el.spin(900)),
              ),
          )
          .child(
            h_flex()
              .id("agent-usage-settings")
              .size(24)
              .flex_none()
              .items_center()
              .justify_center()
              .rounded(5)
              .cursor_pointer()
              .when(this.showSettings, (el) => el.bg(t.selected))
              .hover((s) => s.bg(t.hover))
              .tooltip(this.showSettings ? "Back to usage" : "Settings")
              .on_click((_e, cx) => {
                this.showSettings = !this.showSettings;
                cx.notify();
              })
              .child(
                svg(`mods/${MOD_NAME}/settings.svg`)
                  .size(13)
                  .flex_none()
                  .text_color(this.showSettings ? t.foreground : t.muted),
              ),
          )
          .when(asPanel || Boolean(p?.overlay), (el) =>
            el.child(
              div()
                .id("agy-detail-close")
                .size(24)
                .flex_none()
                .flex()
                .items_center()
                .justify_center()
                .rounded(5)
                .cursor_pointer()
                .text_color(t.dim)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .tooltip("Close")
                .on_click(() => (asPanel ? hidePanel() : closeOverlay(p.overlay)))
                .child(svg(`mods/${MOD_NAME}/close.svg`).size(12)),
            ),
          ),
      )
      .child(
        this.showSettings
          ? v_flex().id("agent-usage-settings-body").flex_1().min_h(0).overflow_y_scrollbar().p(12).child(v_flex().gap(10).child(this.renderPollCard(t)).child(this.renderDisplayCard(t)).child(this.renderSettings(t)))
          : body,
      );
  }

  hint() {
    const mac = window()?.platform === "macos";
    const mod = {
      cmd: mac ? "⌘" : "Ctrl+",
      ctrl: mac ? "⌃" : "Ctrl+",
      shift: mac ? "⇧" : "Shift+",
      alt: mac ? "⌥" : "Alt+",
      option: mac ? "⌥" : "Alt+",
    };
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
    const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
    return key ? `${key}  commands` : "commands";
  }

  renderProgressBar(pct, t) {
    const clamped = pct === null ? 0 : Math.max(0, Math.min(100, pct));
    const fillW = Math.round((BAR_WIDTH * clamped) / 100);
    return div()
      .w(BAR_WIDTH)
      .h(6)
      .rounded(3)
      .bg(t.border)
      .overflow_hidden()
      .when(fillW > 0, (el) => el.child(div().h(6).w(fillW).rounded(3).bg(barColor(pct, t))));
  }

  // One window per row: label | bar (with the pace mark) | percentage | time left.
  // Hover shows the full reading and the reset date.
  renderUsageRow(bucket, group, t) {
    const live = isBucketLive(bucket);
    const pct = live ? toPercent(bucket) : null;
    const mode = percentMode();
    const pace = live ? paceFraction(bucket) : null;
    // Same Reset setting (Clock / Countdown) as the footer.
    const left = live ? formatResetLabel(bucket, footerPrefs().resetMode) : null;
    const reset = formatDetailReset(bucket.resetTime);
    const tip = [pct === null ? "--%" : `${pct}% ${mode === "used" ? "used" : "left"}`, reset && `resets ${reset}`]
      .filter(Boolean)
      .join(" · ");
    return h_flex()
      .id(`usage-row-${group?.name ?? ""}-${bucket.id || bucket.name}`)
      .flex_none()
      .h(24)
      .gap(10)
      .items_center()
      .tooltip(tip)
      .child(div().w(92).flex_none().truncate().text_size(12).text_color(t.foreground).child(rowLabel(bucket)))
      .child(this.renderPaceBar(pct, pace === null ? null : mode === "used" ? pace : 1 - pace, t))
      .child(
        div()
          .w(38)
          .flex_none()
          .text_right()
          .text_size(12)
          .font_semibold()
          .text_color(barColor(pct, t))
          .child(pct === null ? "--%" : `${pct}%`),
      )
      .child(div().w(66).flex_none().text_right().text_size(11).text_color(t.dim).child(left ?? "--"));
  }

  // Thin bar; the tick marks how much of the window has passed (where usage would be at an even pace).
  renderPaceBar(pct, mark, t) {
    const clamped = pct === null ? 0 : Math.max(0, Math.min(100, pct));
    return div()
      .flex_1()
      .min_w(40)
      .h(10)
      .relative()
      .child(
        div()
          .absolute()
          .top(2)
          .left(0)
          .w_full()
          .h(6)
          .rounded(3)
          .bg(t.border)
          .overflow_hidden()
          .when(clamped > 0, (el) => el.child(div().h(6).w(`${clamped}%`).rounded(3).bg(barColor(pct, t)))),
      )
      .when(mark !== null, (el) =>
        el.child(div().absolute().top(0).left(`${Math.round(mark * 1000) / 10}%`).w(2).h(10).rounded(1).bg(t.foreground).opacity(0.75)),
      );
  }



  renderStatusBar() {
    const t = theme();
    const space = spaces().find((s) => s.active);
    const list = agents();
    const needs = list.filter((a) => a.status === "blocked").length;
    const label = (icon, text) =>
      h_flex().gap(6).items_center().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
    return h_flex()
      .size_full()
      .px(14)
      .gap(16)
      .items_center()
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(11.8)
      .text_color(t.muted)
      .child(label(space?.machine ? "server" : "monitor", space?.machine ?? "This computer"))
      .when(Boolean(space?.branch), (el) => el.child(label("branch", space.branch)))
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(div().size(6).rounded(3).bg(t.dim))
          .child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
          .when(needs > 0, (el) =>
            el.child(div().text_color(t.blocked).child(`· ${needs} ${needs === 1 ? "needs" : "need"} you`)),
          ),
      )
      .child(this.renderCompactBar(t))
      .child(div().flex_1())
      .child(div().id("palette").text_color(t.dim).on_click(() => run("app.palette")).child(this.hint()));
  }

  render(cx) {
    if (!this.isOverlay && store.leader === this && !checking()) {
      const visible = window()?.visible !== false;
      const becameVisible = visible && !this.wasVisible;
      this.wasVisible = visible;
      if (becameVisible && this.isStale(pollMs())) this.refresh(cx, false);
    }

    if (this.mode === "panel") return this.renderDetail(true);
    if (this.mode === "popup") return this.renderDetail(false);
    if (this.mode === "status-bar") return this.renderStatusBar();
    return h_flex()
      .size_full()
      .px(6)
      .items_center()
      .bg(theme().chrome)
      .text_size(11.8)
      .text_color(theme().muted)
      .child(this.renderCompactBar(theme()));
  }
}
