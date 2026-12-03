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

Please describe what you want and why in an [Issue](https://github.com/kurifumi/herdr-agent-usage-viewer/issues).
It may be picked up, but a request that drifts from the principles above will usually be declined.

## 🛠️ Sending a PR

- Branch off `main` and open a PR. `main` is protected: CI (`npm test`) must pass.
- Write the PR title in [Conventional Commits](https://www.conventionalcommits.org/) style (`feat: …`, `fix: …`, `docs: …`). PRs are squash-merged, and the title becomes the CHANGELOG entry.
- Add or update tests in `tests/` for logic in `model.js`.

### Adding an agent

- Add an entry to `PROVIDERS` in `mods/agent-usage-viewer/model.js`: the CLI to run, its arguments and a parser.
- Add a sample of the CLI's real output to `tests/fixtures/` (remove anything personal) and tests for the parser.
- Update `README.md` and `README.ja.md` (requirements and the commands it runs) and `RECIPE.md`.
