# Contributing

English | [日本語](CONTRIBUTING.ja.md)

Thanks for your interest! 🙌

## 🧭 Principles

This mod sticks to three things:

1. 📊 **Show usage clearly in the footer and the Usage panel.**
2. 🧩 **Never modify Herdr itself.** (No changes to Herdr or its built-in mods.)
3. 🎛️ **Every setting can be changed from the GUI.** (No editing files or constants.)

Features outside these are not planned.

## ✅ Welcome: open a PR without asking

- 🤖 **Support for an agent that isn't supported yet**
- 🐛 **Bug fixes**

No issue or permission needed. Just send the PR.

## 💡 Feature requests: open an Issue first

Please describe what you want and why in an [Issue](https://github.com/kurifumi/herdr-usage-bar-and-pane/issues).
It may be picked up, but a request that drifts from the principles above will usually be declined.

## 🛠️ Sending a PR

- Branch off `main` and open a PR, filling in the checklist of the PR template. `main` is protected: CI (`npm test`) must pass.
- Write the PR title in [Conventional Commits](https://www.conventionalcommits.org/) style (`feat: …`, `fix: …`, `docs: …`). PRs are squash-merged, and the title becomes the CHANGELOG entry.
- Add or update tests in `tests/` for logic in `model.js`.

### Adding an agent

- In `mods/agent-usage-viewer/model.js`:
  - add an entry to `PROVIDERS`: the CLI to run, its arguments, a parser and an icon;
  - add its id to `PROVIDER_ORDER`. Without it, auto-detection skips the agent, and its pause switch and cache are ignored.
- Add `Usage: Pause <Label>` / `Usage: Resume <Label>` to the `palette` in `mods/agent-usage-viewer/mod.json`.
- Add a sample of the CLI's real output to `tests/fixtures/` (remove anything personal) and tests for the parser.
- Update `README.md` and `README.ja.md` (requirements and the commands it runs) and `RECIPE.md`.
- 📸 **Attach screenshots to the PR (required).** The maintainer may not have that agent, so screenshots are the only way to see it working. Include:
  - the footer showing the new agent's usage;
  - the Usage panel showing its card(s).
