'use strict';

/**
 * gitlab-api.js
 *
 * KT-140: GitLab issue取り込み画面の実装で必要になった「実際にGitLab APIを呼ぶ」処理を担当する専用モジュール。
 * gitlab-links.js（KT-139: 接続設定・台帳管理）とは責務を分け、HTTPクライアント部分のみをここに置く
 * （server.js肥大化回避の方針を継続）。
 *
 * 責務:
 *   - REST API: issue一覧の取得（state=all・ページング対応）
 *   - GraphQL API: sub-issue（子issue）の有無・一覧を取得（HIERARCHY widget）
 *     REST APIには issue の親子関係を返す仕組みが無い（GitLab公式の既知の制限）ため、
 *     sub-issue判定だけはGraphQLに頼る。
 *
 * 対象GitLabインスタンス確認済み（2026-08-13調査）:
 *   GitLab v18.1.4 CE(Free) / HIERARCHY widgetはCE版でも利用可能
 */

const https = require('https');
const http = require('http');
const { URL } = require('url');

/**
 * 指定URLにHTTPリクエストを送り、レスポンスボディをUTF-8文字列として返す。
 * Node.js標準のhttp/httpsモジュールを使う（依存パッケージを増やさない）。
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
      reject(new Error('GitLab APIへの接続がタイムアウトしたよ'));
    });
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

/**
 * GitLab REST APIを呼び出す共通ヘルパー。
 * @param {string} host - 例: "https://gitlab.example.com"（末尾スラッシュなし）
 * @param {string} token - Personal Access Token
 * @param {string} apiPath - 例: "/api/v4/projects/45/issues?state=all"
 * @param {{ method?: string, body?: Object }} [opts] - KT-151: POST（issue作成）等にも使えるよう拡張
 * @returns {Promise<{ ok: boolean, status: number, data?: any, error?: string }>}
 */
async function callRest(host, token, apiPath, opts = {}) {
  try {
    const headers = { 'PRIVATE-TOKEN': token };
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
      return { ok: false, status: res.statusCode, error: `GitLab API エラー (${res.statusCode}): ${res.body.slice(0, 300)}` };
    }
    let data;
    try {
      data = JSON.parse(res.body);
    } catch (e) {
      return { ok: false, status: res.statusCode, error: 'GitLab APIのレスポンスがJSONとして解析できなかったよ' };
    }
    return { ok: true, status: res.statusCode, data, headers: res.headers };
  } catch (e) {
    return { ok: false, status: 0, error: `GitLab APIへの接続に失敗したよ: ${e.message}` };
  }
}

/**
 * GitLab GraphQL APIを呼び出す共通ヘルパー。
 * @param {string} host
 * @param {string} token
 * @param {string} query
 * @param {Object} variables
 * @returns {Promise<{ ok: boolean, data?: any, error?: string }>}
 */
async function callGraphql(host, token, query, variables) {
  try {
    const body = JSON.stringify({ query, variables });
    const res = await request(`${host}/api/graphql`, {
      method: 'POST',
      headers: {
        'PRIVATE-TOKEN': token,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body,
    });
    if (res.statusCode < 200 || res.statusCode >= 300) {
      return { ok: false, error: `GitLab GraphQL エラー (${res.statusCode}): ${res.body.slice(0, 300)}` };
    }
    let parsed;
    try {
      parsed = JSON.parse(res.body);
    } catch (e) {
      return { ok: false, error: 'GitLab GraphQLのレスポンスがJSONとして解析できなかったよ' };
    }
    if (parsed.errors && parsed.errors.length) {
      return { ok: false, error: parsed.errors.map(e => e.message).join(', ') };
    }
    return { ok: true, data: parsed.data };
  } catch (e) {
    return { ok: false, error: `GitLab GraphQLへの接続に失敗したよ: ${e.message}` };
  }
}

/**
 * プロジェクトの指定iidのissueだけをまとめて取得する（取り込み実行時、選択されたissueの最新状態を
 * 取り直すために使う。GitLabのissues APIは`iids[]`パラメータで絞り込みに対応している）。
 * @param {string} host
 * @param {string} token
 * @param {string} projectPath
 * @param {Array<number|string>} iids
 * @returns {Promise<{ ok: boolean, issues?: Array, error?: string }>}
 */
async function fetchIssuesByIids(host, token, projectPath, iids) {
  if (!iids || iids.length === 0) return { ok: true, issues: [] };
  const encodedPath = encodeURIComponent(projectPath);
  const iidsQuery = iids.map(iid => `iids[]=${encodeURIComponent(iid)}`).join('&');
  const result = await callRest(
    host,
    token,
    `/api/v4/projects/${encodedPath}/issues?state=all&per_page=100&${iidsQuery}`
  );
  if (!result.ok) return { ok: false, error: result.error };
  if (!Array.isArray(result.data)) return { ok: false, error: 'GitLab APIのレスポンス形式が想定外だったよ' };
  return { ok: true, issues: result.data };
}

/**
 * プロジェクトのissue一覧を取得する（close済み含む全件・ページング処理込み）。
 * @param {string} host
 * @param {string} token
 * @param {string} projectPath - URLエンコード前のプロジェクトパス（例: "group/project"）
 * @returns {Promise<{ ok: boolean, issues?: Array, error?: string }>}
 */
async function fetchIssues(host, token, projectPath) {
  const encodedPath = encodeURIComponent(projectPath);
  const issues = [];
  let page = 1;
  const perPage = 100;
  // 無限ループ防止の安全上限（10万件相当）。通常のプロジェクトではまず到達しない。
  const MAX_PAGES = 1000;

  while (page <= MAX_PAGES) {
    const result = await callRest(
      host,
      token,
      `/api/v4/projects/${encodedPath}/issues?state=all&per_page=${perPage}&page=${page}&order_by=created_at&sort=desc`
    );
    if (!result.ok) return { ok: false, error: result.error };
    if (!Array.isArray(result.data)) return { ok: false, error: 'GitLab APIのレスポンス形式が想定外だったよ' };
    issues.push(...result.data);
    const nextPage = result.headers && result.headers['x-next-page'];
    if (!nextPage) break;
    page += 1;
  }

  return { ok: true, issues };
}

/**
 * 指定issueのsub-issue（子issue）一覧をGraphQL経由で取得する。
 * REST APIには親子関係を返す仕組みが無いため、GraphQLのHIERARCHY widgetを使う。
 * @param {string} host
 * @param {string} token
 * @param {string} projectPath
 * @param {Array<number|string>} iids - 対象issueのiid配列
 * @returns {Promise<{ ok: boolean, childrenByIid?: Object, error?: string }>}
 *   childrenByIid: { [iid]: Array<{ iid, title, state }> }（sub-issueが無いiidはキー自体を持たない）
 */
async function fetchIssueChildren(host, token, projectPath, iids) {
  if (!iids || iids.length === 0) return { ok: true, childrenByIid: {} };

  const childrenByIid = {};
  let after = null;
  const MAX_PAGES = 1000;
  let page = 0;

  // workItems(iids: [...])で対象を絞り込みつつ、全件をページングして取得する。
  // GitLabのGraphQL iidsフィルタは文字列配列を要求する。
  const iidStrings = iids.map(String);

  const query = `
    query($fullPath: ID!, $iids: [String!], $after: String) {
      project(fullPath: $fullPath) {
        workItems(first: 50, after: $after, iids: $iids) {
          pageInfo { hasNextPage endCursor }
          nodes {
            iid
            widgets {
              type
              ... on WorkItemWidgetHierarchy {
                children {
                  nodes { iid title state }
                }
              }
            }
          }
        }
      }
    }
  `;

  while (page < MAX_PAGES) {
    const result = await callGraphql(host, token, query, {
      fullPath: projectPath,
      iids: iidStrings,
      after,
    });
    if (!result.ok) return { ok: false, error: result.error };

    const workItems = result.data && result.data.project && result.data.project.workItems;
    if (!workItems) return { ok: false, error: 'GitLab GraphQLのレスポンスにworkItemsが含まれていなかったよ' };

    for (const node of workItems.nodes || []) {
      const hierarchyWidget = (node.widgets || []).find(w => w.type === 'HIERARCHY');
      const children = hierarchyWidget && hierarchyWidget.children && hierarchyWidget.children.nodes;
      if (children && children.length > 0) {
        childrenByIid[node.iid] = children.map(c => ({ iid: c.iid, title: c.title, state: c.state }));
      }
    }

    if (!workItems.pageInfo || !workItems.pageInfo.hasNextPage) break;
    after = workItems.pageInfo.endCursor;
    page += 1;
  }

  return { ok: true, childrenByIid };
}

/**
 * KT-151: バックログの説明文をGitLab Markdown（CommonMark準拠）向けに変換する。
 * バックログのdescriptionは単独の改行(\n)をそのまま改行として表示する独自ルールだが、
 * CommonMarkでは単独の\nは改行として反映されず、スペースで連結されてしまう
 * （段落区切りの\n\nだけが改行になる仕様）。そのため送信直前に単独\nを\n\nへ変換する。
 * 既存の段落区切り(\n\n以上の連続改行)は一時的にプレースホルダーへ退避してから処理するため、
 * 過剰な空行が増えることはない。
 * @param {string} text
 * @returns {string}
 */
function toGitlabMarkdown(text) {
  if (!text) return text;
  const PARA_PLACEHOLDER = '\u0000PARA\u0000';
  return text
    .split(/\n{2,}/).join(PARA_PLACEHOLDER) // 既存の段落区切りを退避
    .split('\n').join('\n\n')                // 残った単独改行をMarkdown上の改行に変換
    .split(PARA_PLACEHOLDER).join('\n\n');   // 段落区切りを復元
}

// KT-149: バックログ連携を示すGitLab側のラベル名（固定）。
// issueを一覧で絞り込めるようにする目的のため、プロジェクトごとに変えず固定名にする。
const BACKLOG_LABEL = 'backlog-dashboard';

/**
 * KT-149: タイトルの先頭に「[KT-XXX]」マーカーが無ければ付与する。
 * 既に付いている場合（KT-142で紐付けを変更した等）は重複させない。
 * 別タスクへ紐付け直した場合は既存マーカーを新しいtaskIdに置き換える（1つのissueが複数の
 * [KT-XXX]を蓄積していくのを防ぐ）。
 * @param {string} title
 * @param {string} taskId
 * @returns {string}
 */
function withBacklogMarker(title, taskId) {
  const marker = `[${taskId}]`;
  const body = title || '';
  if (body.startsWith(marker)) return body;
  // 既存の [XX-999] 形式のマーカーがあれば置き換える（紐付け先タスクの変更に追従する）
  const existingMarkerMatch = body.match(/^\[[A-Z]+-\d+\]\s*/);
  if (existingMarkerMatch) {
    return `${marker} ${body.slice(existingMarkerMatch[0].length)}`;
  }
  return `${marker} ${body}`;
}

/**
 * KT-149: ラベル配列に backlog-dashboard ラベルが無ければ追加する（既存ラベルは維持）。
 * @param {string[]} labels
 * @returns {string[]}
 */
function withBacklogLabel(labels) {
  const current = Array.isArray(labels) ? labels : [];
  return current.includes(BACKLOG_LABEL) ? current : [...current, BACKLOG_LABEL];
}

/**
 * KT-151: バックログタスクからGitLab issueを新規作成する（逆方向連携）。
 * KT-149: タイトル先頭に[KT-XXX]マーカー、ラベルにbacklog-dashboardを付与する。
 * @param {string} host
 * @param {string} token
 * @param {string} projectPath
 * @param {{ title: string, description?: string, taskId: string }} fields
 * @returns {Promise<{ ok: boolean, issue?: Object, error?: string }>}
 *   issue: { iid, webUrl } （作成されたissueの最小情報）
 */
async function createIssue(host, token, projectPath, fields) {
  const encodedPath = encodeURIComponent(projectPath);
  const title = withBacklogMarker(fields.title, fields.taskId);
  const description = toGitlabMarkdown(fields.description || '');
  const result = await callRest(host, token, `/api/v4/projects/${encodedPath}/issues`, {
    method: 'POST',
    body: { title, description, labels: withBacklogLabel([]).join(',') },
  });
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, issue: { iid: result.data.iid, webUrl: result.data.web_url } };
}

/**
 * KT-149: 既存のGitLab issue（KT-140取り込み・KT-142紐付けの対象）にバックログ連携の目印を付ける。
 * issueの最新状態（タイトル・ラベル）をGETで取得し直してから、マーカー未付与・ラベル未付与の場合のみ
 * PUTで更新する（既に付与済みなら何もしない。取り込み済みissueへの再実行を安全にする）。
 * @param {string} host
 * @param {string} token
 * @param {string} projectPath
 * @param {string|number} iid
 * @param {string} taskId
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function markIssueAsLinked(host, token, projectPath, iid, taskId) {
  const encodedPath = encodeURIComponent(projectPath);
  const getResult = await callRest(host, token, `/api/v4/projects/${encodedPath}/issues/${encodeURIComponent(iid)}`);
  if (!getResult.ok) return { ok: false, error: getResult.error };

  const currentTitle = getResult.data.title || '';
  const currentLabels = getResult.data.labels || [];
  const newTitle = withBacklogMarker(currentTitle, taskId);
  const newLabels = withBacklogLabel(currentLabels);

  const alreadyMarked = newTitle === currentTitle;
  const alreadyLabeled = newLabels.length === currentLabels.length;
  if (alreadyMarked && alreadyLabeled) return { ok: true }; // 何もしなくてOK

  const updateResult = await callRest(host, token, `/api/v4/projects/${encodedPath}/issues/${encodeURIComponent(iid)}`, {
    method: 'PUT',
    body: { title: newTitle, labels: newLabels.join(',') },
  });
  if (!updateResult.ok) return { ok: false, error: updateResult.error };
  return { ok: true };
}

module.exports = {
  fetchIssues,
  fetchIssuesByIids,
  fetchIssueChildren,
  createIssue,
  toGitlabMarkdown,
  markIssueAsLinked,
  BACKLOG_LABEL,
};
