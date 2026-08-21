'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');
// KT-139: GitLab連携ロジックは専用モジュールに外出し（server.js肥大化回避）
const gitlabLinks = require('./gitlab-links');
// KT-140: GitLab REST/GraphQL APIを実際に呼び出すHTTPクライアント部分
const gitlabApi = require('./gitlab-api');
// KT-160: Redmine連携ロジックは専用モジュールに外出し（GitLab連携と同じ分担方針）
const redmineLinks = require('./redmine-links');
// KT-160: Redmine REST APIを実際に呼び出すHTTPクライアント部分
const redmineApi = require('./redmine-api');

// --- Config ---
// KT-175: config.json はホットリロード対象。プロセス寿命の間ずっと同じ内容とは限らないため
// const ではなく let で保持し、reloadConfig() で差し替える。
const CONFIG_PATH = path.join(__dirname, 'config.json');
let config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
// port / backlogDir は起動時に確定する（listen済み・watcher登録済み）ため、
// リロードしても反映せず「再起動が必要」と警告するだけにする（KT-175の線引き）。
const PORT = config.port || 3333;
const BACKLOG_DIR = config.backlogDir.replace(/^~/, os.homedir());
const COUNTER_FILE = path.join(BACKLOG_DIR, '_counter.md');

// --- Projects / Prefix helper ---
function getPrefixMap() {
  // { file: prefix } マッピングを返す
  const map = {};
  for (const p of config.projects || []) {
    map[p.file] = p.prefix;
  }
  return map;
}

function getAllPrefixes() {
  return (config.projects || []).map(p => p.prefix);
}

// --- Status Validation ---
// config.json の columns[].match に定義された値だけを「正当なステータス」として扱う。
// PowerShellのInvoke-RestMethod等でリクエストボディの日本語が文字化けし「???」等の
// 不正な値がmdファイルに書き込まれる事故を防ぐためのガード（KT-052）。
// KT-175: config.json のリロードで columns が変わり得るため、再構築できるよう関数化＋let保持。
function buildValidStatuses() {
  return new Set((config.columns || []).flatMap(col => col.match || []));
}
let VALID_STATUSES = buildValidStatuses();

/**
 * ステータス値が既知の値と一致するかを検証する。
 * 未知の値（文字化けした "???" 等）を弾くためのガード。
 * @param {string} status
 * @returns {boolean}
 */
function isValidStatus(status) {
  return typeof status === 'string' && VALID_STATUSES.has(status);
}

// ============================================================
// Config Hot Reload (KT-175)
// ============================================================

// フロントのステータスバーに一度だけ流す「お知らせ」。
// 内容のある変化（ワークスペースの増減／読み込み失敗／再起動が必要な変更）があった時だけ更新する。
// 自前の書き込み（createWorkspace等）→watcher発火 の二重リロードで空通知が飛ぶのを避けるため、
// 変化なしのリロードでは前回の値を保持する。
let lastConfigNotice = null;

function projectNamesOf(cfg) {
  return (cfg && cfg.projects || []).map(p => p.name).filter(Boolean);
}

/**
 * config.json をディスクから読み直し、メモリ上の config を差し替える（KT-175）。
 * 反映されるのは projects / columns / gitlabHosts / redmineHosts / defaultParentDir / kiroCliPath など。
 * port / backlogDir は起動時に確定しているため反映せず、restartRequired として通知する。
 * パースに失敗した場合は旧configを維持する（エディタの保存途中を読む競合対策）。
 * @param {string} reason - ログ・通知用の発生源（'watch' | 'api' | 'create-workspace' 等）
 * @returns {{ success: boolean, error?: string, added: string[], removed: string[], restartRequired: string[] }}
 */
function reloadConfig(reason = 'manual') {
  let fresh;
  try {
    fresh = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  } catch (e) {
    console.error(`[config] Reload failed (${reason}), keeping current config:`, e.message);
    lastConfigNotice = {
      ts: new Date().toISOString(),
      reason,
      error: e.message,
      added: [],
      removed: [],
      restartRequired: [],
    };
    return { success: false, error: e.message, added: [], removed: [], restartRequired: [] };
  }

  // 再起動が必要な変更の検知（値は反映しない）
  const restartRequired = [];
  if ((fresh.port || 3333) !== PORT) restartRequired.push('port');
  if (fresh.backlogDir && fresh.backlogDir.replace(/^~/, os.homedir()) !== BACKLOG_DIR) {
    restartRequired.push('backlogDir');
  }

  // ワークスペース（projects[].name）の増減差分（ステータスバー通知用）
  const before = projectNamesOf(config);
  const after = projectNamesOf(fresh);
  const added = after.filter(n => !before.includes(n));
  const removed = before.filter(n => !after.includes(n));

  config = fresh;
  VALID_STATUSES = buildValidStatuses();

  // 新しいprefixが増えていた場合に _counter.md の表を整える（無い行は 001 で埋まる）。
  // _counter.md は *.backlog.md ではないため、バックログのwatcherは発火しない。
  try {
    writeCounter(ensureCounter());
  } catch (e) {
    console.error('[config] Counter refresh after reload failed (non-fatal):', e.message);
  }

  console.log(
    `[config] Reloaded (${reason}): ${after.length} projects` +
    (added.length ? `, +[${added.join(', ')}]` : '') +
    (removed.length ? `, -[${removed.join(', ')}]` : '') +
    (restartRequired.length ? `, restart required for: ${restartRequired.join(', ')}` : '')
  );

  if (added.length || removed.length || restartRequired.length) {
    lastConfigNotice = {
      ts: new Date().toISOString(),
      reason,
      error: null,
      added,
      removed,
      restartRequired,
    };
  }

  return { success: true, added, removed, restartRequired };
}

// ============================================================
// Counter (_counter.md) Management
// ============================================================

/**
 * _counter.md を読み込み { prefix: nextNumber } を返す
 * ファイルがなければ null を返す
 */
function readCounter() {
  if (!fs.existsSync(COUNTER_FILE)) return null;
  const content = fs.readFileSync(COUNTER_FILE, 'utf8');
  const counter = {};
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\|\s*([A-Z]{2})\s*\|\s*(\d+)\s*\|/);
    if (m) {
      counter[m[1]] = parseInt(m[2], 10);
    }
  }
  return counter;
}

/**
 * カウンターオブジェクトを _counter.md に書き出す
 * @param {Object} counter - { prefix: nextNumber }
 */
function writeCounter(counter) {
  const lines = [
    '# Backlog Counter',
    '',
    '| prefix | next |',
    '|--------|------|',
  ];
  // プロジェクト定義順に出力
  const allPrefixes = getAllPrefixes();
  for (const prefix of allPrefixes) {
    const next = counter[prefix] || 1;
    lines.push(`| ${prefix} | ${String(next).padStart(3, '0')} |`);
  }
  // config に未定義だがカウンターに存在するプレフィクス（EP等の残骸）
  for (const [prefix, next] of Object.entries(counter)) {
    if (!allPrefixes.includes(prefix)) {
      lines.push(`| ${prefix} | ${String(next).padStart(3, '0')} |`);
    }
  }
  lines.push('');
  fs.writeFileSync(COUNTER_FILE, lines.join('\n'), 'utf8');
  console.log('[counter] Written:', COUNTER_FILE);
}

/**
 * 全バックログmdをスキャンし、各プレフィクスの最大番号を検出
 * → next = max + 1 としてカウンターを初期化・書き出す
 */
function initCounter() {
  const files = fs.readdirSync(BACKLOG_DIR)
    .filter(f => f.endsWith('.backlog.md'));

  const maxMap = {}; // { prefix: maxNumber }

  for (const file of files) {
    const content = fs.readFileSync(path.join(BACKLOG_DIR, file), 'utf8');
    const matches = content.matchAll(/\[([A-Z]{2})-(\d{3})\]/g);
    for (const m of matches) {
      const prefix = m[1];
      const num = parseInt(m[2], 10);
      if (!maxMap[prefix] || maxMap[prefix] < num) {
        maxMap[prefix] = num;
      }
    }
  }

  // next = max + 1 (見つからないプレフィクスは 1)
  const counter = {};
  for (const prefix of getAllPrefixes()) {
    counter[prefix] = (maxMap[prefix] || 0) + 1;
  }

  writeCounter(counter);
  console.log('[counter] Initialized from existing backlogs:', counter);
  return counter;
}

/**
 * カウンターを読み込む。なければ初期化する。
 */
function ensureCounter() {
  let counter = readCounter();
  if (!counter || Object.keys(counter).length === 0) {
    counter = initCounter();
  }
  return counter;
}

/**
 * 指定プレフィクスの次のIDを採番してカウンターを更新
 * @param {string} prefix - e.g. "KT"
 * @returns {string} - e.g. "KT-016"
 */
function allocateId(prefix) {
  const counter = ensureCounter();
  const next = counter[prefix] || 1;
  const id = `${prefix}-${String(next).padStart(3, '0')}`;
  counter[prefix] = next + 1;
  writeCounter(counter);
  return id;
}

/**
 * ファイル名からプレフィクスを逆引き
 * @param {string} fileName - e.g. "kiro-todo"
 * @returns {string|null}
 */
function prefixForFile(fileName) {
  const proj = (config.projects || []).find(p => p.file === fileName || p.file.toLowerCase() === fileName.toLowerCase());
  return proj ? proj.prefix : null;
}

// --- MIME Types ---
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

// ============================================================
// Markdown Parser
// ============================================================

// ステータスの進捗順序（数字が大きいほど進んでいる）
const STATUS_ORDER = {
  '保留': 0,
  '未着手': 1,
  '未着手（素材あり）': 2,
  '進行中': 3,
  '完了': 4,
};

function getStatusRank(status) {
  return STATUS_ORDER[status] !== undefined ? STATUS_ORDER[status] : 1;
}

/**
 * 親ステータスを計算する（C案＋保留特例）
 * - 子が全て完了 → '完了'
 * - 親の明示ステータスが「保留」の場合 → 「未着手」と「保留」は同格（どちらも着手前）とみなし、
 *   進行中（以上）の子が1つもなければ親を「保留」のまま維持する（KT-保留判定）。
 *   進行中の子が居れば、その子の進捗を優先表示する。
 * - それ以外 → 子の最大進捗（完了を除く）vs 親の明示ステータス の大きい方
 */
function computeParentStatus(children, parentOwnStatus) {
  if (!children || children.length === 0) return parentOwnStatus;

  const allDone = children.every(c => c.status === '完了');
  if (allDone) return '完了';

  // 完了していない子の中で最大進捗を探す
  let maxRank = 0;
  let maxStatus = '未着手';

  for (const child of children) {
    if (child.status === '完了') continue; // 完了は除外して集計
    const rank = getStatusRank(child.status);
    if (rank > maxRank) {
      maxRank = rank;
      maxStatus = child.status;
    }
  }

  if (parentOwnStatus === '保留') {
    // 「未着手」「未着手（素材あり）」「保留」はどれも着手前として同格扱い。
    // 進行中（rank以上）の子が居る場合だけ、保留にはできず子の進捗を優先する。
    const hasInProgressChild = children.some(
      c => c.status !== '完了' && getStatusRank(c.status) >= getStatusRank('進行中')
    );
    return hasInProgressChild ? maxStatus : '保留';
  }

  // C案: 親の明示ステータスと子の最大進捗の大きい方を採用
  const parentRank = getStatusRank(parentOwnStatus);
  return parentRank > maxRank ? parentOwnStatus : maxStatus;
}

function parseBacklogFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const fileName = path.basename(filePath, '.backlog.md');
  const tasks = [];

  // プロジェクト表示名: # <name> バックログ
  const titleMatch = content.match(/^#\s+(.+?)[\s]*バックログ/m);
  const projectName = titleMatch ? titleMatch[1].trim() : fileName;

  const lines = content.split(/\r?\n/);
  let currentSection = null; // セクション名 (🔥 / 💡 / ✅)
  let currentTask = null;    // h3 タスク（カード化対象）
  let currentChild = null;   // h4 子タスク（カードにしない）

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // セクション検出: ## 🔥 / ## 💡 / ## ✅
    const sectionMatch = line.match(/^##\s+(.*)/);
    if (sectionMatch) {
      // 前の子タスクを確定
      if (currentChild && currentTask) {
        currentTask.children.push(currentChild);
        currentChild = null;
      }
      // 前タスクを確定
      if (currentTask) tasks.push(currentTask);
      currentTask = null;

      const sectionText = sectionMatch[1];
      if (sectionText.includes('🔥')) currentSection = 'active';
      else if (sectionText.includes('💡')) currentSection = 'hold';
      else if (sectionText.includes('✅')) currentSection = 'done';
      else currentSection = null;
      continue;
    }

    // 完了テーブル行: | YYYY-MM-DD | EP | ID | 件名 |
    if (currentSection === 'done' && line.match(/^\|.*\|$/)) {
      const cells = line.split('|').map(c => c.trim()).filter(Boolean);
      // ヘッダー行/セパレータをスキップ
      if (cells.length >= 4 && cells[0].match(/^\d{4}-\d{2}-\d{2}$/)) {
        tasks.push({
          id: cells[2] || '-',
          title: cells[3],
          project: projectName,
          status: '完了',
          category: '-',
          completedDate: cells[0],
          // 完了テーブル2列目(EP/親)を親EPIC番号として保持（KT-072）。'-'や空は親なし扱い
          parentId: (cells[1] && cells[1] !== '-') ? cells[1] : null,
        });
      }
      continue;
    }

    // h3 タスク開始: ### [<ID>] <件名>
    const taskMatch = line.match(/^###\s+\[([^\]]+)\]\s+(.+)/);
    if (taskMatch) {
      // 前の子タスクを確定
      if (currentChild && currentTask) {
        currentTask.children.push(currentChild);
        currentChild = null;
      }
      // 前タスクを確定
      if (currentTask) tasks.push(currentTask);

      currentTask = {
        id: taskMatch[1],
        title: taskMatch[2].trim(),
        project: projectName,
        status: currentSection === 'hold' ? '保留' : '未着手',
        category: '-',
        description: '',
        children: [],          // h4 子タスク格納用
      };
      continue;
    }

    // h4 子タスク開始: #### [<ID>] <件名>（親:XXX）
    const childMatch = line.match(/^####\s+\[([^\]]+)\]\s+(.+)/);
    if (childMatch && currentTask) {
      // 前の子タスクを確定
      if (currentChild) {
        currentTask.children.push(currentChild);
      }
      // タイトルから「（親:XXX）」を除去
      const rawTitle = childMatch[2].trim();
      const cleanTitle = rawTitle.replace(/[（(]親[:：].+?[）)]\s*$/, '').trim();

      currentChild = {
        id: childMatch[1],
        title: cleanTitle,
        status: currentSection === 'hold' ? '保留' : '未着手',
        category: '-',
        description: '',
        parentId: currentTask.id,   // KT-079: 親h3のIDを保持（完了カラム統合表示・親リンク用）
      };
      continue;
    }

    // フィールド: - <key>: <value>
    const fieldMatch = line.match(/^\s*-\s+(.+?)[:：]\s*(.*)/);
    if (fieldMatch) {
      const key = fieldMatch[1].trim();
      const value = fieldMatch[2].trim();

      // 子タスクのフィールド（currentChild が存在する場合はそちらに適用）
      const target = currentChild || currentTask;
      if (!target) continue;

      switch (key) {
        case '状態':
          target.status = value;
          break;
        case '分類':
          target.category = value;
          break;
        case '説明': {
          target.description = value;
          // KT-110: 空行に当たった瞬間に打ち切ると、段落区切りのための空行を入れた説明文が
          // そこで丸ごと切り落とされてしまう不具合があった（バックログ本文自体は消えないが、
          // 表示・以後の再保存で欠落する）。findDescriptionBlockEnd で書き込み側と同じ
          // 終端判定を行い、空行も段落区切りとして description に '\n' で残す
          // （formatDescription() の \n→<br> 変換で段落間の空きとして表示される）。
          const blockEndIdx = findDescriptionBlockEnd(lines, i + 1, lines.length);
          for (let k = i + 1; k < blockEndIdx; k++) {
            target.description += lines[k].trim() ? '\n' + lines[k].trim() : '\n';
          }
          i = blockEndIdx - 1;
          break;
        }
        case '担当':
          target.assignee = value;
          break;
        case '開始日':
          target.startDate = value;
          break;
        case '期日':
          target.dueDate = value;
          break;
        case '起源':
          target.origin = value;
          break;
        case '成果物':
          // カンマ区切りで配列に格納（前後の空白をトリム）
          target.artifacts = value.split(',').map(s => s.trim()).filter(Boolean);
          break;
        case '完了日':
          target.completedDate = value;
          break;
        case 'GitLabIssue':
          // KT-139: GitLab issue番号（iid）を保持。表示用。URLはconfig側のgitlabUrl/gitlabProjectPathから組み立てる
          target.gitlabIssue = value;
          break;
        case 'RedmineIssue':
          // KT-160: Redmineチケット番号（id）を保持。表示用。URLはconfig側のredmineProjectUrlから組み立てる
          target.redmineIssue = value;
          break;
        case '完了ts':
          // 同日内の完了順ソート用タイムスタンプ（KT-053）。表示には使わない
          target.completedTs = value;
          break;
        case '今日やる':
          if (value === 'true') target.todayFlag = true;
          break;
        case '今週やる':
          // KT-108: スイムレーン用フラグ。今日やると同じ運用（true時のみ書く）
          if (value === 'true') target.thisWeekFlag = true;
          break;
        case '実行中':
          if (value === 'true') target.running = true;
          break;
        case '削除':
          if (value === 'true') target.deleted = true;
          break;
        case '削除日':
          target.deletedDate = value;
          break;
        case '削除ts':
          target.deletedTs = value;
          break;
        case '削除者':
          target.deletedBy = value;
          break;
        case '削除理由':
          target.deletedReason = value;
          break;
      }
    }
  }

  // 最後の子タスクを確定
  if (currentChild && currentTask) {
    currentTask.children.push(currentChild);
  }
  // 最後のタスクを追加
  if (currentTask) tasks.push(currentTask);

  // --- 集約処理: 子を持つ親にバッジと自動ステータスを付与 ---
  for (const task of tasks) {
    if (task.children && task.children.length > 0) {
      // KT-096: 論理削除された子は「いない」ものとして扱う。
      // ここを children.length のような単純カウントにすると、
      // 「子を全部削除したのに親が削除できない」事故になる（有効な子=0件を正しく検知できないため）。
      const activeChildren = task.children.filter(c => !c.deleted);
      const total = activeChildren.length;
      const done = activeChildren.filter(c => c.status === '完了').length;
      task.childrenTotal = total;
      task.childrenDone = done;
      task.activeChildrenCount = total; // 親削除可否判定に使用
      // 親のステータスを子の最大進捗から自動計算（削除済み子は対象外）
      task.status = computeParentStatus(activeChildren, task.status);
      // 子の「今日やる」フラグ数を集約（削除済み子は対象外）
      const todayCount = activeChildren.filter(c => c.todayFlag).length;
      if (todayCount > 0) {
        task.todayCount = todayCount;
      }
      // KT-108: 子の「今週やる」フラグ数を集約（削除済み子は対象外）
      const thisWeekCount = activeChildren.filter(c => c.thisWeekFlag).length;
      if (thisWeekCount > 0) {
        task.thisWeekCount = thisWeekCount;
      }
      // 子の「実行中」フラグを親に伝播（削除済み子は対象外）
      if (activeChildren.some(c => c.running)) {
        task.running = true;
      }
    }
  }

  return tasks;
}

function parseAllBacklogs() {
  const files = fs.readdirSync(BACKLOG_DIR)
    .filter(f => f.endsWith('.backlog.md'));

  const allTasks = [];
  for (const file of files) {
    try {
      const tasks = parseBacklogFile(path.join(BACKLOG_DIR, file));
      allTasks.push(...tasks);
    } catch (e) {
      console.error(`[parser] Error parsing ${file}:`, e.message);
    }
  }

  // アーカイブから完了チケットの詳細情報をマージ
  mergeArchiveDetails(allTasks);

  // 同一IDの重複排除: 詳細版（description/artifacts/childrenあり）を優先
  const deduped = [];
  const seen = new Map(); // id -> index in deduped
  for (const task of allTasks) {
    if (!task.id || task.id === '-') {
      deduped.push(task);
      continue;
    }
    if (seen.has(task.id)) {
      const existingIdx = seen.get(task.id);
      const existing = deduped[existingIdx];
      // 詳細が多い方を優先（description, artifacts, children で判定）
      const existingScore = (existing.description ? 1 : 0) + (existing.artifacts ? 1 : 0) + ((existing.children && existing.children.length) ? 1 : 0);
      const newScore = (task.description ? 1 : 0) + (task.artifacts ? 1 : 0) + ((task.children && task.children.length) ? 1 : 0);
      if (newScore > existingScore) {
        // 新しい方が詳細 → completedDateだけは古い方から引き継ぐ
        if (existing.completedDate && !task.completedDate) {
          task.completedDate = existing.completedDate;
        }
        deduped[existingIdx] = task;
      } else {
        // 既存の方が詳細 or 同スコア → completedDateだけ引き継ぐ
        if (task.completedDate && !existing.completedDate) {
          existing.completedDate = task.completedDate;
        }
      }
    } else {
      seen.set(task.id, deduped.length);
      deduped.push(task);
    }
  }

  // 完了カードの親EPIC番号(parentId)に、親タスクのタイトルを解決する（KT-072）。
  // 完了テーブル行が持つ親番号(例 KT-001)から、その親h3タスクの件名を引いて parentTitle に載せる。
  const titleById = {};
  for (const t of deduped) {
    if (t.id && t.id !== '-') titleById[t.id] = t.title;
  }
  for (const t of deduped) {
    // 自己参照（EP列に自分のIDが入っているケース）は親なし扱いにする
    if (t.parentId && t.parentId === t.id) {
      t.parentId = null;
      continue;
    }
    if (t.parentId && titleById[t.parentId]) {
      t.parentTitle = titleById[t.parentId];
    }
  }

  return deduped;
}

/**
 * archive/*.archive.md を読み込み、完了チケットに詳細情報（説明・成果物等）をマージする
 */
function mergeArchiveDetails(allTasks) {
  const archiveDir = path.join(BACKLOG_DIR, 'archive');
  if (!fs.existsSync(archiveDir)) return;

  const archiveFiles = fs.readdirSync(archiveDir).filter(f => f.endsWith('.archive.md'));
  const archiveMap = {}; // id -> { description, artifacts, ... }

  for (const file of archiveFiles) {
    try {
      const content = fs.readFileSync(path.join(archiveDir, file), 'utf8');
      const lines = content.split(/\r?\n/);
      let current = null;

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        // ## [ID] タイトル... のパターン
        const headerMatch = line.match(/^##\s+\[([^\]]+)\]\s+/);
        if (headerMatch) {
          if (current) archiveMap[current.id] = current;
          current = { id: headerMatch[1] };
          continue;
        }

        if (!current) continue;

        // フィールド: - key: value
        const fieldMatch = line.match(/^\s*-\s+(.+?)[:：]\s*(.*)/);
        if (fieldMatch) {
          const key = fieldMatch[1].trim();
          const value = fieldMatch[2].trim();
          switch (key) {
            case '説明':
              current.description = value;
              while (i + 1 < lines.length) {
                const nextLine = lines[i + 1];
                if (!nextLine.trim()) break;
                if (/^\s*-\s+/.test(nextLine)) break;
                if (/^#{1,4}\s/.test(nextLine)) break;
                current.description += '\n' + nextLine.trim();
                i++;
              }
              break;
            case '成果物':
              current.artifacts = value.split(',').map(s => s.trim()).filter(Boolean);
              break;
            case '分類':
              current.category = value;
              break;
            case '担当':
              current.assignee = value;
              break;
            case 'GitLabIssue':
              // KT-139: 完了処理で本体mdのブロックが削除されても、archive.md側にissue番号が
              // 残っていればここで復元される（説明・成果物と同じ復元パターン）
              current.gitlabIssue = value;
              break;
            case 'RedmineIssue':
              // KT-160: GitLabIssueと同じ復元パターン
              current.redmineIssue = value;
              break;
          }
        }
      }
      if (current) archiveMap[current.id] = current;
    } catch (e) {
      console.error(`[archive] Error parsing ${file}:`, e.message);
    }
  }

  // 完了タスクにアーカイブの詳細をマージ
  for (const task of allTasks) {
    if (task.status === '完了' && archiveMap[task.id]) {
      const detail = archiveMap[task.id];
      if (detail.description && !task.description) task.description = detail.description;
      if (detail.artifacts) task.artifacts = detail.artifacts;
      if (detail.category && task.category === '-') task.category = detail.category;
      if (detail.assignee && !task.assignee) task.assignee = detail.assignee;
      // KT-139: 完了テーブル行(4列固定)にはGitLabIssueが乗らないため、archive.md側から復元する
      if (detail.gitlabIssue && !task.gitlabIssue) task.gitlabIssue = detail.gitlabIssue;
      // KT-160: RedmineIssueも同様に復元する
      if (detail.redmineIssue && !task.redmineIssue) task.redmineIssue = detail.redmineIssue;
    }
  }
}

/**
 * KT-108: スイムレーン判定。today > thisweek > stock の優先度で決める（単純な最大値方式）。
 * Epic（子を持つ親）は todayCount/thisWeekCount（子集約結果）が自身のフラグより優先される。
 * @param {object} item - タスク or 完了子タスクのオブジェクト
 * @returns {'today'|'thisweek'|'stock'}
 */
function computeLane(item) {
  const hasToday = !!item.todayFlag || (item.todayCount > 0);
  const hasThisWeek = !!item.thisWeekFlag || (item.thisWeekCount > 0);
  if (hasToday) return 'today';
  if (hasThisWeek) return 'thisweek';
  return 'stock';
}

function buildBoard() {
  // KT-096: 論理削除済みタスクはボードのどこにも表示しない（h3本体・h4子タスクの両方）
  const allTasks = parseAllBacklogs().filter(t => !t.deleted);
  for (const t of allTasks) {
    if (t.children && t.children.length > 0) {
      t.children = t.children.filter(c => !c.deleted);
    }
  }

  // KT-079: 完了h4子タスクを集約（完了カラムを「履歴ビュー」として h4 まで見せる）。
  // 親h3タイトルを解決し、isChild/project/parentId/parentTitle を付与する。
  const titleById = {};
  for (const t of allTasks) {
    if (t.id && t.id !== '-') titleById[t.id] = t.title;
  }
  const completedChildren = [];
  for (const t of allTasks) {
    if (!t.children || t.children.length === 0) continue;
    for (const ch of t.children) {
      if (ch.deleted) continue; // KT-096: 論理削除済みの子は完了カラムにも出さない
      if (ch.status !== '完了') continue;
      const pid = ch.parentId || t.id;
      completedChildren.push({
        ...ch,
        project: t.project,
        parentId: pid,
        parentTitle: titleById[pid] || t.title,
        isChild: true,   // 論点3: フロントでビュー専用（ドラッグ不可）にする目印
      });
    }
  }

  const columns = config.columns.map(col => {
    const isDone = col.compact || col.id === 'done';
    let items = allTasks.filter(t => col.match.includes(t.status));
    if (isDone) {
      // 論点1: 子を持つEpicは完了カラムから除外（子カードが実作業を表すため重複回避）
      items = items.filter(t => !(t.childrenTotal > 0));
      // 完了h4子タスクを統合（'完了'を扱うカラムのみ）
      if (col.match.includes('完了')) {
        items = items.concat(completedChildren);
      }
    }
    // KT-108: 完了カラム以外にレーン(today/thisweek/stock)を付与。完了カラムはレーン分割対象外。
    // Epicミニボードでも子タスク単位でレーン分割できるよう、childrenの各要素にもlaneを付与する。
    if (!isDone) {
      items = items.map(t => {
        const withLane = { ...t, lane: computeLane(t) };
        if (t.children && t.children.length > 0) {
          withLane.children = t.children.map(c => ({ ...c, lane: computeLane(c) }));
        }
        return withLane;
      });
    }
    const totalCount = items.length;
    // 完了カラムは日付新しい順、同日内はID降順（新しい番号が上）にソート
    if (isDone) {
      items.sort((a, b) => {
        const da = a.completedDate || '0000-00-00';
        const db = b.completedDate || '0000-00-00';
        const dateCmp = db.localeCompare(da); // 降順（新しい順）
        if (dateCmp !== 0) return dateCmp;
        // 同日: 完了ts（新しい順）→ 無ければID降順（KT-053）
        if (a.completedTs && b.completedTs) {
          const tsCmp = b.completedTs.localeCompare(a.completedTs);
          if (tsCmp !== 0) return tsCmp;
        }
        return (b.id || '').localeCompare(a.id || ''); // 同日ならID降順
      });
    }
    // limitはフロント側で制御するため、サーバーでは切らない（全件返す）
    return {
      id: col.id,
      label: col.label,
      match: col.match,
      items,
      totalCount,
      limit: col.limit || null,
      visibleFields: col.visibleFields || null,
      compact: col.compact || false,
    };
  });

  // プロジェクト一覧を抽出
  // KT-103: タスクが1件もない新規ワークスペースも選択肢に出すため、
  // タスクから集計した名前 と config.projects[].name（登録済み全ワークスペース）の和集合を取る。
  const projectSet = new Set(allTasks.map(t => t.project).filter(Boolean));
  for (const p of (config.projects || [])) {
    if (p.name) projectSet.add(p.name);
  }
  const projects = [...projectSet].sort();

  // プロジェクト別残タスク数（完了以外のh3タスク）
  const remainingByProject = {};
  for (const t of allTasks) {
    if (!t.project || t.status === '完了') continue;
    remainingByProject[t.project] = (remainingByProject[t.project] || 0) + 1;
  }

  // KT-172: プロジェクト（ワークスペース）別「実行中」タスクの有無（ヘッダーバッジのスピナー表示用）。
  // todayPinCountと同じ考え方で、子を持つ親(Epic)自身のrunningフラグ（子から伝播された値）は見ず、
  // 子タスク自身のrunningフラグを見る。親タスク（EPIC）自体は表示対象外という要件のため。
  const runningByProject = {};
  // フッターのステータスバー用: 実行中タスクの一覧（id, title, project）。
  // EPIC自身は対象外、子タスクの実行中のみを集める（単発タスクはそのまま）。
  const runningTasks = [];
  for (const t of allTasks) {
    if (!t.project) continue;
    const hasChildren = t.children && t.children.length > 0;
    const hasRunning = hasChildren
      ? t.children.some(c => !c.deleted && c.running)
      : !!t.running;
    if (hasRunning) {
      runningByProject[t.project] = true;
    }
    if (hasChildren) {
      for (const c of t.children) {
        if (!c.deleted && c.running) {
          runningTasks.push({ id: c.id, title: c.title, project: t.project, isChild: true, parentId: t.id });
        }
      }
    } else if (t.running) {
      runningTasks.push({ id: t.id, title: t.title, project: t.project, isChild: false });
    }
  }

  // KT-133: 「今日やる」ピンの総数（ヘッダーの📌ボタン横に表示）。
  // フロントのhasTodayFlag判定（isEpic ? todayCount : todayFlag）と同じ考え方で、
  // 子を持つ親(Epic)自身のフラグは数えず、子タスクのフラグを数える。
  let todayPinCount = 0;
  for (const t of allTasks) {
    if (t.children && t.children.length > 0) {
      todayPinCount += t.children.filter(c => c.todayFlag).length;
    } else if (t.todayFlag) {
      todayPinCount++;
    }
  }

  // KT-043: かんばんの完了カラムでは重複回避のため意図的に非表示にしている
  // 「子が全員完了した親EPIC」を、グリッド一覧ビュー専用の軽量配列として別途返す。
  // かんばん側のcolumns構築・表示ロジック（論点1のfilter）は変更しない（KT-079の仕様はそのまま維持）。
  const completedEpics = allTasks
    .filter(t => t.childrenTotal > 0 && t.status === '完了')
    .map(t => ({
      id: t.id, title: t.title, project: t.project, status: t.status,
      category: t.category, description: t.description, origin: t.origin,
      childrenTotal: t.childrenTotal, childrenDone: t.childrenDone,
      completedDate: t.completedDate || null, // h3自体は完了日フィールドを持たない場合が多い（未設定なら空欄表示）
    }));

  // KT-141: カードのGitLab issueバッジのリンク先URLをフロントで組み立てるための軽量マップ。
  // issue番号だけをタスク側に保持し（KT-139の決定通り）、host/projectPathはプロジェクト設定側の
  // 最新値を使うことで、プロジェクトパス変更やホスト移行に強くする。
  const gitlabProjectInfo = {};
  for (const p of (config.projects || [])) {
    if (p.file === 'inbox') continue;
    const info = gitlabLinks.getGitlabConfigForProject(config.projects, config.gitlabHosts, p.file);
    if (info.configured) {
      gitlabProjectInfo[p.name] = { host: info.host, projectPath: info.projectPath };
    }
  }

  // KT-162: カードのRedmineチケットバッジのリンク先URLをフロントで組み立てるための軽量マップ。
  // gitlabProjectInfoと同じ設計（チケット番号だけをタスク側に保持し、host/projectIdentifierは
  // プロジェクト設定側の最新値を使う）。
  const redmineProjectInfo = {};
  for (const p of (config.projects || [])) {
    if (p.file === 'inbox') continue;
    const info = redmineLinks.getRedmineConfigForProject(config.projects, config.redmineHosts, p.file);
    if (info.configured) {
      redmineProjectInfo[p.name] = { host: info.host, projectIdentifier: info.projectIdentifier };
    }
  }

  // KT-191: Inbox（未分類の架空ワークスペース）の表示名。ワークスペース軸のレーンで先頭に固定するために渡す。
  // 判定基準は GitLab/Redmine 連携の除外と同じ file === 'inbox'（表示名の文字列に依存させない）。
  const inboxProj = (config.projects || []).find(p => p.file === 'inbox');
  const inboxProject = inboxProj ? inboxProj.name : null;

  return {
    columns, projects, remainingByProject, runningByProject, runningTasks, todayPinCount,
    inboxProject, // KT-191: ワークスペースレーンの先頭固定に使う
    completedEpics, // KT-043: グリッド一覧ビュー専用（かんばんのcolumnsには影響しない）
    updatedAt: new Date().toISOString(),
    workspaceMap: getWorkspaceMap(),
    workspaceFilterMap: getWorkspaceFilterMap(),
    defaultParentDir: config.defaultParentDir || '', // KT-060: 作成ダイアログの親ディレクトリ初期値
    kiroCliAvailable: isKiroCliAvailable(), // KT-118: ワークスペース作成/起動ボタンの事前警告表示に使う
    gitlabProjectInfo, // KT-141: カードのGitLab issueバッジ用（{ [projectName]: { host, projectPath } }）
    redmineProjectInfo, // KT-162: カードのRedmineチケットバッジ用（{ [projectName]: { host, projectIdentifier } }）
    configNotice: lastConfigNotice, // KT-175: config再読込のお知らせ（フッターのステータスバーに一時表示）
  };
}

// ============================================================
// Activity (KT-184)
// ============================================================

/**
 * チケットIDのプレフィクスからワークスペース表示名を引く（KT-184）。
 * decisions/<ID>.md のように、タスク本体が見つからない場合でもWSを特定するために使う。
 * @param {string} id - 例 "KT-183"
 * @returns {string|null}
 */
function projectNameByPrefix(id) {
  const m = String(id || '').match(/^([A-Z]{2})-/);
  if (!m) return null;
  const p = (config.projects || []).find(x => x.prefix === m[1]);
  return p ? p.name : null;
}

/**
 * decisions/*.md を読み、決定記録イベントの素材を返す（KT-184）。
 * ファイル名がチケットID、本文冒頭の「- 状態: xxx / 日付: YYYY-MM-DD」から日付と状態を拾う。
 * 日付が読めないファイルはイベントとして置けないためスキップする（ログのみ残す）。
 * @returns {Array<{id: string, date: string, decisionStatus: string|null, subtitle: string|null, path: string}>}
 */
function parseDecisions() {
  const dir = path.join(BACKLOG_DIR, 'decisions');
  if (!fs.existsSync(dir)) return [];

  const results = [];
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.md'))) {
    try {
      const content = fs.readFileSync(path.join(dir, file), 'utf8');
      // メタ情報は冒頭に固まっているため、先頭20行だけを見る（本文中の日付を拾わないためのガード）
      const head = content.split(/\r?\n/).slice(0, 20);

      let date = null;
      let decisionStatus = null;
      for (const line of head) {
        if (!date) {
          // 「日付: 2026-07-24（一次対応実施: 2026-08-03）」のように補足が続くケースがあるため、
          // 最初に現れた日付だけを採用する。
          const m = line.match(/日付[:：]\s*(\d{4}-\d{2}-\d{2})/);
          if (m) date = m[1];
        }
        if (!decisionStatus) {
          // 「- 状態: 決定 / 日付: ...」の状態部分だけを取り出す（スラッシュ以降は日付なので捨てる）
          const s = line.match(/^\s*-\s+状態[:：]\s*([^/／]+)/);
          if (s) decisionStatus = s[1].trim();
        }
        if (date && decisionStatus) break;
      }

      if (!date) {
        console.log(`[activity] decisions/${file}: 日付が読めないためスキップ`);
        continue;
      }

      // 「# KT-071 決定記録 — バックログの再編」のようにサブタイトルが付く場合は拾う
      const h1 = head.find(l => /^#\s+/.test(l)) || '';
      const subtitleMatch = h1.match(/決定記録\s*[—–-]\s*(.+)$/);

      results.push({
        id: path.basename(file, '.md'),
        date,
        decisionStatus,
        subtitle: subtitleMatch ? subtitleMatch[1].trim() : null,
        path: `decisions/${file}`,
      });
    } catch (e) {
      console.error(`[activity] Error parsing decisions/${file}:`, e.message);
    }
  }
  return results;
}

/**
 * アクティビティー（作業履歴）のイベント配列を組み立てる（KT-184 / 設計: decisions/KT-183.md）。
 *
 * ダッシュボードは現在状態しかmdに書かないため、状態遷移ログが存在しない。
 * そこで、mdに残る痕跡からイベントを再構成する:
 *   - completed: 完了日 / 完了ts
 *   - deleted:   削除日 / 削除ts（移送に伴う削除は reason に移送先が入る）
 *   - decision:  decisions/<ID>.md の日付
 *
 * 時刻(ts)を持たないイベントが混ざる点に注意（h3単発タスクの完了は✅テーブルの4列に落ちて
 * 完了tsが失われる／決定記録は日付のみ）。並びは「日付降順 → ts降順（tsなしはその日の末尾）
 * → ID降順」で安定させる。buildBoard() の完了カラムと同じ考え方（KT-053）。
 *
 * @returns {{events: Array<Object>, counts: Object, countsByProject: Object, updatedAt: string}}
 */
function buildActivity() {
  // buildBoard() は論理削除タスクを除外するため、削除イベントを拾えない。パーサー結果を直接使う。
  const allTasks = parseAllBacklogs();

  // ID → 件名 / ワークスペース の解決表（親タイトルの補完と、決定記録のWS特定に使う）
  const titleById = {};
  const projectById = {};
  for (const t of allTasks) {
    if (t.id && t.id !== '-') {
      titleById[t.id] = t.title;
      if (t.project) projectById[t.id] = t.project;
    }
    for (const ch of (t.children || [])) {
      if (ch.id && ch.id !== '-') {
        titleById[ch.id] = ch.title;
        if (t.project) projectById[ch.id] = t.project;
      }
    }
  }

  const events = [];

  /**
   * 1タスク分の痕跡からイベントを積む。
   * 完了と削除の両方の痕跡を持つタスクは「完了させた後に片付けた」という実際に起きた2つの出来事なので、
   * 両方をイベントとして出す（履歴ビューとしてはどちらも事実）。
   */
  function pushTaskEvents(task, opts) {
    const base = {
      id: (task.id && task.id !== '-') ? task.id : null,
      title: task.title || '',
      project: opts.project || null,
      category: (task.category && task.category !== '-') ? task.category : null,
      isChild: !!opts.isChild,
      parentId: opts.parentId || null,
      parentTitle: opts.parentId ? (titleById[opts.parentId] || null) : null,
      hasChildren: !!(task.children && task.children.length > 0),
    };

    if (task.completedDate && !opts.skipCompleted) {
      events.push({
        ...base,
        type: 'completed',
        date: task.completedDate,
        ts: task.completedTs || null,
      });
    }

    if (task.deleted && (task.deletedDate || task.deletedTs)) {
      events.push({
        ...base,
        type: 'deleted',
        date: task.deletedDate || String(task.deletedTs).slice(0, 10),
        ts: task.deletedTs || null,
        deletedBy: task.deletedBy || null,
        // KT-061の移送は「元タスクを論理削除 + 削除理由に移送先」で表現される。
        // フロントはこれを見て「移送」として補足表示できる。
        reason: task.deletedReason || null,
      });
    }
  }

  for (const t of allTasks) {
    const hasChildren = !!(t.children && t.children.length > 0);
    pushTaskEvents(t, {
      project: t.project,
      // 完了テーブル行(✅)の2列目に親EPIC番号が入るため、h3でも親を持つことがある（KT-072）
      parentId: t.parentId || null,
      isChild: false,
      // 子を持つEPIC自身の完了は、子の完了イベントと内容が重複するため出さない（KT-183の決定）。
      // タイムラインではEPICは子をまとめる見出しとして描く。削除は親固有の事実なので出す。
      skipCompleted: hasChildren,
    });

    for (const ch of (t.children || [])) {
      pushTaskEvents(ch, {
        project: t.project,   // h4子タスクはprojectを持たないため親から継承（buildBoardと同じ）
        parentId: ch.parentId || t.id,
        isChild: true,
      });
    }
  }

  // --- 決定記録イベント ---
  for (const d of parseDecisions()) {
    events.push({
      type: 'decision',
      date: d.date,
      ts: null,   // 決定記録は日付粒度のみ
      id: d.id,
      // 件名はバックログ側のタスク名を優先（アーカイブ済みで引けない場合はサブタイトル）
      title: titleById[d.id] || d.subtitle || '決定記録',
      project: projectById[d.id] || projectNameByPrefix(d.id),
      category: null,
      isChild: false,
      parentId: null,
      parentTitle: null,
      hasChildren: false,
      decisionStatus: d.decisionStatus || null,
      path: d.path,
    });
  }

  // 日付降順 → ts降順（ts無しはその日の末尾）→ ID降順
  events.sort((a, b) => {
    const dateCmp = (b.date || '0000-00-00').localeCompare(a.date || '0000-00-00');
    if (dateCmp !== 0) return dateCmp;
    if (a.ts && b.ts) {
      const tsCmp = b.ts.localeCompare(a.ts);
      if (tsCmp !== 0) return tsCmp;
    } else if (a.ts && !b.ts) {
      return -1;
    } else if (!a.ts && b.ts) {
      return 1;
    }
    return (b.id || '').localeCompare(a.id || '');
  });

  // 種別タブのバッジ用カウント
  const counts = { all: events.length, completed: 0, deleted: 0, decision: 0 };
  for (const e of events) {
    counts[e.type] = (counts[e.type] || 0) + 1;
  }

  // WSチップ用カウント（イベントを持つワークスペースのみ）
  const countsByProject = {};
  for (const e of events) {
    if (!e.project) continue;
    countsByProject[e.project] = (countsByProject[e.project] || 0) + 1;
  }

  return { events, counts, countsByProject, updatedAt: new Date().toISOString() };
}

// kiro CLIが起動可能な状態か（config.kiroCliPathが設定済みかつ実在するか）を返す（KT-118）
function isKiroCliAvailable() {
  return !!(config.kiroCliPath && fs.existsSync(config.kiroCliPath));
}

// プロジェクト表示名 → ワークスペースパスのマッピングを返す
function getWorkspaceMap() {
  const map = {};
  for (const p of config.projects) {
    if (p.workspace) {
      map[p.name] = p.workspace;
    }
  }
  return map;
}

// ワークスペース識別子 → プロジェクト表示名のマッピングを返す
// URLパラメータ ?workspace=xxx で使う。file名、name、パス末尾ディレクトリ名でマッチ可能
function getWorkspaceFilterMap() {
  const map = {};
  for (const p of config.projects) {
    // file名でマッチ (e.g. "kiro-todo")
    if (p.file) map[p.file.toLowerCase()] = p.name;
    // name でマッチ (e.g. "kiro-todo")
    if (p.name) map[p.name.toLowerCase()] = p.name;
    // workspace パスの末尾ディレクトリ名でマッチ
    if (p.workspace) {
      const dirName = p.workspace.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
      if (dirName) map[dirName.toLowerCase()] = p.name;
    }
  }
  return map;
}

// ============================================================
// HTTP Server + Static Files
// ============================================================

const publicDir = path.join(__dirname, 'public');

// ============================================================
// Status Update API
// ============================================================

/**
 * mdファイル内の指定タスクのステータスを書き換える
 * @param {string} taskId - タスクID (e.g. "KT-007")
 * @param {string} newStatus - 新しいステータス (e.g. "進行中")
 * @param {boolean} isChild - 子タスク(h4)かどうか
 * @returns {{ success: boolean, file?: string, error?: string }}
 */
function updateTaskStatus(taskId, newStatus, isChild = false) {
  const files = fs.readdirSync(BACKLOG_DIR)
    .filter(f => f.endsWith('.backlog.md'));

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    // タスクヘッダーを探す (h3 or h4)
    // isChild=false の場合、h3で見つからなければh4にフォールバック
    const h3Regex = new RegExp(`^###\\s+\\[${escapeRegex(taskId)}\\]`);
    const h4Regex = new RegExp(`^####\\s+\\[${escapeRegex(taskId)}\\]`);

    let taskLineIdx = -1;
    if (isChild) {
      // 明示的にh4指定
      for (let i = 0; i < lines.length; i++) {
        if (h4Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
    } else {
      // h3を探す → 見つからなければh4にフォールバック
      for (let i = 0; i < lines.length; i++) {
        if (h3Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
      if (taskLineIdx === -1) {
        for (let i = 0; i < lines.length; i++) {
          if (h4Regex.test(lines[i])) { taskLineIdx = i; break; }
        }
      }
    }

    if (taskLineIdx === -1) continue; // このファイルにはない

    // KT-保留判定: EPIC(子を持つh3)を「保留」にしようとした場合、
    // computeParentStatus により子の進捗が優先されて実際には保留表示にならないケースがある。
    // 「なんでだっけ？」と分からなくなるのを防ぐため、原因をレスポンスに含めてユーザーに伝える。
    let blockedInfo = null;
    if (!isChild && newStatus === '保留') {
      // EPICブロックの終端: 次のh2(##)またはh3(###)まで（h4子タスクはブロック内として含める）
      let epicBlockEnd = lines.length;
      for (let i = taskLineIdx + 1; i < lines.length; i++) {
        if (/^#{2,3}\s/.test(lines[i])) { epicBlockEnd = i; break; }
      }

      const childStatuses = [];
      let curChildId = null, curChildTitle = '', curChildStatus = '未着手', curChildDeleted = false;
      const flushChild = () => {
        if (curChildId) {
          childStatuses.push({ id: curChildId, title: curChildTitle, status: curChildStatus, deleted: curChildDeleted });
        }
      };
      for (let i = taskLineIdx + 1; i < epicBlockEnd; i++) {
        const cm = lines[i].match(/^####\s+\[([^\]]+)\]\s+(.+)/);
        if (cm) {
          flushChild();
          curChildId = cm[1];
          curChildTitle = cm[2].replace(/[（(]親[:：].+?[）)]\s*$/, '').trim();
          curChildStatus = '未着手';
          curChildDeleted = false;
          continue;
        }
        if (curChildId) {
          const sm = lines[i].match(/^\s*-\s+状態[:：]\s*(.*)/);
          if (sm) { curChildStatus = sm[1].trim(); continue; }
          const dm = lines[i].match(/^\s*-\s+削除[:：]\s*(.*)/);
          if (dm && dm[1].trim() === 'true') { curChildDeleted = true; continue; }
        }
      }
      flushChild();

      const activeChildren = childStatuses.filter(c => !c.deleted);
      if (activeChildren.length > 0) {
        const allDone = activeChildren.every(c => c.status === '完了');
        if (allDone) {
          blockedInfo = {
            reason: 'all-done',
            message: '子タスクが全て完了のため、保留ではなく完了として表示されるよ。',
          };
        } else {
          // 「未着手」「未着手（素材あり）」は保留と同格（着手前）扱い。
          // 「進行中」以上の子が居る場合だけ、保留への変更がブロックされる。
          let maxRank = -1;
          let maxChild = null;
          for (const c of activeChildren) {
            if (c.status === '完了') continue;
            const rank = getStatusRank(c.status);
            if (rank > maxRank) { maxRank = rank; maxChild = c; }
          }
          if (maxChild && maxRank >= getStatusRank('進行中')) {
            blockedInfo = {
              reason: 'child-in-progress',
              message: `子タスク [${maxChild.id}] ${maxChild.title}（${maxChild.status}）があるため、保留ではなくその進捗が優先表示されるよ。`,
              blockingChild: maxChild,
            };
          }
        }
      }
    }

    // タスクヘッダーの次の行から「- 状態:」を探す
    // 次のh3/h4/h2が来るまでの範囲内で
    let statusLineIdx = -1;
    for (let i = taskLineIdx + 1; i < lines.length; i++) {
      if (/^#{2,4}\s/.test(lines[i])) break; // 次のセクション/タスク
      if (/^\s*-\s+状態[:：]/.test(lines[i])) {
        statusLineIdx = i;
        break;
      }
    }

    if (statusLineIdx !== -1) {
      // 既存の「- 状態:」行を書き換え
      lines[statusLineIdx] = `- 状態: ${newStatus}`;
    } else {
      // 「- 状態:」行がない場合、ヘッダー直後に挿入
      lines.splice(taskLineIdx + 1, 0, `- 状態: ${newStatus}`);
    }

    // 完了時: 「今日やる」フラグを自動解除 + 完了日付与
    // （「実行中」フラグの解除は KT-132 対応でこのif/elseの外に一般化した。完了時もそちらでカバーされる）
    if (newStatus === '完了') {
      // タスクブロック範囲を再計算（状態行挿入で行数が変わっている可能性）
      let blockEnd = lines.length;
      for (let i = taskLineIdx + 1; i < lines.length; i++) {
        if (/^#{2,4}\s/.test(lines[i])) { blockEnd = i; break; }
      }
      for (let i = taskLineIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+今日やる[:：]/.test(lines[i])) {
          lines.splice(i, 1);
          blockEnd--;
          break;
        }
      }
      // 完了日を付与（JST）＋ソート用の完了ts（同日内の完了順を安定させる, KT-053）
      const now = new Date();
      const jstDate = new Date(now.getTime() + 9 * 60 * 60 * 1000);
      const dateStr = jstDate.toISOString().slice(0, 10);
      const pad2 = n => String(n).padStart(2, '0');
      // jstDateはUTC+9シフト済みなのでgetUTC*でJSTの壁掛け時刻が得られる
      const tsStr = `${dateStr}T${pad2(jstDate.getUTCHours())}:${pad2(jstDate.getUTCMinutes())}:${pad2(jstDate.getUTCSeconds())}+09:00`;
      // --- 完了日（日付のみ。表示・今日だけフィルタ・アーカイブテーブルのキー） ---
      let completedLineIdx = -1;
      for (let i = taskLineIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+完了日[:：]/.test(lines[i])) {
          completedLineIdx = i;
          break;
        }
      }
      if (completedLineIdx !== -1) {
        // 既存の完了日を上書き
        lines[completedLineIdx] = `- 完了日: ${dateStr}`;
      } else {
        // 状態行の直後に挿入
        const insertIdx = statusLineIdx !== -1 ? statusLineIdx + 1 : taskLineIdx + 1;
        lines.splice(insertIdx, 0, `- 完了日: ${dateStr}`);
        blockEnd++;
        completedLineIdx = insertIdx;
      }
      // --- 完了ts（完了日行の直後。ソートのタイブレーク専用, KT-053） ---
      let tsLineIdx = -1;
      for (let i = taskLineIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+完了ts[:：]/.test(lines[i])) {
          tsLineIdx = i;
          break;
        }
      }
      if (tsLineIdx !== -1) {
        lines[tsLineIdx] = `- 完了ts: ${tsStr}`;
      } else {
        lines.splice(completedLineIdx + 1, 0, `- 完了ts: ${tsStr}`);
        blockEnd++;
      }
    } else {
      // 完了以外に変更: 完了日・完了ts行があれば削除
      let blockEnd = lines.length;
      for (let i = taskLineIdx + 1; i < lines.length; i++) {
        if (/^#{2,4}\s/.test(lines[i])) { blockEnd = i; break; }
      }
      for (let i = taskLineIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+完了日[:：]/.test(lines[i])) {
          lines.splice(i, 1);
          blockEnd--;
          break;
        }
      }
      for (let i = taskLineIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+完了ts[:：]/.test(lines[i])) {
          lines.splice(i, 1);
          break;
        }
      }
    }

    // KT-132: 「実行中」フラグはステータスが「進行中」でなくなったら自動解除する。
    // 完了・保留・未着手いずれに変更してもスピナーが止まらなかった不具合の対応。
    // （旧実装は「完了」時のみ解除していたため、保留/未着手への変更が抜けていた）
    if (newStatus !== '進行中') {
      let blockEnd = lines.length;
      for (let i = taskLineIdx + 1; i < lines.length; i++) {
        if (/^#{2,4}\s/.test(lines[i])) { blockEnd = i; break; }
      }
      for (let i = taskLineIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+実行中[:：]/.test(lines[i])) {
          lines.splice(i, 1);
          break;
        }
      }
    }

    // ファイル書き戻し
    const newContent = lines.join('\n');
    fs.writeFileSync(filePath, newContent, 'utf8');
    console.log(`[api] Updated ${taskId} -> ${newStatus} in ${file}`);
    return { success: true, file, blockedInfo };
  }

  return { success: false, error: `Task ${taskId} not found` };
}

/**
 * タスクの「今日やる」フラグをトグルする
 * @param {string} taskId - タスクID
 * @param {boolean} isChild - h4子タスクか
 * @param {boolean} value - true=ON, false=OFF
 * @returns {{ success: boolean, todayFlag?: boolean, error?: string }}
 */
function toggleTodayFlag(taskId, isChild = false, value = true) {
  const files = fs.readdirSync(BACKLOG_DIR)
    .filter(f => f.endsWith('.backlog.md'));

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    let lines = content.split(/\r?\n/);

    // タスクヘッダーを探す
    // isChild=false の場合、h3で見つからなければh4にフォールバック
    const h3Regex = new RegExp(`^###\\s+\\[${escapeRegex(taskId)}\\]`);
    const h4Regex = new RegExp(`^####\\s+\\[${escapeRegex(taskId)}\\]`);

    let taskLineIdx = -1;
    if (isChild) {
      for (let i = 0; i < lines.length; i++) {
        if (h4Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
    } else {
      for (let i = 0; i < lines.length; i++) {
        if (h3Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
      if (taskLineIdx === -1) {
        for (let i = 0; i < lines.length; i++) {
          if (h4Regex.test(lines[i])) { taskLineIdx = i; break; }
        }
      }
    }

    if (taskLineIdx === -1) continue;

    // --- 単一タスクのフラグを操作するヘルパー（lines配列を直接変更） ---
    function applyFlag(startIdx, lines) {
      // ブロック範囲を特定（次のh2/h3/h4まで）
      let blockEnd = lines.length;
      for (let i = startIdx + 1; i < lines.length; i++) {
        if (/^#{2,4}\s/.test(lines[i])) { blockEnd = i; break; }
      }

      // 既存の「- 今日やる:」行を探す
      let todayLineIdx = -1;
      for (let i = startIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+今日やる[:：]/.test(lines[i])) {
          todayLineIdx = i;
          break;
        }
      }

      if (value) {
        if (todayLineIdx === -1) {
          let insertAfter = startIdx;
          for (let i = startIdx + 1; i < blockEnd; i++) {
            if (/^\s*-\s+状態[:：]/.test(lines[i])) { insertAfter = i; break; }
          }
          lines.splice(insertAfter + 1, 0, '- 今日やる: true');
          return 1; // 1行挿入した
        }
      } else {
        if (todayLineIdx !== -1) {
          lines.splice(todayLineIdx, 1);
          return -1; // 1行削除した
        }
      }
      return 0; // 変更なし
    }

    // 自身のフラグを操作（子タスクの場合、または子を持たない親タスクの場合）
    if (isChild) {
      applyFlag(taskLineIdx, lines);
    } else {
      // 親タスク: 配下のh4子タスクを全て一括操作
      // まず親のブロック範囲を特定（次のh2/h3まで）
      let parentEnd = lines.length;
      for (let i = taskLineIdx + 1; i < lines.length; i++) {
        if (/^#{2,3}\s/.test(lines[i])) { parentEnd = i; break; }
      }

      // 配下のh4子タスクを収集
      const childIndices = [];
      for (let i = taskLineIdx + 1; i < parentEnd; i++) {
        if (/^####\s+\[/.test(lines[i])) {
          childIndices.push(i);
        }
      }

      if (childIndices.length > 0) {
        // 子がある場合: 子を全て一括操作（後ろから処理して行番号ズレを回避）
        for (let c = childIndices.length - 1; c >= 0; c--) {
          applyFlag(childIndices[c], lines);
        }
      } else {
        // 子がない単発タスク: 自身にフラグ操作
        applyFlag(taskLineIdx, lines);
      }
    }

    fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
    console.log(`[api] Toggle today flag: ${taskId} -> ${value} (isChild=${isChild}) in ${file}`);
    return { success: true, taskId, todayFlag: value };
  }

  return { success: false, error: `Task ${taskId} not found` };
}

/**
 * KT-108: タスクの「今週やる」フラグをトグルする（スイムレーン用。toggleTodayFlagと同じロジック）
 * @param {string} taskId - タスクID
 * @param {boolean} isChild - h4子タスクか
 * @param {boolean} value - true=ON, false=OFF
 * @returns {{ success: boolean, thisWeekFlag?: boolean, error?: string }}
 */
function toggleThisWeekFlag(taskId, isChild = false, value = true) {
  const files = fs.readdirSync(BACKLOG_DIR)
    .filter(f => f.endsWith('.backlog.md'));

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    let lines = content.split(/\r?\n/);

    const h3Regex = new RegExp(`^###\\s+\\[${escapeRegex(taskId)}\\]`);
    const h4Regex = new RegExp(`^####\\s+\\[${escapeRegex(taskId)}\\]`);

    let taskLineIdx = -1;
    if (isChild) {
      for (let i = 0; i < lines.length; i++) {
        if (h4Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
    } else {
      for (let i = 0; i < lines.length; i++) {
        if (h3Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
      if (taskLineIdx === -1) {
        for (let i = 0; i < lines.length; i++) {
          if (h4Regex.test(lines[i])) { taskLineIdx = i; break; }
        }
      }
    }

    if (taskLineIdx === -1) continue;

    function applyFlag(startIdx, lines) {
      let blockEnd = lines.length;
      for (let i = startIdx + 1; i < lines.length; i++) {
        if (/^#{2,4}\s/.test(lines[i])) { blockEnd = i; break; }
      }

      let thisWeekLineIdx = -1;
      for (let i = startIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+今週やる[:：]/.test(lines[i])) {
          thisWeekLineIdx = i;
          break;
        }
      }

      if (value) {
        if (thisWeekLineIdx === -1) {
          let insertAfter = startIdx;
          for (let i = startIdx + 1; i < blockEnd; i++) {
            if (/^\s*-\s+状態[:：]/.test(lines[i])) { insertAfter = i; break; }
          }
          lines.splice(insertAfter + 1, 0, '- 今週やる: true');
          return 1;
        }
      } else {
        if (thisWeekLineIdx !== -1) {
          lines.splice(thisWeekLineIdx, 1);
          return -1;
        }
      }
      return 0;
    }

    if (isChild) {
      applyFlag(taskLineIdx, lines);
    } else {
      let parentEnd = lines.length;
      for (let i = taskLineIdx + 1; i < lines.length; i++) {
        if (/^#{2,3}\s/.test(lines[i])) { parentEnd = i; break; }
      }

      const childIndices = [];
      for (let i = taskLineIdx + 1; i < parentEnd; i++) {
        if (/^####\s+\[/.test(lines[i])) {
          childIndices.push(i);
        }
      }

      if (childIndices.length > 0) {
        for (let c = childIndices.length - 1; c >= 0; c--) {
          applyFlag(childIndices[c], lines);
        }
      } else {
        applyFlag(taskLineIdx, lines);
      }
    }

    fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
    console.log(`[api] Toggle this-week flag: ${taskId} -> ${value} (isChild=${isChild}) in ${file}`);
    return { success: true, taskId, thisWeekFlag: value };
  }

  return { success: false, error: `Task ${taskId} not found` };
}

/**
 * タスクの「実行中」フラグをトグルする（単体操作、親子伝播なし）
 * @param {string} taskId - タスクID
 * @param {boolean} isChild - h4子タスクか
 * @param {boolean} value - true=ON, false=OFF
 * @returns {{ success: boolean, running?: boolean, error?: string }}
 */
function toggleRunning(taskId, isChild = false, value = true) {
  const files = fs.readdirSync(BACKLOG_DIR)
    .filter(f => f.endsWith('.backlog.md'));

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    // isChild=false の場合、h3で見つからなければh4にフォールバック
    const h3Regex = new RegExp(`^###\\s+\\[${escapeRegex(taskId)}\\]`);
    const h4Regex = new RegExp(`^####\\s+\\[${escapeRegex(taskId)}\\]`);

    let taskLineIdx = -1;
    if (isChild) {
      for (let i = 0; i < lines.length; i++) {
        if (h4Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
    } else {
      for (let i = 0; i < lines.length; i++) {
        if (h3Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
      if (taskLineIdx === -1) {
        for (let i = 0; i < lines.length; i++) {
          if (h4Regex.test(lines[i])) { taskLineIdx = i; break; }
        }
      }
    }

    if (taskLineIdx === -1) continue;

    let blockEnd = lines.length;
    for (let i = taskLineIdx + 1; i < lines.length; i++) {
      if (/^#{2,4}\s/.test(lines[i])) { blockEnd = i; break; }
    }

    // 既存の「- 実行中:」行を探す
    let runLineIdx = -1;
    for (let i = taskLineIdx + 1; i < blockEnd; i++) {
      if (/^\s*-\s+実行中[:：]/.test(lines[i])) {
        runLineIdx = i;
        break;
      }
    }

    if (value) {
      if (runLineIdx === -1) {
        // 状態行の次に挿入
        let insertAfter = taskLineIdx;
        for (let i = taskLineIdx + 1; i < blockEnd; i++) {
          if (/^\s*-\s+状態[:：]/.test(lines[i])) { insertAfter = i; break; }
        }
        lines.splice(insertAfter + 1, 0, '- 実行中: true');
      }
    } else {
      if (runLineIdx !== -1) {
        lines.splice(runLineIdx, 1);
      }
    }

    fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
    console.log(`[api] Toggle running: ${taskId} -> ${value} in ${file}`);
    return { success: true, taskId, running: value };
  }

  return { success: false, error: `Task ${taskId} not found` };
}

/**
 * タスクを論理削除する（KT-096）。
 * - 親タスク(h3)で有効な子(h4, deletedでない子)が1件以上残っている場合は拒否する。
 *   ここを甘くすると「子を全部削除したのに親が消せない」事故になるため、
 *   判定は必ず「削除されていない子の件数」で行う。
 * @param {string} taskId - タスクID
 * @param {boolean} isChild - h4子タスクか
 * @param {string} deletedBy - 'user' | 'kiro'
 * @returns {{ success: boolean, taskId?: string, deletedDate?: string, error?: string, activeChildrenCount?: number }}
 */
function toggleDelete(taskId, isChild = false, deletedBy = 'user', reason = '') {
  const files = fs.readdirSync(BACKLOG_DIR)
    .filter(f => f.endsWith('.backlog.md'));

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    const h3Regex = new RegExp(`^###\\s+\\[${escapeRegex(taskId)}\\]`);
    const h4Regex = new RegExp(`^####\\s+\\[${escapeRegex(taskId)}\\]`);

    let taskLineIdx = -1;
    let foundIsChild = isChild;
    if (isChild) {
      for (let i = 0; i < lines.length; i++) {
        if (h4Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
    } else {
      for (let i = 0; i < lines.length; i++) {
        if (h3Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
      if (taskLineIdx === -1) {
        for (let i = 0; i < lines.length; i++) {
          if (h4Regex.test(lines[i])) { taskLineIdx = i; foundIsChild = true; break; }
        }
      }
    }

    if (taskLineIdx === -1) continue; // このファイルにはない

    // h3(親)の場合: 配下の有効な子タスク数をチェック（子を持たないh4は対象外）
    if (!foundIsChild) {
      let parentEnd = lines.length;
      for (let i = taskLineIdx + 1; i < lines.length; i++) {
        if (/^#{2,3}\s/.test(lines[i])) { parentEnd = i; break; }
      }

      let activeChildrenCount = 0;
      let cursor = taskLineIdx + 1;
      while (cursor < parentEnd) {
        if (/^####\s+\[/.test(lines[cursor])) {
          // この子ブロックの範囲を特定
          let childBlockEnd = parentEnd;
          for (let i = cursor + 1; i < parentEnd; i++) {
            if (/^#{2,4}\s/.test(lines[i])) { childBlockEnd = i; break; }
          }
          let childDeleted = false;
          for (let i = cursor + 1; i < childBlockEnd; i++) {
            if (/^\s*-\s+削除[:：]\s*true/.test(lines[i])) { childDeleted = true; break; }
          }
          if (!childDeleted) activeChildrenCount++;
          cursor = childBlockEnd;
        } else {
          cursor++;
        }
      }

      if (activeChildrenCount > 0) {
        return {
          success: false,
          error: '有効な子タスクが残っているため削除できません',
          activeChildrenCount,
        };
      }
    }

    // ブロック範囲（次のh2/h3/h4まで）
    let blockEnd = lines.length;
    for (let i = taskLineIdx + 1; i < lines.length; i++) {
      if (/^#{2,4}\s/.test(lines[i])) { blockEnd = i; break; }
    }

    // 既に削除済みなら何もしない（冪等）
    for (let i = taskLineIdx + 1; i < blockEnd; i++) {
      if (/^\s*-\s+削除[:：]\s*true/.test(lines[i])) {
        return { success: true, taskId, deleted: true, alreadyDeleted: true };
      }
    }

    // 削除日時（JST）
    const now = new Date();
    const jstDate = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    const dateStr = jstDate.toISOString().slice(0, 10);
    const pad2 = n => String(n).padStart(2, '0');
    const tsStr = `${dateStr}T${pad2(jstDate.getUTCHours())}:${pad2(jstDate.getUTCMinutes())}:${pad2(jstDate.getUTCSeconds())}+09:00`;

    // 「状態:」行の直後に4フィールドを挿入
    let insertAfter = taskLineIdx;
    for (let i = taskLineIdx + 1; i < blockEnd; i++) {
      if (/^\s*-\s+状態[:：]/.test(lines[i])) { insertAfter = i; break; }
    }
    const deleteFields = [
      '- 削除: true',
      `- 削除日: ${dateStr}`,
      `- 削除ts: ${tsStr}`,
      `- 削除者: ${deletedBy === 'kiro' ? 'kiro' : 'user'}`,
    ];
    // KT-061: 移送に伴う削除の場合、移送先を追跡できるよう理由を残す
    if (reason && reason.trim() && !/[\r\n]/.test(reason)) {
      deleteFields.push(`- 削除理由: ${reason.trim()}`);
    }
    lines.splice(insertAfter + 1, 0, ...deleteFields);

    fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
    console.log(`[api] Deleted (logical): ${taskId} by ${deletedBy} in ${file}`);
    return { success: true, taskId, deleted: true, deletedDate: dateStr };
  }

  return { success: false, error: `Task ${taskId} not found` };
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * KT-110: 「- 説明:」フィールドの継続行ブロックが終わる行のインデックス（exclusive）を返す。
 * 空行に当たっても即終了せず、直後（連続する空行の先）を先読みして判定する:
 *   - 先読み先が「次のフィールド(- key:)」「見出し(#{1,4})」「区切り線(---)」「表(|...|)」なら
 *     その空行より前で終端（＝空行は段落区切りではなく説明の終わりの区切りだった）
 *   - そうでなければ空行も説明文の一部（段落区切り）としてブロックに含め、読み進める
 * 読み込み(parseBacklogFile)・書き込み(updateTaskFields)の両方で使い、判定を一致させる。
 * @param {string[]} lines - ファイル全行
 * @param {number} startIdx - 「- 説明:」行の次の行インデックス
 * @param {number} limit - 探索の上限インデックス（exclusive。タスクブロック終端 or ファイル末尾）
 * @returns {number} ブロック終端インデックス（exclusive）
 */
function findDescriptionBlockEnd(lines, startIdx, limit) {
  let idx = startIdx;
  while (idx < limit) {
    const ln = lines[idx];
    if (!ln.trim()) {
      let m = idx + 1;
      while (m < limit && !lines[m].trim()) m++;
      if (m >= limit) break; // 残りが空行のみ → ここで終端（末尾の空行は含めない）
      const after = lines[m];
      if (/^\s*-\s+/.test(after)) break;   // 次のフィールド
      if (/^#{1,4}\s/.test(after)) break;  // 次の見出し
      if (/^-{3,}\s*$/.test(after)) break; // 区切り線 ---
      if (/^\|.*\|$/.test(after)) break;   // 表（完了アーカイブ等）
      idx++; // 段落区切りの空行としてブロックに含める
      continue;
    }
    if (/^\s*-\s+/.test(ln)) break;
    if (/^#{1,4}\s/.test(ln)) break;
    if (/^-{3,}\s*$/.test(ln)) break;
    if (/^\|.*\|$/.test(ln)) break;
    idx++;
  }
  return idx;
}

/**
 * タスクの件名・分類・説明・GitLabIssueを部分更新する（KT-019 インライン編集機能、KT-139でGitLabIssue追加）
 * @param {string} taskId - タスクID
 * @param {{ title?: string, category?: string, description?: string, gitlabIssue?: string }} fields - 更新するフィールド（渡されたキーだけ更新）
 * @param {boolean} isChild - h4子タスクか（未指定時はh3を優先探索し、見つからなければh4にフォールバック）
 * @returns {{ success: boolean, file?: string, error?: string }}
 */
function updateTaskFields(taskId, fields, isChild = false) {
  const files = fs.readdirSync(BACKLOG_DIR)
    .filter(f => f.endsWith('.backlog.md'));

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    const h3Regex = new RegExp(`^###\\s+\\[${escapeRegex(taskId)}\\]`);
    const h4Regex = new RegExp(`^####\\s+\\[${escapeRegex(taskId)}\\]`);

    let taskLineIdx = -1;
    let foundIsChild = isChild;
    if (isChild) {
      for (let i = 0; i < lines.length; i++) {
        if (h4Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
    } else {
      for (let i = 0; i < lines.length; i++) {
        if (h3Regex.test(lines[i])) { taskLineIdx = i; break; }
      }
      if (taskLineIdx === -1) {
        for (let i = 0; i < lines.length; i++) {
          if (h4Regex.test(lines[i])) { taskLineIdx = i; foundIsChild = true; break; }
        }
      }
    }

    if (taskLineIdx === -1) continue; // このファイルにはない

    // タスクブロックの範囲（次のh2/h3/h4まで）
    let blockEnd = lines.length;
    for (let i = taskLineIdx + 1; i < lines.length; i++) {
      if (/^#{2,4}\s/.test(lines[i])) { blockEnd = i; break; }
    }

    // --- 件名の更新（ヘッダー行の書き換え） ---
    if (typeof fields.title === 'string') {
      const headerLine = lines[taskLineIdx];
      if (foundIsChild) {
        // h4: 既存の「（親:XXX）」サフィックスを保持する（KT-019: 親子リンク破壊防止）
        const m = headerLine.match(/^(####\s+\[[^\]]+\]\s+)(.+)$/);
        if (m) {
          const rawTitle = m[2];
          const suffixMatch = rawTitle.match(/([（(]親[:：].+?[）)]\s*)$/);
          const suffix = suffixMatch ? suffixMatch[1] : '';
          lines[taskLineIdx] = `${m[1]}${fields.title}${suffix}`;
        }
      } else {
        const m = headerLine.match(/^(###\s+\[[^\]]+\]\s+)(.+)$/);
        if (m) {
          lines[taskLineIdx] = `${m[1]}${fields.title}`;
        }
      }
    }

    // --- 分類の更新 ---
    if (typeof fields.category === 'string') {
      let catLineIdx = -1;
      for (let i = taskLineIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+分類[:：]/.test(lines[i])) { catLineIdx = i; break; }
      }
      if (catLineIdx !== -1) {
        lines[catLineIdx] = `- 分類: ${fields.category}`;
      } else {
        // 「状態:」行の直後に挿入（なければヘッダー直後）
        let insertAfter = taskLineIdx;
        for (let i = taskLineIdx + 1; i < blockEnd; i++) {
          if (/^\s*-\s+状態[:：]/.test(lines[i])) { insertAfter = i; break; }
        }
        lines.splice(insertAfter + 1, 0, `- 分類: ${fields.category}`);
        blockEnd++;
      }
    }

    // --- 説明の更新（複数行の継続行フォーマットを維持） ---
    if (typeof fields.description === 'string') {
      let descLineIdx = -1;
      for (let i = taskLineIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+説明[:：]/.test(lines[i])) { descLineIdx = i; break; }
      }
      const newDescLines = fields.description.split('\n');
      const firstLine = `- 説明: ${newDescLines[0] || ''}`;
      const contLines = newDescLines.slice(1);

      if (descLineIdx !== -1) {
        // 既存の説明ブロック（継続行含む。段落区切りの空行も含む）の終端を特定して丸ごと差し替え。
        // KT-110: 空行で即終了すると、既存の説明文中に段落区切りの空行がある場合、
        // それ以降（別の段落）が「継続行ではない」と誤判定されて残置＝重複してしまう。
        // findDescriptionBlockEnd で読み込み側と同じ終端判定を行う。
        const descBlockEnd = findDescriptionBlockEnd(lines, descLineIdx + 1, blockEnd);
        const removed = descBlockEnd - descLineIdx;
        lines.splice(descLineIdx, removed, firstLine, ...contLines);
        blockEnd += (1 + contLines.length) - removed;
      } else {
        // 「分類:」→「状態:」→ヘッダーの順で挿入位置を探す
        let statusIdx = -1;
        let catIdx = -1;
        for (let i = taskLineIdx + 1; i < blockEnd; i++) {
          if (/^\s*-\s+状態[:：]/.test(lines[i])) statusIdx = i;
          if (/^\s*-\s+分類[:：]/.test(lines[i])) catIdx = i;
        }
        const insertAfter = catIdx !== -1 ? catIdx : (statusIdx !== -1 ? statusIdx : taskLineIdx);
        lines.splice(insertAfter + 1, 0, firstLine, ...contLines);
        blockEnd += 1 + contLines.length;
      }
    }

    // --- GitLabIssueの更新（KT-139: 紐付け機能で使用予定） ---
    if (typeof fields.gitlabIssue === 'string') {
      let issueLineIdx = -1;
      for (let i = taskLineIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+GitLabIssue[:：]/.test(lines[i])) { issueLineIdx = i; break; }
      }
      if (fields.gitlabIssue === '') {
        // 空文字を渡された場合は紐付け解除（行を削除）
        if (issueLineIdx !== -1) {
          lines.splice(issueLineIdx, 1);
          blockEnd--;
        }
      } else if (issueLineIdx !== -1) {
        lines[issueLineIdx] = `- GitLabIssue: ${fields.gitlabIssue}`;
      } else {
        // 「分類:」→「状態:」→ヘッダーの順で挿入位置を探す
        let statusIdx = -1;
        let catIdx = -1;
        for (let i = taskLineIdx + 1; i < blockEnd; i++) {
          if (/^\s*-\s+状態[:：]/.test(lines[i])) statusIdx = i;
          if (/^\s*-\s+分類[:：]/.test(lines[i])) catIdx = i;
        }
        const insertAfter = catIdx !== -1 ? catIdx : (statusIdx !== -1 ? statusIdx : taskLineIdx);
        lines.splice(insertAfter + 1, 0, `- GitLabIssue: ${fields.gitlabIssue}`);
        blockEnd++;
      }
    }

    // --- RedmineIssueの更新（KT-160: 紐付け機能で使用予定。GitLabIssueと同じ更新パターン） ---
    if (typeof fields.redmineIssue === 'string') {
      let issueLineIdx = -1;
      for (let i = taskLineIdx + 1; i < blockEnd; i++) {
        if (/^\s*-\s+RedmineIssue[:：]/.test(lines[i])) { issueLineIdx = i; break; }
      }
      if (fields.redmineIssue === '') {
        // 空文字を渡された場合は紐付け解除（行を削除）
        if (issueLineIdx !== -1) {
          lines.splice(issueLineIdx, 1);
          blockEnd--;
        }
      } else if (issueLineIdx !== -1) {
        lines[issueLineIdx] = `- RedmineIssue: ${fields.redmineIssue}`;
      } else {
        // 「分類:」→「状態:」→ヘッダーの順で挿入位置を探す
        let statusIdx = -1;
        let catIdx = -1;
        for (let i = taskLineIdx + 1; i < blockEnd; i++) {
          if (/^\s*-\s+状態[:：]/.test(lines[i])) statusIdx = i;
          if (/^\s*-\s+分類[:：]/.test(lines[i])) catIdx = i;
        }
        const insertAfter = catIdx !== -1 ? catIdx : (statusIdx !== -1 ? statusIdx : taskLineIdx);
        lines.splice(insertAfter + 1, 0, `- RedmineIssue: ${fields.redmineIssue}`);
        blockEnd++;
      }
    }

    fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
    console.log(`[api] Updated fields of ${taskId} in ${file}:`, Object.keys(fields));
    return { success: true, file };
  }

  return { success: false, error: `Task ${taskId} not found` };
}

/**
 * mdファイル内のタスクブロック（h3 or h4）を並び替える
 * @param {string[]} orderedIds - 並び替え後のタスクID配列
 * @param {boolean} isChild - h4子タスクの並べ替えか
 * @param {string} [parentId] - isChild=true時の親タスクID
 * @returns {{ success: boolean, error?: string }}
 */
function reorderTasks(orderedIds, isChild = false, parentId = null) {
  const files = fs.readdirSync(BACKLOG_DIR)
    .filter(f => f.endsWith('.backlog.md'));

  // h3(親タスク)の並べ替えは複数ワークスペース(複数ファイル)にまたがりうるため、
  // 「最初にヒットしたファイルでreturn」せず、該当ファイルを全て処理して変更有無を追跡する。
  let changed = false;

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    if (isChild && parentId) {
      // --- 子タスク(h4)の並べ替え ---
      // 親(h3)を見つけ、その配下のh4ブロックを並べ替える
      const parentRegex = new RegExp(`^###\\s+\\[${escapeRegex(parentId)}\\]`);
      let parentIdx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (parentRegex.test(lines[i])) { parentIdx = i; break; }
      }
      if (parentIdx === -1) continue;

      // 親の範囲: 次のh2 or h3まで
      let parentEnd = lines.length;
      for (let i = parentIdx + 1; i < lines.length; i++) {
        if (/^#{2,3}\s/.test(lines[i])) { parentEnd = i; break; }
      }

      // h4ブロックを抽出
      const childBlocks = []; // { id, startLine, endLine }
      for (let i = parentIdx + 1; i < parentEnd; i++) {
        const m = lines[i].match(/^####\s+\[([^\]]+)\]/);
        if (m) {
          const blockStart = i;
          let blockEnd = parentEnd;
          for (let j = i + 1; j < parentEnd; j++) {
            if (/^####\s/.test(lines[j])) { blockEnd = j; break; }
          }
          childBlocks.push({ id: m[1], startLine: blockStart, endLine: blockEnd });
          i = blockEnd - 1; // skip to end of block
        }
      }

      // orderedIds に含まれるブロックだけ対象
      const blockMap = {};
      for (const b of childBlocks) { blockMap[b.id] = b; }

      // 全てのIDがこのファイルに存在するか確認
      const foundAll = orderedIds.every(id => blockMap[id]);
      if (!foundAll) continue;

      // 並べ替え実行: 元のブロック領域を削除して、新しい順序で挿入
      // ブロックの行データを収集
      const blockLines = {};
      for (const b of childBlocks) {
        blockLines[b.id] = lines.slice(b.startLine, b.endLine);
      }

      // 最初のh4ブロック開始位置
      const firstBlockStart = childBlocks[0].startLine;
      // 最後のh4ブロック終了位置
      const lastBlockEnd = childBlocks[childBlocks.length - 1].endLine;

      // h4ブロック以外の行（親のフィールド行など）を保持
      const beforeBlocks = lines.slice(parentIdx + 1, firstBlockStart);
      
      // 新しい順序でh4ブロックを組み立て
      const reordered = [];
      for (const id of orderedIds) {
        reordered.push(...blockLines[id]);
      }
      // orderedIdsに含まれないブロック（あれば末尾に）
      for (const b of childBlocks) {
        if (!orderedIds.includes(b.id)) {
          reordered.push(...blockLines[b.id]);
        }
      }

      // 再構築
      const newLines = [
        ...lines.slice(0, parentIdx + 1),
        ...beforeBlocks,
        ...reordered,
        ...lines.slice(lastBlockEnd),
      ];

      fs.writeFileSync(filePath, newLines.join('\n'), 'utf8');
      console.log(`[api] Reordered children of ${parentId} in ${file}`);
      return { success: true };

    } else {
      // --- 親タスク(h3)の並べ替え ---
      // h3ブロックを特定: 各h3の開始行〜次のh3 or h2の直前
      const h3Blocks = []; // { id, startLine, endLine, section }
      let currentSection = null;

      for (let i = 0; i < lines.length; i++) {
        const secMatch = lines[i].match(/^##\s+(.*)/);
        if (secMatch) {
          if (secMatch[1].includes('🔥')) currentSection = 'active';
          else if (secMatch[1].includes('💡')) currentSection = 'hold';
          else if (secMatch[1].includes('✅')) currentSection = 'done';
          else currentSection = null;
          continue;
        }
        const taskMatch = lines[i].match(/^###\s+\[([^\]]+)\]/);
        if (taskMatch) {
          const blockStart = i;
          let blockEnd = lines.length;
          for (let j = i + 1; j < lines.length; j++) {
            if (/^#{2,3}\s/.test(lines[j])) { blockEnd = j; break; }
          }
          h3Blocks.push({ id: taskMatch[1], startLine: blockStart, endLine: blockEnd, section: currentSection });
          i = blockEnd - 1;
        }
      }

      // 【案A】このファイルに存在する orderedIds だけを対象にする。
      // 複数WSが混在するカラムでは orderedIds が複数ファイルにまたがるため、
      // 全IDが揃う事を要求せず「このファイル内の対象IDの相対順」だけを反映する。
      const blockMap = {};
      for (const b of h3Blocks) { blockMap[b.id] = b; }

      const fileIds = orderedIds.filter(id => blockMap[id]);
      if (fileIds.length < 2) continue; // このファイルに並べ替え対象が1件以下なら何もしない

      // 基準セクション = このファイル内 orderedIds の先頭が属するセクション
      const targetSection = blockMap[fileIds[0]].section;
      // 基準セクションに属する対象IDだけを、指定された相対順として使う
      const orderInSection = fileIds.filter(id => blockMap[id].section === targetSection);
      if (orderInSection.length < 2) continue;

      const sectionBlocks = h3Blocks.filter(b => b.section === targetSection);

      // セクション内の全ブロック行データを収集
      const blockLines = {};
      for (const b of sectionBlocks) {
        blockLines[b.id] = lines.slice(b.startLine, b.endLine);
      }

      // セクション内の最初と最後の位置
      const firstStart = sectionBlocks[0].startLine;
      const lastEnd = sectionBlocks[sectionBlocks.length - 1].endLine;

      // 【最小並べ替え】対象IDが元々占めていたスロットだけを新しい順で埋め直し、
      // 対象外ブロック（別ステータス等、同一セクションの他タスク）は元の位置に据え置く。
      const targetSet = new Set(orderInSection);
      let k = 0;
      const finalOrderIds = sectionBlocks.map(b =>
        targetSet.has(b.id) ? orderInSection[k++] : b.id
      );

      const reordered = [];
      for (const id of finalOrderIds) {
        reordered.push(...blockLines[id]);
      }

      // 変化が無ければ書き込まない
      const originalIds = sectionBlocks.map(b => b.id);
      if (JSON.stringify(finalOrderIds) === JSON.stringify(originalIds)) continue;

      // 再構築
      const newLines = [
        ...lines.slice(0, firstStart),
        ...reordered,
        ...lines.slice(lastEnd),
      ];

      fs.writeFileSync(filePath, newLines.join('\n'), 'utf8');
      console.log(`[api] Reordered h3 tasks in ${file}: [${orderInSection.join(', ')}]`);
      changed = true;
      // 他ファイルにも対象がありうるので return せず継続する
    }
  }

  if (changed) return { success: true };
  return { success: false, error: 'Tasks not found in any backlog file' };
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

// ============================================================
// Task Add API
// ============================================================

const INBOX_FILE = 'inbox.backlog.md';
const INBOX_TEMPLATE = `# Inbox バックログ

## 🔥 アクティブ

## 💡 アイデア／保留

## ✅ 完了（アーカイブ）

| 完了日 | EP | ID | 件名 |
|---|---|---|---|
`;

/**
 * inbox.backlog.md がなければ作成する
 */
function ensureInbox() {
  const filePath = path.join(BACKLOG_DIR, INBOX_FILE);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, INBOX_TEMPLATE, 'utf8');
    console.log(`[api] Created ${INBOX_FILE}`);
  }
  return filePath;
}

/**
 * プロジェクト指定から config.projects のエントリを探す（KT-181）。
 * 表示名(name)・backlogファイル名(file) のどちらでも引ける（大文字小文字は無視）。
 * フロントは表示名を送ってくる一方、Kiroやスクリプトはファイル名で指定することもあるため両対応にする。
 * @param {string} key
 * @returns {Object|null}
 */
function findProjectByKey(key) {
  if (!key || typeof key !== 'string') return null;
  const lower = key.toLowerCase();
  return (config.projects || []).find(p =>
    (p.file && (p.file === key || p.file.toLowerCase() === lower)) ||
    (p.name && (p.name === key || p.name.toLowerCase() === lower))
  ) || null;
}

/**
 * mdファイルにタスクを追加する
 * @param {string} title - タスクタイトル
 * @param {string} project - 表示名(config.projects[].name) または backlogファイル名 or 'inbox'
 * @param {string} status - 状態 (デフォルト: 未着手)
 * @param {string} origin - 起源 (user / kiro)
 * @param {string} [category] - 分類（KT-019: 新規作成フォームでも編集モードと同じ入力を受け付ける）
 * @param {string} [description] - 説明（複数行可）
 * @returns {{ success: boolean, id?: string, error?: string, badRequest?: boolean }}
 */
function addTask(title, project, status = '未着手', origin = 'user', category = '', description = '') {
  // ファイル特定（KT-181）
  // 以前は backlogファイル名だけで探していたため、file と name が異なるワークスペース
  // （例: file=redminefts / name=redmine-fts-mcp）に表示名で追加すると一致せず、
  // エラーにもならず黙って Inbox に書き込まれていた。表示名でも引けるようにし、
  // どうしても解決できない場合は Inbox に落とさずエラーを返す（気づけるようにする）。
  let filePath;
  if (!project || project === 'inbox') {
    filePath = ensureInbox();
  } else {
    const proj = findProjectByKey(project);
    if (proj) {
      if (proj.file === 'inbox') {
        filePath = ensureInbox();
      } else {
        const candidate = path.join(BACKLOG_DIR, `${proj.file}.backlog.md`);
        if (!fs.existsSync(candidate)) {
          return {
            success: false,
            badRequest: true,
            error: `"${project}" のバックログファイルが見つからないよ: ${proj.file}.backlog.md`,
          };
        }
        filePath = candidate;
      }
    } else {
      // config未登録でも、バックログmdが実在すればそこへ書く（mdだけ先に置いたケース）
      const files = fs.readdirSync(BACKLOG_DIR)
        .filter(f => f.endsWith('.backlog.md'));
      const match = files.find(f => {
        const name = path.basename(f, '.backlog.md');
        return name === project || name.toLowerCase() === project.toLowerCase();
      });
      if (!match) {
        return {
          success: false,
          badRequest: true,
          error: `ワークスペース "${project}" が見つからないよ。Inboxに入れたい時は project に inbox を指定してね`,
        };
      }
      filePath = path.join(BACKLOG_DIR, match);
    }
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);

  // 🔥 アクティブセクションを探す
  let activeIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+.*🔥/.test(lines[i])) {
      activeIdx = i;
      break;
    }
  }

  if (activeIdx === -1) {
    return { success: false, error: 'Active section not found in file' };
  }

  // アクティブセクションの次のセクション(## )を探す → その直前に挿入
  let insertIdx = lines.length;
  for (let i = activeIdx + 1; i < lines.length; i++) {
    if (/^##\s/.test(lines[i])) {
      insertIdx = i;
      break;
    }
  }

  // 自動採番: プロジェクトファイル名からプレフィクスを解決
  const baseName = path.basename(filePath, '.backlog.md');
  const prefix = prefixForFile(baseName);
  const taskId = prefix ? allocateId(prefix) : '未採番';

  // 空行調整: 直前が空行でなければ空行を入れる
  const taskBlock = [
    `### [${taskId}] ${title}`,
    `- 状態: ${status}`,
    `- 起源: ${origin}`,
  ];
  if (category && category.trim()) taskBlock.push(`- 分類: ${category.trim()}`);
  if (description && description.trim()) {
    const descLines = description.split('\n');
    taskBlock.push(`- 説明: ${descLines[0]}`, ...descLines.slice(1));
  }
  taskBlock.push('');

  // 挿入位置の直前に空行がなければ追加
  if (insertIdx > 0 && lines[insertIdx - 1].trim() !== '') {
    taskBlock.unshift('');
  }

  lines.splice(insertIdx, 0, ...taskBlock);

  fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
  console.log(`[api] Added task "${title}" as ${taskId} to ${path.basename(filePath)} (origin: ${origin})`);
  return { success: true, id: taskId };
}

/**
 * 親タスク(h3)の配下に子タスク(h4)を追加する
 * @param {string} title - 子タスクタイトル
 * @param {string} parentId - 親タスクのID
 * @param {string} status - 状態
 * @param {string} origin - 起源
 * @param {string} [category] - 分類（KT-019）
 * @param {string} [description] - 説明（複数行可）
 * @returns {{ success: boolean, error?: string }}
 */
function addChildTask(title, parentId, status = '未着手', origin = 'user', category = '', description = '') {
  const files = fs.readdirSync(BACKLOG_DIR)
    .filter(f => f.endsWith('.backlog.md'));

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    // 親(h3)を探す
    const parentRegex = new RegExp(`^###\\s+\\[${escapeRegex(parentId)}\\]`);
    let parentIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (parentRegex.test(lines[i])) { parentIdx = i; break; }
    }
    if (parentIdx === -1) continue;

    // 親の範囲の末尾(次のh2 or h3の直前)を探す
    let parentEnd = lines.length;
    for (let i = parentIdx + 1; i < lines.length; i++) {
      if (/^#{2,3}\s/.test(lines[i])) { parentEnd = i; break; }
    }

    // 自動採番: ファイル名からプレフィクスを解決
    const baseName = path.basename(file, '.backlog.md');
    const prefix = prefixForFile(baseName);
    const childId = prefix ? allocateId(prefix) : '未採番';

    // 親の末尾に子タスクブロックを挿入
    const childBlock = [
      `#### [${childId}] ${title}（親:${parentId}）`,
      `- 状態: ${status}`,
      `- 起源: ${origin}`,
    ];
    if (category && category.trim()) childBlock.push(`- 分類: ${category.trim()}`);
    if (description && description.trim()) {
      const descLines = description.split('\n');
      childBlock.push(`- 説明: ${descLines[0]}`, ...descLines.slice(1));
    }
    childBlock.push('');

    // 挿入位置の直前に空行がなければ追加
    if (parentEnd > 0 && lines[parentEnd - 1].trim() !== '') {
      childBlock.unshift('');
    }

    lines.splice(parentEnd, 0, ...childBlock);
    fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
    console.log(`[api] Added child task "${title}" as ${childId} under ${parentId} in ${file} (origin: ${origin})`);
    return { success: true, id: childId };
  }

  return { success: false, error: `Parent task ${parentId} not found` };
}

/**
 * KT-061: タスクを他ワークスペースのbacklogへ移送する。
 * 移送先に新規タスクとしてコピー・採番し、元タスクは論理削除する（削除理由に移送先を記録）。
 * 対象: 完了していない・未削除の、子タスクを持たない単発h3タスク or h4子タスク。
 * @param {string} taskId - 移送元タスクID
 * @param {boolean} isChild - h4子タスクか
 * @param {string} targetProjectName - 移送先の config.projects[].name
 * @returns {{ success: boolean, newId?: string, sourceProject?: string, targetProject?: string, error?: string }}
 */
function transferTask(taskId, isChild, targetProjectName) {
  // KT-181: 表示名・ファイル名のどちらでも解決できるようにする（addTaskと同じ解決ロジックに統一）
  const targetProj = findProjectByKey(targetProjectName);
  if (!targetProj) {
    return { success: false, error: `移送先ワークスペース "${targetProjectName}" が見つからないよ` };
  }
  if (!targetProj.prefix) {
    return { success: false, error: '移送先ワークスペースにプレフィクスが設定されていないよ' };
  }

  const files = fs.readdirSync(BACKLOG_DIR).filter(f => f.endsWith('.backlog.md'));

  // --- 1. 元タスクを探索（isChild未指定時はh3優先→h4フォールバック。toggleDelete等と同じ方式） ---
  let sourceFile = null;
  let sourceLines = null;
  let taskLineIdx = -1;
  let foundIsChild = isChild;

  const h3Regex = new RegExp(`^###\\s+\\[${escapeRegex(taskId)}\\]`);
  const h4Regex = new RegExp(`^####\\s+\\[${escapeRegex(taskId)}\\]`);

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    let idx = -1;
    let isChildFound = isChild;
    if (isChild) {
      for (let i = 0; i < lines.length; i++) {
        if (h4Regex.test(lines[i])) { idx = i; break; }
      }
    } else {
      for (let i = 0; i < lines.length; i++) {
        if (h3Regex.test(lines[i])) { idx = i; break; }
      }
      if (idx === -1) {
        for (let i = 0; i < lines.length; i++) {
          if (h4Regex.test(lines[i])) { idx = i; isChildFound = true; break; }
        }
      }
    }

    if (idx !== -1) {
      sourceFile = file;
      sourceLines = lines;
      taskLineIdx = idx;
      foundIsChild = isChildFound;
      break;
    }
  }

  if (taskLineIdx === -1) {
    return { success: false, error: `Task ${taskId} not found` };
  }

  // ブロック範囲（次のh2/h3まで。h3の場合は配下のh4子タスクも含めて範囲内で検出する）
  let blockEnd = sourceLines.length;
  for (let i = taskLineIdx + 1; i < sourceLines.length; i++) {
    if (/^#{2,3}\s/.test(sourceLines[i])) { blockEnd = i; break; }
  }

  // --- 2. 対象条件チェック ---
  // h3で子タスク(h4)を持つ場合は移送不可（Epicは今回のスコープ外）
  if (!foundIsChild) {
    let hasChild = false;
    for (let i = taskLineIdx + 1; i < blockEnd; i++) {
      if (/^####\s+\[/.test(sourceLines[i])) { hasChild = true; break; }
    }
    if (hasChild) {
      return { success: false, error: '子タスクを持つ親タスク（Epic）は移送できないよ' };
    }
  } else {
    // h4子タスクのブロック範囲は次のh2/h3/h4まで（親の残り部分を含めない）
    blockEnd = sourceLines.length;
    for (let i = taskLineIdx + 1; i < sourceLines.length; i++) {
      if (/^#{2,4}\s/.test(sourceLines[i])) { blockEnd = i; break; }
    }
  }

  let status = '未着手';
  let category = '';
  let description = '';
  let alreadyDeleted = false;
  for (let i = taskLineIdx + 1; i < blockEnd; i++) {
    const line = sourceLines[i];
    const fieldMatch = line.match(/^\s*-\s+(.+?)[:：]\s*(.*)/);
    if (!fieldMatch) continue;
    const key = fieldMatch[1].trim();
    const value = fieldMatch[2].trim();
    if (key === '状態') status = value;
    else if (key === '分類') category = value;
    else if (key === '削除' && value === 'true') alreadyDeleted = true;
    else if (key === '説明') {
      description = value;
      const descBlockEnd = findDescriptionBlockEnd(sourceLines, i + 1, blockEnd);
      for (let k = i + 1; k < descBlockEnd; k++) {
        description += sourceLines[k].trim() ? '\n' + sourceLines[k].trim() : '\n';
      }
      i = descBlockEnd - 1;
    }
  }

  if (alreadyDeleted) {
    return { success: false, error: 'このタスクは既に削除済みだよ' };
  }
  if (status === '完了') {
    return { success: false, error: '完了済みタスクは移送できないよ' };
  }

  // タイトル抽出（h4は「（親:XXX）」を除去）
  const headerLine = sourceLines[taskLineIdx];
  const titleMatch = foundIsChild
    ? headerLine.match(/^####\s+\[[^\]]+\]\s+(.+)/)
    : headerLine.match(/^###\s+\[[^\]]+\]\s+(.+)/);
  let title = titleMatch ? titleMatch[1].trim() : taskId;
  if (foundIsChild) {
    title = title.replace(/[（(]親[:：].+?[）)]\s*$/, '').trim();
  }

  // 移送元ワークスペースの表示名（config.projects優先、なければファイル名そのまま）
  const sourceBaseName = path.basename(sourceFile, '.backlog.md');
  const sourceProj = (config.projects || []).find(
    p => p.file === sourceBaseName || p.file.toLowerCase() === sourceBaseName.toLowerCase()
  );
  const sourceProjectName = sourceProj ? sourceProj.name : sourceBaseName;

  // --- 3. 移送先backlogファイルを特定 ---
  const targetPath = path.join(BACKLOG_DIR, `${targetProj.file}.backlog.md`);
  if (!fs.existsSync(targetPath)) {
    if (targetProj.file === 'inbox') {
      ensureInbox();
    } else {
      return { success: false, error: `移送先のbacklogファイルが見つからないよ: ${targetProj.file}.backlog.md` };
    }
  }
  if (path.resolve(targetPath) === path.resolve(path.join(BACKLOG_DIR, sourceFile))) {
    return { success: false, error: '同じワークスペースへは移送できないよ' };
  }

  // --- 4. 新規ID採番（移送先のprefixで） ---
  const newId = allocateId(targetProj.prefix);

  // --- 5. 移送先へ新規h3タスクとして追加 ---
  const targetContent = fs.readFileSync(targetPath, 'utf8');
  const targetLines = targetContent.split(/\r?\n/);

  let activeIdx = -1;
  for (let i = 0; i < targetLines.length; i++) {
    if (/^##\s+.*🔥/.test(targetLines[i])) { activeIdx = i; break; }
  }
  if (activeIdx === -1) {
    return { success: false, error: '移送先にアクティブセクション(🔥)が見つからないよ' };
  }
  let insertIdx = targetLines.length;
  for (let i = activeIdx + 1; i < targetLines.length; i++) {
    if (/^##\s/.test(targetLines[i])) { insertIdx = i; break; }
  }

  // 説明末尾に移送元情報を自動追記（KT-061）
  const transferNote = `移送元: ${taskId}（${sourceProjectName}）`;
  const newDescription = description ? `${description}\n${transferNote}` : transferNote;

  const taskBlock = [
    `### [${newId}] ${title}`,
    `- 状態: ${status}`,
    '- 起源: user',
  ];
  if (category && category.trim() && category !== '-') taskBlock.push(`- 分類: ${category.trim()}`);
  const descLines = newDescription.split('\n');
  taskBlock.push(`- 説明: ${descLines[0]}`, ...descLines.slice(1));
  taskBlock.push('');

  if (insertIdx > 0 && targetLines[insertIdx - 1].trim() !== '') {
    taskBlock.unshift('');
  }

  targetLines.splice(insertIdx, 0, ...taskBlock);

  try {
    fs.writeFileSync(targetPath, targetLines.join('\n'), 'utf8');
  } catch (e) {
    return { success: false, error: `移送先への書き込みに失敗したよ: ${e.message}` };
  }

  // --- 6. 元タスクを論理削除（削除理由に移送先を記録） ---
  const deleteResult = toggleDelete(taskId, foundIsChild, 'user', `移送先 ${newId}（${targetProj.name}）`);
  if (!deleteResult.success) {
    // ロールバック: 移送先に書き込んだブロックを削除
    try {
      const rollbackLines = fs.readFileSync(targetPath, 'utf8').split(/\r?\n/);
      const idx = rollbackLines.findIndex(l => l.startsWith(`### [${newId}]`));
      if (idx !== -1) {
        let end = rollbackLines.length;
        for (let i = idx + 1; i < rollbackLines.length; i++) {
          if (/^#{2,3}\s/.test(rollbackLines[i])) { end = i; break; }
        }
        let start = idx;
        if (start > 0 && rollbackLines[start - 1].trim() === '') start--;
        rollbackLines.splice(start, end - start);
        fs.writeFileSync(targetPath, rollbackLines.join('\n'), 'utf8');
      }
    } catch (e) {
      console.error('[transfer] Rollback failed:', e.message);
    }
    return { success: false, error: `移送先へコピーしたけど、元タスクの削除に失敗したよ: ${deleteResult.error}` };
  }

  console.log(`[api] Transferred ${taskId} -> ${newId} (${sourceProjectName} -> ${targetProj.name})`);
  return { success: true, newId, sourceProject: sourceProjectName, targetProject: targetProj.name };
}

// ============================================================
// Task Reparent API (KT-120): 単独タスク⇄子タスクの付け替え
// ============================================================

/**
 * 単独タスク(h3・子なし・完了以外)を、同一ワークスペース内の別タスク(h3・完了以外)の子(h4)にする。
 * IDは維持し、見出しレベル(###→####)と件名末尾の（親:XXX）表記のみ書き換える（KT-120）。
 * 子を持つタスク(Epic)を子にすること・h4を付け先に指定すること（親の親）は禁止。
 * @param {string} taskId - 子にする対象タスク
 * @param {string} newParentId - 付け先の親タスク
 * @returns {{ success: boolean, error?: string }}
 */
function attachTaskToParent(taskId, newParentId) {
  if (taskId === newParentId) {
    return { success: false, error: '自分自身を親にはできないよ' };
  }

  const files = fs.readdirSync(BACKLOG_DIR).filter(f => f.endsWith('.backlog.md'));
  const h3Regex = new RegExp(`^###\\s+\\[${escapeRegex(taskId)}\\]`);
  const parentH3Regex = new RegExp(`^###\\s+\\[${escapeRegex(newParentId)}\\]`);
  const parentH4Regex = new RegExp(`^####\\s+\\[${escapeRegex(newParentId)}\\]`);

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    let taskIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (h3Regex.test(lines[i])) { taskIdx = i; break; }
    }
    if (taskIdx === -1) continue; // このファイルにh3として存在しない（他ファイルを継続探索）

    // taskIdブロック範囲（次のh2/h3まで）
    let taskBlockEnd = lines.length;
    for (let i = taskIdx + 1; i < lines.length; i++) {
      if (/^#{2,3}\s/.test(lines[i])) { taskBlockEnd = i; break; }
    }

    // 子を持つ場合（Epic）は対象外
    let hasChild = false;
    for (let i = taskIdx + 1; i < taskBlockEnd; i++) {
      if (/^####\s+\[/.test(lines[i])) { hasChild = true; break; }
    }
    if (hasChild) {
      return { success: false, error: '子タスクを持つ親タスク（Epic）は子タスクにできないよ' };
    }

    let taskStatus = '未着手';
    let taskDeleted = false;
    for (let i = taskIdx + 1; i < taskBlockEnd; i++) {
      const m = lines[i].match(/^\s*-\s+状態[:：]\s*(.*)/);
      if (m) taskStatus = m[1].trim();
      if (/^\s*-\s+削除[:：]\s*true/.test(lines[i])) taskDeleted = true;
    }
    if (taskStatus === '完了') {
      return { success: false, error: '完了済みタスクは子タスクにできないよ' };
    }
    if (taskDeleted) {
      return { success: false, error: 'このタスクは削除済みだよ' };
    }

    // --- 同一ファイル内で付け先(h3)を探す ---
    let parentIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (parentH3Regex.test(lines[i])) { parentIdx = i; break; }
    }
    if (parentIdx === -1) {
      let parentAsChild = false;
      for (let i = 0; i < lines.length; i++) {
        if (parentH4Regex.test(lines[i])) { parentAsChild = true; break; }
      }
      if (parentAsChild) {
        return { success: false, error: '付け先は単独タスクまたはEPICのみ指定できるよ（子タスクを親にはできないよ）' };
      }
      return { success: false, error: `付け先タスク ${newParentId} が同じワークスペース内に見つからないよ` };
    }

    let parentBlockEnd = lines.length;
    for (let i = parentIdx + 1; i < lines.length; i++) {
      if (/^#{2,3}\s/.test(lines[i])) { parentBlockEnd = i; break; }
    }
    let parentStatus = '未着手';
    let parentDeleted = false;
    let parentStatusFound = false;
    for (let i = parentIdx + 1; i < parentBlockEnd; i++) {
      const m = lines[i].match(/^\s*-\s+状態[:：]\s*(.*)/);
      if (m && !parentStatusFound) { parentStatus = m[1].trim(); parentStatusFound = true; }
      if (/^\s*-\s+削除[:：]\s*true/.test(lines[i])) parentDeleted = true;
    }
    if (parentStatus === '完了') {
      return { success: false, error: '完了済みタスクには子タスクを追加できないよ' };
    }
    if (parentDeleted) {
      return { success: false, error: '付け先タスクは削除済みだよ' };
    }

    // --- ブロック切り出し（末尾の空行は含めない） ---
    const removeStart = taskIdx;
    const removeEnd = taskBlockEnd;
    const blockLines = lines.slice(removeStart, removeEnd);
    while (blockLines.length > 0 && blockLines[blockLines.length - 1].trim() === '') {
      blockLines.pop();
    }

    const headerMatch = blockLines[0].match(/^###\s+\[([^\]]+)\]\s+(.+)$/);
    if (!headerMatch) {
      return { success: false, error: 'タスクヘッダーの解析に失敗したよ' };
    }
    blockLines[0] = `#### [${headerMatch[1]}] ${headerMatch[2].trim()}（親:${newParentId}）`;

    // --- 元位置から削除 ---
    lines.splice(removeStart, removeEnd - removeStart);

    // --- 付け先ブロック末尾に挿入（削除による行シフトを考慮） ---
    const removedCount = removeEnd - removeStart;
    const insertAt = removeStart < parentIdx ? (parentBlockEnd - removedCount) : parentBlockEnd;

    const toInsert = [...blockLines, ''];
    if (insertAt > 0 && lines[insertAt - 1] && lines[insertAt - 1].trim() !== '') {
      toInsert.unshift('');
    }
    lines.splice(insertAt, 0, ...toInsert);

    fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
    console.log(`[api] Attached ${taskId} as child of ${newParentId} in ${file}`);
    return { success: true, taskId, newParentId };
  }

  return { success: false, error: `タスク ${taskId} が見つからないよ（子タスクやEpicは指定できないよ）` };
}

/**
 * 子タスク(h4・完了以外)を親から外し、単独タスク(h3)に戻す（KT-120）。
 * IDは維持し、見出しレベル(####→###)と件名末尾の（親:XXX）表記のみ書き換える。
 * 復帰先は同ファイルのアクティブセクション（## 🔥）の末尾。
 * @param {string} taskId - 親から外す対象タスク
 * @returns {{ success: boolean, error?: string }}
 */
function detachTaskFromParent(taskId) {
  const files = fs.readdirSync(BACKLOG_DIR).filter(f => f.endsWith('.backlog.md'));
  const h4Regex = new RegExp(`^####\\s+\\[${escapeRegex(taskId)}\\]`);

  for (const file of files) {
    const filePath = path.join(BACKLOG_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    let taskIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (h4Regex.test(lines[i])) { taskIdx = i; break; }
    }
    if (taskIdx === -1) continue;

    // ブロック範囲（次のh2/h3/h4まで）
    let blockEnd = lines.length;
    for (let i = taskIdx + 1; i < lines.length; i++) {
      if (/^#{2,4}\s/.test(lines[i])) { blockEnd = i; break; }
    }

    let status = '未着手';
    let deleted = false;
    for (let i = taskIdx + 1; i < blockEnd; i++) {
      const m = lines[i].match(/^\s*-\s+状態[:：]\s*(.*)/);
      if (m) status = m[1].trim();
      if (/^\s*-\s+削除[:：]\s*true/.test(lines[i])) deleted = true;
    }
    if (status === '完了') {
      return { success: false, error: '完了済みタスクは親から外せないよ' };
    }
    if (deleted) {
      return { success: false, error: 'このタスクは削除済みだよ' };
    }

    // 復帰先: 同ファイルのアクティブセクション(## 🔥)末尾
    let activeIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^##\s+.*🔥/.test(lines[i])) { activeIdx = i; break; }
    }
    if (activeIdx === -1) {
      return { success: false, error: 'アクティブセクション(🔥)が見つからないよ' };
    }
    let activeSectionEnd = lines.length;
    for (let i = activeIdx + 1; i < lines.length; i++) {
      if (/^##\s/.test(lines[i])) { activeSectionEnd = i; break; }
    }

    // --- ブロック切り出し（末尾の空行は含めない） ---
    const removeStart = taskIdx;
    const removeEnd = blockEnd;
    const blockLines = lines.slice(removeStart, removeEnd);
    while (blockLines.length > 0 && blockLines[blockLines.length - 1].trim() === '') {
      blockLines.pop();
    }

    const headerMatch = blockLines[0].match(/^####\s+\[([^\]]+)\]\s+(.+)$/);
    if (!headerMatch) {
      return { success: false, error: 'タスクヘッダーの解析に失敗したよ' };
    }
    const cleanTitle = headerMatch[2].trim().replace(/[（(]親[:：].+?[）)]\s*$/, '').trim();
    blockLines[0] = `### [${headerMatch[1]}] ${cleanTitle}`;

    lines.splice(removeStart, removeEnd - removeStart);

    const removedCount = removeEnd - removeStart;
    const insertAt = removeStart < activeSectionEnd ? (activeSectionEnd - removedCount) : activeSectionEnd;

    const toInsert = [...blockLines, ''];
    if (insertAt > 0 && lines[insertAt - 1] && lines[insertAt - 1].trim() !== '') {
      toInsert.unshift('');
    }
    lines.splice(insertAt, 0, ...toInsert);

    fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
    console.log(`[api] Detached ${taskId} from parent in ${file}`);
    return { success: true, taskId };
  }

  return { success: false, error: `子タスク ${taskId} が見つからないよ` };
}

// ============================================================
// Workspace Create / Open API (KT-057/058/059/060)
// ============================================================

/**
 * kiro CLI で指定パスを新規ウィンドウとして開く。
 * shell経由の文字列連結を避け、引数配列でspawnする（インジェクション対策）。
 * @param {string} targetPath
 */
function launchKiro(targetPath) {
  const kiroPath = config.kiroCliPath;
  if (!isKiroCliAvailable()) {
    console.error('[workspace] kiroCliPath not found:', kiroPath);
    return { success: false, error: 'kiro CLI not found. config.jsonのkiroCliPathを確認してね' };
  }
  try {
    // kiro.cmdはWindowsのバッチファイルのため、直接spawnするとEINVALになる。
    // shell:trueで起動する（引数はNodeが自動でクォートするため文字列連結によるインジェクションはない）。
    const child = spawn(kiroPath, [targetPath], {
      detached: true,
      stdio: 'ignore',
      shell: true,
      windowsHide: false,
    });
    child.on('error', (e) => {
      console.error('[workspace] kiro process error:', e.message);
    });
    child.unref();
    return { success: true };
  } catch (e) {
    console.error('[workspace] Failed to launch kiro:', e.message);
    return { success: false, error: `kiro起動に失敗したよ: ${e.message}` };
  }
}

/**
 * 既存ワークスペースを開く（KT-057）。
 * @param {string} projectName - config.projects[].name
 */
function openWorkspace(projectName) {
  // KT-181: 表示名・ファイル名のどちらでも解決できるようにする（addTaskと同じ解決ロジックに統一）
  const proj = findProjectByKey(projectName);
  if (!proj) {
    return { success: false, error: `Project "${projectName}" not found` };
  }
  if (!proj.workspace) {
    return { success: false, error: `Project "${projectName}" にはワークスペースパスが設定されていないよ` };
  }
  if (!fs.existsSync(proj.workspace)) {
    return { success: false, error: `パスが存在しないよ: ${proj.workspace}` };
  }
  return launchKiro(proj.workspace);
}

// パス・名前系入力のバリデーション（パストラバーサル拒否・許可文字のみ）
const SAFE_NAME_REGEX = /^[A-Za-z0-9_\-]+$/; // dirName / backlogFile / prefixベース
const SAFE_PARENTDIR_REGEX = /^[A-Za-z]:[\\/][^<>"|?*]*$/; // Windows絶対パスのみ許可

function isSafeDirName(name) {
  return typeof name === 'string' && SAFE_NAME_REGEX.test(name) && !name.includes('..');
}

function isSafeParentDir(dir) {
  return typeof dir === 'string' && dir.length > 0 && !dir.includes('..') && SAFE_PARENTDIR_REGEX.test(dir);
}

/**
 * バックログmdの雛形を生成する（backlog-hub-rules準拠）。KT-180で共通化。
 * @param {string} name - ワークスペース表示名
 */
function buildBacklogTemplate(name) {
  const todayStr = new Date().toISOString().slice(0, 10);
  return `# ${name} バックログ
<div style="text-align: right;">最終更新：${todayStr}</div>
- **目的**: 
- **ワークスペース**: ${name}
---
## 🔥 次やる（おすすめ順）
## 💡 アイデア／保留
（現在なし）
---
## ✅ 完了（アーカイブ）
| 完了日 | 親 | ID | 件名 |
|---|---|---|---|
`;
}

/**
 * ワークスペースの「識別子」部分のバリデーション（KT-180で共通化）。
 * 新規作成（createWorkspace）と既存フォルダ登録（registerWorkspace）で共通の項目だけを見る。
 * @param {{name:string, prefix:string, backlogFile:string}} opts
 * @returns {{ ok: true, backlogPath: string } | { ok: false, error: string }}
 */
function validateNewWorkspaceIdentity({ name, prefix, backlogFile }) {
  if (!name || !name.trim()) return { ok: false, error: '表示名は必須だよ' };
  if (!/^[A-Z]{2}$/.test(prefix)) return { ok: false, error: 'プレフィクスは英大字2文字にしてね（例: MT）' };
  if (!isSafeDirName(backlogFile)) return { ok: false, error: 'backlogファイル名は英数字・-・_のみ使えるよ' };

  if (getAllPrefixes().includes(prefix)) {
    return { ok: false, error: `プレフィクス "${prefix}" は既に使われているよ` };
  }
  // 表示名・backlogファイル名の重複（config側）。findProjectByKeyはname/file両方を見る（KT-181）
  const dupByName = findProjectByKey(name.trim());
  if (dupByName) {
    return { ok: false, error: `表示名 "${name.trim()}" は既に "${dupByName.name}" として登録済みだよ` };
  }
  const dupByFile = findProjectByKey(backlogFile);
  if (dupByFile) {
    return { ok: false, error: `backlogファイル名 "${backlogFile}" は既に "${dupByFile.name}" が使っているよ` };
  }

  const backlogPath = path.join(BACKLOG_DIR, `${backlogFile}.backlog.md`);
  if (fs.existsSync(backlogPath)) {
    return { ok: false, error: `backlogファイル "${backlogFile}.backlog.md" は既に存在するよ` };
  }
  return { ok: true, backlogPath };
}

/**
 * config.json の projects にエントリを追記し、メモリ上のconfigへ即時反映する（KT-180で共通化）。
 * .bak を取ってからディスク上の最新内容を対象に書き戻す（KT-059以来の作法）。
 * @param {Object} entry - { file, prefix, name, workspace }
 * @param {string} bakLabel - .bak ファイル名のラベル（createws / registerws 等）
 * @param {string} reloadReason - reloadConfig に渡すログ用の理由
 */
function appendProjectToConfig(entry, bakLabel, reloadReason) {
  fs.copyFileSync(CONFIG_PATH, `${CONFIG_PATH}.bak-${bakLabel}-${Date.now()}`);
  const freshConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  if (!freshConfig.projects) freshConfig.projects = [];
  freshConfig.projects.push(entry);
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(freshConfig, null, 2) + '\n', 'utf8');
  // KT-175: メモリ反映は reloadConfig() に一本化（自前pushとwatcher発火の二重反映を避ける）
  reloadConfig(reloadReason);
}

/**
 * _counter.md に新しいprefixを 1 で初期化する（KT-180で共通化）。失敗は非致命として扱う。
 * @param {string} prefix
 */
function initCounterForPrefix(prefix) {
  try {
    const counter = ensureCounter();
    counter[prefix] = 1;
    writeCounter(counter);
  } catch (e) {
    console.error('[workspace] Counter init failed (non-fatal):', e.message);
  }
}

/**
 * 未使用のプレフィクス候補を提案する（KT-180）。
 * プレフィクス指定を省略できるようにして、「バックログに追加して」の一言で登録できるようにする。
 * 例: kiro-todo → KT（単語の頭文字）／ spectral → SP（先頭2文字）
 * @param {string} baseName - ワークスペース名やフォルダ名
 * @returns {string|null} 使えるプレフィクス。全滅した場合はnull
 */
function suggestPrefix(baseName) {
  const used = new Set(getAllPrefixes());
  const candidates = [];

  // 1. 単語の頭文字（区切り文字で分割）: kiro-todo → KT
  const initials = String(baseName || '')
    .split(/[^A-Za-z]+/).filter(Boolean)
    .map(w => w[0].toUpperCase()).join('');
  if (initials.length >= 2) candidates.push(initials.slice(0, 2));

  // 2. 先頭2文字: spectral → SP
  const letters = String(baseName || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (letters.length >= 2) {
    candidates.push(letters.slice(0, 2));
    // 3. 先頭文字 + 以降の各文字
    for (let i = 2; i < letters.length; i++) candidates.push(letters[0] + letters[i]);
  }

  // 4. 先頭文字 + A-Z → 最後の手段として AA-ZZ
  const head = letters[0] || 'X';
  for (let c = 65; c <= 90; c++) candidates.push(head + String.fromCharCode(c));
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) candidates.push(String.fromCharCode(a) + String.fromCharCode(b));
  }

  return candidates.find(p => /^[A-Z]{2}$/.test(p) && !used.has(p)) || null;
}

/**
 * 新規ワークスペースを作成する（KT-059）。
 * 1. 入力バリデーション 2. ディレクトリ作成 3. backlog雛形生成
 * 4. config.json追記(.bak取得) 5. _counter.md初期化 6. kiro起動
 * @param {{name:string, dirName:string, parentDir:string, prefix:string, backlogFile:string}} opts
 */
function createWorkspace(opts) {
  const { name, dirName, parentDir, prefix, backlogFile } = opts;

  // --- 1. 入力バリデーション ---
  // 表示名・prefix・backlogファイル名の共通チェックは validateNewWorkspaceIdentity に集約（KT-180）
  if (!isSafeDirName(dirName)) return { success: false, error: 'ディレクトリ名は英数字・-・_のみ使えるよ' };
  if (!isSafeParentDir(parentDir)) return { success: false, error: '親ディレクトリのパスが不正だよ' };
  const identity = validateNewWorkspaceIdentity({ name, prefix, backlogFile });
  if (!identity.ok) return { success: false, error: identity.error };
  const backlogPath = identity.backlogPath;

  // ディレクトリ既存チェック
  const targetDir = path.join(parentDir, dirName);
  if (fs.existsSync(targetDir)) {
    return { success: false, error: `ディレクトリが既に存在するよ: ${targetDir}` };
  }
  if (!fs.existsSync(parentDir)) {
    return { success: false, error: `親ディレクトリが存在しないよ: ${parentDir}` };
  }

  // --- 2. 新ディレクトリ作成 ---
  try {
    fs.mkdirSync(targetDir, { recursive: false });
  } catch (e) {
    return { success: false, error: `ディレクトリ作成に失敗したよ: ${e.message}` };
  }

  // --- 3. backlog雛形生成（backlog-hub-rules準拠） ---
  try {
    fs.writeFileSync(backlogPath, buildBacklogTemplate(name), 'utf8');
  } catch (e) {
    // ロールバック: 作成したディレクトリを削除
    try { fs.rmdirSync(targetDir); } catch (_) {}
    return { success: false, error: `backlog雛形の生成に失敗したよ: ${e.message}` };
  }

  // --- 4. config.json 追記（.bak取得後） ---
  try {
    appendProjectToConfig({
      file: backlogFile,
      prefix: prefix,
      name: name,
      workspace: targetDir.replace(/\\/g, '/'),
    }, 'createws', 'create-workspace');
  } catch (e) {
    // ロールバック
    try { fs.unlinkSync(backlogPath); } catch (_) {}
    try { fs.rmdirSync(targetDir); } catch (_) {}
    return { success: false, error: `config.json更新に失敗したよ: ${e.message}` };
  }

  // --- 5. _counter.md に新prefix初期化 ---
  initCounterForPrefix(prefix);

  // --- 6. kiro起動 ---
  const launchResult = launchKiro(targetDir);
  if (!launchResult.success) {
    // ディレクトリ・backlog・config追記は成功済みなので、起動失敗は警告のみで返す
    return {
      success: true,
      warning: `ワークスペースは作成できたけどkiro起動に失敗したよ: ${launchResult.error}`,
      name, prefix, workspace: targetDir.replace(/\\/g, '/'),
    };
  }

  console.log(`[workspace] Created "${name}" (${prefix}) at ${targetDir}`);
  return { success: true, name, prefix, workspace: targetDir.replace(/\\/g, '/') };
}

/**
 * 既存フォルダをワークスペースとして登録する（KT-180）。
 *
 * createWorkspace（KT-059）は「ディレクトリを新規作成する」前提でディレクトリ既存チェックで弾くため、
 * エクスプローラで先にフォルダを作って開いてしまった場合には使えず、config.jsonの手編集に頼るしかなかった。
 * これがKT-175（ホットリロード）の発生源だったので、正しい入口を用意する。
 *
 * createWorkspaceとの違い:
 * - ディレクトリを作らない（既存であることを要求する）
 * - 既にそのフォルダをKiroで開いている状況が主な想定なので、kiro起動は既定で行わない（launch:trueで起動）
 *
 * @param {{name:string, workspace:string, prefix?:string, backlogFile?:string, launch?:boolean}} opts
 *   prefix / backlogFile は省略可。省略時はフォルダ名・表示名から自動で決める。
 */
function registerWorkspace(opts) {
  const { name, workspace, launch = false } = opts;

  if (!name || !String(name).trim()) {
    return { success: false, badRequest: true, error: '表示名は必須だよ' };
  }
  if (!isSafeParentDir(workspace)) {
    // isSafeParentDir は「Windowsの絶対パス・パストラバーサル無し」の判定として流用している
    return { success: false, badRequest: true, error: 'ワークスペースのパスが不正だよ（Windowsの絶対パスで指定してね）' };
  }
  if (!fs.existsSync(workspace)) {
    return { success: false, badRequest: true, error: `フォルダが存在しないよ: ${workspace}` };
  }
  try {
    if (!fs.statSync(workspace).isDirectory()) {
      return { success: false, badRequest: true, error: `フォルダを指定してね（ファイルが指定されてるよ）: ${workspace}` };
    }
  } catch (e) {
    return { success: false, badRequest: true, error: `フォルダを確認できなかったよ: ${e.message}` };
  }

  // パス表記を正規化（区切りは / 、末尾のスラッシュは落とす）
  const normalized = String(workspace).replace(/\\/g, '/').replace(/\/+$/, '');
  const dirBase = normalized.split('/').filter(Boolean).pop() || '';

  // 同じフォルダが既に登録済みでないか（大文字小文字はWindowsに合わせて無視）
  const dupPath = (config.projects || []).find(p =>
    p.workspace &&
    p.workspace.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === normalized.toLowerCase()
  );
  if (dupPath) {
    return { success: false, badRequest: true, error: `そのフォルダは既に "${dupPath.name}" として登録済みだよ` };
  }

  // backlogファイル名: 省略時はフォルダ名 → ダメなら表示名から作る
  let backlogFile = opts.backlogFile;
  if (!backlogFile) {
    const fromDir = dirBase.replace(/[^A-Za-z0-9_\-]/g, '');
    const fromName = String(name).trim().replace(/[^A-Za-z0-9_\-]/g, '');
    backlogFile = fromDir || fromName;
    if (!backlogFile) {
      return { success: false, badRequest: true, error: 'backlogファイル名を自動で決められなかったよ。backlogFileを指定してね' };
    }
  }

  // prefix: 省略時はフォルダ名/表示名から未使用のものを提案
  let prefix = opts.prefix ? String(opts.prefix).toUpperCase() : suggestPrefix(dirBase || name);
  if (!prefix) {
    return { success: false, badRequest: true, error: '使えるプレフィクスを自動で決められなかったよ。prefixを指定してね' };
  }
  const prefixAutoAssigned = !opts.prefix;

  const identity = validateNewWorkspaceIdentity({ name: String(name).trim(), prefix, backlogFile });
  if (!identity.ok) {
    return { success: false, badRequest: true, error: identity.error };
  }

  // --- backlog雛形生成 ---
  try {
    fs.writeFileSync(identity.backlogPath, buildBacklogTemplate(String(name).trim()), 'utf8');
  } catch (e) {
    return { success: false, error: `backlog雛形の生成に失敗したよ: ${e.message}` };
  }

  // --- config.json 追記（.bak取得後） ---
  try {
    appendProjectToConfig({
      file: backlogFile,
      prefix: prefix,
      name: String(name).trim(),
      workspace: normalized,
    }, 'registerws', 'register-workspace');
  } catch (e) {
    // ロールバック: 作成したbacklog雛形を削除（フォルダは元からあるので触らない）
    try { fs.unlinkSync(identity.backlogPath); } catch (_) {}
    return { success: false, error: `config.json更新に失敗したよ: ${e.message}` };
  }

  // --- _counter.md に新prefix初期化 ---
  initCounterForPrefix(prefix);

  const result = {
    success: true,
    name: String(name).trim(),
    prefix,
    prefixAutoAssigned,
    backlogFile,
    workspace: normalized,
  };

  if (launch) {
    const launchResult = launchKiro(normalized);
    if (!launchResult.success) {
      result.warning = `登録はできたけどkiro起動に失敗したよ: ${launchResult.error}`;
    }
  }

  console.log(`[workspace] Registered "${result.name}" (${prefix}) -> ${normalized}`);
  return result;
}

function serveStatic(req, res) {
  console.log(`[http] ${req.method} ${req.url}`);

  // API: GET /api/health
  if (req.url === '/api/health' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: 'ok', uptime: process.uptime() }));
    return;
  }

  // API: GET /api/board
  if (req.url === '/api/board' && req.method === 'GET') {
    const board = buildBoard();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(board));
    return;
  }

  // API: GET /api/activity (KT-184)
  // 完了・削除・決定記録を時系列イベント配列に正規化して返す。絞り込み（種別・WS・期間）は
  // フロント側で行う（規模が小さく、boardと同じ「全件返してフロントでフィルタ」の作法に合わせる）。
  // クエリ文字列は将来の絞り込み用に無視して受け流す。
  if (req.url.split('?')[0] === '/api/activity' && req.method === 'GET') {
    try {
      const activity = buildActivity();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(activity));
    } catch (e) {
      console.error('[api] /api/activity failed:', e.message);
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `アクティビティーの組み立てに失敗したよ: ${e.message}` }));
    }
    return;
  }

  // API: POST /api/reload-config (KT-175)
  // config.json を明示的に読み直す。ファイル監視が効かない環境（ネットワーク越しの編集等）の保険と、
  // Kiro/スクリプトから「今すぐ反映して」と叩けるようにするための入口。
  if (req.url === '/api/reload-config' && req.method === 'POST') {
    const result = reloadConfig('api');
    if (!result.success) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `config.jsonの読み込みに失敗したよ（前の設定のまま動いてる）: ${result.error}` }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true,
      projects: (config.projects || []).length,
      added: result.added,
      removed: result.removed,
      restartRequired: result.restartRequired,
    }));
    broadcast(buildBoard());
    return;
  }

  // API: POST /api/update-status
  if (req.url === '/api/update-status' && req.method === 'POST') {
    readRequestBody(req).then(({ taskId, newStatus, isChild }) => {
      if (!taskId || !newStatus) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId and newStatus are required' }));
        return;
      }
      if (!isValidStatus(newStatus)) {
        // 文字化け（PowerShell Invoke-RestMethod等でのマルチバイト文字破損）や
        // 未知のステータス値がmdファイルに書き込まれるのを防ぐ（KT-052）
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: `Invalid newStatus: "${newStatus}". Must be one of: ${[...VALID_STATUSES].join(', ')}` }));
        return;
      }
      const result = updateTaskStatus(taskId, newStatus, !!isChild);
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        // KT-保留判定: EPICを保留にしても子タスクの進捗で上書き表示される場合、
        // 理由をblockedInfoとして返し、フロント側で「なんでだっけ？」を解消する通知を出す
        res.end(JSON.stringify({ ok: true, blockedInfo: result.blockedInfo || null }));
        // ファイル変更 → watcherが検知してbroadcastするが、即時性のため手動broadcast
        const board = buildBoard();
        broadcast(board);
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: PUT /api/update-task (KT-019 インライン編集: 件名・分類・説明の部分更新。KT-139でgitlabIssue追加。KT-160でredmineIssue追加)
  if (req.url === '/api/update-task' && req.method === 'PUT') {
    readRequestBody(req).then(({ taskId, isChild, title, description, category, gitlabIssue, redmineIssue }) => {
      if (!taskId) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId is required' }));
        return;
      }

      const fields = {};

      if (title !== undefined) {
        if (typeof title !== 'string' || !title.trim()) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'title must not be empty' }));
          return;
        }
        if (/\r|\n/.test(title)) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'title must not contain line breaks' }));
          return;
        }
        fields.title = title.trim();
      }

      if (category !== undefined) {
        if (typeof category !== 'string') {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'category must be a string' }));
          return;
        }
        if (/\r|\n/.test(category)) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'category must not contain line breaks' }));
          return;
        }
        fields.category = category.trim();
      }

      if (description !== undefined) {
        if (typeof description !== 'string') {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'description must be a string' }));
          return;
        }
        fields.description = description;
      }

      if (gitlabIssue !== undefined) {
        // KT-139: issue番号のみを受け付ける（空文字は紐付け解除）。数字以外はガード
        if (typeof gitlabIssue !== 'string' || (gitlabIssue !== '' && !/^\d+$/.test(gitlabIssue.trim()))) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'gitlabIssue must be a numeric string (issue iid) or empty string to unlink' }));
          return;
        }
        fields.gitlabIssue = gitlabIssue.trim();
      }

      if (redmineIssue !== undefined) {
        // KT-160: チケットIDのみを受け付ける（空文字は紐付け解除）。数字以外はガード
        if (typeof redmineIssue !== 'string' || (redmineIssue !== '' && !/^\d+$/.test(redmineIssue.trim()))) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'redmineIssue must be a numeric string (issue id) or empty string to unlink' }));
          return;
        }
        fields.redmineIssue = redmineIssue.trim();
      }

      if (Object.keys(fields).length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'At least one of title, description, category, gitlabIssue, redmineIssue is required' }));
        return;
      }

      const result = updateTaskFields(taskId, fields, !!isChild);
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true }));
        const board = buildBoard();
        broadcast(board);
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/reorder
  if (req.url === '/api/reorder' && req.method === 'POST') {
    readRequestBody(req).then(({ orderedIds, isChild, parentId }) => {
      if (!orderedIds || !Array.isArray(orderedIds) || orderedIds.length < 2) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'orderedIds array (2+ items) is required' }));
        return;
      }
      const result = reorderTasks(orderedIds, !!isChild, parentId || null);
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true }));
        const board = buildBoard();
        broadcast(board);
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/toggle-today
  if (req.url === '/api/toggle-today' && req.method === 'POST') {
    readRequestBody(req).then(({ taskId, isChild, value }) => {
      if (!taskId) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId is required' }));
        return;
      }
      const result = toggleTodayFlag(taskId, !!isChild, value !== false);
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, taskId: result.taskId, todayFlag: result.todayFlag }));
        const board = buildBoard();
        broadcast(board);
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/toggle-thisweek (KT-108: スイムレーン用「今週やる」フラグ)
  if (req.url === '/api/toggle-thisweek' && req.method === 'POST') {
    readRequestBody(req).then(({ taskId, isChild, value }) => {
      if (!taskId) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId is required' }));
        return;
      }
      const result = toggleThisWeekFlag(taskId, !!isChild, value !== false);
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, taskId: result.taskId, thisWeekFlag: result.thisWeekFlag }));
        const board = buildBoard();
        broadcast(board);
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/toggle-running
  if (req.url === '/api/toggle-running' && req.method === 'POST') {
    readRequestBody(req).then(({ taskId, isChild, value }) => {
      if (!taskId) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId is required' }));
        return;
      }
      const result = toggleRunning(taskId, !!isChild, value !== false);
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, taskId: result.taskId, running: result.running }));
        const board = buildBoard();
        broadcast(board);
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/toggle-delete (KT-096: 論理削除)
  if (req.url === '/api/toggle-delete' && req.method === 'POST') {
    readRequestBody(req).then(({ taskId, isChild, deletedBy }) => {
      if (!taskId) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId is required' }));
        return;
      }
      const result = toggleDelete(taskId, !!isChild, deletedBy === 'kiro' ? 'kiro' : 'user');
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, taskId: result.taskId, deleted: result.deleted, deletedDate: result.deletedDate }));
        const board = buildBoard();
        broadcast(board);
      } else if (result.activeChildrenCount !== undefined) {
        // 親に有効な子が残っている: 409 Conflict
        res.writeHead(409, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error, activeChildrenCount: result.activeChildrenCount }));
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/open-workspace (KT-057)
  if (req.url === '/api/open-workspace' && req.method === 'POST') {
    readRequestBody(req).then(({ project }) => {
      if (!project) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'project is required' }));
        return;
      }
      const result = openWorkspace(project);
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true }));
      } else {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/create-workspace (KT-059)
  if (req.url === '/api/create-workspace' && req.method === 'POST') {
    readRequestBody(req).then(({ name, dirName, parentDir, prefix, backlogFile }) => {
      const result = createWorkspace({
        name: typeof name === 'string' ? name.trim() : name,
        dirName,
        parentDir: parentDir || config.defaultParentDir || '',
        prefix: typeof prefix === 'string' ? prefix.toUpperCase() : prefix,
        backlogFile,
      });
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result));
        // KT-175: configリロードのお知らせ（ステータスバー表示）を確実に届けるため明示broadcast
        broadcast(buildBoard());
      } else {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/register-workspace (KT-180)
  // 既存フォルダ（エクスプローラで作って先に開いてしまったもの等）をワークスペースとして登録する。
  // create-workspace はディレクトリを新規作成する前提なので既存フォルダには使えない。その受け皿。
  // prefix / backlogFile は省略可（フォルダ名から自動決定し、決めた値をレスポンスで返す）。
  if (req.url === '/api/register-workspace' && req.method === 'POST') {
    readRequestBody(req).then(({ name, workspace, prefix, backlogFile, launch }) => {
      const result = registerWorkspace({
        name: typeof name === 'string' ? name.trim() : name,
        workspace: typeof workspace === 'string' ? workspace.trim() : workspace,
        prefix,
        backlogFile,
        launch: !!launch,
      });
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, ...result }));
        broadcast(buildBoard());
      } else {
        res.writeHead(result.badRequest ? 400 : 500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/transfer-task (KT-061)
  if (req.url === '/api/transfer-task' && req.method === 'POST') {
    readRequestBody(req).then(({ taskId, isChild, targetProject }) => {
      if (!taskId || !targetProject) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId and targetProject are required' }));
        return;
      }
      const result = transferTask(taskId, !!isChild, targetProject);
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, newId: result.newId, sourceProject: result.sourceProject, targetProject: result.targetProject }));
        const board = buildBoard();
        broadcast(board);
      } else {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/attach-parent (KT-120: 単独タスクを親につける)
  if (req.url === '/api/attach-parent' && req.method === 'POST') {
    readRequestBody(req).then(({ taskId, newParentId }) => {
      if (!taskId || !newParentId) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId and newParentId are required' }));
        return;
      }
      const result = attachTaskToParent(taskId, newParentId);
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, taskId: result.taskId, newParentId: result.newParentId }));
        const board = buildBoard();
        broadcast(board);
      } else {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/detach-parent (KT-120: 子タスクを親から外して単独タスクにする)
  if (req.url === '/api/detach-parent' && req.method === 'POST') {
    readRequestBody(req).then(({ taskId }) => {
      if (!taskId) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId is required' }));
        return;
      }
      const result = detachTaskFromParent(taskId);
      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, taskId: result.taskId }));
        const board = buildBoard();
        broadcast(board);
      } else {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: POST /api/add-task
  if (req.url === '/api/add-task' && req.method === 'POST') {
    readRequestBody(req).then(({ title, project, status, origin, parentId, category, description }) => {
      if (!title || !title.trim()) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'title is required' }));
        return;
      }
      if (/\r|\n/.test(title)) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'title must not contain line breaks' }));
        return;
      }
      if (status && !isValidStatus(status)) {
        // 文字化け等による未知のステータス値の書き込みを防ぐ（KT-052）
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: `Invalid status: "${status}". Must be one of: ${[...VALID_STATUSES].join(', ')}` }));
        return;
      }
      if (category && typeof category === 'string' && /\r|\n/.test(category)) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'category must not contain line breaks' }));
        return;
      }

      let result;
      if (parentId) {
        // 子タスク追加
        result = addChildTask(title.trim(), parentId, status || '未着手', origin || 'user', category || '', description || '');
      } else {
        // 親タスク追加
        result = addTask(
          title.trim(),
          project || 'inbox',
          status || '未着手',
          origin || 'user',
          category || '',
          description || ''
        );
      }

      if (result.success) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, id: result.id || '未採番' }));
        const board = buildBoard();
        broadcast(board);
      } else {
        // KT-181: 指定ワークスペースが解決できない等の入力起因の失敗は400で返す
        res.writeHead(result.badRequest ? 400 : 500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
      }
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: GET /api/gitlab-config (KT-139 基盤。ユーザーフィードバック反映でURL1本+ホスト単位PAT構造に変更)
  // クエリなし: 全プロジェクトの接続状況一覧（configured/hasTokenのみ、PAT本体は返さない）
  // ?project=<file|name>: 指定プロジェクトの接続状況
  if (req.url.split('?')[0] === '/api/gitlab-config' && req.method === 'GET') {
    const queryStr = req.url.split('?')[1] || '';
    const params = new URLSearchParams(queryStr);
    const projectKey = params.get('project');

    if (projectKey) {
      const info = gitlabLinks.getGitlabConfigForProject(config.projects, config.gitlabHosts, projectKey);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, project: projectKey, ...info }));
    } else {
      const list = (config.projects || [])
        .filter(p => p.file !== 'inbox') // KT-139: INBOX等の架空ワークスペースはGitLab連携対象外
        .map(p => ({
          file: p.file,
          name: p.name,
          ...gitlabLinks.getGitlabConfigForProject(config.projects, config.gitlabHosts, p.file),
        }));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, projects: list }));
    }
    return;
  }

  // API: POST /api/gitlab-config (KT-139 基盤)
  // 指定プロジェクトのGitLabプロジェクトURL（issueページ等のURLでも可）と、
  // そのURLから解析したホストへのPATをconfig.jsonに保存する
  if (req.url === '/api/gitlab-config' && req.method === 'POST') {
    readRequestBody(req).then(({ project, gitlabProjectUrl, gitlabToken }) => {
      if (!project) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'project is required' }));
        return;
      }
      if (project === 'inbox') {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Inbox（架空ワークスペース）はGitLab連携の対象外だよ' }));
        return;
      }
      const fields = {};
      if (gitlabProjectUrl !== undefined) {
        if (typeof gitlabProjectUrl !== 'string' || /\r|\n/.test(gitlabProjectUrl)) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'gitlabProjectUrl must be a single-line string' }));
          return;
        }
        fields.gitlabProjectUrl = gitlabProjectUrl.trim();
      }
      if (gitlabToken !== undefined) {
        if (typeof gitlabToken !== 'string' || /\r|\n/.test(gitlabToken)) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'gitlabToken must be a single-line string' }));
          return;
        }
        fields.gitlabToken = gitlabToken.trim();
      }
      if (Object.keys(fields).length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'At least one of gitlabProjectUrl, gitlabToken is required' }));
        return;
      }

      // config.json 更新（.bak取得後、ディスク上の最新内容を対象にする。KT-059/KT-060と同じ作法）
      try {
        fs.copyFileSync(CONFIG_PATH, `${CONFIG_PATH}.bak-gitlabcfg-${Date.now()}`);
        const freshConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
        if (!freshConfig.gitlabHosts) freshConfig.gitlabHosts = {};
        const result = gitlabLinks.setGitlabConfigForProject(freshConfig.projects, freshConfig.gitlabHosts, project, fields);
        if (!result.success) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: result.error }));
          return;
        }
        fs.writeFileSync(CONFIG_PATH, JSON.stringify(freshConfig, null, 2) + '\n', 'utf8');
        // KT-175: メモリ反映は reloadConfig() に一本化（自前の書き換えとwatcher発火の二重反映を避ける）
        reloadConfig('gitlab-config');
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: `config.json更新に失敗したよ: ${e.message}` }));
        return;
      }

      const info = gitlabLinks.getGitlabConfigForProject(config.projects, config.gitlabHosts, project);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, project, ...info }));
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: GET /api/gitlab-host-token-status (KT-139見直し)
  // 指定URL（未保存の入力中の値でも可）を解析し、そのホストのPAT設定状況を返す。
  // フロントでURL入力欄の値が変わった時に「このホストは既にPAT設定済みか」を確認するためのUX用。
  if (req.url.split('?')[0] === '/api/gitlab-host-token-status' && req.method === 'GET') {
    const queryStr = req.url.split('?')[1] || '';
    const params = new URLSearchParams(queryStr);
    const url = params.get('url') || '';
    const parsed = gitlabLinks.parseGitlabProjectUrl(url);
    if (!parsed) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, valid: false, host: '', projectPath: '', hasToken: false }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true,
      valid: true,
      host: parsed.host,
      projectPath: parsed.projectPath,
      hasToken: gitlabLinks.hasHostToken(config.gitlabHosts, parsed.host),
    }));
    return;
  }

  // API: GET /api/redmine-config (KT-160 基盤。GitLab連携(KT-139)と同じURL1本+ホスト単位APIキー構造)
  // クエリなし: 全プロジェクトの接続状況一覧（configured/hasTokenのみ、APIキー本体は返さない）
  // ?project=<file|name>: 指定プロジェクトの接続状況
  if (req.url.split('?')[0] === '/api/redmine-config' && req.method === 'GET') {
    const queryStr = req.url.split('?')[1] || '';
    const params = new URLSearchParams(queryStr);
    const projectKey = params.get('project');

    if (projectKey) {
      const info = redmineLinks.getRedmineConfigForProject(config.projects, config.redmineHosts, projectKey);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, project: projectKey, ...info }));
    } else {
      const list = (config.projects || [])
        .filter(p => p.file !== 'inbox') // KT-160: INBOX等の架空ワークスペースはRedmine連携対象外
        .map(p => ({
          file: p.file,
          name: p.name,
          ...redmineLinks.getRedmineConfigForProject(config.projects, config.redmineHosts, p.file),
        }));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, projects: list }));
    }
    return;
  }

  // API: POST /api/redmine-config (KT-160 基盤)
  // 指定プロジェクトのRedmineプロジェクトURL（チケット一覧ページ等のURLでも可）と、
  // そのURLから解析したホストへのAPIキーをconfig.jsonに保存する
  if (req.url === '/api/redmine-config' && req.method === 'POST') {
    readRequestBody(req).then(({ project, redmineProjectUrl, redmineApiKey }) => {
      if (!project) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'project is required' }));
        return;
      }
      if (project === 'inbox') {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Inbox（架空ワークスペース）はRedmine連携の対象外だよ' }));
        return;
      }
      const fields = {};
      if (redmineProjectUrl !== undefined) {
        if (typeof redmineProjectUrl !== 'string' || /\r|\n/.test(redmineProjectUrl)) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'redmineProjectUrl must be a single-line string' }));
          return;
        }
        fields.redmineProjectUrl = redmineProjectUrl.trim();
      }
      if (redmineApiKey !== undefined) {
        if (typeof redmineApiKey !== 'string' || /\r|\n/.test(redmineApiKey)) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'redmineApiKey must be a single-line string' }));
          return;
        }
        fields.redmineApiKey = redmineApiKey.trim();
      }
      if (Object.keys(fields).length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'At least one of redmineProjectUrl, redmineApiKey is required' }));
        return;
      }

      // config.json 更新（.bak取得後、ディスク上の最新内容を対象にする。KT-059/KT-060/KT-139と同じ作法）
      try {
        fs.copyFileSync(CONFIG_PATH, `${CONFIG_PATH}.bak-redminecfg-${Date.now()}`);
        const freshConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
        if (!freshConfig.redmineHosts) freshConfig.redmineHosts = {};
        const result = redmineLinks.setRedmineConfigForProject(freshConfig.projects, freshConfig.redmineHosts, project, fields);
        if (!result.success) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: result.error }));
          return;
        }
        fs.writeFileSync(CONFIG_PATH, JSON.stringify(freshConfig, null, 2) + '\n', 'utf8');
        // KT-175: メモリ反映は reloadConfig() に一本化（自前の書き換えとwatcher発火の二重反映を避ける）
        reloadConfig('redmine-config');
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: `config.json更新に失敗したよ: ${e.message}` }));
        return;
      }

      const info = redmineLinks.getRedmineConfigForProject(config.projects, config.redmineHosts, project);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, project, ...info }));
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: GET /api/redmine-host-token-status (KT-160)
  // 指定URL（未保存の入力中の値でも可）を解析し、そのホストのAPIキー設定状況を返す。
  // フロントでURL入力欄の値が変わった時に「このホストは既にAPIキー設定済みか」を確認するためのUX用。
  if (req.url.split('?')[0] === '/api/redmine-host-token-status' && req.method === 'GET') {
    const queryStr = req.url.split('?')[1] || '';
    const params = new URLSearchParams(queryStr);
    const url = params.get('url') || '';
    const parsed = redmineLinks.parseRedmineProjectUrl(url);
    if (!parsed) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, valid: false, host: '', projectIdentifier: '', hasToken: false }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true,
      valid: true,
      host: parsed.host,
      projectIdentifier: parsed.projectIdentifier,
      hasToken: redmineLinks.hasHostToken(config.redmineHosts, parsed.host),
    }));
    return;
  }

  // API: POST /api/redmine-test-connection (KT-160)
  // 指定プロジェクトの現在の接続設定（host+APIキー）でRedmine APIに疎通確認する。
  if (req.url === '/api/redmine-test-connection' && req.method === 'POST') {
    readRequestBody(req).then(async ({ project: projectKey }) => {
      if (!projectKey) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'project is required' }));
        return;
      }
      const info = redmineLinks.getRedmineConfigForProject(config.projects, config.redmineHosts, projectKey);
      if (!info.configured) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'このワークスペースはRedmine連携が未設定だよ' }));
        return;
      }
      const apiKey = redmineLinks.getHostToken(config.redmineHosts, info.host);
      const result = await redmineApi.checkConnection(info.host, apiKey);
      if (!result.ok) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, connected: false, error: result.error }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, connected: true, user: `${result.user.firstname} ${result.user.lastname}`.trim() }));
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
    });
    return;
  }

  // API: GET /api/redmine-project-info?project=<file> (KT-161)
  // 対象プロジェクトの日本語名称・使えるトラッカー一覧を取得する。
  // 取り込み画面ヘッダーに「どのRedmineプロジェクトに繋がっているか」をプロジェクト名で表示する目的
  // （URL表示だけでは分かりにくいというフィードバックへの対応）と、トラッカー絞り込みセレクトを兼ねる。
  if (req.url.split('?')[0] === '/api/redmine-project-info' && req.method === 'GET') {
    const queryStr = req.url.split('?')[1] || '';
    const params = new URLSearchParams(queryStr);
    const projectKey = params.get('project');

    if (!projectKey) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'project is required' }));
      return;
    }

    const redmineInfo = redmineLinks.getRedmineConfigForProject(config.projects, config.redmineHosts, projectKey);
    if (!redmineInfo.configured) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'このワークスペースはRedmine連携が未設定だよ（Settings画面で設定してね）' }));
      return;
    }
    const apiKey = redmineLinks.getHostToken(config.redmineHosts, redmineInfo.host);

    redmineApi.fetchProjectInfo(redmineInfo.host, apiKey, redmineInfo.projectIdentifier).then(result => {
      if (!result.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: result.error }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, name: result.name, trackers: result.trackers }));
    }).catch(e => {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `プロジェクト情報取得中にエラーが発生したよ: ${e.message}` }));
    });
    return;
  }

  // API: GET /api/redmine-issues?project=<file>&trackerId=<id> (KT-161)
  // 対象プロジェクトのRedmineチケット一覧を取得する。close済み含む全件を返し、
  // 子チケットを持つチケットにはchildren配列を、取り込み済みチケットにはimported:trueを付与する。
  // フィルタ（close済み/取り込み済み）はフロント側で行う（一覧データ自体はフィルタなしで返す）。
  // trackerId指定時はサーバー側でRedmine APIのtracker_idフィルタを使って絞り込む
  // （プロジェクト単位でトラッカーが混在するため、絞り込んでから一覧化する運用に対応する）。
  if (req.url.split('?')[0] === '/api/redmine-issues' && req.method === 'GET') {
    const queryStr = req.url.split('?')[1] || '';
    const params = new URLSearchParams(queryStr);
    const projectKey = params.get('project');
    const trackerId = params.get('trackerId') || '';

    if (!projectKey) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'project is required' }));
      return;
    }

    const redmineInfo = redmineLinks.getRedmineConfigForProject(config.projects, config.redmineHosts, projectKey);
    if (!redmineInfo.configured) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'このワークスペースはRedmine連携が未設定だよ（Settings画面で設定してね）' }));
      return;
    }

    const project = (config.projects || []).find(p => p.file === projectKey || p.name === projectKey);
    const apiKey = redmineLinks.getHostToken(config.redmineHosts, redmineInfo.host);

    (async () => {
      // KT-161: issues.jsonのstatusオブジェクトはis_closedを持たないため、
      // issue_statuses.jsonから別途close済みステータスID集合を取得する必要がある
      const closedStatusResult = await redmineApi.fetchClosedStatusIds(redmineInfo.host, apiKey);
      if (!closedStatusResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: closedStatusResult.error }));
        return;
      }
      const closedIds = closedStatusResult.closedIds;

      const issuesResult = await redmineApi.fetchAllIssues(redmineInfo.host, apiKey, redmineInfo.projectIdentifier, { trackerId });
      if (!issuesResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: issuesResult.error }));
        return;
      }

      const issues = issuesResult.issues;
      const ids = issues.map(i => i.id);
      const childrenResult = await redmineApi.fetchIssueChildren(redmineInfo.host, apiKey, ids);
      if (!childrenResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: childrenResult.error }));
        return;
      }

      const linkedSet = redmineLinks.getLinkedIssueSet(BACKLOG_DIR, project.name, ids);

      const result = issues
        // 親チケットが選択対象IDに含まれる場合、子チケットは一覧のトップレベルからは除外する
        // （children配列の中でのみ表示。GitLab版のsub-issue取り込みと同じ表示方針。
        //  トラッカー絞り込み時は親が別トラッカーで一覧に含まれないケースもあるため、
        //  子は常にトップレベル表示にはしない方針で統一する）
        .filter(issue => !issue.parent || !ids.includes(issue.parent.id))
        .map(issue => {
          const children = childrenResult.childrenByIssueId[String(issue.id)] || [];
          return {
            id: issue.id,
            title: issue.subject,
            state: issue.status && closedIds.has(issue.status.id) ? 'closed' : 'opened',
            statusName: issue.status ? issue.status.name : '',
            webUrl: `${redmineInfo.host}/issues/${issue.id}`,
            author: issue.author ? issue.author.name : '',
            createdAt: issue.created_on,
            closedAt: issue.closed_on || null,
            imported: linkedSet.has(String(issue.id)),
            children: children.map(c => ({
              id: c.id,
              title: c.subject,
              state: c.status && closedIds.has(c.status.id) ? 'closed' : 'opened',
              imported: linkedSet.has(String(c.id)),
            })),
          };
        });

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, project: projectKey, issues: result }));
    })().catch(e => {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `Redmineチケット取得中にエラーが発生したよ: ${e.message}` }));
    });
    return;
  }

  // API: POST /api/redmine-import (KT-161)
  // 選択されたチケット（id配列）をバックログタスクとして取り込む。
  // 子チケットを持つチケットはEPIC（h3親タスク）として取り込み、その子チケットをh4子タスクとして展開する。
  // 単独チケット（子チケットなし）はh3単発タスクとして取り込む。
  // 取り込み後、各タスクに `- RedmineIssue: <id>` を付与し、redmine-links.json にも記録する。
  if (req.url === '/api/redmine-import' && req.method === 'POST') {
    readRequestBody(req).then(async ({ project: projectKey, ids }) => {
      if (!projectKey || !Array.isArray(ids) || ids.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'project and non-empty ids array are required' }));
        return;
      }

      const redmineInfo = redmineLinks.getRedmineConfigForProject(config.projects, config.redmineHosts, projectKey);
      if (!redmineInfo.configured) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'このワークスペースはRedmine連携が未設定だよ' }));
        return;
      }
      const project = (config.projects || []).find(p => p.file === projectKey || p.name === projectKey);
      const apiKey = redmineLinks.getHostToken(config.redmineHosts, redmineInfo.host);

      // KT-161: issues.jsonのstatusオブジェクトはis_closedを持たないため別途取得する
      const closedStatusResult = await redmineApi.fetchClosedStatusIds(redmineInfo.host, apiKey);
      if (!closedStatusResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: closedStatusResult.error }));
        return;
      }
      const closedIds = closedStatusResult.closedIds;

      // 選択チケットの最新状態を取り直す（一覧表示後にRedmine側で変化している可能性があるため）
      const issuesResult = await redmineApi.fetchIssuesByIds(redmineInfo.host, apiKey, ids);
      if (!issuesResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: issuesResult.error }));
        return;
      }
      const childrenResult = await redmineApi.fetchIssueChildren(redmineInfo.host, apiKey, ids);
      if (!childrenResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: childrenResult.error }));
        return;
      }

      const imported = [];
      const skipped = [];
      const errors = [];

      for (const issue of issuesResult.issues) {
        const idStr = String(issue.id);
        // 既に取り込み済みのチケットは二重取り込みしない
        const existingLinks = redmineLinks.getProjectLinks(BACKLOG_DIR, project.name);
        if (existingLinks[idStr]) {
          skipped.push({ id: issue.id, reason: 'already imported' });
          continue;
        }

        const isClosed = !!(issue.status && closedIds.has(issue.status.id));
        const children = childrenResult.childrenByIssueId[idStr] || [];

        // 親タスク（または子チケットなしの単発タスク）を未着手として追加
        const addResult = addTask(issue.subject, project.file, '未着手', 'user', '', '');
        if (!addResult.success) {
          errors.push({ id: issue.id, error: addResult.error });
          continue;
        }
        const taskId = addResult.id;

        // close済みチケットは、既存のupdateTaskStatus()経由で完了扱いにする
        // （完了日・完了tsの自動付与ロジックを流用するため。付与される完了日は「取り込み日」になる。
        //  Redmine側の実際のclosed_onとは一致しない点に注意）
        if (isClosed) {
          updateTaskStatus(taskId, '完了', false);
        }

        updateTaskFields(taskId, { redmineIssue: idStr }, false);
        redmineLinks.linkIssue(BACKLOG_DIR, project.name, idStr, { taskId, isChild: false, title: issue.subject });
        imported.push({ id: issue.id, taskId, isChild: false, title: issue.subject });
        // KT-164: 取り込み元のRedmineチケットにも「バックログ連携済み」の目印を付ける
        redmineApi.markIssueAsLinked(redmineInfo.host, apiKey, idStr, taskId).catch(() => {});

        // 子チケットをh4子タスクとして展開
        for (const child of children) {
          const childIdStr = String(child.id);
          const existingChildLinks = redmineLinks.getProjectLinks(BACKLOG_DIR, project.name);
          if (existingChildLinks[childIdStr]) {
            skipped.push({ id: child.id, reason: 'already imported' });
            continue;
          }
          const childIsClosed = !!(child.status && closedIds.has(child.status.id));
          const addChildResult = addChildTask(child.subject, taskId, '未着手', 'user', '', '');
          if (!addChildResult.success) {
            errors.push({ id: child.id, error: addChildResult.error });
            continue;
          }
          const childTaskId = addChildResult.id;
          if (childIsClosed) {
            updateTaskStatus(childTaskId, '完了', true);
          }
          updateTaskFields(childTaskId, { redmineIssue: childIdStr }, true);
          redmineLinks.linkIssue(BACKLOG_DIR, project.name, childIdStr, { taskId: childTaskId, isChild: true, title: child.subject });
          imported.push({ id: child.id, taskId: childTaskId, isChild: true, title: child.subject, parentTaskId: taskId });
          // KT-164: 子チケット側にも目印を付ける
          redmineApi.markIssueAsLinked(redmineInfo.host, apiKey, childIdStr, childTaskId).catch(() => {});
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, imported, skipped, errors }));

      const board = buildBoard();
      broadcast(board);
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `Invalid request: ${e.message}` }));
    });
    return;
  }

  // API: POST /api/redmine-link (KT-163)
  // 既存タスクからRedmineチケットへの紐付け/解除を、redmine-links.json台帳に反映する。
  // タスク側のRedmineIssueフィールド自体はPUT /api/update-taskで更新済みの前提（このAPIは台帳のみ更新）。
  // gitlab-link（KT-142）と同じ設計。KT-164（Redmine側への目印付与）はここに追加する予定。
  if (req.url === '/api/redmine-link' && req.method === 'POST') {
    readRequestBody(req).then(async ({ project: projectKey, id, taskId, isChild, title }) => {
      if (!projectKey || !taskId) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'project and taskId are required' }));
        return;
      }
      const project = (config.projects || []).find(p => p.file === projectKey || p.name === projectKey);
      if (!project) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: `Project "${projectKey}" not found` }));
        return;
      }
      let result;
      if (id) {
        result = redmineLinks.linkIssue(BACKLOG_DIR, project.name, id, { taskId, isChild: !!isChild, title: title || '' });
        // KT-164: 紐付け時にRedmine側にも「バックログ連携済み」の目印を付ける
        const redmineInfo = redmineLinks.getRedmineConfigForProject(config.projects, config.redmineHosts, project.file);
        if (redmineInfo.configured) {
          const apiKey = redmineLinks.getHostToken(config.redmineHosts, redmineInfo.host);
          redmineApi.markIssueAsLinked(redmineInfo.host, apiKey, id, taskId).catch(() => {});
        }
      } else {
        // idが空文字 = 紐付け解除。ただし解除対象のidはリクエストに含まれないため、
        // taskIdから逆引きして該当エントリを探す（gitlab-linkと同じパターン）。
        const links = redmineLinks.getProjectLinks(BACKLOG_DIR, project.name);
        const foundId = Object.keys(links).find(key => links[key].taskId === taskId);
        result = foundId
          ? redmineLinks.unlinkIssue(BACKLOG_DIR, project.name, foundId)
          : { success: true }; // 台帳に無ければ何もしなくてOK
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, result }));
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `Invalid request: ${e.message}` }));
    });
    return;
  }

  // API: POST /api/redmine-create-issue (KT-165)
  // バックログタスクからRedmineチケットを新規作成し、作成結果をそのままタスクに紐付ける（KT-163の紐付けと
  // 同じ仕組み=RedmineIssueフィールド＋redmine-links.json台帳を、このAPI内で一括して更新する）。
  // gitlab-create-issue（KT-151）と同じ設計。tracker_idは指定せず、Redmine側のプロジェクトデフォルトに委ねる。
  if (req.url === '/api/redmine-create-issue' && req.method === 'POST') {
    readRequestBody(req).then(async ({ taskId, isChild, project: projectKey, title, description, trackerId }) => {
      // KT-165追加修正: Redmineはトラッカーで業務を明確に分ける運用のため、GitLab版（KT-151）とは異なり
      // trackerIdを必須にする（未指定のまま作成するとプロジェクトのデフォルトトラッカーに落ちてしまい、
      // 実際の業務トラッカーと不一致になる）。フロント側はKT-161取り込み画面と同じトラッカー選択UIを
      // 経由して必ず選ばせる。
      if (!taskId || !projectKey || !title || !trackerId) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId, project, title and trackerId are required' }));
        return;
      }
      const redmineInfo = redmineLinks.getRedmineConfigForProject(config.projects, config.redmineHosts, projectKey);
      if (!redmineInfo.configured) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'このワークスペースはRedmine連携が未設定だよ' }));
        return;
      }
      const project = (config.projects || []).find(p => p.file === projectKey || p.name === projectKey);
      const apiKey = redmineLinks.getHostToken(config.redmineHosts, redmineInfo.host);

      const subject = redmineApi.withBacklogMarker(title, taskId);
      const createResult = await redmineApi.createIssue(redmineInfo.host, apiKey, {
        projectIdentifier: redmineInfo.projectIdentifier,
        subject,
        description: redmineApi.toRedmineText(description || ''),
        trackerId,
      });
      if (!createResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: createResult.error }));
        return;
      }
      const id = String(createResult.issue.id);

      const updateResult = updateTaskFields(taskId, { redmineIssue: id }, !!isChild);
      if (!updateResult.success) {
        // チケット自体は作成済みなので、失敗してもRedmine側のURLは伝える（タスク側の紐付けだけ失敗した状態）
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({
          ok: true, id,
          warning: `チケットは作成できたけど、タスクへの紐付けに失敗したよ: ${updateResult.error}`,
        }));
        return;
      }
      redmineLinks.linkIssue(BACKLOG_DIR, project.name, id, { taskId, isChild: !!isChild, title: subject });

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, id }));

      const board = buildBoard();
      broadcast(board);
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `Invalid request: ${e.message}` }));
    });
    return;
  }

  // API: POST /api/gitlab-create-issue (KT-151)
  // バックログタスクからGitLab issueを新規作成し、作成結果をそのままタスクに紐付ける（KT-142の紐付けと
  // 同じ仕組み=GitLabIssueフィールド＋gitlab-links.json台帳を、このAPI内で一括して更新する）。
  if (req.url === '/api/gitlab-create-issue' && req.method === 'POST') {
    readRequestBody(req).then(async ({ taskId, isChild, project: projectKey, title, description }) => {
      if (!taskId || !projectKey || !title) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'taskId, project and title are required' }));
        return;
      }
      const gitlabInfo = gitlabLinks.getGitlabConfigForProject(config.projects, config.gitlabHosts, projectKey);
      if (!gitlabInfo.configured) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'このワークスペースはGitLab連携が未設定だよ' }));
        return;
      }
      const project = (config.projects || []).find(p => p.file === projectKey || p.name === projectKey);
      const token = gitlabLinks.getHostToken(config.gitlabHosts, gitlabInfo.host);

      const createResult = await gitlabApi.createIssue(gitlabInfo.host, token, gitlabInfo.projectPath, { title, description, taskId });
      if (!createResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: createResult.error }));
        return;
      }
      const iid = String(createResult.issue.iid);

      const updateResult = updateTaskFields(taskId, { gitlabIssue: iid }, !!isChild);
      if (!updateResult.success) {
        // issue自体は作成済みなので、失敗してもGitLab側のURLは伝える（タスク側の紐付けだけ失敗した状態）
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({
          ok: true, iid, webUrl: createResult.issue.webUrl,
          warning: `issueは作成できたけど、タスクへの紐付けに失敗したよ: ${updateResult.error}`,
        }));
        return;
      }
      gitlabLinks.linkIssue(BACKLOG_DIR, project.name, iid, { taskId, isChild: !!isChild, title });

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, iid, webUrl: createResult.issue.webUrl }));

      const board = buildBoard();
      broadcast(board);
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `Invalid request: ${e.message}` }));
    });
    return;
  }

  // API: POST /api/gitlab-link (KT-142)
  // 既存タスクからGitLab issueへの紐付け/解除を、gitlab-links.json台帳に反映する。
  // タスク側のGitLabIssueフィールド自体はPUT /api/update-taskで更新済みの前提（このAPIは台帳のみ更新）。
  if (req.url === '/api/gitlab-link' && req.method === 'POST') {
    readRequestBody(req).then(async ({ project: projectKey, iid, taskId, isChild, title }) => {
      if (!projectKey || !taskId) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'project and taskId are required' }));
        return;
      }
      const project = (config.projects || []).find(p => p.file === projectKey || p.name === projectKey);
      if (!project) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: `Project "${projectKey}" not found` }));
        return;
      }
      let result;
      let warning;
      if (iid) {
        result = gitlabLinks.linkIssue(BACKLOG_DIR, project.name, iid, { taskId, isChild: !!isChild, title: title || '' });
        // KT-149: 既存issueへの紐付け時も、GitLab側にバックログ連携の目印（タイトルの[KT-XXX]マーカー＋
        // backlog-dashboardラベル）を付ける。GitLab側の書き込みが失敗しても紐付け自体は成立させる
        // （台帳更新は既に完了しているため）。
        const gitlabInfo = gitlabLinks.getGitlabConfigForProject(config.projects, config.gitlabHosts, projectKey);
        if (gitlabInfo.configured) {
          const token = gitlabLinks.getHostToken(config.gitlabHosts, gitlabInfo.host);
          const markResult = await gitlabApi.markIssueAsLinked(gitlabInfo.host, token, gitlabInfo.projectPath, iid, taskId);
          if (!markResult.ok) warning = `GitLab側への目印付与に失敗したよ: ${markResult.error}`;
        }
      } else {
        // iidが空文字 = 紐付け解除。ただし解除対象のiidはリクエストに含まれないため、
        // taskIdから逆引きして該当エントリを探す（1タスクは同時に1つのissueにしか紐付かない前提）。
        // 解除時はGitLab側のタイトル・ラベルは元に戻さない（他の作業ログ等にissue番号が残っている
        // かもしれず、GitLab側の履歴を消す操作はここでは行わない方針）。
        const links = gitlabLinks.getProjectLinks(BACKLOG_DIR, project.name);
        const foundIid = Object.keys(links).find(key => links[key].taskId === taskId);
        result = foundIid
          ? gitlabLinks.unlinkIssue(BACKLOG_DIR, project.name, foundIid)
          : { success: true }; // 台帳に無ければ何もしなくてOK
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, result, warning }));
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `Invalid request: ${e.message}` }));
    });
    return;
  }

  // API: GET /api/gitlab-issues?project=<file> (KT-140)
  // 対象プロジェクトのGitLab issue一覧を取得する。close済み含む全件を返し、
  // sub-issueを持つissueにはchildren配列を、取り込み済みissueにはimported:trueを付与する。
  // フィルタ（close済み/取り込み済み）はフロント側で行う（一覧データ自体はフィルタなしで返す）。
  if (req.url.split('?')[0] === '/api/gitlab-issues' && req.method === 'GET') {
    const queryStr = req.url.split('?')[1] || '';
    const params = new URLSearchParams(queryStr);
    const projectKey = params.get('project');

    if (!projectKey) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'project is required' }));
      return;
    }

    const gitlabInfo = gitlabLinks.getGitlabConfigForProject(config.projects, config.gitlabHosts, projectKey);
    if (!gitlabInfo.configured) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'このワークスペースはGitLab連携が未設定だよ（Settings画面で設定してね）' }));
      return;
    }

    const project = (config.projects || []).find(p => p.file === projectKey || p.name === projectKey);
    const token = gitlabLinks.getHostToken(config.gitlabHosts, gitlabInfo.host);

    (async () => {
      const issuesResult = await gitlabApi.fetchIssues(gitlabInfo.host, token, gitlabInfo.projectPath);
      if (!issuesResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: issuesResult.error }));
        return;
      }

      const issues = issuesResult.issues;
      const iids = issues.map(i => i.iid);
      const childrenResult = await gitlabApi.fetchIssueChildren(gitlabInfo.host, token, gitlabInfo.projectPath, iids);
      if (!childrenResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: childrenResult.error }));
        return;
      }

      const linkedSet = gitlabLinks.getLinkedIssueSet(BACKLOG_DIR, project.name, iids);

      const result = issues.map(issue => {
        const children = childrenResult.childrenByIid[String(issue.iid)] || [];
        return {
          iid: issue.iid,
          title: issue.title,
          state: issue.state, // 'opened' | 'closed'
          webUrl: issue.web_url,
          author: issue.author ? issue.author.name : '',
          createdAt: issue.created_at,
          closedAt: issue.closed_at,
          imported: linkedSet.has(String(issue.iid)),
          children: children.map(c => ({
            iid: c.iid,
            title: c.title,
            state: (c.state || '').toLowerCase(), // GraphQLは'OPEN'/'CLOSED'
            imported: linkedSet.has(String(c.iid)),
          })),
        };
      });

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, project: projectKey, issues: result }));
    })().catch(e => {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `GitLab issue取得中にエラーが発生したよ: ${e.message}` }));
    });
    return;
  }

  // API: POST /api/gitlab-import (KT-140)
  // 選択されたissue（iid配列）をバックログタスクとして取り込む。
  // sub-issueを持つissueはEPIC（h3親タスク）として取り込み、そのsub-issueをh4子タスクとして展開する。
  // 単独issue（sub-issueなし）はh3単発タスクとして取り込む。
  // 取り込み後、各タスクに `- GitLabIssue: <iid>` を付与し、gitlab-links.json にも記録する。
  if (req.url === '/api/gitlab-import' && req.method === 'POST') {
    readRequestBody(req).then(async ({ project: projectKey, iids }) => {
      if (!projectKey || !Array.isArray(iids) || iids.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'project and non-empty iids array are required' }));
        return;
      }

      const gitlabInfo = gitlabLinks.getGitlabConfigForProject(config.projects, config.gitlabHosts, projectKey);
      if (!gitlabInfo.configured) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'このワークスペースはGitLab連携が未設定だよ' }));
        return;
      }
      const project = (config.projects || []).find(p => p.file === projectKey || p.name === projectKey);
      const token = gitlabLinks.getHostToken(config.gitlabHosts, gitlabInfo.host);

      // 選択issueの最新状態を取り直す（一覧表示後にGitLab側で変化している可能性があるため）
      const issuesResult = await gitlabApi.fetchIssuesByIids(gitlabInfo.host, token, gitlabInfo.projectPath, iids);
      if (!issuesResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: issuesResult.error }));
        return;
      }
      const childrenResult = await gitlabApi.fetchIssueChildren(gitlabInfo.host, token, gitlabInfo.projectPath, iids);
      if (!childrenResult.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: childrenResult.error }));
        return;
      }

      const imported = [];
      const skipped = [];
      const errors = [];

      for (const issue of issuesResult.issues) {
        const iidStr = String(issue.iid);
        // 既に取り込み済みのissueは二重取り込みしない
        const existingLinks = gitlabLinks.getProjectLinks(BACKLOG_DIR, project.name);
        if (existingLinks[iidStr]) {
          skipped.push({ iid: issue.iid, reason: 'already imported' });
          continue;
        }

        const isClosed = issue.state === 'closed';
        const children = childrenResult.childrenByIid[iidStr] || [];

        // 親タスク（またはsub-issueなしの単発タスク）を未着手として追加
        const addResult = addTask(issue.title, project.file, '未着手', 'user', '', '');
        if (!addResult.success) {
          errors.push({ iid: issue.iid, error: addResult.error });
          continue;
        }
        const taskId = addResult.id;

        // close済みissueは、既存のupdateTaskStatus()経由で完了扱いにする
        // （完了日・完了tsの自動付与ロジックを流用するため。付与される完了日は「取り込み日」になる。
        //  GitLab側の実際のclosed_atとは一致しない点に注意）
        if (isClosed) {
          updateTaskStatus(taskId, '完了', false);
        }

        updateTaskFields(taskId, { gitlabIssue: iidStr }, false);
        gitlabLinks.linkIssue(BACKLOG_DIR, project.name, iidStr, { taskId, isChild: false, title: issue.title });
        imported.push({ iid: issue.iid, taskId, isChild: false, title: issue.title });
        // KT-149: 取り込み元のGitLab issueにも「バックログ連携済み」の目印を付ける
        gitlabApi.markIssueAsLinked(gitlabInfo.host, token, gitlabInfo.projectPath, iidStr, taskId).catch(() => {});

        // sub-issueをh4子タスクとして展開
        for (const child of children) {
          const childIidStr = String(child.iid);
          const existingChildLinks = gitlabLinks.getProjectLinks(BACKLOG_DIR, project.name);
          if (existingChildLinks[childIidStr]) {
            skipped.push({ iid: child.iid, reason: 'already imported' });
            continue;
          }
          const childIsClosed = (child.state || '').toLowerCase() === 'closed';
          const addChildResult = addChildTask(child.title, taskId, '未着手', 'user', '', '');
          if (!addChildResult.success) {
            errors.push({ iid: child.iid, error: addChildResult.error });
            continue;
          }
          const childTaskId = addChildResult.id;
          if (childIsClosed) {
            updateTaskStatus(childTaskId, '完了', true);
          }
          updateTaskFields(childTaskId, { gitlabIssue: childIidStr }, true);
          gitlabLinks.linkIssue(BACKLOG_DIR, project.name, childIidStr, { taskId: childTaskId, isChild: true, title: child.title });
          imported.push({ iid: child.iid, taskId: childTaskId, isChild: true, title: child.title, parentTaskId: taskId });
          // KT-149: sub-issue側にも目印を付ける
          gitlabApi.markIssueAsLinked(gitlabInfo.host, token, gitlabInfo.projectPath, childIidStr, childTaskId).catch(() => {});
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, imported, skipped, errors }));

      const board = buildBoard();
      broadcast(board);
    }).catch(e => {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `Invalid request: ${e.message}` }));
    });
    return;
  }

  // Static files
  let urlPath = req.url.split('?')[0]; // strip query string
  urlPath = decodeURIComponent(urlPath);
  if (urlPath === '/') urlPath = '/index.html';
  // resolve to absolute, preventing path traversal
  let filePath = path.normalize(path.join(publicDir, urlPath));

  // Security: prevent path traversal
  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const ext = path.extname(filePath);
  const contentType = MIME[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

const server = http.createServer(serveStatic);

// ============================================================
// WebSocket
// ============================================================

const wss = new WebSocketServer({ server });

function broadcast(data) {
  const json = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === 1) { // OPEN
      client.send(json);
    }
  });
}

wss.on('connection', (ws) => {
  console.log('[ws] Client connected');
  // 接続時に現在のボードを送信
  const board = buildBoard();
  ws.send(JSON.stringify(board));
});

// ============================================================
// File Watcher
// ============================================================

let debounceTimer = null;

function onFileChange(eventType, filename) {
  if (!filename || !filename.endsWith('.backlog.md')) return;

  // debounce: 300ms 以内の連続変更はまとめる
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    console.log(`[watch] ${filename} changed, broadcasting update`);
    const board = buildBoard();
    broadcast(board);
  }, 300);
}

// KT-175: config.json の変更監視。エディタ等で手編集した場合でもプロセス再起動なしで反映する。
// ディレクトリ監視にしているのは、保存時にファイルを差し替える（temp書き込み＋rename）エディタでも
// 検知を取りこぼさないため。config.json.bak-* は名前が一致しないので自然に除外される。
let configDebounceTimer = null;

function onConfigChange(eventType, filename) {
  if (filename !== 'config.json') return;

  if (configDebounceTimer) clearTimeout(configDebounceTimer);
  configDebounceTimer = setTimeout(() => {
    reloadConfig('watch');
    broadcast(buildBoard());
  }, 300);
}

// ============================================================
// Start
// ============================================================

server.listen(PORT, () => {
  console.log(`[backlog-dashboard] Listening on http://localhost:${PORT}`);
  console.log(`[backlog-dashboard] Watching: ${BACKLOG_DIR}`);

  // カウンター初期化（なければ既存mdから自動生成）
  const counter = ensureCounter();
  console.log('[backlog-dashboard] Counter ready:', counter);

  // ファイル監視開始
  try {
    fs.watch(BACKLOG_DIR, { persistent: true }, onFileChange);
  } catch (e) {
    console.error('[watch] Failed to watch directory:', e.message);
  }

  // KT-175: config.json 監視開始（手編集でのワークスペース追加を再起動なしで反映）
  try {
    fs.watch(__dirname, { persistent: true }, onConfigChange);
    console.log(`[backlog-dashboard] Watching config: ${CONFIG_PATH}`);
  } catch (e) {
    console.error('[watch] Failed to watch config.json:', e.message);
  }
});
