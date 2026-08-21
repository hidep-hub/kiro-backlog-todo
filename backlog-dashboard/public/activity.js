// ============================================================
// Activity View (KT-185 / 設計: ~/.kiro/backlog/decisions/KT-183.md)
// ============================================================
// 「いつ何をやったか」を時系列で辿るビュー。GET /api/activity（KT-184）が返すイベント配列を
// 日/週/月でグルーピングし、丸＋縦線のタイムラインとして描く。
//
// app.js のグローバル関数・変数に依存する（index.html では app.js の後に読み込む）:
//   escapeHtml / escapeAttr / iconHtml / findItemById / openCardDetail / openEpicWithHighlight
//   currentBoardData / currentFilter
//
// データの制約（KT-184の検証で判明済み。decisions/KT-183.md 参照）:
//   - ts が null のイベントがある（h3単発の完了は完了テーブル4列に落ちて時刻が消える／決定記録は日付のみ）
//   - id が null のイベントが11件ある（採番前の古い完了テーブル行）。リンク化は id があるときだけ

let activityModalEl = null;
let activityData = null;          // { events, counts, countsByProject, updatedAt }
let activityTypeFilter = 'all';   // all | completed | deleted | decision
let activityProjectFilter = '';   // '' = 全ワークスペース
let activityPeriodFilter = '';    // '' = 全期間 / 'YYYY-MM'
let activityGranularity = localStorage.getItem('activityGranularity') || 'day'; // day | week | month

// KT-188: 表示形式（タイムライン／グラフ）。メイン画面にボタンを増やさず、
// アクティビティーモーダル内の切り替えボタンで俯瞰用のグラフ表示に切り替えられるようにする。
let activityViewMode = localStorage.getItem('activityViewMode') || 'timeline'; // timeline | chart
// グラフの種類。バーンアップは「終わりがない作業ログ」に対して1本線だと情報量が薄いため見送り
// （decisions/KT-183.md）。今のデータで意味が出る3種類に絞る。
let activityChartType = localStorage.getItem('activityChartType') || 'heatmap'; // heatmap | throughput | composition

// KT-187: 折りたたみ中のグループ。粒度を切り替えるとグループキーの意味が変わるため
// 「<粒度>:<グループキー>」で保持する（KT-108のレーン折りたたみと同じ、localStorage記憶の作法）
let activityCollapsedGroups = new Set();
try {
  activityCollapsedGroups = new Set(JSON.parse(localStorage.getItem('activityCollapsedGroups') || '[]'));
} catch { activityCollapsedGroups = new Set(); }

function activityCollapseKey(groupKey) {
  return `${activityGranularity}:${groupKey}`;
}

function isActivityGroupCollapsed(groupKey) {
  return activityCollapsedGroups.has(activityCollapseKey(groupKey));
}

function saveActivityCollapsed() {
  localStorage.setItem('activityCollapsedGroups', JSON.stringify([...activityCollapsedGroups]));
}

function toggleActivityGroup(groupKey) {
  const k = activityCollapseKey(groupKey);
  if (activityCollapsedGroups.has(k)) activityCollapsedGroups.delete(k);
  else activityCollapsedGroups.add(k);
  saveActivityCollapsed();
}

const ACTIVITY_TYPE_DEFS = [
  { key: 'all', label: 'すべて' },
  { key: 'completed', label: '完了' },
  { key: 'deleted', label: '削除' },
  { key: 'decision', label: '決定記録' },
];

const ACTIVITY_GRANULARITY_DEFS = [
  { key: 'day', label: '日' },
  { key: 'week', label: '週' },
  { key: 'month', label: '月' },
];

const ACTIVITY_DOW = ['日', '月', '火', '水', '木', '金', '土'];

// KT-188: グラフモードの種別タブ定義
const ACTIVITY_CHART_DEFS = [
  { key: 'heatmap', label: 'ヒートマップ' },
  { key: 'throughput', label: 'スループット' },
  { key: 'composition', label: '構成比' },
];

// --- 日付ユーティリティ ---
// 'YYYY-MM-DD' はタイムゾーン無しのローカル解釈にする（'2026-08-19' だけだとUTC扱いで前日にずれる）
function activityParseDate(dateStr) {
  return new Date(`${dateStr}T00:00:00`);
}

function activityFormatYmd(d) {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// その日を含む週の月曜日（週グルーピングのキー）
function activityWeekStart(dateStr) {
  const d = activityParseDate(dateStr);
  const dow = (d.getDay() + 6) % 7; // 月曜=0 に正規化
  d.setDate(d.getDate() - dow);
  return activityFormatYmd(d);
}

function activityGroupKey(dateStr) {
  if (activityGranularity === 'month') return dateStr.slice(0, 7);
  if (activityGranularity === 'week') return activityWeekStart(dateStr);
  return dateStr;
}

function activityGroupLabel(key) {
  if (activityGranularity === 'month') {
    const [y, m] = key.split('-');
    return `${y}年${parseInt(m, 10)}月`;
  }
  if (activityGranularity === 'week') {
    const start = activityParseDate(key);
    const end = new Date(start.getTime());
    end.setDate(end.getDate() + 6);
    const fmt = d => `${d.getMonth() + 1}/${d.getDate()}`;
    return `${key.slice(0, 4)}年 ${fmt(start)}（月）〜 ${fmt(end)}（日）`;
  }
  const d = activityParseDate(key);
  return `${key}（${ACTIVITY_DOW[d.getDay()]}）`;
}

// --- イベント種別のメタ情報（アイコン・ラベル・CSSクラス） ---
function activityEventMeta(ev) {
  if (ev.type === 'completed') {
    return { icon: 'checkCircle', label: '完了', cls: 'completed' };
  }
  if (ev.type === 'deleted') {
    // KT-061の移送は「元タスクを論理削除＋削除理由に移送先」で表現される。単なる削除と区別して見せる。
    const isTransfer = !!(ev.reason && ev.reason.indexOf('移送先') === 0);
    return isTransfer
      ? { icon: 'moveItem', label: '移送', cls: 'transfer' }
      : { icon: 'restoreFromTrash', label: '削除', cls: 'deleted' };
  }
  return { icon: 'inkPen', label: '決定', cls: 'decision' };
}

// --- モーダルDOM ---
function getOrCreateActivityModal() {
  if (activityModalEl) return activityModalEl;

  activityModalEl = document.createElement('div');
  activityModalEl.className = 'activity-modal-overlay';
  activityModalEl.innerHTML = `
    <div class="activity-modal-content">
      <div class="activity-modal-header">
        <h3>${iconHtml('history')} アクティビティー</h3>
        <div class="activity-header-controls">
          <select class="activity-period-select" title="期間"></select>
          <div class="activity-granularity" role="group" aria-label="粒度"></div>
          <div class="activity-viewmode" role="group" aria-label="表示形式"></div>
          <div class="activity-chart-tabs" role="tablist" aria-label="グラフの種類"></div>
          <button type="button" class="activity-collapse-all-btn" data-collapse-action="collapse" title="表示中のグループをすべて折りたたむ">すべて畳む</button>
          <button type="button" class="activity-collapse-all-btn" data-collapse-action="expand" title="表示中のグループをすべて展開する">すべて開く</button>
          <button type="button" class="activity-reload-btn" title="最新の状態を読み込む">${iconHtml('autoAwesome')} 更新</button>
        </div>
        <button type="button" class="activity-modal-close" title="閉じる">&times;</button>
      </div>
      <div class="activity-filters">
        <div class="activity-tabs" role="tablist"></div>
        <div class="activity-ws-chips"></div>
      </div>
      <div class="activity-body">
        <div class="activity-loading">読み込み中...</div>
      </div>
      <div class="activity-chart-body"></div>
      <div class="activity-footer">
        <span class="activity-count-label"></span>
        <span class="activity-updated-label"></span>
      </div>
    </div>
  `;
  document.body.appendChild(activityModalEl);

  activityModalEl.addEventListener('click', (e) => {
    if (e.target === activityModalEl) closeActivityView();
  });
  activityModalEl.querySelector('.activity-modal-close').addEventListener('click', closeActivityView);
  activityModalEl.querySelector('.activity-reload-btn').addEventListener('click', () => loadActivity(true));
  activityModalEl.querySelector('.activity-period-select').addEventListener('change', (e) => {
    activityPeriodFilter = e.target.value;
    renderActivityBody();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activityModalEl.classList.contains('modal-visible')) {
      // 詳細モーダルを重ねて開いている場合はそちらが先に閉じるべきなので、可視状態を確認する
      const detail = document.querySelector('.modal-overlay.modal-visible');
      if (detail) return;
      closeActivityView();
    }
  });

  return activityModalEl;
}

function openActivityView() {
  const modal = getOrCreateActivityModal();
  // かんばんで選択中のワークスペースを初期絞り込みとして引き継ぐ（一覧グリッドKT-043と同じ作法）
  activityProjectFilter = (typeof currentFilter === 'string') ? currentFilter : '';
  activityTypeFilter = 'all';
  activityPeriodFilter = '';
  modal.classList.add('modal-visible');
  loadActivity(false);
}

function closeActivityView() {
  if (activityModalEl) activityModalEl.classList.remove('modal-visible');
}

async function loadActivity(isReload) {
  const modal = getOrCreateActivityModal();
  const body = modal.querySelector('.activity-body');
  if (!isReload || !activityData) {
    body.innerHTML = '<div class="activity-loading">読み込み中...</div>';
  }
  try {
    const res = await fetch('/api/activity');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    activityData = await res.json();
    renderActivityControls();
    renderActivityBody();
  } catch (e) {
    console.error('[activity] Failed to load:', e);
    body.innerHTML = `<div class="activity-error">${iconHtml('warning')} アクティビティーの取得に失敗したよ（${escapeHtml(String(e.message || e))}）</div>`;
  }
}

// --- ヘッダー・タブ・チップの描画（データ取得後に1回） ---
function renderActivityControls() {
  const modal = activityModalEl;
  if (!modal || !activityData) return;

  // 期間セレクタ: データが存在する月だけを並べる
  const months = [...new Set(activityData.events.map(e => (e.date || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  const periodSelect = modal.querySelector('.activity-period-select');
  periodSelect.innerHTML = [`<option value="">全期間</option>`]
    .concat(months.map(m => {
      const [y, mm] = m.split('-');
      return `<option value="${m}"${activityPeriodFilter === m ? ' selected' : ''}>${y}年${parseInt(mm, 10)}月</option>`;
    })).join('');

  // 粒度セグメント（日/週/月）。タイムラインでは常に使う。
  // グラフ表示ではスループットだけ週/月単位の集計が要るため、その時だけ限定した選択肢で出す
  // （ヒートマップは常に日単位のマス、構成比は粒度自体を使わないため両方では隠す）。
  const chartNeedsGranularity = activityViewMode === 'chart' && activityChartType === 'throughput';
  const granEl = modal.querySelector('.activity-granularity');
  granEl.style.display = (activityViewMode === 'timeline' || chartNeedsGranularity) ? '' : 'none';
  if (chartNeedsGranularity && activityGranularity === 'day') {
    // 「日」はスループットの集計単位として使わないため、週にフォールバックする
    activityGranularity = 'week';
    localStorage.setItem('activityGranularity', activityGranularity);
  }
  const granDefs = chartNeedsGranularity
    ? ACTIVITY_GRANULARITY_DEFS.filter(g => g.key !== 'day')
    : ACTIVITY_GRANULARITY_DEFS;
  granEl.innerHTML = granDefs.map(g =>
    `<button type="button" class="activity-gran-btn${activityGranularity === g.key ? ' active' : ''}" data-gran="${g.key}">${g.label}</button>`
  ).join('');
  granEl.querySelectorAll('.activity-gran-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activityGranularity = btn.dataset.gran;
      localStorage.setItem('activityGranularity', activityGranularity);
      renderActivityControls();
      renderActivityBody();
    });
  });

  // KT-188: 表示形式トグル（タイムライン／グラフ）。メイン画面のボタンは増やさず、
  // このモーダル内の切り替えだけでグラフの俯瞰表示に行き来できるようにする。
  const viewModeEl = modal.querySelector('.activity-viewmode');
  viewModeEl.innerHTML = [
    { key: 'timeline', label: 'タイムライン' },
    { key: 'chart', label: 'グラフ' },
  ].map(v =>
    `<button type="button" class="activity-gran-btn${activityViewMode === v.key ? ' active' : ''}" data-viewmode="${v.key}">${v.label}</button>`
  ).join('');
  viewModeEl.querySelectorAll('[data-viewmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      activityViewMode = btn.dataset.viewmode;
      localStorage.setItem('activityViewMode', activityViewMode);
      renderActivityControls();
      renderActivityBody();
    });
  });

  // グラフ種別タブ（グラフ表示時のみ出す）
  const chartTabsEl = modal.querySelector('.activity-chart-tabs');
  chartTabsEl.style.display = (activityViewMode === 'chart') ? '' : 'none';
  chartTabsEl.innerHTML = ACTIVITY_CHART_DEFS.map(c =>
    `<button type="button" role="tab" class="activity-gran-btn${activityChartType === c.key ? ' active' : ''}" data-chart="${c.key}" aria-selected="${activityChartType === c.key}">${c.label}</button>`
  ).join('');
  chartTabsEl.querySelectorAll('[data-chart]').forEach(btn => {
    btn.addEventListener('click', () => {
      activityChartType = btn.dataset.chart;
      localStorage.setItem('activityChartType', activityChartType);
      renderActivityControls();
      renderActivityBody();
    });
  });

  // 一括開閉ボタンはタイムライン専用の操作なので、グラフ表示時は隠す
  const collapseBtns = modal.querySelectorAll('.activity-collapse-all-btn');
  collapseBtns.forEach(btn => { btn.style.display = (activityViewMode === 'timeline') ? '' : 'none'; });

  // 種別タブ（件数バッジ付き）
  const tabsEl = modal.querySelector('.activity-tabs');
  const counts = activityData.counts || {};
  tabsEl.innerHTML = ACTIVITY_TYPE_DEFS.map(t => {
    const n = t.key === 'all' ? (counts.all || 0) : (counts[t.key] || 0);
    return `<button type="button" role="tab" class="activity-tab${activityTypeFilter === t.key ? ' active' : ''}" data-type="${t.key}" aria-selected="${activityTypeFilter === t.key}">${t.label}<span class="activity-tab-count">${n}</span></button>`;
  }).join('');
  tabsEl.querySelectorAll('.activity-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      activityTypeFilter = btn.dataset.type;
      renderActivityControls();
      renderActivityBody();
    });
  });

  // WSチップ（イベント種別とは別軸の絞り込み。もう一度押すと解除）
  const chipsEl = modal.querySelector('.activity-ws-chips');
  const byProject = activityData.countsByProject || {};
  const projects = Object.keys(byProject).sort((a, b) => byProject[b] - byProject[a]);
  chipsEl.innerHTML = projects.map(p => {
    const isActive = activityProjectFilter === p;
    return `<button type="button" class="activity-ws-chip${isActive ? ' active' : ''}" data-project="${escapeAttr(p)}" title="${escapeAttr(p)} のアクティビティーだけ表示">${escapeHtml(p)}<span class="activity-chip-count">${byProject[p]}</span></button>`;
  }).join('');
  chipsEl.querySelectorAll('.activity-ws-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.project;
      activityProjectFilter = (activityProjectFilter === p) ? '' : p;
      renderActivityControls();
      renderActivityBody();
    });
  });

  // 更新時刻
  const updatedEl = modal.querySelector('.activity-updated-label');
  if (activityData.updatedAt) {
    const d = new Date(activityData.updatedAt);
    const pad = n => String(n).padStart(2, '0');
    updatedEl.textContent = `更新 ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
}

// --- 絞り込み ---
function filterActivityEvents() {
  if (!activityData) return [];
  return activityData.events.filter(ev => {
    if (activityTypeFilter !== 'all' && ev.type !== activityTypeFilter) return false;
    if (activityProjectFilter && ev.project !== activityProjectFilter) return false;
    if (activityPeriodFilter && (ev.date || '').slice(0, 7) !== activityPeriodFilter) return false;
    return true;
  });
}

/**
 * グループ内のイベントを描画単位に変換する。
 * 同一グループ内で同じ親EPICの完了が2件以上ある場合は、EPIC行1つにまとめて子をtreeでネストする
 * （KT-183の決定。1件だけの場合は親バッジ付きの通常行として出す方が縦に間延びしない）。
 */
function buildActivityRenderUnits(events) {
  const byParent = new Map();
  for (const ev of events) {
    if (ev.type === 'completed' && ev.isChild && ev.parentId) {
      if (!byParent.has(ev.parentId)) byParent.set(ev.parentId, []);
      byParent.get(ev.parentId).push(ev);
    }
  }
  const epicIds = new Set();
  byParent.forEach((arr, pid) => { if (arr.length >= 2) epicIds.add(pid); });

  const units = [];
  const consumed = new Set();
  for (const ev of events) {
    const isGrouped = ev.type === 'completed' && ev.isChild && ev.parentId && epicIds.has(ev.parentId);
    if (isGrouped) {
      // EPICブロックは「最初に登場した子の位置」に差し込み、時系列上の位置を保つ
      if (consumed.has(ev.parentId)) continue;
      consumed.add(ev.parentId);
      units.push({
        kind: 'epic',
        parentId: ev.parentId,
        parentTitle: ev.parentTitle,
        project: ev.project,
        children: byParent.get(ev.parentId),
      });
    } else {
      units.push({ kind: 'event', event: ev });
    }
  }
  return units;
}

// --- 行の構築 ---

// クリックで開ける対象（かんばんのboardデータ上に存在するか）を解決する。
// 論理削除済みタスクはboardから除外されているため見つからない（=リンクにしない）。
function resolveActivityItem(id) {
  if (!id) return null;
  if (typeof findItemById !== 'function') return null;
  return findItemById(id);
}

function buildActivityRowEl(ev, opts = {}) {
  const meta = activityEventMeta(ev);
  const row = document.createElement('div');
  row.className = `activity-row activity-row-${meta.cls}` + (opts.isChildRow ? ' activity-child-row' : '');

  // 時刻表示の使い分け:
  //   - ts あり            → 時刻を出す
  //   - 完了/削除でtsなし  → 「--:--」を薄く出す（本来あるはずの時刻が記録に残っていないことを示す）
  //   - 決定記録           → 空欄（そもそも日付粒度の記録なので「欠けている」わけではない）
  const hasTimeSlot = ev.type !== 'decision';
  const timeCls = ev.ts ? 'activity-time' : 'activity-time activity-time-none';
  const timeText = ev.ts ? ev.ts.slice(11, 16) : (hasTimeSlot ? '--:--' : '');
  const timeTitle = (!ev.ts && hasTimeSlot) ? ' title="この記録には時刻が残っていないよ（日付のみ）"' : '';

  const idHtml = ev.id ? `<span class="activity-id">${escapeHtml(ev.id)}</span>` : '<span class="activity-id activity-id-none" title="採番前の記録のためIDがないよ">—</span>';
  const wsHtml = (!opts.hideProject && ev.project)
    ? `<span class="activity-ws">${escapeHtml(ev.project)}</span>` : '';
  const typeHtml = `<span class="activity-type-label">${meta.label}</span>`;
  const catHtml = ev.category ? `<span class="activity-tag">${escapeHtml(ev.category)}</span>` : '';

  // 親EPICバッジ: 同グループに兄弟が1件しかない子タスクは、親をここで示す（クリックで親ボードへ）
  const parentHtml = (!opts.isChildRow && ev.isChild && ev.parentId)
    ? `<span class="activity-parent" data-parent-id="${escapeAttr(ev.parentId)}" data-child-id="${escapeAttr(ev.id || '')}" title="${escapeAttr(ev.parentTitle || ev.parentId)}">${iconHtml('stacks')}${escapeHtml(ev.parentId)}</span>`
    : '';

  // 移送の行き先・削除理由の補足
  const reasonHtml = ev.reason ? `<span class="activity-reason">${escapeHtml(ev.reason)}</span>` : '';
  // 決定記録の状態は「決定 / 検討中 / 完了 / 決定・対応済み」などバラつく。
  // ただの「決定」は種別ラベルと同義で冗長になるため、それ以外の値のときだけ出す。
  const decisionHtml = (ev.decisionStatus && ev.decisionStatus !== '決定')
    ? `<span class="activity-tag activity-tag-decision">${escapeHtml(ev.decisionStatus)}</span>` : '';

  row.innerHTML = `
    <span class="activity-dot activity-dot-${meta.cls}" aria-hidden="true">${iconHtml(meta.icon)}</span>
    <div class="activity-row-main">
      <div class="activity-row-line1">
        ${typeHtml}${wsHtml}${idHtml}
        <span class="activity-title">${escapeHtml(ev.title || '')}</span>
      </div>
      <div class="activity-row-line2">${parentHtml}${catHtml}${decisionHtml}${reasonHtml}</div>
    </div>
    <span class="${timeCls}"${timeTitle}>${timeText}</span>
  `;
  if (!row.querySelector('.activity-row-line2').textContent.trim() && !parentHtml) {
    row.querySelector('.activity-row-line2').remove();
  }

  // 遷移: 件名・IDクリックで既存の詳細モーダルを開く
  const target = resolveActivityItem(ev.id);
  if (target) {
    row.classList.add('activity-row-clickable');
    row.addEventListener('click', (e) => {
      if (e.target.closest('.activity-parent')) return; // 親バッジは別の遷移
      openCardDetail(target);
    });
  }

  // 親EPICバッジ → 親EPICボードを開き、対象の子をハイライト（KT-072と同じ導線）
  const parentEl = row.querySelector('.activity-parent');
  if (parentEl) {
    parentEl.addEventListener('click', (e) => {
      e.stopPropagation();
      openActivityParentEpic(parentEl.dataset.parentId, parentEl.dataset.childId);
    });
  }

  return row;
}

// 親EPICを開く。EPICがboard上に無い（子が全員完了して完了カラムから除外されている等）場合は
// 子タスク自身の詳細へフォールバックする（KT-113と同じ考え方）。
function openActivityParentEpic(parentId, childId) {
  const epic = resolveActivityItem(parentId);
  if (epic && typeof openEpicWithHighlight === 'function') {
    openEpicWithHighlight(epic, childId);
    return;
  }
  const child = resolveActivityItem(childId);
  if (child) openCardDetail(child);
}

function buildActivityEpicEl(unit) {
  const wrap = document.createElement('div');
  wrap.className = 'activity-row activity-row-epic';

  const doneCount = unit.children.length;
  const titleText = unit.parentTitle || unit.parentId;
  wrap.innerHTML = `
    <span class="activity-dot activity-dot-epic" aria-hidden="true">${iconHtml('stacks')}</span>
    <div class="activity-row-main">
      <div class="activity-row-line1">
        <span class="activity-type-label">EPIC</span>
        ${unit.project ? `<span class="activity-ws">${escapeHtml(unit.project)}</span>` : ''}
        <span class="activity-id">${escapeHtml(unit.parentId)}</span>
        <span class="activity-title">${escapeHtml(titleText)}</span>
        <span class="activity-epic-count">${doneCount}件完了</span>
      </div>
    </div>
    <span class="activity-time"></span>
  `;

  const epicItem = resolveActivityItem(unit.parentId);
  if (epicItem) {
    wrap.classList.add('activity-row-clickable');
    wrap.addEventListener('click', () => openCardDetail(epicItem));
  }

  const childrenWrap = document.createElement('div');
  childrenWrap.className = 'activity-children';
  for (const child of unit.children) {
    childrenWrap.appendChild(buildActivityRowEl(child, { isChildRow: true, hideProject: true }));
  }

  const block = document.createElement('div');
  block.className = 'activity-epic-block';
  block.appendChild(wrap);
  block.appendChild(childrenWrap);
  return block;
}

/**
 * 一括開閉ボタン（KT-187）。日単位だとグループが30件以上になるため、1つずつ畳むのは現実的ではない。
 *
 * 「すべて畳む」「すべて開く」を1つのボタンで交互に切り替える作りにしていたが、
 * 一部だけ畳んだ混在状態では「すべて畳む」しか出ず、そこから全部開けなかった（かつ機能の存在にも
 * 気づきにくかった）ため、2つの独立したボタンに分けた。押せない時は disabled で状態を示す。
 * @param {string[]} groupKeys - いま表示しているグループのキー
 */
function setupActivityCollapseAllBtn(groupKeys) {
  if (!activityModalEl) return;
  const collapsedCount = groupKeys.filter(k => isActivityGroupCollapsed(k)).length;

  const apply = (collapse) => {
    for (const k of groupKeys) {
      const ck = activityCollapseKey(k);
      if (collapse) activityCollapsedGroups.add(ck);
      else activityCollapsedGroups.delete(ck);
    }
    saveActivityCollapsed();
    renderActivityBody();
  };

  const collapseBtn = activityModalEl.querySelector('[data-collapse-action="collapse"]');
  const expandBtn = activityModalEl.querySelector('[data-collapse-action="expand"]');

  if (collapseBtn) {
    collapseBtn.disabled = groupKeys.length === 0 || collapsedCount === groupKeys.length;
    // 再描画のたびに差し替えるため addEventListener ではなく onclick で上書きする
    collapseBtn.onclick = () => apply(true);
  }
  if (expandBtn) {
    expandBtn.disabled = collapsedCount === 0;
    expandBtn.onclick = () => apply(false);
  }
}

// --- 本体の描画 ---
function renderActivityBody() {
  const modal = activityModalEl;
  if (!modal || !activityData) return;
  const body = modal.querySelector('.activity-body');
  const chartBody = modal.querySelector('.activity-chart-body');

  const events = filterActivityEvents();
  const countLabel = modal.querySelector('.activity-count-label');
  countLabel.textContent = `表示 ${events.length} 件 / 全 ${activityData.events.length} 件`;

  // KT-188: グラフ表示時はタイムラインDOMをまるごと差し替えて、グラフ専用ボディを描く
  // .activity-chart-body の既定表示は display:none（CSS側）のため、
  // style.display = '' で戻すとインライン指定が消えてCSS既定のnoneに戻ってしまう。
  // 明示的に 'block' を指定して確実に表示する。
  if (activityViewMode === 'chart') {
    body.style.display = 'none';
    chartBody.style.display = 'block';
    renderActivityChart(chartBody, events);
    return;
  }
  body.style.display = '';
  chartBody.style.display = 'none';
  body.innerHTML = '';

  if (events.length === 0) {
    body.innerHTML = `<div class="activity-empty">${iconHtml('eco')}<span>この条件に当てはまる記録はまだないよ</span></div>`;
    return;
  }

  // グルーピング（イベントは既に日付降順で届いているため、Mapの挿入順がそのまま降順になる）
  const groups = new Map();
  for (const ev of events) {
    const key = activityGroupKey(ev.date || '');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ev);
  }

  const timeline = document.createElement('div');
  timeline.className = 'activity-timeline';

  groups.forEach((groupEvents, key) => {
    // グループ見出し（件数サマリ付き）
    const counts = { completed: 0, deleted: 0, decision: 0 };
    for (const ev of groupEvents) counts[ev.type] = (counts[ev.type] || 0) + 1;
    const summaryParts = [];
    if (counts.completed) summaryParts.push(`完了 ${counts.completed}`);
    if (counts.deleted) summaryParts.push(`削除・移送 ${counts.deleted}`);
    if (counts.decision) summaryParts.push(`決定 ${counts.decision}`);

    // 日付（グループ）を親、イベント行を子とする入れ子構造にする。
    // 縦線は .activity-group-body の中だけに引くため、折りたたんだグループには線が残らない。
    const collapsed = isActivityGroupCollapsed(key);
    const groupEl = document.createElement('div');
    groupEl.className = 'activity-group' + (collapsed ? ' group-collapsed' : '');

    // KT-187: 見出しクリックで開閉。畳んだ状態では件数サマリだけが残る
    const header = document.createElement('div');
    header.className = 'activity-group-header';
    header.innerHTML = `
      <button type="button" class="activity-group-toggle" title="${collapsed ? '開く' : '折りたたむ'}">${collapsed ? '▸' : '▾'}</button>
      <span class="activity-group-date">${escapeHtml(activityGroupLabel(key))}</span>
      <span class="activity-group-summary">${escapeHtml(summaryParts.join(' / '))}</span>
    `;
    header.addEventListener('click', () => {
      toggleActivityGroup(key);
      renderActivityBody();
    });
    groupEl.appendChild(header);

    if (!collapsed) {
      const groupBody = document.createElement('div');
      groupBody.className = 'activity-group-body';
      for (const unit of buildActivityRenderUnits(groupEvents)) {
        if (unit.kind === 'epic') {
          groupBody.appendChild(buildActivityEpicEl(unit));
        } else {
          groupBody.appendChild(buildActivityRowEl(unit.event));
        }
      }
      groupEl.appendChild(groupBody);
    }

    timeline.appendChild(groupEl);
  });

  // 一括開閉ボタンのラベル・挙動を現在のグループ集合に合わせて更新する
  setupActivityCollapseAllBtn([...groups.keys()]);

  body.appendChild(timeline);
  body.scrollTop = 0;
}

// ============================================================
// グラフ表示 (KT-188)
// ============================================================
// タイムラインと同じ絞り込み結果（events）を受け取り、種別（ヒートマップ／スループット／構成比）
// に応じて自前のSVGで描画する。CDN配信のグラフライブラリは社内ネットワークで取得できない懸念が
// あるため使わない方針（decisions/KT-183.md）。
// バーンアップは「終わりがない作業ログ」に対して1本線だと情報量が薄く見送り済み（案A）。

function renderActivityChart(container, events) {
  container.innerHTML = '';
  if (events.length === 0) {
    container.innerHTML = `<div class="activity-empty">${iconHtml('eco')}<span>この条件に当てはまる記録はまだないよ</span></div>`;
    return;
  }
  if (activityChartType === 'heatmap') renderActivityHeatmap(container, events);
  else if (activityChartType === 'throughput') renderActivityThroughput(container, events);
  else renderActivityComposition(container, events);
}

/**
 * (1) ヒートマップ: GitHub風の日別活動量。週を列、曜日を行とするマス目にイベント件数を濃淡で表す。
 * 表示期間は絞り込み後のイベントが持つ最小日〜最大日（週単位に切り上げ）に自動で合わせる。
 */
function renderActivityHeatmap(container, events) {
  const countsByDate = new Map();
  const allDates = [];
  for (const ev of events) {
    if (!ev.date) continue;
    countsByDate.set(ev.date, (countsByDate.get(ev.date) || 0) + 1);
    allDates.push(ev.date);
  }
  if (allDates.length === 0) {
    container.innerHTML = `<div class="activity-empty">${iconHtml('eco')}<span>この条件に当てはまる記録はまだないよ</span></div>`;
    return;
  }
  allDates.sort();
  const minDate = allDates[0];
  const maxDate = allDates[allDates.length - 1];

  // 週の並び（月曜始まり。activityWeekStartと同じ正規化に合わせる）
  const weekStarts = [];
  let cur = activityParseDate(activityWeekStart(minDate));
  const endWeek = activityParseDate(activityWeekStart(maxDate));
  while (cur.getTime() <= endWeek.getTime()) {
    weekStarts.push(activityFormatYmd(cur));
    cur = new Date(cur.getTime());
    cur.setDate(cur.getDate() + 7);
  }

  const maxCount = Math.max(1, ...countsByDate.values());
  const CELL = 13, GAP = 3, STEP = CELL + GAP;
  const LEFT_PAD = 26, TOP_PAD = 18;
  const width = LEFT_PAD + weekStarts.length * STEP + 4;
  const height = TOP_PAD + 7 * STEP;
  const OPACITY_LEVELS = [1, 0.25, 0.45, 0.68, 1];

  let rects = '';
  let monthLabels = '';
  let lastMonth = '';

  weekStarts.forEach((wk, col) => {
    const wkDate = activityParseDate(wk);
    const monthLabel = `${wkDate.getMonth() + 1}月`;
    if (monthLabel !== lastMonth) {
      monthLabels += `<text x="${LEFT_PAD + col * STEP}" y="12" class="activity-heatmap-month">${monthLabel}</text>`;
      lastMonth = monthLabel;
    }
    for (let row = 0; row < 7; row++) {
      const d = new Date(wkDate.getTime());
      d.setDate(d.getDate() + row);
      const dateStr = activityFormatYmd(d);
      if (dateStr > maxDate) continue; // 表示範囲の末尾週で、まだ来ていない日は描かない
      const count = countsByDate.get(dateStr) || 0;
      const x = LEFT_PAD + col * STEP;
      const y = TOP_PAD + row * STEP;
      const level = count === 0 ? 0 : Math.min(4, Math.ceil((count / maxCount) * 4));
      const fill = level === 0 ? 'var(--card)' : 'var(--accent)';
      const dow = ACTIVITY_DOW[d.getDay()];
      const title = `${dateStr}（${dow}） ${count}件`;
      rects += `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${fill}" fill-opacity="${OPACITY_LEVELS[level]}" stroke="var(--border)" stroke-width="1"><title>${escapeHtml(title)}</title></rect>`;
    }
  });

  const dowRowLabels = { 0: '月', 2: '水', 4: '金' };
  let dowText = '';
  Object.entries(dowRowLabels).forEach(([row, label]) => {
    dowText += `<text x="0" y="${TOP_PAD + Number(row) * STEP + CELL - 2}" class="activity-heatmap-dow">${label}</text>`;
  });

  const legend = [0, 1, 2, 3, 4].map(level => {
    const fill = level === 0 ? 'var(--card)' : 'var(--accent)';
    return `<span class="activity-heatmap-legend-cell" style="background:${fill};opacity:${OPACITY_LEVELS[level]}"></span>`;
  }).join('');

  container.innerHTML = `
    <div class="activity-chart-scroll">
      <svg class="activity-heatmap-svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
        ${monthLabels}${dowText}${rects}
      </svg>
    </div>
    <div class="activity-heatmap-legend"><span>少ない</span>${legend}<span>多い</span></div>
  `;
}

/**
 * (2) スループット: 週/月別の件数を種別積み上げの棒グラフで見せる。粒度は activityGranularity
 * （week/month。renderActivityControlsで「日」は選べないようにガード済み）を流用する。
 */
function renderActivityThroughput(container, events) {
  const groups = new Map(); // key -> { completed, deleted, decision }
  for (const ev of events) {
    if (!ev.date) continue;
    const key = activityGroupKey(ev.date);
    if (!groups.has(key)) groups.set(key, { completed: 0, deleted: 0, decision: 0 });
    const g = groups.get(key);
    g[ev.type] = (g[ev.type] || 0) + 1;
  }
  if (groups.size === 0) {
    container.innerHTML = `<div class="activity-empty">${iconHtml('eco')}<span>この条件に当てはまる記録はまだないよ</span></div>`;
    return;
  }

  const keys = [...groups.keys()].sort(); // 時系列昇順（左から右へ）
  const totals = keys.map(k => {
    const g = groups.get(k);
    return g.completed + g.deleted + g.decision;
  });
  const maxTotal = Math.max(1, ...totals);

  const BAR_W = 30, GAP = 16, CHART_H = 220, LEFT_PAD = 6;
  const width = LEFT_PAD + keys.length * (BAR_W + GAP);
  const height = CHART_H + 46;
  const TYPE_COLOR = { completed: 'var(--badge-done-fg)', deleted: '#e57373', decision: 'var(--tag-category-fg)' };
  const TYPE_LABEL = { completed: '完了', deleted: '削除・移送', decision: '決定' };

  let bars = '';
  keys.forEach((key, i) => {
    const g = groups.get(key);
    const total = g.completed + g.deleted + g.decision;
    const x = LEFT_PAD + i * (BAR_W + GAP);
    let yCursor = CHART_H;
    for (const type of ['completed', 'deleted', 'decision']) {
      const count = g[type];
      if (!count) continue;
      const h = (count / maxTotal) * (CHART_H - 4);
      const y = yCursor - h;
      bars += `<rect x="${x}" y="${y}" width="${BAR_W}" height="${h}" fill="${TYPE_COLOR[type]}"><title>${escapeHtml(activityGroupLabel(key))} ${TYPE_LABEL[type]} ${count}件</title></rect>`;
      yCursor = y;
    }
    const labelY = Math.max(10, yCursor - 6);
    bars += `<text x="${x + BAR_W / 2}" y="${labelY}" class="activity-throughput-total" text-anchor="middle">${total || ''}</text>`;
    const shortLabel = activityGranularity === 'month'
      ? `${parseInt(key.slice(5, 7), 10)}月`
      : (() => { const d = activityParseDate(key); return `${d.getMonth() + 1}/${d.getDate()}`; })();
    bars += `<text x="${x + BAR_W / 2}" y="${CHART_H + 18}" class="activity-throughput-label" text-anchor="middle">${escapeHtml(shortLabel)}</text>`;
  });

  container.innerHTML = `
    <div class="activity-chart-scroll">
      <svg class="activity-throughput-svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
        <line x1="0" y1="${CHART_H}" x2="${width}" y2="${CHART_H}" stroke="var(--border)" stroke-width="1" />
        ${bars}
      </svg>
    </div>
    <div class="activity-chart-legend">
      <span class="activity-chart-legend-item"><span class="activity-chart-legend-dot" style="background:var(--badge-done-fg)"></span>完了</span>
      <span class="activity-chart-legend-item"><span class="activity-chart-legend-dot" style="background:#e57373"></span>削除・移送</span>
      <span class="activity-chart-legend-item"><span class="activity-chart-legend-dot" style="background:var(--tag-category-fg)"></span>決定</span>
    </div>
  `;
}

/**
 * (3) 構成比: ワークスペース別のイベント件数をドーナツチャートで見せる。
 */
function renderActivityComposition(container, events) {
  const counts = new Map();
  for (const ev of events) {
    const p = ev.project || '(不明)';
    counts.set(p, (counts.get(p) || 0) + 1);
  }
  const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, c]) => s + c, 0);
  if (total === 0) {
    container.innerHTML = `<div class="activity-empty">${iconHtml('eco')}<span>この条件に当てはまる記録はまだないよ</span></div>`;
    return;
  }

  const PALETTE = ['#7c8fff', '#f2994a', '#6fcf97', '#e57373', '#bb86fc', '#4fc3f7', '#ffd54f', '#a1887f', '#81c784', '#f06292'];
  const R = 80, CX = 100, CY = 100, STROKE = 32;
  const circumference = 2 * Math.PI * R;
  let offset = 0;
  let segments = '';
  entries.forEach(([project, count], i) => {
    const frac = count / total;
    const len = frac * circumference;
    const color = PALETTE[i % PALETTE.length];
    segments += `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="${color}" stroke-width="${STROKE}" stroke-dasharray="${len} ${circumference - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${CX} ${CY})"><title>${escapeHtml(project)} ${count}件（${Math.round(frac * 100)}%）</title></circle>`;
    offset += len;
  });

  const legend = entries.map(([project, count], i) => {
    const color = PALETTE[i % PALETTE.length];
    const pct = Math.round((count / total) * 100);
    return `<div class="activity-chart-legend-item"><span class="activity-chart-legend-dot" style="background:${color}"></span>${escapeHtml(project)}<span class="activity-composition-count">${count}件 / ${pct}%</span></div>`;
  }).join('');

  container.innerHTML = `
    <div class="activity-composition-wrap">
      <svg class="activity-composition-svg" viewBox="0 0 200 200" width="220" height="220">
        ${segments}
        <text x="100" y="96" text-anchor="middle" class="activity-composition-total-num">${total}</text>
        <text x="100" y="116" text-anchor="middle" class="activity-composition-total-label">件</text>
      </svg>
      <div class="activity-composition-legend">${legend}</div>
    </div>
  `;
}

// --- 起動導線 ---
const activityOpenBtn = document.getElementById('activity-open-btn');
if (activityOpenBtn) {
  activityOpenBtn.addEventListener('click', () => openActivityView());
}
