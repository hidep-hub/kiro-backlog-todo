'use strict';

/**
 * redmine-panel.js
 *
 * KT-160: Redmine連携の設定UI（Settingsパネル内の「Redmine連携」セクション）を担当する専用モジュール。
 * gitlab-panel.js（KT-139）と同じ設計方針で、app.jsの肥大化を避けるため独立モジュールとして実装する。
 *
 * 責務:
 *   - Settingsパネルを開いた時、Redmine連携対象プロジェクト一覧を取得してセレクトに反映
 *   - プロジェクト選択時、そのプロジェクトの現在の接続設定（プロジェクトURL・APIキー設定済みか）を表示
 *   - URL入力欄の変更に応じて、そのURLから解析されるホストと、そのホストのAPIキー設定状況を表示
 *     （GitLab連携と同じ理由: RedmineのAPIキーはサイト単位のため、同じRedmineサイトの
 *      別ワークスペースではAPIキーが既に設定済みならその旨を示す）
 *   - 保存ボタン押下時、入力内容を POST /api/redmine-config で保存
 *   - 接続テストボタン押下時、POST /api/redmine-test-connection で疎通確認
 *
 * 依存: index.html側の #settings-btn / #redmine-cfg-* 要素。
 * app.js側のグローバル関数・状態には依存しない（独立モジュール）。
 */

(function () {
  const settingsBtnEl = document.getElementById('settings-btn');
  const projectSelectEl = document.getElementById('redmine-cfg-project');
  const urlInputEl = document.getElementById('redmine-cfg-url');
  const hostRowEl = document.getElementById('redmine-cfg-host-row');
  const hostValueEl = document.getElementById('redmine-cfg-host-value');
  const tokenInputEl = document.getElementById('redmine-cfg-token');
  const statusEl = document.getElementById('redmine-cfg-status');
  const saveBtnEl = document.getElementById('redmine-cfg-save-btn');
  const testBtnEl = document.getElementById('redmine-cfg-test-btn');
  const settingsOverlayEl = document.getElementById('settings-overlay');

  if (!settingsBtnEl || !projectSelectEl || !saveBtnEl) return; // index.html未更新時の防御

  let projectsLoaded = false;
  let urlDebounceTimer = null;

  function setStatus(message, isError) {
    if (!statusEl) return;
    statusEl.textContent = message || '';
    statusEl.classList.toggle('gitlab-cfg-status-error', !!isError);
  }

  /**
   * URL入力欄の現在値からホストを解析し、そのホストのAPIキー設定状況を反映する。
   * ホストが解析できない（URLが不完全等）場合はホスト行を隠す。
   */
  async function refreshHostStatus() {
    const url = urlInputEl.value.trim();
    if (!url) {
      hostRowEl.hidden = true;
      tokenInputEl.placeholder = 'URLを入力すると状態が分かるよ';
      return;
    }
    try {
      const res = await fetch(`/api/redmine-host-token-status?url=${encodeURIComponent(url)}`);
      const data = await res.json();
      if (!data.ok || !data.valid) {
        hostRowEl.hidden = true;
        tokenInputEl.placeholder = 'URLの形式を確認してね（例: http://host/redmine/projects/xxx）';
        return;
      }
      hostRowEl.hidden = false;
      hostValueEl.textContent = data.host;
      tokenInputEl.placeholder = data.hasToken
        ? 'このホストは設定済み（変更する場合のみ入力）'
        : 'このホストのAPIキーをまだ入力してね';
    } catch (e) {
      hostRowEl.hidden = true;
    }
  }

  /**
   * Redmine連携対象プロジェクト一覧を取得し、セレクトを構築する（初回のみ）
   */
  async function loadProjectList() {
    if (projectsLoaded) return;
    try {
      const res = await fetch('/api/redmine-config');
      const data = await res.json();
      if (!data.ok || !Array.isArray(data.projects)) {
        setStatus('プロジェクト一覧の取得に失敗したよ', true);
        return;
      }
      projectSelectEl.innerHTML = '';
      for (const p of data.projects) {
        const opt = document.createElement('option');
        opt.value = p.file;
        opt.textContent = p.configured ? `${p.name} [OK]` : p.name;
        projectSelectEl.appendChild(opt);
      }
      projectsLoaded = true;
      if (data.projects.length > 0) {
        await loadProjectConfig(projectSelectEl.value);
      }
    } catch (e) {
      setStatus('プロジェクト一覧の取得に失敗したよ（サーバー接続エラー）', true);
    }
  }

  /**
   * 選択中プロジェクトの現在の接続設定を取得し、フォームに反映する
   */
  async function loadProjectConfig(projectFile) {
    if (!projectFile) return;
    setStatus('読み込み中...', false);
    try {
      const res = await fetch(`/api/redmine-config?project=${encodeURIComponent(projectFile)}`);
      const data = await res.json();
      if (!data.ok) {
        setStatus(data.error || '取得に失敗したよ', true);
        return;
      }
      urlInputEl.value = data.redmineProjectUrl || '';
      tokenInputEl.value = '';
      await refreshHostStatus();
      setStatus(data.configured ? '接続設定済みだよ' : '未設定だよ', false);
    } catch (e) {
      setStatus('取得に失敗したよ（サーバー接続エラー）', true);
    }
  }

  async function saveProjectConfig() {
    const projectFile = projectSelectEl.value;
    if (!projectFile) return;

    const body = {
      project: projectFile,
      redmineProjectUrl: urlInputEl.value,
    };
    // APIキーは空欄なら「変更しない」扱い（既存値を上書きしないため送らない）
    if (tokenInputEl.value.trim()) {
      body.redmineApiKey = tokenInputEl.value.trim();
    }

    setStatus('保存中...', false);
    saveBtnEl.disabled = true;
    try {
      const res = await fetch('/api/redmine-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!data.ok) {
        setStatus(data.error || '保存に失敗したよ', true);
        return;
      }
      // プロジェクト一覧の[OK]表示を更新するため一覧を再取得（ステータス上書きされないよう再取得完了後にメッセージを出す）
      projectsLoaded = false;
      await loadProjectList();
      projectSelectEl.value = projectFile;
      tokenInputEl.value = '';
      await refreshHostStatus();
      setStatus('保存したよ！', false);
      // 保存できたことが伝わる時間をおいてからSettingsパネルを閉じる
      if (settingsOverlayEl) {
        setTimeout(() => {
          settingsOverlayEl.classList.remove('settings-visible');
        }, 700);
      }
    } catch (e) {
      setStatus('保存に失敗したよ（サーバー接続エラー）', true);
    } finally {
      saveBtnEl.disabled = false;
    }
  }

  /**
   * 現在保存済みの接続設定でRedmine APIへの疎通確認を行う。
   * 保存前の入力値ではなく保存済みの値を使う（テストには実際にconfigに反映済みの値を使うのが確実なため）。
   */
  async function testConnection() {
    const projectFile = projectSelectEl.value;
    if (!projectFile) return;
    setStatus('接続テスト中...', false);
    testBtnEl.disabled = true;
    try {
      const res = await fetch('/api/redmine-test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ project: projectFile }),
      });
      const data = await res.json();
      if (!data.ok) {
        setStatus(data.error || '接続テストに失敗したよ', true);
        return;
      }
      if (data.connected) {
        setStatus(`接続成功！（${data.user}）`, false);
      } else {
        setStatus(`接続失敗: ${data.error}`, true);
      }
    } catch (e) {
      setStatus('接続テストに失敗したよ（サーバー接続エラー）', true);
    } finally {
      testBtnEl.disabled = false;
    }
  }

  settingsBtnEl.addEventListener('click', loadProjectList);
  projectSelectEl.addEventListener('change', () => loadProjectConfig(projectSelectEl.value));
  saveBtnEl.addEventListener('click', saveProjectConfig);
  if (testBtnEl) testBtnEl.addEventListener('click', testConnection);
  urlInputEl.addEventListener('input', () => {
    clearTimeout(urlDebounceTimer);
    urlDebounceTimer = setTimeout(refreshHostStatus, 300);
  });
})();
