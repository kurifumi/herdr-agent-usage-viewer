<!--
Thanks for the PR! Please read CONTRIBUTING.md first (日本語: CONTRIBUTING.ja.md).
PR title: Conventional Commits style, e.g. "feat: support <agent>" or "fix: ...". It becomes the CHANGELOG entry.
-->

## What & why

<!-- What does this change, and why? Link the Issue if there is one. -->

## Type

- [ ] 🤖 Support for a new agent
- [ ] 🐛 Bug fix
- [ ] 💡 Other (discussed in an Issue first)

## Checklist

- [ ] `npm test` passes
- [ ] Tests added or updated for changes in `model.js`
- [ ] No changes to Herdr itself or its built-in mods
- [ ] Any new setting can be changed from the GUI

### When adding an agent

- [ ] Entry added to `PROVIDERS` (CLI, arguments, parser, icon)
- [ ] Id added to `PROVIDER_ORDER`
- [ ] `Usage: Pause <Label>` / `Usage: Resume <Label>` added to `mod.json`
- [ ] Sample CLI output in `tests/fixtures/` (personal data removed) and parser tests
- [ ] README / README.ja / RECIPE updated
- [ ] 📸 Screenshots attached below (required)

## 📸 Screenshots

<!-- For a new agent: the footer and the Usage panel showing it. For UI changes: before / after. -->
