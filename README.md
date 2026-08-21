# kiro-backlog-todo

**AI と進めた仕事を、タスクとして残して見える化する Kiro Power。**

チャットでやり取りしながら進めた仕事を、Markdown のバックログに書き溜めて、
ブラウザのかんばんボードでリアルタイムに見る。人が動かしても Kiro が動かしても、
実体は `~/.kiro/backlog/*.backlog.md` という**ただのテキストファイル**にたまっていく。

![長いチャットセッションの中で生まれた「やること」を見つけてタスク化し、ワークスペース単位のかんばんボードへ集約するイメージ図](images/backlog-hero.png)

---

## こんなことで困ってない？

- チャットで色々やり取りして何かを決めたはずなのに、「**あれ、あのとき何を決めたんだっけ？どこで話したっけ？**」と探し回る
- 「これ、前どうやって直したっけ？」と過去のスレッドを遡っても、要望と結果だけが残っていて、**途中の判断や手順が分からない**
- 同じことをもう一度 AI に頼んだら、前回と**まったく違うアプローチ**でやり始めて戸惑う
- 1つのスレッドに作業を積み重ねているうちにコンテキストが膨らんで、**AI の応答の質が落ちてきた**気がする
- 作業中に「あ、これもやっといて」と思いついたことが、**そのまま流れて消える**
- 結局「できました」という結果だけが残って、**何をどうやったのかが誰にも（自分にも）分からない**

---

## 使うとこうなる

![各チャットセッションでの会話からタスクを抽出し、かんばんボードで一元管理・協同・達成まで導くフロー図](images/backlog-detail.png)

- **やりたいこと**は、まず Kiro と一緒に整理してタスクに分解し、バックログに起票する。これが「決めたこと」の記録になる
- **1タスク＝1チャットスレッド**を基本にするので、Kiro はそのタスクに必要な文脈だけを読んで着手できる。関係ない過去のやり取りを背負わない分、応答の質が落ちにくく、結果として**AI の利用量もトータルで抑えられる**
- タスクに「実行中」フラグが立つと、ボードのカードが光る。**Kiro が今どこを触っているか**がひと目で分かる
- 作業の途中で浮かんだ「これもやっといて」も、その場でバックログに積める。**思いつきが途中で消えない**
- タスクIDを言うだけで、Kiro は説明欄・引き継ぎファイルを読んで文脈を復元する。**「あれ何だっけ」を、Kiro に聞けば済むようにする**
- 判断の経緯は決定記録（ADR）に残るので、**「なぜそう決めたか」が半年後の自分にも伝わる**

「できたー」で終わる会話から、**何を・なぜ・どうやったかが後から辿れる仕事**へ。

---

## ボードはこんな感じ

![かんばんボードの全体画面。進行中・未着手・保留・完了の4カラムに、プロジェクトごとに色分けされたタスクカードが並んでいる](images/screenshot-board.png)

- 上のバッジがワークスペース（プロジェクト）。クリックで絞り込み、カードの左ボーダーの色も連動する
- 実行中のカードは**枠が光る**（画像の `KT-117` と `SW-004`）。Kiro が着手した瞬間に光り出す
- 完了カラムはコンパクト表示。件数と「今日やった数」が見える
- `md` を直接書き換えても**300ms 以内にボードが追従**する（`fs.watch` + WebSocket）

### 大きな仕事は Epic に分解する

![Epicタスクの詳細モーダル。説明欄と、子タスクだけを集めたミニかんばんボードが表示されている](images/screenshot-epic.png)

親カードには `4/10` の進捗バッジが付き、開くと**子タスクだけのミニボード**になる。
親のステータスは子の状況から自動で決まるので、親を手で動かす必要はない。

### 「今日やること」だけに絞る

![スイムレーン表示。today / thisweek レーンが上部に分離され、それ以外のタスクは下のストックレーンにまとめられている](images/screenshot-lane.png)

📌 を付けたタスクが `today` レーンに浮上し、残りは下の `stock` レーンに沈む。
**今フォーカスすべきものだけ**が視界に入る状態を作れる。

### 探す

![検索パレット。「readme」で検索し、ID・件名・説明の一致箇所がハイライトされた結果がプロジェクト別に並んでいる](images/screenshot-search.png)

`Ctrl+K` で検索パレット。ID・件名・説明を横断して引っかける。完了済みの過去タスクも出てくるので、
**「前にやったあれ」を掘り返すのが速い**。

### GitLab issue / Redmine チケットと連携する

チームでは GitLab や Redmine で既に仕事を管理している、というケースも多いはず。
このダッシュボードは**どちらとも双方向**でつながる。

![GitLab issue取り込み画面。issue一覧がclose済み・取り込み済みでフィルタでき、複数選択して取り込める](images/screenshot-gitlab-import.png)

![Redmineチケット取り込み画面。トラッカーで絞り込みながらチケット一覧を複数選択して取り込める](images/screenshot-redmine-import.png)

- **取り込む** — ヘッダーの「Issue取り込み」「チケット取り込み」から一覧を開き、複数選択してバックログタスク化。
  親子関係のある issue / チケットは自動で **Epic（親子タスク）化**される
- **紐付ける** — 既存のバックログタスクの詳細から、後からでも GitLab issue / Redmine チケットに紐付けできる
- **逆方向に作る** — バックログで思いついたタスクを、GitLab issue / Redmine チケットとして新規作成することもできる。
  Redmine はトラッカーで仕事を分ける運用が多いため、作成時にトラッカー選択を挟む
- カードには番号バッジ（`#123`）が付き、クリックすると該当の issue / チケット画面へ飛べる
- 連携済みの issue / チケット側にも目印が付く（GitLab はタイトル先頭、Redmine は件名末尾に `[KT-XXX]`）ので、
  **「バックログと繋がっている」ことが向こう側からも分かる**

いずれも Settings パネルから接続先（PAT / APIキー）を設定するだけで使える。

---

## 主な機能

| 機能 | できること |
|---|---|
| 📋 かんばんボード | 進行中 / 未着手 / 保留 / 完了。ドラッグ&ドロップでステータス変更。カラム構成は設定で変えられる |
| ⚡ リアルタイム更新 | md を書き換えた瞬間にボードが変わる（`fs.watch` + WebSocket、300ms デバウンス） |
| 🔄 実行中フラグ | Kiro が作業中のカードが光る。どこまで進んでいるかが一目で分かる |
| 🧩 Epic（親子タスク） | 大きな仕事を子タスクに分解。親カードに `4/10` の進捗バッジ。親の状態は子から自動計算 |
| 🎯 今日やる / 今週やる | 📌 でピン留め。スイムレーン表示で「今やるもの」を分離 |
| 🎉 今日やった分 | 完了カラムの「今日」トグルで、その日に終わらせた分だけを表示。積み上げが見える |
| 🗂️ 複数プロジェクト横断 | プロジェクトごとに md を分け、1枚のボードで全部見る／バッジで絞る |
| 🔍 検索パレット | `Ctrl+K` で ID・件名・説明を横断検索。ヒット箇所をハイライト |
| 🔗 GitLab / Redmine 連携 | issue・チケットの取り込み／既存タスクへの紐付け／逆方向の新規作成。カードに番号バッジが付き、クリックで該当画面へ |
| 🚀 ワークスペース起動 | カードから対象ワークスペースを Kiro で開く／新規ワークスペースを作る |
| 🔢 ID 自動採番 | `KT-001` のような ID をプレフィクス別に自動で振る |
| 🗄️ アーカイブ / 決定記録 | 完了詳細と「なぜそう決めたか」を別ファイルへ退避し、ボードを軽く保つ |
| 🗑️ 論理削除 | 削除しても md に痕跡が残るので、後から戻せる |
| 🎨 テーマ | Dark / Light / System ＋ アクセントカラーを自由に設定 |

---

## 使い方のイメージ

1. **計画する** — 「〇〇をやりたい」と Kiro に伝える。一緒に整理してタスクに分解し、バックログへ起票する（大きい作業なら引き継ぎファイルも作る）
2. **頼む** — 別スレッドを開いて **「KT-007 やって」** とタスクIDだけ言う。Kiro は説明欄と引き継ぎファイルを読み、状態を「進行中」に変えて実行中フラグを立ててから着手する
3. **見守る** — ボードを横に開いておけば、進捗がリアルタイムで見える。光っているカードが「今やっているところ」
4. **積む** — 途中で思いついたことは、ボードの `＋` からでも Kiro に言うだけでもその場で起票できる
5. **閉じる** — 終われば Kiro が状態を「完了」に更新し、完了日とともに記録が残る。判断の経緯は決定記録へ

> **なぜ Kiro が勝手にここまでやれるのか**
> セットアップ時に運用ルール（`steering/backlog-hub-rules.md`）が `~/.kiro/steering/` へ置かれる。
> Kiro は毎回それを読んでいるので、md の書式・API の叩き方・完了時の後片付けまで把握した状態で動く。

**まず手を動かして掴みたい人は [TUTORIAL.md](TUTORIAL.md) へ。** Step 0〜10 で、
プロジェクト作成からタスクIDで Kiro に仕事を頼むところまで一周できる。

## AI が使えない時間帯も、タスク管理は止まらない

**このボードは Kiro が無くても、ブラウザだけで完結する。**
実体はローカルの Markdown ファイルなので、AI クレジットが切れていても契約が止まっていても、
やりたいことをタスクとして貯めておくことができる。

- 思いついたことは、ボードの `＋` から直接タスクを追加できる（AI 不要）
- ステータス変更・並べ替え・ピン留めも、ドラッグ&ドロップやクリックだけで完結する
- AI が使えるようになったら、別スレッドを開いて **「KT-007 やって」** と言うだけで、
  Kiro は説明欄を読んで文脈を復元し、貯めておいたタスクにそのまま着手する

**溜めておいたやりたいことが、そのまま Kiro への依頼になる。**

> **おすすめの使い方**: Kiro / VS Code の Simple Browser（`Ctrl+Shift+P` → "Simple Browser: Show"）で
> ボードをチャットの横に開いておく。チャットで会話しながらボード側の変化（カードが光る、進捗バッジが増える）を
> リアルタイムに眺めていると、**AI が今何をしているかが体感として分かる**し、タスクを実行している感覚を掴みやすい。

---

## ワークスペースの考え方

**「1つの仕事の枠＝1つのワークスペース」で運用するのがおすすめ。**

このダッシュボードは複数ワークスペースを1枚のボードに集約できるけれど、
各ワークスペースは**バックログmd 1本・プレフィクス1つ**に対応する。
仕事の文脈をワークスペース単位できっちり分けておくと、

- そのワークスペース内でのタスクの積み重ね・決定の履歴に一貫性が保てる
- 「このワークスペースでは何をやっているんだっけ」が、バックログを見れば分かる
- プロジェクトごとの色分け（カード左ボーダー）で、複数を同時に見ても混乱しない

性質の違う仕事を1つのワークスペースに混ぜると見通しが悪くなるので、分けたほうがいい。

## 新しい仕事を始めるとき（ワークスペースの追加）

**やり方は2つあって、どちらでもいい。** ボードから作ってもいいし、先に自分でフォルダを作って
Kiro を立ち上げてもいい。**途中でサーバーを再起動する必要はない。**

```mermaid
flowchart TD
  A["新しい仕事を始めたい"] --> B{"フォルダは<br/>もうある？"}
  B -->|まだ無い| C["ルートA<br/>ボードのカードから<br/>「ワークスペースを作成して開く」"]
  B -->|もう作った| D["ルートB<br/>Kiro に「バックログを使いたい」<br/>と言う"]
  C --> G["✅ 同じ状態になる<br/>バックログmd + 設定登録 + ID採番"]
  D --> G
  G --> H["タスクを積む / 「XX-001 やって」で頼む"]
```

### ルートA: ボードのカードから作る

思いついたことを先に Inbox へ放り込んでおいて、動き出す時にワークスペースを作るパターン。
まだワークスペースが割り当たっていないカードを開くと、**ワークスペースを作成して開く**ボタンが出る。

![ワークスペース未割り当てのカード詳細。ワークスペースを作成して開くボタンが表示されている](images/screenshot-ws-card-create.png)

押すと入力ダイアログが開く。プレフィクスは、そのワークスペースのタスクIDに使う英大字2文字（例: `DT-001`）。

![ワークスペース作成ダイアログ。表示名・ディレクトリ名・親ディレクトリ・プレフィクス・backlogファイル名を入力する](images/screenshot-ws-create-dialog.png)

「作成して開く」で、**フォルダ作成 → バックログmd生成 → 設定登録 → ID採番の初期化 → Kiro で開く**まで一気に済む。

2回目以降は、そのワークスペースのカードを開くとボタンが「ワークスペースを開く」に変わる。

![登録済みワークスペースのカードに表示されるワークスペースを開くボタン](images/screenshot-ws-btn-open.png)

> 今まさに開いているワークスペースのカードなら「今ここだよ」と表示されて押せなくなる。
> 自分自身を開き直す操作は意味がないため。

### ルートB: 先にフォルダを作って Kiro で開く（急いでいる時）

エクスプローラでフォルダを作って、右クリックから Kiro で開く。**この順番でも問題ない。**
開いた先で Kiro にこう言えばいい。

> 「このフォルダ、バックログを使いたい」
> 「バックログに追加して」

Kiro は専用のAPI（`POST /api/register-workspace`）を呼んで登録する。
**プレフィクスとバックログmdの名前はフォルダ名から自動で決まる**ので、こちらで考えなくていい
（`kiro-todo` なら `KT`、`spectral` なら `SP` のように決まり、決まった値を Kiro が報告してくれる）。

> **なぜ Kiro が言われただけで分かるのか**
> セットアップ時に置かれる運用ルール（`~/.kiro/steering/backlog-hub-rules.md`）に、
> 「ワークスペース登録の依頼はこのAPIを使う。設定ファイルは手で書き換えない」と書いてある。
> Kiro は毎回それを読んでいるので、手順を聞き返さずに登録まで進む。

### サーバーの再起動は要らない

設定ファイル（`backlog-dashboard/config.json`）は**変更を監視していて自動で読み直す**。
どちらのルートでも、登録した瞬間から ID採番・移送先の候補・「開く」ボタン・GitLab/Redmine連携が使える。

反映されると、フッターのステータスバーに数秒だけお知らせが流れる（流れ終わると実行中の表示に戻る）。

![フッターのステータスバーに設定を再読込したよ・ワークスペース追加と表示されている](images/screenshot-ws-reload-notice.png)

- 設定ファイルを手で書き換えた場合も同じように自動で反映される
- 反映されていない気がする時だけ `POST /api/reload-config` を叩けばいい（普段は不要）
- **例外は `port` と `backlogDir` だけ**。この2つを変えた時は再起動が必要で、その旨も同じステータスバーに出る

### ちゃんと登録できたかの確かめ方

1. ヘッダーのワークスペースバッジと、プロジェクトの絞り込みに新しい名前が出ている
2. そのワークスペースにタスクを1件足してみて、IDが `XX-001` から始まっていれば完全に通っている
3. Kiro に「バックログ読んで」と言えば、新しいワークスペースも含めて認識される

---

# インストール

## Kiro に任せる場合

Kiro に、こう言えばいい。

> **「kiro-backlog-todo をインストールして」**

Kiro は下の「手動インストール」の手順どおりに実行する。アンインストールも同じ。

> **「kiro-backlog-todo をアンインストールして」**

<details>
<summary><b>Kiro 向け実行手順（クリックで展開）</b></summary>

インストールを依頼されたら、以下を順に実行する。

1. Power の置き場を用意して clone する（既に clone 済みならスキップ）
   ```powershell
   New-Item -ItemType Directory -Path "$env:USERPROFILE\.kiro\powers" -Force | Out-Null
   Set-Location "$env:USERPROFILE\.kiro\powers"
   git clone https://github.com/hidep-hub/kiro-backlog-todo.git
   ```
2. セットアップスクリプトを実行する
   ```powershell
   powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.kiro\powers\kiro-backlog-todo\setup.ps1" -Autostart
   ```
3. 実行結果の出力から、**kiro CLI の自動検出結果を確認する**（`kiro CLI を検出: <path>` か
   `kiro CLI が見つからなかった...` のどちらかが出力される）。ユーザーへの確認や追加操作は不要。
   結果は次の完了報告に含めるだけでよい
4. 生存確認する。**`200` と `{"status":"ok"}` を確認してから成功を報告する**
   ```powershell
   Invoke-WebRequest -Uri "http://localhost:3333/api/health" -UseBasicParsing
   ```
5. 完了報告に「ボードのURL（http://localhost:3333）」と「バックログ置き場（`~/.kiro/backlog`）」に加えて、
   手順3で確認した**kiro CLI検出結果**を1行で含める
   - 検出できた場合: 「ワークスペース起動機能も使えるよ」程度で触れれば十分
   - 検出できなかった場合: 「ワークスペース起動機能（カードから開く/新規作成）は今は使えない状態だよ。
     使いたくなったら言ってね、一緒に設定するよ」と伝える。**ユーザー側の操作は不要**（事後報告のみでよい。
     その場で `kiroCliPath` の手動設定を求めない）

守ること:
- `setup.ps1` は既存の `config.json` / ステアリングを上書きしない。**上書きが必要なときだけ `-Force`** を付ける（`.bak` を取ってから置換される）
- アンインストールは `setup.ps1 -Uninstall`。**`~/.kiro/backlog` 配下のユーザーデータは絶対に削除しない**
- 既にダッシュボードが動いている環境で再セットアップする場合、`-Force` なしなら設定は保持される

</details>

## 手動インストール

### 1. clone する

Power の置き場（`~/.kiro/powers`）に置くのがおすすめ。

```powershell
New-Item -ItemType Directory -Path "$env:USERPROFILE\.kiro\powers" -Force | Out-Null
cd "$env:USERPROFILE\.kiro\powers"
git clone https://github.com/hidep-hub/kiro-backlog-todo.git
```

### 2. セットアップする

```powershell
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.kiro\powers\kiro-backlog-todo\setup.ps1" -Autostart
```

このスクリプトが以下をまとめてやる（**冪等・何度実行してもOK**）。

| # | やること | 既存があるとき |
|---|---|---|
| 1 | Node.js の存在・バージョン確認 | - |
| 2 | `npm install`（依存は `ws` だけ） | 差分のみ |
| 3 | `~/.kiro/backlog` と `archive/` `decisions/` を作成、`inbox.backlog.md` / `00_index.md` を配置 | **触らない** |
| 4 | `config.example.json` → `config.json` を生成（kiro CLI のパスを自動検出） | **触らない**（`-Force` で .bak 取得後に置換） |
| 5 | `steering/backlog-hub-rules.md` → `~/.kiro/steering/` へ配置 | **触らない**（`-Force` で .bak 取得後に置換） |
| 6 | `scripts/Invoke-Utf8RestMethod.ps1` → `~/.kiro/config/` へ配置 | **触らない** |
| 7 | Windows スタートアップに自動起動を登録（`-Autostart` 指定時のみ） | 上書き |
| 8 | ダッシュボードを起動して `/api/health` で生存確認 | 起動済みならスキップ |

### 3. 開く

ブラウザで **http://localhost:3333**

Kiro / VS Code なら Simple Browser（`Ctrl+Shift+P` → "Simple Browser: Show"）で横に並べると便利。

<details>
<summary><b>setup.ps1 のオプション / 手動での起動方法</b></summary>

### オプション

| オプション | 意味 |
|---|---|
| `-Autostart` | Windows スタートアップに自動起動を登録する |
| `-NoStart` | セットアップ後にダッシュボードを起動しない |
| `-Force` | 既存の `config.json` / ステアリング / ヘルパーを `.bak` 退避のうえ置き換える |
| `-Uninstall` | アンインストールする |
| `-BacklogDir <path>` | バックログmdの置き場を変える（既定 `~/.kiro/backlog`） |
| `-SteeringDir <path>` | ステアリングの配置先を変える（既定 `~/.kiro/steering`） |
| `-ConfigDir <path>` | PowerShellヘルパーの配置先を変える（既定 `~/.kiro/config`） |

> `-BacklogDir` / `-SteeringDir` / `-ConfigDir` は**動作確認用**にも使える。
> 一時ディレクトリを指定すれば、本番のバックログやステアリングに一切触れずに一連の流れを試せる。
> ```powershell
> .\setup.ps1 -BacklogDir "$env:TEMP\bl-test" -SteeringDir "$env:TEMP\st-test" -ConfigDir "$env:TEMP\cf-test" -NoStart
> ```

### 自動起動を使わずに起動する

```powershell
# コンソール窓なしで起動
wscript.exe "$env:USERPROFILE\.kiro\powers\kiro-backlog-todo\start-dashboard.vbs"

# ログを見ながら起動
cd "$env:USERPROFILE\.kiro\powers\kiro-backlog-todo\backlog-dashboard"
node server.js
```

**ワークスペースを開いたら自動起動**したい場合は、`templates/vscode-tasks.json` の内容を
対象ワークスペースの `.vscode/tasks.json` に貼る。

> ダッシュボードは **1ユーザー1プロセス**で足りる。複数ワークスペースに自動起動タスクを入れると
> 同じポートを取り合って `EADDRINUSE` になるので、タスクは1つのワークスペースだけに入れるか、
> `-Autostart`（Windowsスタートアップ）方式を使う。

</details>

<details>
<summary><b>アンインストール</b></summary>

```powershell
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.kiro\powers\kiro-backlog-todo\setup.ps1" -Uninstall
```

やること:

1. ダッシュボードの停止（設定ポートを LISTEN している **node プロセスだけ**を止める）
2. Windows スタートアップ登録の解除
3. `~/.kiro/steering/backlog-hub-rules.md` の撤去（**必ず `.bak-<日時>` を取ってから**削除）
4. `~/.kiro/config/Invoke-Utf8RestMethod.ps1` の撤去（同じくバックアップあり）
5. `-Force` を付けたときだけ `node_modules` も削除

> ### ★ 削除しないもの
> **`~/.kiro/backlog` 配下のバックログmd は絶対に削除しない。** あなたのタスクデータそのものだから。
> 完全に消したい場合は、中身を確認したうえで手動で削除する。
>
> Power 本体（clone したフォルダ）も残る。不要なら手動でフォルダごと削除する。
> 各ワークスペースの `.vscode/tasks.json` に入れた自動起動タスクも手動で外す。

</details>

## 動作要件

| 項目 | 要件 |
|---|---|
| OS | **Windows**（ワークスペース起動・自動起動登録が Windows 前提） |
| Node.js | **18 以上**（開発・動作確認は v24 系） |
| Git | clone に必要 |
| Kiro | ワークスペース起動機能を使う場合のみ必須。ボード単体なら無くても動く |

> 他OSでも「ボード表示・md編集・API」は動くが、`kiroCliPath` を使うワークスペース起動と
> 新規ワークスペース作成（Windows絶対パス前提のバリデーションがある）は使えない。

---

# ⚠️ セキュリティ上の注意

> ### このダッシュボードは認証がなく、全ネットワークインターフェースで待ち受ける
>
> `server.listen(PORT)` はバインドアドレスを指定していないため、**`0.0.0.0`（全インターフェース）で
> リッスンする**。つまり同じネットワークから `http://<あなたのPCのIP>:3333` に到達できる相手は、
> **認証なしで**バックログの閲覧・書き換え・タスク削除・ワークスペース作成ができる。
>
> **想定用途は「自分のPCのローカル利用」だけ。** 共有ネットワークで使う場合は、
> 以下のいずれかで自衛すること。

対策の選択肢（上から推奨順）:

1. **ループバック限定にする** — `backlog-dashboard/server.js` 末尾の
   `server.listen(PORT, () => {` を `server.listen(PORT, '127.0.0.1', () => {` に変える。
   `localhost` からのアクセスだけになる（ブラウザで開く通常利用なら影響なし）
2. **Windows ファイアウォールで該当ポートの受信を拒否する**（既定でブロックされている環境も多い）
3. **信頼できるネットワークでのみ起動する**

あわせて把握しておくこと:

- `/api/create-workspace` は**ディレクトリを作成し、`config.json` を書き換える**
- `/api/register-workspace` は**既存フォルダを対象に `config.json` を書き換える**（フォルダは作らない）
- `config.json` は**変更を監視して自動で読み直す**ため、手で書き換えてもサーバー再起動は不要
  （`port` と `backlogDir` だけは再起動が必要）
- `/api/toggle-delete` は論理削除（md に `削除: true` を書く）なのでファイルは消えないが、ボードから消える
- 通信は平文HTTP。バックログの内容が機密なら、そもそもネットワークに晒さない

---

# もっと詳しく

## 仕組み

```mermaid
flowchart LR
  MD["📄 ~/.kiro/backlog/<br/>*.backlog.md"]
  Kiro["🤖 Kiro"]
  Server["⚙️ server.js<br/>パーサ + API + WS"]
  Browser["🖥️ ブラウザ<br/>かんばんボード"]

  MD -->|fs.watch で変更検知| Server
  Server -->|WebSocket broadcast| Browser
  Browser -->|ドラッグ / 編集<br/>REST API| Server
  Server -->|md を書き換え| MD
  Kiro -->|md を読んで文脈把握| MD
  Kiro -->|REST API| Server
```

1. 起動時に `backlogDir` 配下の `*.backlog.md` を全パース
2. WebSocket でクライアントに初期データを送信
3. `fs.watch` で変更検知 → 再パース → 全クライアントへブロードキャスト（300msデバウンス）
4. フロントはメッセージを受けるたびに DOM を再構築

技術スタック: Node.js（標準ライブラリ + `ws` のみ）、バニラ HTML/CSS/JS（フレームワークなし）。

md が**単一の真実（Single Source of Truth）**。だから Git で差分が追えるし、grep で検索できるし、
Kiro がタスクの経緯を理解したまま作業を再開できる。

## リファレンス

<details>
<summary><b>設定（backlog-dashboard/config.json）</b></summary>

`config.json` は **git 管理外**（`.gitignore` 済み）。`config.example.json` から生成される。

| キー | 必須 | 説明 |
|---|---|---|
| `columns` | ✅ | かんばんカラム定義。`match` 配列が md の `- 状態:` 値と対応する |
| `columns[].id` / `label` / `match` | ✅ | カラムID / 表示ラベル / マッチする状態値の配列 |
| `columns[].limit` | - | 初期表示件数（超過分は「もっと見る」） |
| `columns[].compact` | - | `true` で完了カラム向けのコンパクト表示 |
| `columns[].visibleFields` | - | カードに出す項目（`id` / `title` / `badge` / `project` / `category` / `parent` / `completedDate`） |
| `port` | - | リッスンポート（既定 `3333`） |
| `backlogDir` | ✅ | バックログmdの置き場。**先頭の `~` のみ**ホームに展開される |
| `kiroCliPath` | - | `kiro.cmd` の絶対パス。未設定ならワークスペース起動機能のみ無効 |
| `defaultParentDir` | - | 新規ワークスペース作成ダイアログの親ディレクトリ初期値 |
| `projects[]` | - | `{file, prefix, name, workspace}`。`file` は `<file>.backlog.md`、`prefix` は英大字2文字のID接頭辞 |

カラムの追加・並び替え・削除は `config.json` を編集して**サーバーを再起動**するだけ。

> `config.json` は**起動時に一度だけ**読まれる。編集したら再起動する。

</details>

<details>
<summary><b>API</b></summary>

| メソッド | パス | 用途 |
|---|---|---|
| GET | `/api/health` | 生存確認（`{"status":"ok"}`） |
| GET | `/api/board` | ボード全体のJSON |
| POST | `/api/add-task` | タスク追加（ID自動採番） |
| POST | `/api/update-status` | ステータス変更（完了日・完了tsを自動付与） |
| PUT | `/api/update-task` | 件名・分類・説明の更新 |
| POST | `/api/reorder` | 並べ替え |
| POST | `/api/toggle-today` / `-thisweek` / `-running` / `-delete` | 各種フラグ切替 |
| POST | `/api/open-workspace` / `/api/create-workspace` | ワークスペースを開く / 作る |
| POST | `/api/register-workspace` | **既存フォルダ**をワークスペースとして登録（prefix・backlogファイル名は自動決定可） |
| POST | `/api/reload-config` | `config.json` を読み直す（通常は自動。監視が効かない時の保険） |

> ⚠️ **PowerShell から日本語を含むボディを送るときは `Invoke-Utf8RestMethod` を使う。**
> Windows PowerShell 5.1 の `Invoke-RestMethod` はボディの多バイト文字を ANSI コードページで
> 送るため `?` に化け、サーバー側のバリデーションで 400 になる。
> ```powershell
> . "$env:USERPROFILE\.kiro\config\Invoke-Utf8RestMethod.ps1"
> Invoke-Utf8RestMethod -Uri "http://localhost:3333/api/add-task" -Method POST -Body @{ title = "日本語タイトル" }
> ```

</details>

<details>
<summary><b>リポジトリ構成</b></summary>

```
kiro-backlog-todo/
├─ POWER.md                       # Power定義（Kiroが読む）
├─ README.md                      # このファイル
├─ TUTORIAL.md                    # チュートリアル
├─ setup.ps1                      # インストール / アンインストール
├─ start-dashboard.vbs            # コンソール窓なし起動ランチャー
├─ images/                        # README用の画像・アイコン素材
├─ steering/
│   └─ backlog-hub-rules.md       # md書式ルール（~/.kiro/steering へ配置される）
├─ templates/
│   ├─ project.backlog.md         # プロジェクト用バックログ雛形
│   ├─ inbox.backlog.md           # Inbox雛形
│   ├─ 00_index.md                # 目次雛形
│   ├─ archive.md                 # 完了詳細アーカイブ雛形
│   ├─ decision.md                # 決定記録(ADR)雛形
│   └─ vscode-tasks.json          # 自動起動タスクの貼り付け用
├─ scripts/
│   └─ Invoke-Utf8RestMethod.ps1  # UTF-8でAPIを叩くPowerShellヘルパー
└─ backlog-dashboard/
    ├─ server.js                  # HTTPサーバ + mdパーサ + API + WebSocket
    ├─ config.example.json        # 設定の雛形（config.json は git管理外）
    ├─ package.json
    └─ public/                    # index.html / app.js / style.css
```

</details>

<details>
<summary><b>トラブル時</b></summary>

| 症状 | 確認すること |
|---|---|
| ボードが開かない | `Invoke-WebRequest http://localhost:3333/api/health -UseBasicParsing` で生存確認。落ちていれば `cd backlog-dashboard; node server.js` でログを見る |
| 起動直後に落ちる | `config.json` があるか（無いと即クラッシュ）。`backlogDir` のディレクトリが存在するか（無いと起動直後に例外） |
| カードが出ない | md の書式。`### [ID] 件名` の**角括弧**、`## 🔥` の**絵文字**、`- 状態: ` の**太字なし**を確認 |
| ステータス変更が 400 になる | 状態値が `config.json` の `columns[].match` にあるか。日本語ボディが化けていないか（`Invoke-Utf8RestMethod` を使う） |
| ポートが使用中（EADDRINUSE） | 二重起動。自動起動タスクを複数ワークスペースに入れていないか確認 |
| 変更が反映されない | `config.json` は起動時のみ読み込み。編集したら再起動する |
| 完了カードが最下部に沈む | `- 完了日:` が無い。完了時は `完了日` と `完了ts` を付ける |
| ワークスペースを開けない | `config.json` の `kiroCliPath` が実在するか |

`_counter.md` が壊れた場合は、ファイルを消して再起動すれば既存mdを走査して自動再生成される。

</details>

---

# ライセンス / 免責

- 本ソフトウェアは MIT License の下で提供される（[LICENSE](LICENSE) 参照）。
- 通信はローカルHTTP。外部への送信は行わない。
- 本ツールの使用により発生した不具合等について、作成者は責任を負いません。
