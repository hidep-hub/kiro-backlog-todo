# backlog-dashboard（ダッシュボード本体）

`~/.kiro/backlog/*.backlog.md` をリアルタイムにかんばんボード表示するローカルサーバ。

**インストール・アンインストール・設定・セキュリティ上の注意は、リポジトリルートの
[README.md](../README.md) を参照。** ここには開発時のメモだけ置く。

## 単体で起動する

```powershell
cd backlog-dashboard
npm install
node server.js
```

`config.json` が無いと起動時に即クラッシュする（`config.example.json` からコピーする）。
`backlogDir` のディレクトリが存在しない場合も起動直後に例外になるため、先に作っておく。

## ファイル構成

| ファイル | 役割 |
|---|---|
| `server.js` | HTTPサーバ / mdパーサ / REST API / WebSocket / ファイル監視 |
| `config.example.json` | 設定の雛形（実体の `config.json` は git 管理外） |
| `public/index.html` | 画面の骨組み |
| `public/app.js` | ボード描画・ドラッグ&ドロップ・モーダル・検索パレット |
| `public/style.css` | スタイル |

## 開発時のメモ

- `config.json` は**起動時に一度だけ**読み込まれる。カラム定義やプロジェクト追加を編集したら再起動する
- md の書式仕様は `steering/backlog-hub-rules.md` が正。パーサ（`parseBacklogFile`）とセットで直す
- `fs.watch` は `backlogDir` 直下のみ監視。サブディレクトリ（`archive/` `decisions/`）は監視対象外
- 状態値は `config.json` の `columns[].match` から許可リストが作られる。ここに無い値は API が 400 で弾く
- ID書式は `[A-Z]{2}-\d{3}` 固定（`_counter.md` の採番もこの前提）
- カラム（`.column-body`）の高さは、`.board`の`height`（ヘッダー高さ`--header-h`とフッター高さ`--statusbar-h`から算出）に対して`flex:1`で追従する。タスク数に関わらずヘッダー〜フッターの間いっぱいに揃う（KT-179）。ページ全体が縦スクロールしないよう、100vh等のマジックナンバーで高さを決めるのは避け、実測CSS変数を使うこと
