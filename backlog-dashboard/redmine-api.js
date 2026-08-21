'use strict';

/**
 * redmine-api.js
 *
 * KT-160: Redmine REST APIを実際に呼び出すHTTPクライアント部分を担当する専用モジュール。
 * redmine-links.js（接続設定・台帳管理）とは責務を分ける（gitlab-api.js/gitlab-links.jsと同じ
 * 分担方針、server.js肥大化回避のため）。
 *
 * 責務:
 *   - REST API: チケット一覧の取得（プロジェクト指定・status_id=*で全件・親子情報も含む）
 *   - REST API: チケット詳細取得・作成・更新
 *   - 接続確認（現在のユーザー情報取得で疎通を見る）
 *
 * GitLab連携（gitlab-api.js, KT-140）との違い:
 *   - RedmineのREST APIはチケット自体にparent_issue_id/parentを持つため、
 *     親子関係の取得にGraphQL相当の別APIは不要（GitLabはissueの親子関係をREST APIで
 *     取得できず、GraphQLのHIERARCHY widgetが必要だった）。
 *
 * 認証: Redmineは `X-Redmine-API-Key` ヘッダーでAPIキーを渡す方式を使う
 * （クエリパラメータ ?key=... も使えるが、URLやログに残らないヘッダー方式を採用）。
 */

const https = require('https');
const http = require('http');
const { URL } = require('url');

/**
 * 指定URLにHTTPリクエストを送り、レスポンスボディをUTF-8文字列として返す。
 * @param {string} url
 * @param {{ method?: string, headers?: Object, body?: string }} opts
 * @returns {Promise<{ statusCode: number, headers: Object, body: string }>}
 */
function request(url, opts = {}) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      reject(new Error(`Invalid URL: ${url}`));
      return;
    }
    const transport = parsed.protocol === 'https:' ? https : http;
    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: parsed.pathname + (parsed.search || ''),
        method: opts.method || 'GET',
        headers: opts.headers || {},
        timeout: 15000,
      },
      res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Redmine APIへの接続がタイムアウトしたよ'));
    });
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

/**
 * Redmine REST APIを呼び出す共通ヘルパー。
 * @param {string} host - 例: "http://redmine.example.com/redmine"（末尾スラッシュなし）
 * @param {string} apiKey
 * @param {string} apiPath - 例: "/issues.json?project_id=vpp&status_id=*"
 * @param {{ method?: string, body?: Object }} [opts]
 * @returns {Promise<{ ok: boolean, status: number, data?: any, error?: string }>}
 */
async function callRest(host, apiKey, apiPath, opts = {}) {
  try {
    const headers = { 'X-Redmine-API-Key': apiKey };
    let bodyStr;
    if (opts.body !== undefined) {
      bodyStr = JSON.stringify(opts.body);
      headers['Content-Type'] = 'application/json; charset=utf-8';
    }
    const res = await request(`${host}${apiPath}`, {
      method: opts.method || 'GET',
      headers,
      body: bodyStr,
    });
    if (res.statusCode < 200 || res.statusCode >= 300) {
      return { ok: false, status: res.statusCode, error: `Redmine API エラー (${res.statusCode}): ${res.body.slice(0, 300)}` };
    }
    // 204 No Content等、ボディが空のレスポンスもある（更新系API）
    if (!res.body || !res.body.trim()) {
      return { ok: true, status: res.statusCode, data: {} };
    }
    let data;
    try {
      data = JSON.parse(res.body);
    } catch (e) {
      return { ok: false, status: res.statusCode, error: 'Redmine APIのレスポンスがJSONとして解析できなかったよ' };
    }
    return { ok: true, status: res.statusCode, data, headers: res.headers };
  } catch (e) {
    return { ok: false, status: 0, error: `Redmine APIへの接続に失敗したよ: ${e.message}` };
  }
}

/**
 * close済みとして扱われるステータスID一覧を取得する。
 * 重要: Redmineの /issues.json および /issues/[id].json のレスポンスに含まれる
 * status オブジェクトは { id, name } のみで is_closed フィールドを持たない
 * （GitLabのissueがstate:'opened'|'closed'を直接持つのとは異なる仕様）。
 * close済み判定をするには /issue_statuses.json から is_closed:true のIDを別途取得し、
 * issueのstatus.idと比較する必要がある（KT-161実装中に発覚）。
 * @param {string} host
 * @param {string} apiKey
 * @returns {Promise<{ ok: boolean, closedIds?: Set<number>, error?: string }>}
 */
async function fetchClosedStatusIds(host, apiKey) {
  const result = await callRest(host, apiKey, '/issue_statuses.json');
  if (!result.ok) return { ok: false, error: result.error };
  const closedIds = new Set(
    (result.data.issue_statuses || []).filter(s => s.is_closed).map(s => s.id)
  );
  return { ok: true, closedIds };
}

/**
 * プロジェクトのチケット一覧を取得する（close済み含む全件、親子関係も含む）。
 * status_id=* で open/closed 両方取得。project_id はプロジェクト識別子（identifier）でも数値idでもよい。
 * @param {string} host
 * @param {string} apiKey
 * @param {string} projectIdentifier
 * @param {{ limit?: number, offset?: number, trackerId?: number|string }} [opts]
 * @returns {Promise<{ ok: boolean, issues?: Array, totalCount?: number, error?: string }>}
 */
async function fetchIssues(host, apiKey, projectIdentifier, opts = {}) {
  const limit = opts.limit || 100;
  const offset = opts.offset || 0;
  const qsParams = {
    project_id: projectIdentifier,
    status_id: '*',
    limit: String(limit),
    offset: String(offset),
    sort: 'id:desc',
  };
  // KT-161: プロジェクト内に複数トラッカー（タスクTODAY/課題/タスク/ストーリー等）が
  // 混在するため、絞り込み用にtracker_idフィルタを追加できるようにする
  if (opts.trackerId !== undefined && opts.trackerId !== '') {
    qsParams.tracker_id = String(opts.trackerId);
  }
  const qs = new URLSearchParams(qsParams);
  const result = await callRest(host, apiKey, `/issues.json?${qs.toString()}`);
  if (!result.ok) return { ok: false, error: result.error };
  return {
    ok: true,
    issues: result.data.issues || [],
    totalCount: result.data.total_count || 0,
  };
}

/**
 * プロジェクトの全チケットを取得する（ページングをまとめて解決）。
 * KT-140のfetchIssues()相当だが、Redmineは1回のAPIコールでparent情報を持つため
 * 追加のGraphQL相当呼び出しは不要（作業ログの技術メモ通り）。
 * @param {string} host
 * @param {string} apiKey
 * @param {string} projectIdentifier
 * @param {{ trackerId?: number|string }} [opts]
 * @returns {Promise<{ ok: boolean, issues?: Array, error?: string }>}
 */
async function fetchAllIssues(host, apiKey, projectIdentifier, opts = {}) {
  const pageSize = 100;
  let offset = 0;
  let all = [];
  for (let i = 0; i < 50; i++) { // 5000件までの安全弁（想定外の無限ループ回避）
    const result = await fetchIssues(host, apiKey, projectIdentifier, { limit: pageSize, offset, trackerId: opts.trackerId });
    if (!result.ok) return { ok: false, error: result.error };
    all = all.concat(result.issues);
    if (all.length >= result.totalCount || result.issues.length === 0) break;
    offset += pageSize;
  }
  return { ok: true, issues: all };
}

/**
 * プロジェクトの基本情報（日本語名称・使えるトラッカー一覧）を取得する。
 * KT-161: 取り込み画面ヘッダーに「どのRedmineプロジェクトに繋がっているか」を
 * プロジェクト名で表示する目的（URL表示だけでは分かりにくいというフィードバックへの対応）。
 * トラッカー絞り込みセレクトも同じAPIコールで一緒に取得する（呼び出し回数を減らすため）。
 * @param {string} host
 * @param {string} apiKey
 * @param {string} projectIdentifier
 * @returns {Promise<{ ok: boolean, name?: string, trackers?: Array<{id: number, name: string}>, error?: string }>}
 */
async function fetchProjectInfo(host, apiKey, projectIdentifier) {
  const result = await callRest(host, apiKey, `/projects/${projectIdentifier}.json?include=trackers`);
  if (!result.ok) return { ok: false, error: result.error };
  const project = result.data.project || {};
  const trackers = project.trackers || [];
  return {
    ok: true,
    name: project.name || '',
    trackers: trackers.map(t => ({ id: t.id, name: t.name })),
  };
}

/**
 * 単一チケットの詳細を取得する。
 * @param {string} host
 * @param {string} apiKey
 * @param {number|string} issueId
 * @returns {Promise<{ ok: boolean, issue?: Object, error?: string }>}
 */
async function fetchIssue(host, apiKey, issueId) {
  const result = await callRest(host, apiKey, `/issues/${issueId}.json`);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, issue: result.data.issue };
}

/**
 * 指定idの配列のチケットだけをまとめて取得する（取り込み実行時、選択されたチケットの
 * 最新状態を取り直すために使う。GitLabのfetchIssuesByIids()相当だが、Redmineの
 * issues.json は issue_id パラメータで複数idをカンマ区切り指定できる）。
 * @param {string} host
 * @param {string} apiKey
 * @param {Array<number|string>} issueIds
 * @returns {Promise<{ ok: boolean, issues?: Array, error?: string }>}
 */
async function fetchIssuesByIds(host, apiKey, issueIds) {
  if (!issueIds || issueIds.length === 0) return { ok: true, issues: [] };
  const qs = new URLSearchParams({
    issue_id: issueIds.join(','),
    status_id: '*',
    limit: String(issueIds.length),
  });
  const result = await callRest(host, apiKey, `/issues.json?${qs.toString()}`);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, issues: result.data.issues || [] };
}

/**
 * 指定チケットIDそれぞれについて、子チケット（parent_issue_idが一致するチケット）一覧を取得する。
 * KT-161: GitLabのfetchIssueChildren()（GraphQL必須）と同じ役割だが、RedmineのREST APIは
 * `parent_id`フィルタで直接取得できるため追加のAPI体系（GraphQL相当）は不要
 * （作業ログの技術メモ通り。docs/2026-08-13_kt138-gitlab-integration-work-log.md参照）。
 * @param {string} host
 * @param {string} apiKey
 * @param {Array<number|string>} issueIds
 * @returns {Promise<{ ok: boolean, childrenByIssueId?: Object, error?: string }>}
 *   childrenByIssueId: { [issueId]: Array<{ id, subject, status }> }
 */
async function fetchIssueChildren(host, apiKey, issueIds) {
  const childrenByIssueId = {};
  for (const id of issueIds || []) {
    const qs = new URLSearchParams({ parent_id: String(id), status_id: '*', limit: '100' });
    const result = await callRest(host, apiKey, `/issues.json?${qs.toString()}`);
    if (!result.ok) return { ok: false, error: result.error };
    const children = (result.data.issues || []).map(c => ({
      id: c.id,
      subject: c.subject,
      status: c.status, // { id, name }
    }));
    if (children.length > 0) childrenByIssueId[String(id)] = children;
  }
  return { ok: true, childrenByIssueId };
}

/**
 * チケットを更新する（件名・説明の書き換え等。KT-164の目印付与で使う）。
 * @param {string} host
 * @param {string} apiKey
 * @param {number|string} issueId
 * @param {Object} fields - Redmineのissueハッシュ（subject, description等）
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function updateIssue(host, apiKey, issueId, fields) {
  const result = await callRest(host, apiKey, `/issues/${issueId}.json`, {
    method: 'PUT',
    body: { issue: fields },
  });
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true };
}

/**
 * チケットを新規作成する（KT-165: バックログタスク→Redmineチケット作成で使う）。
 * @param {string} host
 * @param {string} apiKey
 * @param {{ projectIdentifier: string, subject: string, description?: string, trackerId?: number, statusId?: number, parentIssueId?: number|string }} fields
 * @returns {Promise<{ ok: boolean, issue?: Object, error?: string }>}
 */
async function createIssue(host, apiKey, fields) {
  const issue = {
    project_id: fields.projectIdentifier,
    subject: fields.subject,
  };
  if (fields.description !== undefined) issue.description = fields.description;
  if (fields.trackerId !== undefined) issue.tracker_id = fields.trackerId;
  if (fields.statusId !== undefined) issue.status_id = fields.statusId;
  if (fields.parentIssueId !== undefined) issue.parent_issue_id = fields.parentIssueId;

  const result = await callRest(host, apiKey, '/issues.json', {
    method: 'POST',
    body: { issue },
  });
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, issue: result.data.issue };
}

/**
 * チケットを削除する（動作確認時に作成したテストチケットのクリーンアップ用）。
 * @param {string} host
 * @param {string} apiKey
 * @param {number|string} issueId
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function deleteIssue(host, apiKey, issueId) {
  const result = await callRest(host, apiKey, `/issues/${issueId}.json`, { method: 'DELETE' });
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true };
}

/**
 * 接続確認（現在のユーザー情報取得で疎通とAPIキーの有効性を見る）。
 * @param {string} host
 * @param {string} apiKey
 * @returns {Promise<{ ok: boolean, user?: Object, error?: string }>}
 */
async function checkConnection(host, apiKey) {
  const result = await callRest(host, apiKey, '/users/current.json');
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, user: result.data.user };
}

/**
 * KT-164: 件名の末尾に「[KT-XXX]」マーカーが無ければ付与する。
 * GitLab連携（KT-149のwithBacklogMarker、タイトル先頭）とは逆で、Redmineは末尾に付ける方針
 * （ユーザー決定。Redmineの一覧表示では件名の先頭側が優先的に見えるため、業務上の意味が
 * 分かる本来の件名を先頭に残したい）。
 * 既に付いている場合は重複させない。別タスクへ紐付け直した場合は既存マーカーを新しいtaskIdに
 * 置き換える（1つのチケットが複数の[KT-XXX]を蓄積していくのを防ぐ、withBacklogMarkerと同じ考え方）。
 * @param {string} subject
 * @param {string} taskId
 * @returns {string}
 */
function withBacklogMarker(subject, taskId) {
  const marker = `[${taskId}]`;
  const body = subject || '';
  if (body.endsWith(marker)) return body;
  // 既存の [XX-999] 形式のマーカー（末尾）があれば置き換える（紐付け先タスクの変更に追従する）
  const existingMarkerMatch = body.match(/\s*\[[A-Z]+-\d+\]$/);
  if (existingMarkerMatch) {
    return `${body.slice(0, body.length - existingMarkerMatch[0].length)} ${marker}`;
  }
  return `${body} ${marker}`;
}

/**
 * KT-164: 既存のRedmineチケット（KT-161取り込み・KT-163紐付けの対象）にバックログ連携の目印を付ける。
 * チケットの最新件名をGETで取得し直してから、マーカー未付与の場合のみPUTで更新する
 * （既に付与済みなら何もしない。取り込み済みチケットへの再実行を安全にする。
 * markIssueAsLinked（GitLab版, gitlab-api.js）と同じ設計）。
 * Redmineには標準のラベル機能が無いため、件名マーカーのみで対応する（ラベル相当の目印は見送り。
 * バックログ側の説明欄で検討記録済み）。
 * @param {string} host
 * @param {string} apiKey
 * @param {number|string} issueId
 * @param {string} taskId
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function markIssueAsLinked(host, apiKey, issueId, taskId) {
  const getResult = await fetchIssue(host, apiKey, issueId);
  if (!getResult.ok) return { ok: false, error: getResult.error };

  const currentSubject = getResult.issue.subject || '';
  const newSubject = withBacklogMarker(currentSubject, taskId);
  if (newSubject === currentSubject) return { ok: true }; // 何もしなくてOK

  const updateResult = await updateIssue(host, apiKey, issueId, { subject: newSubject });
  if (!updateResult.ok) return { ok: false, error: updateResult.error };
  return { ok: true };
}

/**
 * バックログの説明欄をRedmineのテキスト書式に合わせて変換する。
 * KT-151（GitLab連携）で見つかった不具合（単独改行が消える）と同種の問題に事前対応する。
 * Redmineは対象サイトの設定（Textile/Markdown/CommonMark）によって改行の扱いが変わるため、
 * この関数は「何もしない」プレースホルダとして用意し、KT-165実装時に対象サイトの
 * 書式設定を確認してから実処理を入れる。
 * @param {string} text
 * @returns {string}
 */
function toRedmineText(text) {
  // TODO(KT-165): RedmineSKYの書式設定（Textile/Markdown）を確認し、必要なら変換処理を実装する
  return text;
}

module.exports = {
  callRest,
  fetchIssues,
  fetchAllIssues,
  fetchIssue,
  fetchIssuesByIds,
  fetchIssueChildren,
  fetchClosedStatusIds,
  fetchProjectInfo,
  updateIssue,
  createIssue,
  deleteIssue,
  checkConnection,
  toRedmineText,
  withBacklogMarker,
  markIssueAsLinked,
};
