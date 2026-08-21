'use strict';

/**
 * redmine-import.js
 *
 * KT-161: Redmineチケット取り込み画面。メインボードから開くモーダルで、
 * 対象ワークスペースのRedmineチケット一覧を表示し、複数選択して取り込む機能を担当する。
 * KT-163: 同じ一覧UIを「既存タスクへの紐付け」ピッカーとしても再利用する（mode='link'）。
 *   window.redmineIssuePicker.open(project, onSelect) で呼び出せるように公開する。
 *
 * gitlab-import.js（KT-140/KT-142）と同じ構造・分担方針。異なる点:
 *   - チケット番号のキー名は id（GitLabのiidに相当）
 *   - 子チケット取得はREST APIのparent_idフィルタで完結（GraphQL相当は不要。作業ログの技術メモ通り）
 *
 * 依存: index.html側の #redmine-import-* 要素。app.js側のグローバル状態には依存しない
 *   （gitlab-import.jsと同じ独立モジュールパターン）。
 */

(function () {
  const openBtnEl = document.getElementById('redmine-import-open-btn');

  let overlayEl = null;
  let projectSelectEl = null;
  let projectNameEl = null;
  let trackerSelectEl = null;
  let statusEl = null;
  let listEl = null;
  let hideClosedCheckEl = null;
  let hideImportedCheckEl = null;
  let selectedCountEl = null;
  let runBtnEl = null;

  let currentProject = '';
  let currentProjectName = ''; // KT-161: Redmine側のプロジェクト日本語名称（ヘッダー表示用）
  let currentTrackerId = ''; // KT-161: プロジェクト内のトラッカー絞り込み（空文字=全トラッカー）
  let currentIssues = []; // { id, title, state, webUrl, author, createdAt, closedAt, imported, children }
  let selectedIds = new Set(); // 選択中の親チケットid（子チケットは親と一緒に取り込まれるため個別選択はしない）
  let projectsCache = null; // Redmine連携設定済みプロジェクト一覧（redmine-config APIから取得）

  // KT-163: リンクモード用の状態。importモード（デフォルト）ではnull。
  let linkMode = null; // { onSelect: (id, title) => void } | null
  let linkSelectedId = null; // リンクモードで選択中の単一id（親でも子チケットでもOK）

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function setStatus(message, isError) {
    if (!statusEl) return;
    statusEl.textContent = message || '';
    statusEl.classList.toggle('gitlab-import-status-error', !!isError);
  }

  function buildOverlay() {
    if (overlayEl) return overlayEl;
    overlayEl = document.createElement('div');
    overlayEl.className = 'gitlab-import-overlay';
    overlayEl.innerHTML = `
      <div class="gitlab-import-content">
        <div class="gitlab-import-header">
          <h3 id="redmine-import-title"><img src="redmine-icon.svg" alt="Redmine" class="gitlab-icon-inline"> Redmineチケット取り込み</h3>
          <select class="gitlab-import-project-select" id="redmine-import-project-select"></select>
          <a class="redmine-import-project-name" id="redmine-import-project-name" href="#" target="_blank" rel="noopener" hidden></a>
          <button type="button" class="gitlab-import-close" title="閉じる">&times;</button>
        </div>
        <div class="gitlab-import-filters">
          <label class="redmine-import-tracker-label">トラッカー
            <select class="redmine-import-tracker-select" id="redmine-import-tracker-select">
              <option value="">全トラッカー</option>
            </select>
          </label>
          <label><input type="checkbox" id="redmine-import-hide-closed"> close済みを隠す</label>
          <label id="redmine-import-hide-imported-label"><input type="checkbox" id="redmine-import-hide-imported" checked> 取り込み済みを隠す</label>
        </div>
        <div class="gitlab-import-status" id="redmine-import-status"></div>
        <div class="gitlab-import-list" id="redmine-import-list"></div>
        <div class="gitlab-import-footer">
          <span class="gitlab-import-selected-count" id="redmine-import-selected-count">0件選択中</span>
          <button type="button" class="gitlab-import-run-btn" id="redmine-import-run-btn" disabled>取り込む</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlayEl);

    overlayEl.addEventListener('click', (e) => {
      if (e.target === overlayEl) closeImportModal();
    });
    overlayEl.querySelector('.gitlab-import-close').addEventListener('click', closeImportModal);

    projectSelectEl = overlayEl.querySelector('#redmine-import-project-select');
    projectNameEl = overlayEl.querySelector('#redmine-import-project-name');
    trackerSelectEl = overlayEl.querySelector('#redmine-import-tracker-select');
    statusEl = overlayEl.querySelector('#redmine-import-status');
    listEl = overlayEl.querySelector('#redmine-import-list');
    hideClosedCheckEl = overlayEl.querySelector('#redmine-import-hide-closed');
    hideImportedCheckEl = overlayEl.querySelector('#redmine-import-hide-imported');
    selectedCountEl = overlayEl.querySelector('#redmine-import-selected-count');
    runBtnEl = overlayEl.querySelector('#redmine-import-run-btn');

    projectSelectEl.addEventListener('change', () => {
      currentProject = projectSelectEl.value;
      currentTrackerId = '';
      selectedIds = new Set();
      linkSelectedId = null;
      loadProjectInfo();
      loadIssues();
    });
    trackerSelectEl.addEventListener('change', () => {
      currentTrackerId = trackerSelectEl.value;
      selectedIds = new Set();
      linkSelectedId = null;
      loadIssues();
    });
    hideClosedCheckEl.addEventListener('change', renderList);
    hideImportedCheckEl.addEventListener('change', renderList);
    runBtnEl.addEventListener('click', () => {
      if (linkMode) runLinkSelect();
      else runImport();
    });

    return overlayEl;
  }

  function closeImportModal() {
    if (overlayEl) overlayEl.classList.remove('modal-visible');
    linkMode = null;
    linkSelectedId = null;
  }

  /**
   * KT-163: 既存タスクの詳細モーダルから呼び出す。チケット一覧を「単一選択」ピッカーとして開く。
   * 選択確定（決定ボタン押下）で onSelect(id, title) を呼ぶ。取り込み実行はしない。
   * @param {string} project - config.projects[].file
   * @param {(id: string, title: string) => void} onSelect
   */
  async function openLinkPicker(project, onSelect) {
    const modal = buildOverlay();
    linkMode = { onSelect };
    linkSelectedId = null;
    modal.classList.add('modal-visible');

    const titleEl = modal.querySelector('#redmine-import-title');
    titleEl.innerHTML = '<img src="redmine-icon.svg" alt="Redmine" class="gitlab-icon-inline"> Redmineチケットを選ぶ';
    // リンクモードでは「取り込み済み」表示が「このプロジェクトの他のタスクに既に紐付いている」を意味するため、
    // 混乱を避けるためデフォルトで隠さない
    hideImportedCheckEl.checked = false;
    runBtnEl.textContent = 'このチケットに決める';

    // プロジェクト選択を固定（呼び出し元のタスクのプロジェクトに合わせる。切り替え不可にする）
    await loadProjectList();
    if (project && projectsCache && projectsCache.some(p => p.file === project)) {
      projectSelectEl.value = project;
      projectSelectEl.disabled = true;
      currentProject = project;
      currentTrackerId = '';
      await loadProjectInfo();
      await loadIssues();
    } else {
      projectSelectEl.disabled = false;
    }
  }

  function runLinkSelect() {
    if (!linkSelectedId || !linkMode) return;
    const selectedId = linkSelectedId; // closeImportModal()がlinkSelectedIdをnullにするため先に退避する
    const issue = findIssueOrChildById(selectedId);
    const title = issue ? issue.title : '';
    const cb = linkMode.onSelect;
    closeImportModal();
    if (cb) cb(selectedId, title);
  }

  function findIssueOrChildById(id) {
    for (const issue of currentIssues) {
      if (String(issue.id) === String(id)) return issue;
      for (const c of issue.children || []) {
        if (String(c.id) === String(id)) return c;
      }
    }
    return null;
  }

  /**
   * ヘッダーのプロジェクト名表示を更新する。Redmine側の日本語名称（currentProjectName）を
   * リンクとして表示し、クリックで接続先のRedmineプロジェクトページへ飛べるようにする
   * （「今どのRedmineプロジェクトに繋がっているか」がURL表記だけでは分かりにくいという
   *  フィードバックを受けて、プロジェクト名称表示に変更した）。
   */
  function refreshProjectNameDisplay() {
    if (!projectNameEl) return;
    const p = projectsCache && projectsCache.find(x => x.file === currentProject);
    const url = p ? p.redmineProjectUrl : '';
    if (currentProjectName) {
      projectNameEl.textContent = currentProjectName;
      projectNameEl.title = url || currentProjectName;
      projectNameEl.href = url || '#';
      projectNameEl.hidden = false;
    } else {
      projectNameEl.hidden = true;
    }
  }

  /**
   * Redmine連携設定済みのプロジェクト一覧を取得し、セレクトを構築する
   */
  async function loadProjectList() {
    try {
      const res = await fetch('/api/redmine-config');
      const data = await res.json();
      if (!data.ok || !Array.isArray(data.projects)) {
        setStatus('プロジェクト一覧の取得に失敗したよ', true);
        return;
      }
      projectsCache = data.projects.filter(p => p.configured);
      projectSelectEl.innerHTML = '';
      if (projectsCache.length === 0) {
        projectSelectEl.innerHTML = '<option value="">Redmine連携未設定のワークスペースがないよ</option>';
        setStatus('Settings画面でRedmine連携を設定してね', true);
        listEl.innerHTML = '';
        runBtnEl.disabled = true;
        return;
      }
      for (const p of projectsCache) {
        const opt = document.createElement('option');
        opt.value = p.file;
        opt.textContent = p.name;
        projectSelectEl.appendChild(opt);
      }
      currentProject = projectSelectEl.value;
      await loadProjectInfo();
      await loadIssues();
    } catch (e) {
      setStatus('プロジェクト一覧の取得に失敗したよ（サーバー接続エラー）', true);
    }
  }

  /**
   * 現在選択中プロジェクトのRedmine側情報（日本語名称・トラッカー一覧）を取得し、
   * ヘッダーのプロジェクト名表示とトラッカー絞り込みセレクトを構築する。
   * KT-161: ワークスペース=プロジェクトが1:1固定のため、プロジェクト内のトラッカーで
   * 絞り込んでから一覧化する運用に対応する。
   */
  async function loadProjectInfo() {
    if (!currentProject) return;
    trackerSelectEl.innerHTML = '<option value="">全トラッカー</option>';
    currentProjectName = '';
    refreshProjectNameDisplay();
    try {
      const res = await fetch(`/api/redmine-project-info?project=${encodeURIComponent(currentProject)}`);
      const data = await res.json();
      if (!data.ok) return;
      currentProjectName = data.name || '';
      refreshProjectNameDisplay();
      if (!Array.isArray(data.trackers)) return;
      for (const t of data.trackers) {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = t.name;
        trackerSelectEl.appendChild(opt);
      }
      trackerSelectEl.value = currentTrackerId;
    } catch (e) {
      // プロジェクト情報が取れなくても「全トラッカー」で継続できるため握り潰す
    }
  }

  async function loadIssues() {
    if (!currentProject) return;
    setStatus('チケット一覧を読み込み中...', false);
    listEl.innerHTML = '';
    runBtnEl.disabled = true;
    try {
      const qs = new URLSearchParams({ project: currentProject });
      if (currentTrackerId) qs.set('trackerId', currentTrackerId);
      const res = await fetch(`/api/redmine-issues?${qs.toString()}`);
      const data = await res.json();
      if (!data.ok) {
        setStatus(data.error || 'チケット一覧の取得に失敗したよ', true);
        return;
      }
      currentIssues = data.issues || [];
      setStatus(`チケット ${currentIssues.length}件`, false);
      renderList();
    } catch (e) {
      setStatus('チケット一覧の取得に失敗したよ（サーバー接続エラー）', true);
    }
  }

  function updateSelectedCount() {
    if (linkMode) {
      selectedCountEl.textContent = linkSelectedId ? `#${linkSelectedId} を選択中` : '未選択';
      runBtnEl.disabled = !linkSelectedId;
    } else {
      selectedCountEl.textContent = `${selectedIds.size}件選択中`;
      runBtnEl.disabled = selectedIds.size === 0;
    }
  }

  function renderList() {
    const hideClosed = hideClosedCheckEl.checked;
    const hideImported = hideImportedCheckEl.checked;

    const visible = currentIssues.filter(issue => {
      if (hideClosed && issue.state === 'closed') return false;
      if (hideImported && issue.imported) return false;
      return true;
    });

    if (visible.length === 0) {
      listEl.innerHTML = '<div class="gitlab-import-empty">表示できるチケットがないよ（フィルタを見直してみてね）</div>';
      updateSelectedCount();
      return;
    }

    const inputType = linkMode ? 'radio' : 'checkbox';
    const inputName = linkMode ? 'redmine-import-link-radio' : '';

    listEl.innerHTML = visible.map(issue => {
      const isEpic = issue.children && issue.children.length > 0;
      const checked = linkMode
        ? (linkSelectedId === String(issue.id) ? 'checked' : '')
        : (selectedIds.has(issue.id) ? 'checked' : '');
      // importモード: 取り込み済みは選べない。linkModeは「取り込み済み＝どこかのタスクに紐付いている」でも
      // 選び直せる（同じチケットに複数タスクを紐づけたい場面を妨げないため、disabledにしない）
      const disabled = (!linkMode && issue.imported) ? 'disabled' : '';
      const stateBadge = issue.state === 'closed'
        ? '<span class="gitlab-import-row-badge gitlab-import-row-badge-closed">closed</span>'
        : '<span class="gitlab-import-row-badge">opened</span>';
      const epicBadge = isEpic
        ? `<span class="gitlab-import-row-badge gitlab-import-row-badge-epic">EPIC化（子${issue.children.length}件）</span>`
        : '';
      const importedBadge = issue.imported
        ? '<span class="gitlab-import-row-badge gitlab-import-row-badge-imported">取り込み済み</span>'
        : '';
      const childrenHtml = isEpic
        ? `<div class="gitlab-import-children">${issue.children.map(c => {
            const childChecked = linkMode && linkSelectedId === String(c.id) ? 'checked' : '';
            const childRadio = linkMode
              ? `<input type="radio" name="${inputName}" class="gitlab-import-row-checkbox" data-id="${escapeHtml(c.id)}" ${childChecked}>`
              : '';
            return `
            <div class="gitlab-import-child-row">
              ${childRadio}
              <span class="gitlab-import-row-iid">#${escapeHtml(c.id)}</span>
              <span>${escapeHtml(c.title)}</span>
              ${c.state === 'closed' ? '<span class="gitlab-import-row-badge gitlab-import-row-badge-closed">closed</span>' : ''}
              ${c.imported ? '<span class="gitlab-import-row-badge gitlab-import-row-badge-imported">取り込み済み</span>' : ''}
            </div>
          `;
          }).join('')}</div>`
        : '';

      return `
        <div class="gitlab-import-row${(!linkMode && issue.imported) ? ' gitlab-import-row-imported' : ''}" data-id="${escapeHtml(issue.id)}">
          <input type="${inputType}" ${inputName ? `name="${inputName}"` : ''} class="gitlab-import-row-checkbox" data-id="${escapeHtml(issue.id)}" ${checked} ${disabled}>
          <div class="gitlab-import-row-body">
            <div class="gitlab-import-row-title-line">
              <span class="gitlab-import-row-iid">#${escapeHtml(issue.id)}</span>
              <span class="gitlab-import-row-title">${escapeHtml(issue.title)}</span>
              ${stateBadge}
              ${epicBadge}
              ${importedBadge}
            </div>
            <div class="gitlab-import-row-meta">${escapeHtml(issue.author)} ・ <a href="${escapeHtml(issue.webUrl)}" target="_blank" rel="noopener"><img src="redmine-icon.svg" alt="" class="gitlab-icon-inline gitlab-icon-inline-small"> Redmineで開く</a></div>
            ${childrenHtml}
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.gitlab-import-row-checkbox').forEach(cb => {
      cb.addEventListener('change', () => {
        const id = cb.getAttribute('data-id');
        if (linkMode) {
          linkSelectedId = cb.checked ? id : null;
        } else {
          if (cb.checked) selectedIds.add(id);
          else selectedIds.delete(id);
        }
        updateSelectedCount();
      });
    });

    updateSelectedCount();
  }

  async function runImport() {
    if (selectedIds.size === 0) return;
    runBtnEl.disabled = true;
    setStatus('取り込み中...', false);
    try {
      const res = await fetch('/api/redmine-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ project: currentProject, ids: Array.from(selectedIds) }),
      });
      const data = await res.json();
      if (!data.ok) {
        setStatus(data.error || '取り込みに失敗したよ', true);
        runBtnEl.disabled = false;
        return;
      }
      const importedCount = (data.imported || []).length;
      const skippedCount = (data.skipped || []).length;
      const errorCount = (data.errors || []).length;
      let msg = `${importedCount}件取り込んだよ！`;
      if (skippedCount > 0) msg += ` (${skippedCount}件はスキップ)`;
      if (errorCount > 0) msg += ` (${errorCount}件エラー)`;
      setStatus(msg, errorCount > 0);
      selectedIds = new Set();
      await loadIssues(); // imported状態を反映して再表示
    } catch (e) {
      setStatus('取り込みに失敗したよ（サーバー接続エラー）', true);
      runBtnEl.disabled = false;
    }
  }

  if (openBtnEl) {
    openBtnEl.addEventListener('click', async () => {
      const modal = buildOverlay();
      linkMode = null;
      linkSelectedId = null;
      const titleEl = modal.querySelector('#redmine-import-title');
      titleEl.innerHTML = '<img src="redmine-icon.svg" alt="Redmine" class="gitlab-icon-inline"> Redmineチケット取り込み';
      hideImportedCheckEl.checked = true;
      runBtnEl.textContent = '取り込む';
      projectSelectEl.disabled = false;
      modal.classList.add('modal-visible');
      await loadProjectList();
    });
  }

  // KT-163: 詳細モーダル側から呼び出すための公開インターフェース
  window.redmineIssuePicker = { open: openLinkPicker };
})();
