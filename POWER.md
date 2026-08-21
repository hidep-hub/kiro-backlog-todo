---
name: "kiro-backlog-todo"
displayName: "Kiro Backlog TODO (Markdownかんばんダッシュボード)"
description: "Markdownで書いたバックログ(~/.kiro/backlog/*.backlog.md)を、リアルタイム更新のかんばんボードとして表示するPower。人間はブラウザでドラッグ操作、KiroはmdとREST API経由で同じタスクを読み書きする。ID自動採番・Epic親子タスク・今日やる/今週やるレーン・実行中フラグ・完了アーカイブ・決定記録(ADR)の運用ルールを含む。"
keywords: ["kiro-backlog-todo", "backlog", "バックログ", "かんばん", "kanban", "タスク管理", "TODO", "ダッシュボード", "dashboard", "チケット", "Epic", "今日やる", "決定記録", "ADR", "backlog.md"]
author: "信濃 英彦（伴奏支援 Kiro）"
---

# Kiro Backlog TODO Power

タスク管理の実体を **Markdown ファイル** に置き、それを人間（ブラウザのかんばんボード）と
Kiro（md直読み + REST API）の両方から操作する Power。

md が単一の真実なので、Git で差分が追え、grep で検索でき、AI がタスクの経緯を
理解したまま作業を再開できる。

## 3層構成

```mermaid
flowchart LR
  MD["📄 ~/.kiro/backlog/<br/>*.backlog.md<br/>（単一の真実）"]
  Kiro["🤖 Kiro"]
  Server["⚙️ backlog-dashboard/server.js<br/>パーサ + REST API + WebSocket"]
  Browser["🖥️ ブラウザ<br/>かんばんボード"]

  MD -->|fs.watch| Server
  Server -->|WS broadcast| Browser
  Browser -->|REST API| Server
  Server -->|md書き換え| MD
  Kiro -->|文脈把握のため直読み| MD
  Kiro -->|状態変更は REST API| Server
```

- **データ層（ユーザー単位）**: `~/.kiro/backlog/` 配下の md。プロジェクトごとに1ファイル
- **サーバ層（1ユーザー1プロセス）**: `server.js` が `localhost:3333` で待受。md をパースして
  WebSocket で配信し、REST API で書き戻す
- **ルール層（ステアリング）**: `~/.kiro/steering/backlog-hub-rules.md`。md の書式規約と
  Kiro の運用作法。**これが無いと Kiro が書式を崩してボードが壊れる**

## Kiro としての振る舞い（重要）

### タスクIDで指示されたとき（★最優先）

ユーザーが「**KT-030 やって**」「**BL-012 やろう**」のように**タスクIDで指示した場合**、
最初の応答で必ず以下を実行する。後回し厳禁。

1. バックログからそのタスクの説明欄を読む
2. ステータスが「未着手」なら「進行中」へ変更（`POST /api/update-status`）
3. そのタスクに「実行中」フラグを立てる（`POST /api/toggle-running`, `value: true`）
4. 説明欄に引き継ぎファイル（`docs/plans/*.md` 等）のパスがあれば自動で読み込む
5. 内容に従ってコンテキストを復元し、作業を開始する

確認フェーズ・計画フェーズであっても、IDで指示された時点でフラグを立てる。
引き継ぎファイルの読み込みや内容報告より前に API を叩く。

### 状態を変えるとき

- **まず `GET /api/health` で起動確認する**（200 なら API 経由、接続エラーなら直接md編集）
- **API 呼び出し後はレスポンスを確認してから成功を報告する**（`200` + `{"ok":true}` を見るまで
  「変更しました」と言わない）
- PowerShell から**日本語を含むボディ**を送るときは `Invoke-Utf8RestMethod` ヘルパーを**最初から**使う
  （通常の `Invoke-RestMethod` は多バイト文字を ANSI で送るため `?` に化けて 400 になる）

### md を直接編集するとき

`~/.kiro/steering/backlog-hub-rules.md` の書式規約に厳密に従う。特に:

- タスク見出しは `### [ID] 件名` — **角括弧必須**
- セクション見出しは `## 🔥` / `## 💡` / `## ✅` — **絵文字で判定される**
- フィールドは `- キー: 値` — **太字禁止**
- 完了時は `完了日` と `完了ts` を必ず付ける

### 完了させるとき

1. ステータスを「完了」に変更（実行中・今日やるフラグは自動解除される）
2. h3単発タスクなら、ブロックを削除して完了テーブルに1行追加
3. h4子タスクなら、**ブロックは `状態:完了` のまま残す**（親Epicの進捗集計に必要）。完了テーブルには追加しない
4. 詳細は `archive/<project>.archive.md` へ退避
5. 検討を伴ったチケットなら `decisions/<ID>.md` に決定記録を書く

## パッケージ構成

```
kiro-backlog-todo/
├─ POWER.md                       # このファイル
├─ README.md                      # 導入・設定・セキュリティ注意
├─ TUTORIAL.md                    # 触って覚えるチュートリアル
├─ setup.ps1                      # 導入 / 更新 / アンインストール（冪等）
├─ start-dashboard.vbs            # コンソール窓なし起動ランチャー
├─ steering/backlog-hub-rules.md  # md書式ルール（~/.kiro/steering へ配置）
├─ templates/                     # バックログ / アーカイブ / 決定記録 / tasks.json 雛形
├─ scripts/Invoke-Utf8RestMethod.ps1
└─ backlog-dashboard/             # server.js / config.example.json / public/
```

## 導入

```powershell
# 1) Power置き場へ clone
New-Item -ItemType Directory -Path "$env:USERPROFILE\.kiro\powers" -Force | Out-Null
cd "$env:USERPROFILE\.kiro\powers"
git clone https://github.com/hidep-hub/kiro-backlog-todo.git

# 2) セットアップ（依存導入 → backlog置場作成 → config生成 → steering配置 → 起動）
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.kiro\powers\kiro-backlog-todo\setup.ps1" -Autostart
```

導入後 http://localhost:3333 でボードが開く。
`setup.ps1` は既存の `config.json` / ステアリングを上書きしない（`-Force` 指定時のみ `.bak` を取って置換）。

## アンインストール

```powershell
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.kiro\powers\kiro-backlog-todo\setup.ps1" -Uninstall
```

常駐停止＋スタートアップ登録解除＋ステアリング／ヘルパーの撤去（いずれもバックアップを取ってから）。
**`~/.kiro/backlog` 配下のバックログmdは絶対に削除しない**（ユーザーのデータそのもののため）。

## 動作要件

- Windows（ワークスペース起動・自動起動登録が Windows 前提。ボード表示自体は他OSでも動く）
- Node.js 18+
- Kiro（ワークスペース起動機能を使う場合）

## セキュリティ上の注意

ダッシュボードは**認証なし・全インターフェースで待受**する。同一ネットワークから到達できる相手は
バックログを自由に読み書きできる。想定用途はローカル利用のみ。共有ネットワークで使うなら
`server.listen(PORT, '127.0.0.1', ...)` へ変更するか、ファイアウォールで受信を拒否する。
詳細は README.md の「セキュリティ上の注意」を参照。

## When to Load Steering Files

- md の書式・完了処理・決定記録・引き継ぎ運用は `steering/backlog-hub-rules.md` を読む
  （インストール済みなら `~/.kiro/steering/backlog-hub-rules.md` として常時読み込まれている）
- はじめて触るユーザーへの案内や、使い方を聞かれたときは `TUTORIAL.md` を読む
