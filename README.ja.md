# Usage Bar & Pane

[English](README.md) | 日本語

Claude Code・Antigravity・GitHub Copilot の使用量を、[Herdr](https://herdr.dev) のフッターに常に表示する Mod です。
フッターにバー、詳細はパネルに。それだけのシンプルな作りです。

![Usage Bar & Pane](preview.png)

<sub>画像の数値はサンプルです。</sub>

## ✨ 特長

### 📊 フッターで使用量がひと目でわかる
![フッター](preview-footer.png)

週枠（Wk）と 5 時間枠（5h）、Copilot は月間枠（Mo）の使用率とリセット時刻を常に表示します。
フッターをクリックすると、詳細を見られる **Usage パネル**が開きます。

<img src="preview-panel.png" alt="Usage パネル" width="340">

### 🎛️ GUI でかんたんカスタマイズ
パネルの 🔧 から設定画面を開けます。ファイル編集は不要です。

- 表示項目の ON/OFF
- 表示スタイル（横棒 / 円 / ドット / 文字 / なし）
- 使用率 ⇄ 残量、時刻 ⇄ 残り時間
- 更新間隔（30 秒〜30 分）
- 監視の一時停止、表示順

<img src="preview-settings.png" alt="設定画面" width="340">

### 🧩 Herdr 本体はそのまま
Herdr 本体と標準 Mod のファイルは変更しません。
やることは「フォルダのコピー」と「レイアウトへの 2 か所の追記」だけです。

> 💡 フッターは標準のステータスバーを、この Mod 版に差し替えて表示します（標準と同じ内容も表示します）。

## 📋 必要なもの

- [Herdr](https://herdr.dev)
- 次の CLI のいずれか（複数可）。ログイン済みであること。
  - `claude`: サブスクリプションでログインしていること（API キーでは表示できません）
  - `agy`
  - `copilot`: [GitHub CLI](https://cli.github.com)（`gh`）も必要です。同じ GitHub アカウントでログインしてください

## 🚀 導入

### 1. Mod をコピー

Herdr のエージェントに頼む場合:

```
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/kurifumi/herdr-usage-bar-and-pane
```

手動の場合:

```sh
cp -r mods/agent-usage-viewer ~/.config/herdr-app/mods/
```

> ⚠️ シンボリックリンクではなく、コピーしてください（変更が反映されなくなります）。

### 2. レイアウトに追記

自分用のレイアウト（例: `~/.config/herdr-app/layouts/my-main.json`）に、次の 2 か所を書き加えます。

**右パネル**: `panel-body` の `children` に追加

```json
{ "id": "usage", "type": "block", "content": { "mod": "agent-usage-viewer", "props": { "panel": true } } }
```

**フッター**: `status` ブロックを置き換え

```json
{ "id": "status", "type": "block", "content": { "mod": "agent-usage-viewer", "props": { "mode": "status-bar" } }, "size": { "px": 28 } }
```

### 🗑️ 元に戻すとき

1. `usage` ブロックを消し、`status` ブロックの `content` を元の値（標準なら `{ "mod": "workspace-status" }`）に戻します。
2. `~/.config/herdr-app/mods/agent-usage-viewer` を消します。

## ⚙️ 設定ファイル（省略可）

表示する CLI を固定したいときは、`~/.config/herdr-app/mods/agent-usage-viewer/config.json` を作ります。

```json
{ "providers": ["claude", "antigravity", "copilot"] }
```

ファイルがなければ、インストール済みの CLI を自動で表示します。

## 🔒 実行するコマンド

この Mod は、次のコマンドを定期的に実行して使用量を読み取ります。ネットワーク通信は各 CLI の中だけで行います。

- `claude -p /usage --output-format json --no-session-persistence --strict-mcp-config --setting-sources ""`
- `agy -p /usage --output-format json`
- `copilot --version`（Copilot CLI があるかの確認。最初の 1 回だけ）、続けて `gh api /copilot_internal/user`

> ⚠️ Copilot CLI はセッションを始めずに使用量を出す方法がないため、プレミアムリクエストの枠（Copilot の `/usage` の「Plan」）を `gh` 経由で GitHub から読み取ります。この取得先は公開 API ではないため、GitHub 側の変更で動かなくなる可能性があります。プレミアムリクエストは消費しません。

## 🛠️ 開発

```sh
npm test   # Node 22 以降
```

細かい仕様は [RECIPE.md](RECIPE.md) にまとめています。

## 🤝 コントリビューション

エージェントへの対応と不具合の修正は、PR を歓迎します。機能の要望は、まず Issue を立ててください。詳しくは [CONTRIBUTING.ja.md](CONTRIBUTING.ja.md) を見てください。

## 📄 ライセンス

[MIT](LICENSE)
