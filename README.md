# Usage Bar & Pane

English | [日本語](README.ja.md)

A [Herdr](https://herdr.dev) mod that keeps your Claude Code and Antigravity usage in the footer.
Simple by design: a usage bar in your footer, the details in a pane.

![Usage Bar & Pane](preview.png)

<sub>Screenshots use sample values.</sub>

## ✨ Features

### 📊 Usage at a glance in the footer
![Footer](preview-footer.png)

Shows the weekly (Wk) and 5-hour (5h) usage and their reset times, all the time.
Click the footer to open the **Usage panel** with the details.

<img src="preview-panel.png" alt="Usage panel" width="340">

### 🎛️ Easy customization from the GUI
Open the settings with 🔧 in the panel. No files to edit.

- Show or hide each item
- Gauge style (bar / pie / dots / text / none)
- Used ⇄ remaining, clock ⇄ countdown
- Update interval (30 sec to 30 min)
- Pause watching a provider, change the order

<img src="preview-settings.png" alt="Settings" width="340">

### 🧩 Herdr itself stays untouched
No file of Herdr or its built-in mods is changed.
All it takes is copying a folder and adding two entries to your layout.

> 💡 The footer replaces the standard status bar with this mod's version (which also shows what the standard one does).

## 📋 Requirements

- [Herdr](https://herdr.dev)
- One or both of these CLIs, logged in:
  - `claude`: logged in with a subscription (an API key has no usage to show)
  - `agy`

## 🚀 Install

### 1. Copy the mod

Ask an agent in Herdr:

```
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/kurifumi/herdr-usage-bar-and-pane
```

Or by hand:

```sh
cp -r mods/agent-usage-viewer ~/.config/herdr-app/mods/
```

> ⚠️ Copy the folder; don't symlink it (Herdr won't pick up changes).

### 2. Add it to your layout

In your own layout (e.g. `~/.config/herdr-app/layouts/my-main.json`), add these two entries.

**Right panel**: add to the `children` of `panel-body`

```json
{ "id": "usage", "type": "block", "content": { "mod": "agent-usage-viewer", "props": { "panel": true } } }
```

**Footer**: replace the `status` block

```json
{ "id": "status", "type": "block", "content": { "mod": "agent-usage-viewer", "props": { "mode": "status-bar" } }, "size": { "px": 28 } }
```

### 🗑️ Uninstall

1. Remove the `usage` block and set the `status` block's `content` back (the standard one is `{ "mod": "workspace-status" }`).
2. Delete `~/.config/herdr-app/mods/agent-usage-viewer`.

## ⚙️ Config file (optional)

To fix which CLIs are shown, create `~/.config/herdr-app/mods/agent-usage-viewer/config.json`:

```json
{ "providers": ["claude", "antigravity"] }
```

Without it, every installed CLI is shown.

## 🔒 Commands it runs

The mod reads usage by running these commands on a timer. Network access happens only inside each CLI.

- `claude -p /usage --output-format json --no-session-persistence --strict-mcp-config --setting-sources ""`
- `agy -p /usage --output-format json`

## 🛠️ Development

```sh
npm test   # Node 22 or later
```

The detailed spec is in [RECIPE.md](RECIPE.md).

## 🤝 Contributing

Agent support and bug fixes are welcome as PRs. For feature requests, open an Issue first. See [CONTRIBUTING.md](CONTRIBUTING.md).

## 📄 License

[MIT](LICENSE)
