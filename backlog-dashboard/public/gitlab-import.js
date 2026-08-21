'use strict';

/**
 * gitlab-import.js
 *
 * KT-140: GitLab issue取り込み画面。メインボードから開くモーダルで、
 * 対象ワークスペースのGitLab issue一覧を表示し、複数選択して取り込む機能を担当する。
 * KT-142: 同じ一覧UIを「既存タスクへの紐付け」ピッカーとしても再利用する（mode='link'）。
 *   window.gitlabIssuePicker.open(project, onSelect) で呼び出せるように公開する。
 *
 * 責務:
 *   - ワークスペース選択（GitLab連携設定済みのプロジェクトのみ）
 *   - GET /api/gitlab-issues でissue一覧取得（close済み含む全件・sub-issue情報付き）
 *   - フィルタ（close済み表示/非表示・取り込み済み表示/非表示）
 *   - import mode: 複数選択して POST /api/gitlab-import で取り込み実行
 *   - link mode: 親issue・sub-issueどちらも単一選択可能にし、選択確定でonSelectコールバックにiidを渡す
 *     （タスクへの保存自体はKT-142側=呼び出し元の詳細モーダルが行う。ここでは選択UIの提供のみ）
 *
 * 依存: index.html側の #gitlab-import-* 要素。app.js側のグローバル状態には依存しない
 *   （gitlab-panel.jsと同じ独立モジュールパターン）。ただしWebSocketでのボード再取得は
 *   app.js側のconnect()が既存の仕組みで処理するため、取り込み成功後は明示的な再取得はしない。
 */

(function () {
  const openBtnEl = document.getElementById('gitlab-import-open-btn');

  let overlayEl = null;
  let projectSelectEl = null;
  let statusEl = null;
  let listEl = null;
  let hideClosedCheckEl = null;
  let hideImportedCheckEl = null;
  let selectedCountEl = null;
  let runBtnEl = null;

  let currentProject = '';
  let currentIssues = []; // { iid, title, state, webUrl, author, createdAt, closedAt, imported, children }
  let selectedIids = new Set(); // 選択中の親issue iid（sub-issueは親と一緒に取り込まれるため個別選択はしない）
  let projectsCache = null; // GitLab連携設定済みプロジェクト一覧（gitlab-config APIから取得）

  // KT-142: リンクモード用の状態。importモード（デフォルト）ではnull。
  let linkMode = null; // { onSelect: (iid, title) => void } | null
  let linkSelectedIid = null; // リンクモードで選択中の単一iid（親でもsub-issueでもOK）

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
          <h3 id="gitlab-import-title"><img src="gitlab-icon.svg" alt="GitLab" class="gitlab-icon-inline"> GitLab issue取り込み</h3>
          <select class="gitlab-import-project-select" id="gitlab-import-project-select"></select>
          <button type="button" class="gitlab-import-close" title="閉じる">&times;</button>
        </div>
        <div class="gitlab-import-filters">
          <label><input type="checkbox" id="gitlab-import-hide-closed"> close済みを隠す</label>
          <label id="gitlab-import-hide-imported-label"><input type="checkbox" id="gitlab-import-hide-imported" checked> 取り込み済みを隠す</label>
        </div>
        <div class="gitlab-import-status" id="gitlab-import-status"></div>
        <div class="gitlab-import-list" id="gitlab-import-list"></div>
        <div class="gitlab-import-footer">
          <span class="gitlab-import-selected-count" id="gitlab-import-selected-count">0件選択中</span>
          <button type="button" class="gitlab-import-run-btn" id="gitlab-import-run-btn" disabled>取り込む</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlayEl);

    overlayEl.addEventListener('click', (e) => {
      if (e.target === overlayEl) closeImportModal();
    });
    overlayEl.querySelector('.gitlab-import-close').addEventListener('click', closeImportModal);

    projectSelectEl = overlayEl.querySelector('#gitlab-import-project-select');
    statusEl = overlayEl.querySelector('#gitlab-import-status');
    listEl = overlayEl.querySelector('#gitlab-import-list');
    hideClosedCheckEl = overlayEl.querySelector('#gitlab-import-hide-closed');
    hideImportedCheckEl = overlayEl.querySelector('#gitlab-import-hide-imported');
    selectedCountEl = overlayEl.querySelector('#gitlab-import-selected-count');
    runBtnEl = overlayEl.querySelector('#gitlab-import-run-btn');

    projectSelectEl.addEventListener('change', () => {
      currentProject = projectSelectEl.value;
      selectedIids = new Set();
      linkSelectedIid = null;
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
    linkSelectedIid = null;
  }

  /**
   * KT-142: 既存タスクの詳細モーダルから呼び出す。issue一覧を「単一選択」ピッカーとして開く。
   * 選択確定（決定ボタン押下）で onSelect(iid, title) を呼ぶ。取り込み実行はしない。
   * @param {string} project - config.projects[].file
   * @param {(iid: string, title: string) => void} onSelect
   */
  async function openLinkPicker(project, onSelect) {
    const modal = buildOverlay();
    linkMode = { onSelect };
    linkSelectedIid = null;
    modal.classList.add('modal-visible');

    const titleEl = modal.querySelector('#gitlab-import-title');
    titleEl.innerHTML = '<img src="gitlab-icon.svg" alt="GitLab" class="gitlab-icon-inline"> GitLab issueを選ぶ';
    // リンクモードでは「取り込み済み」表示が「このプロジェクトの他のタスクに既に紐付いている」を意味するため、
    // 混乱を避けるためデフォルトで隠さない（見えている状態で「別のタスクに紐付いてるやつだ」と判断できる）
    hideImportedCheckEl.checked = false;
    runBtnEl.textContent = 'このissueに決める';

    // プロジェクト選択を固定（呼び出し元のタスクのプロジェクトに合わせる。切り替え不可にする）
    await loadProjectList();
    if (project && projectsCache && projectsCache.some(p => p.file === project)) {
      projectSelectEl.value = project;
      projectSelectEl.disabled = true;
      currentProject = project;
      await loadIssues();
    } else {
      projectSelectEl.disabled = false;
    }
  }

  function runLinkSelect() {
    if (!linkSelectedIid || !linkMode) return;
    const selectedIid = linkSelectedIid; // closeImportModal()がlinkSelectedIidをnullにするため先に退避する
    const issue = findIssueOrChildByIid(selectedIid);
    const title = issue ? issue.title : '';
    const cb = linkMode.onSelect;
    closeImportModal();
    if (cb) cb(selectedIid, title);
  }

  function findIssueOrChildByIid(iid) {
    for (const issue of currentIssues) {
      if (String(issue.iid) === String(iid)) return issue;
      for (const c of issue.children || []) {
        if (String(c.iid) === String(iid)) return c;
      }
    }
    return null;
  }

  /**
   * GitLab連携設定済みのプロジェクト一覧を取得し、セレクトを構築する
   */
  async function loadProjectList() {
    try {
      const res = await fetch('/api/gitlab-config');
      const data = await res.json();
      if (!data.ok || !Array.isArray(data.projects)) {
        setStatus('プロジェクト一覧の取得に失敗したよ', true);
        return;
      }
      projectsCache = data.projects.filter(p => p.configured);
      projectSelectEl.innerHTML = '';
      if (projectsCache.length === 0) {
        projectSelectEl.innerHTML = '<option value="">GitLab連携未設定のワークスペースがないよ</option>';
        setStatus('Settings画面でGitLab連携を設定してね', true);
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
      await loadIssues();
    } catch (e) {
      setStatus('プロジェクト一覧の取得に失敗したよ（サーバー接続エラー）', true);
    }
  }

  async function loadIssues() {
    if (!currentProject) return;
    setStatus('issue一覧を読み込み中...', false);
    listEl.innerHTML = '';
    runBtnEl.disabled = true;
    try {
      const res = await fetch(`/api/gitlab-issues?project=${encodeURIComponent(currentProject)}`);
      const data = await res.json();
      if (!data.ok) {
        setStatus(data.error || 'issue一覧の取得に失敗したよ', true);
        return;
      }
      currentIssues = data.issues || [];
      setStatus(`issue ${currentIssues.length}件`, false);
      renderList();
    } catch (e) {
      setStatus('issue一覧の取得に失敗したよ（サーバー接続エラー）', true);
    }
  }

  function updateSelectedCount() {
    if (linkMode) {
      selectedCountEl.textContent = linkSelectedIid ? `#${linkSelectedIid} を選択中` : '未選択';
      runBtnEl.disabled = !linkSelectedIid;
    } else {
      selectedCountEl.textContent = `${selectedIids.size}件選択中`;
      runBtnEl.disabled = selectedIids.size === 0;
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
      listEl.innerHTML = '<div class="gitlab-import-empty">表示できるissueがないよ（フィルタを見直してみてね）</div>';
      updateSelectedCount();
      return;
    }

    const inputType = linkMode ? 'radio' : 'checkbox';
    const inputName = linkMode ? 'gitlab-import-link-radio' : '';

    listEl.innerHTML = visible.map(issue => {
      const isEpic = issue.children && issue.children.length > 0;
      const checked = linkMode
        ? (linkSelectedIid === String(issue.iid) ? 'checked' : '')
        : (selectedIids.has(issue.iid) ? 'checked' : '');
      // importモード: 取り込み済みは選べない。linkModeは「取り込み済み＝どこかのタスクに紐付いている」でも
      // 選び直せる（同じissueに複数タスクを紐づけたい場面を妨げないため、disabledにしない）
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
            const childChecked = linkMode && linkSelectedIid === String(c.iid) ? 'checked' : '';
            const childRadio = linkMode
              ? `<input type="radio" name="${inputName}" class="gitlab-import-row-checkbox" data-iid="${escapeHtml(c.iid)}" ${childChecked}>`
              : '';
            return `
            <div class="gitlab-import-child-row">
              ${childRadio}
              <span class="gitlab-import-row-iid">#${escapeHtml(c.iid)}</span>
              <span>${escapeHtml(c.title)}</span>
              ${c.state === 'closed' ? '<span class="gitlab-import-row-badge gitlab-import-row-badge-closed">closed</span>' : ''}
              ${c.imported ? '<span class="gitlab-import-row-badge gitlab-import-row-badge-imported">取り込み済み</span>' : ''}
            </div>
          `;
          }).join('')}</div>`
        : '';

      return `
        <div class="gitlab-import-row${(!linkMode && issue.imported) ? ' gitlab-import-row-imported' : ''}" data-iid="${escapeHtml(issue.iid)}">
          <input type="${inputType}" ${inputName ? `name="${inputName}"` : ''} class="gitlab-import-row-checkbox" data-iid="${escapeHtml(issue.iid)}" ${checked} ${disabled}>
          <div class="gitlab-import-row-body">
            <div class="gitlab-import-row-title-line">
              <span class="gitlab-import-row-iid">#${escapeHtml(issue.iid)}</span>
              <span class="gitlab-import-row-title">${escapeHtml(issue.title)}</span>
              ${stateBadge}
              ${epicBadge}
              ${importedBadge}
            </div>
            <div class="gitlab-import-row-meta">${escapeHtml(issue.author)} ・ <a href="${escapeHtml(issue.webUrl)}" target="_blank" rel="noopener"><img src="gitlab-icon.svg" alt="" class="gitlab-icon-inline gitlab-icon-inline-small"> GitLabで開く</a></div>
            ${childrenHtml}
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.gitlab-import-row-checkbox').forEach(cb => {
      cb.addEventListener('change', () => {
        const iid = cb.getAttribute('data-iid');
        if (linkMode) {
          linkSelectedIid = cb.checked ? iid : null;
        } else {
          if (cb.checked) selectedIids.add(iid);
          else selectedIids.delete(iid);
        }
        updateSelectedCount();
      });
    });

    updateSelectedCount();
  }

  async function runImport() {
    if (selectedIids.size === 0) return;
    runBtnEl.disabled = true;
    setStatus('取り込み中...', false);
    try {
      const res = await fetch('/api/gitlab-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ project: currentProject, iids: Array.from(selectedIids) }),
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
      selectedIids = new Set();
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
      linkSelectedIid = null;
      const titleEl = modal.querySelector('#gitlab-import-title');
      titleEl.innerHTML = '<img src="gitlab-icon.svg" alt="GitLab" class="gitlab-icon-inline"> GitLab issue取り込み';
      hideImportedCheckEl.checked = true;
      runBtnEl.textContent = '取り込む';
      projectSelectEl.disabled = false;
      modal.classList.add('modal-visible');
      await loadProjectList();
    });
  }

  // KT-142: 詳細モーダル側から呼び出すための公開インターフェース
  window.gitlabIssuePicker = { open: openLinkPicker };
})();
