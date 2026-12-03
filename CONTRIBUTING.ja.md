# コントリビューションについて

[English](CONTRIBUTING.md) | 日本語

関心を持っていただきありがとうございます！🙌

## 🧭 開発方針

この Mod は、次の 3 つを大切にしています。

1. 📊 **フッターと Usage パネルに使用量を見やすく表示すること**
2. 🧩 **Herdr 本体に手を入れないこと**（Herdr 本体や標準 Mod は変更しません）
3. 🎛️ **設定はすべて GUI で変えられること**（ファイルや定数の編集は不要にします）

これ以外の機能を追加する予定はありません。

## ✅ 歓迎します：許可なく PR を出して OK

- 🤖 **まだ対応していないエージェントへの対応**
- 🐛 **不具合の修正**

Issue や事前の相談は不要です。そのまま PR を出してください。

## 💡 機能の要望：まず Issue へ

ほしい機能とその理由を [Issue](https://github.com/kurifumi/herdr-agent-usage-viewer/issues) に書いてください。
対応することもありますが、上の方針から外れるものは、基本的に見送ります。

## 🛠️ PR の出し方

- `main` からブランチを切って PR を出してください。`main` は保護されていて、CI（`npm test`）の通過が必要です。
- PR のタイトルは [Conventional Commits](https://www.conventionalcommits.org/ja/) の形式（`feat: …`、`fix: …`、`docs: …`）で書いてください。PR は Squash でマージされ、タイトルがそのまま CHANGELOG の 1 行になります。
- `model.js` のロジックを変えるときは、`tests/` のテストも追加・更新してください。

### エージェントを追加するとき

- `mods/agent-usage-viewer/model.js` で、次の 2 つを行います。
  - `PROVIDERS` に、実行する CLI、引数、出力の読み取り処理、アイコンを追加します。
  - `PROVIDER_ORDER` に ID を追加します。ここに入っていないと、自動判定で実行されず、一時停止の設定とキャッシュも無視されます。
- `mods/agent-usage-viewer/mod.json` の `palette` に、`Usage: Pause <名前>` / `Usage: Resume <名前>` を追加します。
- その CLI の実際の出力例を `tests/fixtures/` に置き（個人情報は消してください）、読み取り処理のテストを書きます。
- `README.md` と `README.ja.md`（必要なもの・実行するコマンド）、`RECIPE.md` を更新します。
