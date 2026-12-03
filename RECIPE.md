# Usage Bar & Pane

Simple by design: a usage bar in your footer, the details in a pane.

A Herdr mod that monitors Claude Code (`claude`), Antigravity (`agy`) and GitHub Copilot (`copilot`, read through `gh`) usage quotas (5-hour and weekly windows, including per-model weekly windows, and Copilot's monthly premium-request quota) and displays them as a docked right-hand panel, a command-palette overlay popup, or a compact footer status bar. Clicking the compact bar toggles the usage panel (or opens the detail popup when the layout has no usage block); all open copies share live state and a single background poller (interval chosen in the settings view, default 60 s). Which providers are shown is set in `config.json` next to `main.js`; without it, every installed CLI is shown.

![Usage Bar & Pane](preview.png)

## What you see

- **Panel view (default, 360px wide, docked on the right):**
  - Rounded outer card (`10px` radius, `1px` `border`, `background` fill) matching Herdr's shipped `Files` and `Changes` panels.
  - **Header (`42px` high, `14px` horizontal padding, bottom `1px` `border`):** provider icon (`15×15`: `icons/claude.svg`, `icons/antigravity.svg` or `icons/copilot.svg` when exactly one provider is shown, otherwise the bundled three-bar `usage.svg` tinted `muted`), bold title (`13px`, `"Usage"` in panel mode; in popup mode `"Claude Usage"` / `"Antigravity Usage"` / `"Copilot Usage"` for one provider, `"Agent Usage"` for several), last-fetched clock (`HH:MM:SS`, `11px`, `dim`), a `24×24` refresh icon button (`refresh.svg`, `13px`, `muted`, `hover` fill, tooltip `Refresh`; while loading the icon turns `working`, spins every `900 ms` and ignores clicks), and a `24×24` close button (`close.svg`, `12px`, `dim`, `hover` fill, tooltip `Close`): in panel mode it hides the docked panel (`layout.hide`, the same as `Toggle Usage panel`), in popup/overlay mode it closes the popup.
  - **Scrollable body (`12px` horizontal and `10px` vertical padding, `10px` gap):**
    - Providers in order (config order, else `claude`, `antigravity`, then `copilot`), each a section with no card: its heading row, an error banner if its last refresh failed, then, per group, a subheading when the provider has more than one group (`11px` medium `muted`, `4px` top padding, the group name as `agy` gives it, e.g. `Gemini Models`) followed by one `24px` row per quota window, `Weekly` windows first, then `5-hour`, then `Monthly`, the same order as the footer, with model-specific windows (`Weekly · Fable`) last (`orderBuckets`). Sections are `10px` apart with a `1px` `border` line between providers. Claude Code is one group with buckets `Current session` (`5h`), `Current week (all models)` (`7d`) and one `Current week (<model>)` per model-specific line; Antigravity groups come from `agy -p /usage --output-format json` (e.g. `Gemini Models`, `Claude and GPT models`), Gemini first. Copilot is one group `Copilot` with one bucket `copilot-monthly` (`monthly`, label `Monthly`) from `quota_snapshots.premium_interactions` of `gh api /copilot_internal/user` (`percent_remaining`, else `remaining / entitlement`; reset `quota_reset_date_utc`); an unlimited quota gives no row. The pace tick of a monthly window counts from one calendar month before its reset.
    - Each row, left to right (`10px` gap):
      - Label (`92px`, `12px` `foreground`, truncated), from `rowLabel`: `Weekly` / `5-hour`, plus ` · <model>` for a model-specific window (`Weekly · Fable`). The group is shown by its subheading, not in the label. Group descriptions and bucket messages are not shown.
      - Bar (fills the rest, `6px` high, `3px` radius, `border` track, threshold-colored fill) with a pace tick: `2×10px`, `foreground` at 75% opacity, at `paceFraction` (share of the 5h / 7d window already passed; mirrored in `Remaining` mode). Usage right of the tick means the window will run out at this pace.
      - Percentage (`38px`, right-aligned, `12px` semibold, threshold-colored, no suffix; `--%` once the reset time has passed).
      - Reset (`66px`, right-aligned, `11px` `dim`), from `formatResetLabel` with the Display › Reset setting, the same as the footer: `Clock` shows `00:20` (5-hour) / `12/8 23:00` (others), `Countdown` shows `13m` / `1h 24m` / `4d 22h`; `--` when unknown or past.
      - Hover tooltip: `15% used · resets 12/4 00:20 (13m)` (`left` in `Remaining` mode).
    - Error banner (`blocked` / `ansi1` text and border on `raised`), per provider (`<Label>` is `Claude`, `Antigravity` or `Copilot`): `"<Label>: Failed to refresh usage. Showing cached values."` or `"<Label>: CLI not found (<bin>)"` (Copilot: `(copilot / gh)`).
    - No provider at all: `"No agent CLI found (claude / agy / copilot). See README to configure providers."`
- **Popup / overlay view (`450×480`, root `460px` high, `popover` fill):** Same header and scrollable body as the panel view, with the popup title above and a `×` close button.
- **Compact status bar view (`props: { mode: "status" }` or `{ mode: "status-bar" }`):**
  - Inline pill (`6px` horizontal padding, `2px` vertical padding, `4px` radius, `10px` gap, `hover` fill on pointer over). It always starts with the `13×13` `usage.svg` icon (`muted`, `foreground` while the panel shows), so it stays clickable with every provider paused. Then per watched provider (paused ones are left out), separated by a `dim` `|`: `13×13` provider icon, `Wk:` + `44×6` bar + percentage, `/`, `5h:` + `44×6` bar + percentage + `(HH:MM)` reset clock. Each provider shows only the windows it has (`PROVIDERS[id].windows`): Claude and Antigravity `Wk` and `5h`, Copilot `Mo:` + bar + percentage. The Wk/5h/Mo values are the first `weekly`, `5h` and `monthly` buckets of the provider's first group (Claude: `Current week (all models)` and `Current session`; Antigravity: the Gemini group; Copilot: `copilot-monthly`). A provider whose CLI is missing shows its icon and `not installed` in `dim`. With no provider: `…` while detecting, else `No agent CLI found`.
  - `mode: "status-bar"` wraps the compact pill inside a full `workspace-status`-compatible bar (machine icon/name, git branch, agent count + blocked count, usage pill, command palette shortcut hint).

## How it behaves

- **Thresholds (Display › Percentage = `Used`, default):**
  - `< 60%` used: `done` / `ansi2` / `accent` (normal)
  - `60%–84%` used: `ansi3` / `working` (warning)
  - `>= 85%` used: `blocked` / `ansi1` (critical)
  - With `Remaining`, thresholds mirror (`<= 15%` critical, `<= 40%` warning, `> 40%` normal).
- **Providers & config:**
  - `${appHome()}/mods/agent-usage-viewer/config.json`, e.g. `{ "providers": ["claude", "antigravity"] }`, read at the start of every polling round, so edits apply on the next poll or Refresh. Unknown ids and duplicates are dropped; a missing or broken file, or one with no known id, means auto-detect.
  - Auto-detect runs every CLI and shows those that start (ok or failed); a CLI that cannot start is hidden. A provider named in the config is always shown, with `CLI not found` if it cannot start.
- **Settings view:**
  - A `24×24` wrench button (`settings.svg`, `13px`; `selected` fill while open; tooltip `Settings` / `Back to usage`) after the refresh button swaps the panel/popup body for three settings cards (per copy, not shared), `10px` apart. First, title `Update` with one `30px` row `Interval`: a dropdown trigger on the right (`22px` high, `raised` fill, `border`, `11.5px` label `30 sec` / `1 min` / `2 min` / `5 min` / `10 min` / `30 min`, then a `9px` `muted` `▼`) that opens a `Popover` anchored `top_right` (so the list drops below it): a `surface` list with `border` and shadow, one `24px` row per option, the current one in `selected` fill, choosing one saves it and closes the list. Second, title `Display` with one row `Percentage`: a segmented control `Used | Remaining` (same look as `Style`), saved as `setShared("agent-usage-viewer.display", { percent: "used" | "remaining" })` (default `used`, anything else means `used`). It applies to the panel, popup and footer: the percentage shown, the panel label (`9% used` / `91% left`), the gauges and the colour thresholds. Third, title `Footer`, then three groups separated by a `1px` `border` line. Each group is a parent row (`12.5px` medium) and three child rows (`12px` `muted`, indented `22px`), each `30px` high with a `24×14` switch on the right; the whole row is clickable. Rows: `Wk (weekly limit)` › `Label (Wk:)`, `Percentage`, `Reset date & time`; `5h (session limit)` › `Label (5h:)`, `Percentage`, `Reset time`; `Mo (monthly limit)` › `Label (Mo:)`, `Percentage`, `Reset date & time`. A child row of a parent that is off shows at 40% opacity and does nothing.
  - Stored with `setShared("agent-usage-viewer.footer", { weekly: { show, label, percent, reset }, fiveHour: { show, label, percent, reset }, monthly: { show, label, percent, reset }, style, resetMode })` and read through `parseFooterPrefs`; defaults (`FOOTER_DEFAULTS`) are the original look: weekly `{ show: true, label: true, percent: true, reset: false }`, fiveHour all `true`, monthly like weekly (`reset: false`).
  - `Style` row at the top of the card: a segmented control `Bar | Pie | Dot | Text | None` (`raised` track, `selected` fill on the current one), saved as `style` in the same shared value (default `bar`). It changes only the footer gauge; the panel keeps its wide bars.
  - `Reset` row in the `Display` card, under `Percentage`: a segmented control `Clock | Countdown`, applying to the footer and the panel alike (`formatResetLabel`). It is still saved as `resetMode` in the footer's shared value (default `clock`), so earlier choices carry over. `Clock` shows `00:20` (5h) and `12/8 23:00` (weekly); `Countdown` shows `5d 0h` / `1h 52m` / `12m`.
    - `bar`: the `44×6` bar.
    - `pie`: `svg("mods/agent-usage-viewer/pie/pie-<n>.svg")` at `12×12`, tinted with the threshold colour. The 21 images (`n` = 0, 5 … 100) come from `scripts/gen-pies.mjs` (track = `currentColor` at 25%, wedge clockwise from 12 o'clock). `pieStep` rounds to 5, with anything above 0 at least 5; gpui cannot draw arbitrary shapes, hence images.
    - `dot`: five `6×6` round dots, `2px` apart: `filledCells(pct)` of them in the threshold colour, the rest `border`.
    - `none`: no gauge; the window shows only its tag, percentage and reset (whichever are on).
    - `text`: five cells (`■` filled in the threshold colour, `□` empty in `dim`). Dot and text share `filledCells`: anything above 0 fills at least one cell.
  - Footer per provider: icon, then each shown window as its tag `Wk:` / `5h:` (if `label` is on) + gauge, the percentage if on (no colour of its own: it takes the footer's text colour, `muted` like `This computer`, so it follows the theme; `dim` when unknown), and the reset in parentheses (`10.5px`, `dim`; the footer text is `11.8px`) if on (`formatResetLabel`, same as the panel); windows separated by `/`. With both windows off, only the provider icon shows.
- **Display order:**
  - With two or more providers, each panel heading has `↑` / `↓` buttons (`20×20`, `11px`, `muted`; `border` colour and no click at the ends). A click swaps the provider with its neighbour and saves `mergeOrder(saved, moved)` with `setShared("agent-usage-viewer.order", [...ids])`: providers not shown right now keep their saved place.
  - Footer, panel and popup (title and header icon included) all use `orderProviders(store.providers, parseOrder(shared("agent-usage-viewer.order")))`: saved order first, then any provider it doesn't name in its usual order (config order, else `claude`, `antigravity`).
- **Watch switch (per provider):**
  - Each provider in the panel has a heading row: `14×14` icon, name (`12.5px` semibold), `Paused` (`11px` `dim`) when paused, and on the right a `24×14` switch with no label (tooltip only) (track `done` when on, `border` when off; `10px` knob). Clicking it pauses or resumes that provider.
  - Palette: `Usage: Pause <Label>` / `Usage: Resume <Label>` send `agent-usage-viewer.pause-<id>` / `resume-<id>`. They are idempotent on purpose: a command can reach several copies, and a stale copy from an earlier build may still be listening.
  - A paused provider's CLI is never run (poll, Refresh or auto-detect). It stays listed even in auto-detect so it can be resumed; the panel shows only its heading row (icon, name, a `11px` `dim` `Paused`, ↑/↓, switch) with no rows or banner, it is left out of the footer, and no error banner shows for it. Resuming fetches at once.
  - Stored with `setShared("agent-usage-viewer.watch", { [id]: false })` and re-read at the start of every round.
- **Polling & synchronization:**
  - One persistent copy is the leader (`shouldLead`: no live leader, or only a popup leads and this copy stays). It checks every `10,000 ms` while `window()?.visible !== false` and runs a round when `pollDue` says so: the chosen interval (`shared("agent-usage-viewer.poll")`, one of `30,000 / 60,000 / 120,000 / 300,000 / 600,000 / 1,800,000` ms, anything else means `60,000`) has passed since the later of the last round's start (success or not) and the oldest watched provider's `fetchedAt`. So a failing or missing CLI is retried once per interval, not on every tick. Becoming visible again uses the same test. A round runs the enabled providers' CLIs one after another (never in parallel), re-reading the watch switches before each.
  - A forced refresh (Refresh, Resume) asked for while a round runs is kept (`pendingForce`) and run when that round ends.
  - CLI output and the cache go through `normalizeUsage` (strings only, at most 20 groups / 20 buckets, `remaining` clamped to 0–1; a cache in another shape is not restored).
  - Successful results are cached per provider in `localStorage` under `agent-usage-viewer.usage.v2.<id>` (failed refreshes keep the previous values) and broadcast to all open copies (panel, compact bar, popup) through a shared Promise waiter so every view updates immediately without duplicate CLI runs.
- **Interactions:**
  - Clicking the compact footer pill toggles the usage panel like Files / Changes: `panelToggle(layout())` finds a stack holding a block of this mod (`panel-body` → `usage`); closed or showing another child → `layout.select {stack, child}` then `layout.show {id: <stack's parent>}`; already showing → `layout.hide`. While it shows, the pill has a `selected` background and the tooltip says `Hide usage panel`. With no such block in the layout, the click opens the `450×480` detail popup via `openOverlay`.
  - Palette `Toggle Usage panel` sends `agent-usage-viewer.toggle-panel` to every shown copy's `nextCommand()`; toggles within 300 ms of the last one are ignored so several copies act once.
  - The stock `tabs` mod remembers the open panel per space only for `files` / `changes`: switching spaces closes the usage panel.
  - Clicking **Refresh** requests a forced refresh (`10s` throttle bypassed) on the leader copy and spins the refresh icon (`900 ms` rotation).
  - Clicking `×`, pressing `Esc`, or clicking outside closes the popup.
  - Opening `"Usage Bar & Pane"` from the command palette launches the mod as an overlay.

## Built from

- **Mod folder:** `mods/agent-usage-viewer/`
  - `mod.json`: `"place": "none"` (no automatic split; the layout places it), with two `"palette"` entries: `Toggle Usage panel` (`agent-usage-viewer.toggle-panel`) and `Usage Bar & Pane` (`mod.open { "name": "agent-usage-viewer" }`, the popup).
  - Layout: `{ "id": "usage", "type": "block", "content": { "mod": "agent-usage-viewer", "props": { "panel": true } } }` in `panel-body`, and the `status` block's content replaced by `{ "mod": "agent-usage-viewer", "props": { "mode": "status-bar" } }`.
  - `model.js`: pure logic with no herdr imports, tested by `npm test` (`tests/`): CLI parsing (`parseClaudeUsage`, `parseClaudeReset`, `parseAgyUsage`, `parseCopilotUsage`, `normalizeUsage`, `classifyExecError`), providers and config (`PROVIDERS`, `PROVIDER_ORDER`, `parseConfig`, `applyResults`, `providersToRun`), polling (`oldestFetchedAt`, `pollDue`, `POLL_OPTIONS`, `parsePollMs`), what to show (`footerBuckets`, `footerView`, `isBucketLive`, `severity`, `panelToggle`), settings (`parseWatch`, `parseOrder`, `orderProviders`, `moveProvider`, `mergeOrder`, `parseFooterPrefs`, `setFooterPref`, `setFooterField`, `parsePercentMode`) and the percent/time formatters.
  - `config.example.json`: `{ "providers": ["claude"] }`; the real `config.json` is git-ignored.
  - `main.js`: single `View` class (`AgentUsageViewer`) supporting four `props()` roles:
    - default / `{ panel: true }` / `{ mode: "panel" }` — docked panel
    - `{ detail: true }` or `{ overlay: "<id>" }` — popup / overlay detail view
    - `{ mode: "status" }` or `{ compact: true }` — compact footer pill only
    - `{ mode: "status-bar" }` — full workspace status bar replacement with the compact pill
  - `refresh.svg`, `settings.svg`, `close.svg`, `usage.svg`: bundled icons tinted via `svg(...)`.
- **Herdr APIs used:** `shared`, `setShared`, `layout`, `nextCommand`, `exec`, `home`, `appHome`, `readTextFile`, `checking`, `props`, `theme`, `window`, `openOverlay`, `closeOverlay`, `localStorage`, plus `spaces`, `agents`, `keys`, `run` for the optional `status-bar` mode.
- **External commands executed:** `claude -p /usage --output-format json --no-session-persistence --strict-mcp-config --setting-sources ""` and `agy -p /usage --output-format json` (each with fallback to `${home()}/.local/bin/<bin>`, `25,000 ms` timeout). Copilot: `copilot --version` until it is found once (`detect`; not found = missing), then `gh api /copilot_internal/user` (an endpoint GitHub serves to Copilot clients, not a public API; it uses no premium requests). Copilot CLI's own `/usage` is interactive only: `copilot -p /usage` is sent to the model as a prompt and costs a premium request. Claude's usage lines are English text in the JSON `result` field, e.g. `Current session: 1% used · resets Dec 4 at 12:19am (Asia/Tokyo)`. No direct HTTP calls from JS; network access happens inside the CLIs.
- **Shipped assets referenced:** `icons/claude.svg`, `icons/antigravity.svg`, `icons/copilot.svg` (a one-colour glyph, drawn with `svg(...)` in `foreground`: `tint: true`), and `mods/workspace-chrome/{server,monitor,branch}.svg` only in `mode: "status-bar"`.

## Watch out

- **Never call `cx.notify()` synchronously inside `render(cx)`:** `gpui-kit` throws when `cx.notify()` is called during `render`. Because visibility-resume refreshes are triggered from `render(cx)`, `refresh()` must call `cx.notify()` only inside `cx.spawn(async (cx) => ...)` and wrap `cx.spawn` in `try/catch`; otherwise `loading` gets permanently stuck at `true` after the first hide/show cycle.
- **Explicit height on `kind: "popup"` overlays:** Herdr popups size to their content. Using `.size_full()` with a `.flex_1().min_h(0).overflow_y_scrollbar()` body collapses the scroll region to `0px` so only the `42px` header renders. Always give the popup root an explicit height (`.w_full().h(460)`) and `.flex_none()` on cards inside the scroll container.
- **Guarding `loading` across overlay close:** Cancelling a view's task leaves its promise pending without running `finally`. Always delegate refreshes to the persistent leader copy and check `store.task && !store.task.is_done()` before skipping a refresh.
- **Unset reset timestamps:** Unused buckets can return `1970-01-01T00:00:00Z`. Guard `d.getUTCFullYear() <= 1970` so epoch dates are hidden.
- **Claude output is text, not data:** `claude -p /usage` puts human-readable English in `result`. A wording change breaks parsing; the mod then shows the failure banner with cached values rather than guessing. An API-key login prints no usage lines and is treated as failed.
- **Reset times have no year:** `Dec 4 at 12:19am` is read as this year (next year if more than a day in the past); a time alone (`3pm`) is today, or tomorrow if already past. The `(Asia/Tokyo)` suffix is ignored and the time is taken as local.
- **Always pass `--no-session-persistence --strict-mcp-config --setting-sources ""`:** without them every poll saves a Claude session to disk and starts the user's hooks, plugins and MCP servers (about 4 s instead of about 1.5 s). Do not use `--bare`: it switches `/usage` to API-cost output with no usage lines.
- **Exec errors:** Herdr rejects with "cannot run <bin>: No such file or directory" when the CLI is missing and "<bin> took longer than N s and was stopped" on timeout. Only the first means missing; only then retry at `~/.local/bin/<bin>`.
- **Footer never shows old numbers as current:** a provider whose last refresh failed is drawn at 45% opacity with a red `!`; a bucket whose reset time has passed shows `--%`.
- **`exec` rejects on timeout too:** a rejection mentioning a timeout is a failed fetch, not a missing CLI.
- **`localStorage` is per props:** the footer copy (`mode: "status-bar"`) and the panel copy (`panel: true`) do not see each other's `localStorage`. Anything one copy sets and another reads (the watch switches) must go through `shared()` / `setShared()`.
- **Loops on `nextCommand()` must use `cx`** after each command: an old build's loop otherwise survives a reload and keeps taking commands.
- **Install by copying, not symlinking:** Herdr's hot reload does not see edits made through a symlinked mod folder, and `config.json` changes do not restart the module, which is why the config is re-read every round.
- **Setup assumption:** `claude` (logged in with a subscription), `agy` (logged in) and/or `copilot` with `gh` (logged in to the same GitHub account) on `PATH` or in `~/.local/bin/`.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/agent-usage-viewer` exits with `check passed`.
- `npm test` passes.
- Without `config.json`, on a machine with only `claude`: the panel shows a `Claude` section with rows `Weekly`, `5-hour` and any `Weekly · <model>`, with the Claude icon in the header.
- With `{ "providers": ["claude", "antigravity"] }` and no `agy`: the panel adds `Antigravity: CLI not found (agy)` and the footer shows a second pill with `not installed`.
- On a machine with `agy`: the panel displays all model groups (`Gemini Models`, `Claude and GPT models`, etc.), progress bars, reset times, and each group's model list. The overall description `agy` returns ("Within each group, models share a weekly limit…") is not shown.
- Clicking **Refresh** spins the indicator and updates the timestamp and bars across all open copies.
- Clicking the footer pill opens the usage panel where Files / Changes show, highlights the pill, and a second click hides it; **Toggle Usage panel** in the palette does the same.
- Without a `usage` block in the layout, clicking the compact bar (or running **Usage Bar & Pane** from the command palette) opens a full-height (`460px`) scrollable detail popup that closes via `×`, `Esc`, or outside click.
- Hiding and re-showing the Herdr window after longer than the chosen interval resumes automatic polling without locking the refresh state.
- With a CLI that fails (e.g. logged out), it is run once per chosen interval, not every 10 s.
