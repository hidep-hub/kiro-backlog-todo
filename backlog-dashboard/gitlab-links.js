'use strict';

/**
 * gitlab-links.js
 *
 * KT-139: GitLab連携基盤モジュール。server.js/app.jsの肥大化を避けるため、
 * GitLab連携に関するロジックをここに外出しする。
 *
 * 責務は2つに分離する（decisions/KT-139.md 参照）：
 *   1. プロジェクト単位のGitLab接続設定（gitlabUrl/gitlabToken/gitlabProjectPath）の
 *      取得・保存。実体はconfig.jsonのprojects[]エントリ。
 *   2. 「issue番号 → 紐づいたタスクID」の存在チェック専用台帳（gitlab-links.json）の
 *      読み書き。取り込み・紐付け実行時にのみ書き込み、タスクの削除・完了に連動して
 *      自動更新はしない（一度取り込んだissueは「使用済み」のまま残る）。
 *      表示用の詳細復元（説明・成果物と同列のGitLabIssueフィールド）はこのモジュールの
 *      責務ではなく、既存の mergeArchiveDetails() 側で扱う。
 */

const fs = require('fs');
const path = require('path');

const LINKS_FILE_NAME = 'gitlab-links.json';

/**
 * gitlab-links.json のフルパスを返す
 * @param {string} backlogDir - BACKLOG_DIR（呼び出し元のserver.jsから渡す）
 * @returns {string}
 */
function getLinksFilePath(backlogDir) {
  return path.join(backlogDir, LINKS_FILE_NAME);
}

/**
 * gitlab-links.json を読み込む。存在しなければ空オブジェクトを返す（初回アクセス時にファイルは作らない）。
 * @param {string} backlogDir
 * @returns {Object} { [projectName]: { [issueIid]: { taskId, isChild, title, linkedAt } } }
 */
function readLinks(backlogDir) {
  const filePath = getLinksFilePath(backlogDir);
  if (!fs.existsSync(filePath)) return {};
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return {};
    return JSON.parse(raw);
  } catch (e) {
    console.error('[gitlab-links] Failed to read/parse gitlab-links.json:', e.message);
    return {};
  }
}

/**
 * gitlab-links.json に書き込む。書き込み前に既存ファイルがあれば .bak を作成する。
 * @param {string} backlogDir
 * @param {Object} data
 */
function writeLinks(backlogDir, data) {
  const filePath = getLinksFilePath(backlogDir);
  if (fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, `${filePath}.bak`);
    } catch (e) {
      console.error('[gitlab-links] Failed to create .bak before write:', e.message);
    }
  }
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

/**
 * 指定プロジェクトの紐付け一覧を返す（issue iid をキーとするオブジェクト）
 * @param {string} backlogDir
 * @param {string} projectName - config.projects[].name
 * @returns {Object} { [issueIid]: { taskId, isChild, title, linkedAt } }
 */
function getProjectLinks(backlogDir, projectName) {
  const links = readLinks(backlogDir);
  return links[projectName] || {};
}

/**
 * issue番号とタスクの紐付けを記録する（取り込み・紐付け実行時にのみ呼ぶ）。
 * 既に同じissueが同プロジェクトに存在する場合は上書きする。
 * @param {string} backlogDir
 * @param {string} projectName
 * @param {string|number} issueIid - GitLab issue の iid（プロジェクト内番号）
 * @param {{ taskId: string, isChild?: boolean, title?: string }} info
 * @returns {{ success: boolean, error?: string }}
 */
function linkIssue(backlogDir, projectName, issueIid, info) {
  if (!projectName) return { success: false, error: 'projectName is required' };
  if (issueIid === undefined || issueIid === null || issueIid === '') {
    return { success: false, error: 'issueIid is required' };
  }
  if (!info || !info.taskId) return { success: false, error: 'info.taskId is required' };

  const links = readLinks(backlogDir);
  if (!links[projectName]) links[projectName] = {};

  links[projectName][String(issueIid)] = {
    taskId: info.taskId,
    isChild: !!info.isChild,
    title: info.title || '',
    linkedAt: new Date().toISOString(),
  };

  writeLinks(backlogDir, links);
  return { success: true };
}

/**
 * issueの紐付けを解除する（紐付けを外す操作向け。KT-139基盤としては用意のみ）。
 * @param {string} backlogDir
 * @param {string} projectName
 * @param {string|number} issueIid
 * @returns {{ success: boolean, error?: string }}
 */
function unlinkIssue(backlogDir, projectName, issueIid) {
  const links = readLinks(backlogDir);
  if (!links[projectName] || !links[projectName][String(issueIid)]) {
    return { success: false, error: 'Link not found' };
  }
  delete links[projectName][String(issueIid)];
  writeLinks(backlogDir, links);
  return { success: true };
}

/**
 * 指定プロジェクトで、渡されたissue iidの配列のうちどれが「取り込み済み」かを判定する。
 * GitLab issue一覧画面のフィルタ用ヘルパー。
 * @param {string} backlogDir
 * @param {string} projectName
 * @param {Array<string|number>} issueIids
 * @returns {Set<string>} 取り込み済みのissue iid（文字列化済み）の集合
 */
function getLinkedIssueSet(backlogDir, projectName, issueIids) {
  const projectLinks = getProjectLinks(backlogDir, projectName);
  const linkedSet = new Set();
  for (const iid of issueIids || []) {
    if (projectLinks[String(iid)]) linkedSet.add(String(iid));
  }
  return linkedSet;
}

// ============================================================
// GitLab接続設定（config.json の projects[] エントリ + gitlabHosts 側）
// ============================================================
//
// KT-139見直し（ユーザーフィードバック反映）:
//   - GitLabのPATはリポジトリ単位ではなくホスト（GitLabインスタンス）単位でユーザーに紐づく。
//     プロジェクト単位でPATを持たせると、同じGitLabホスト上の別ワークスペースを追加する度に
//     PATを再入力する無駄が出るため、PATは config.gitlabHosts（ホスト単位）に持たせる。
//   - プロジェクト側は「GitLab URL」「プロジェクトパス」の2欄手入力ではなく、
//     issueページ等のURL（例: https://gitlab.example.com/group/project/-/issues）を
//     1本入力させ、サーバー側でホストとプロジェクトパスに自動分解する（gitlabProjectUrl）。

/**
 * GitLabのプロジェクトURL（issueページ等のサブリソースURLでも可）を
 * ホストとプロジェクトパスに分解する。
 * GitLabは `/-/` を「プロジェクトパスの終端」の目印として使う仕様
 * （サブグループが可変長のため、これがないとパスの境界が機械的に判定できない）。
 * `/-/` が無いURL（プロジェクトのトップページ等）にも対応する。
 * @param {string} url
 * @returns {{ host: string, projectPath: string } | null} 解析失敗時はnull
 */
function parseGitlabProjectUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  // host: スキーム+ドメイン(+ポート)。path: host以降の残り
  const m = trimmed.match(/^(https?:\/\/[^/]+)\/(.+)$/);
  if (!m) return null;
  const host = m[1].replace(/\/+$/, '');
  let rest = m[2];
  // `/-/` 以降（issues, merge_requests, wiki 等のサブリソース）を除去
  const dashIdx = rest.indexOf('/-/');
  if (dashIdx !== -1) rest = rest.slice(0, dashIdx);
  let projectPath = rest.replace(/^\/+|\/+$/g, '');
  // git clone URL（末尾 .git）にも対応する
  projectPath = projectPath.replace(/\.git$/, '');
  if (!projectPath) return null;
  return { host, projectPath };
}

/**
 * config.gitlabHosts から、指定ホストのPAT設定済み状況を返す。
 * @param {Object} configGitlabHosts - config.gitlabHosts オブジェクト（{ [host]: { gitlabToken } }）
 * @param {string} host
 * @returns {boolean} PATが設定済みか
 */
function hasHostToken(configGitlabHosts, host) {
  const entry = (configGitlabHosts || {})[host];
  return !!(entry && entry.gitlabToken && entry.gitlabToken.trim());
}

/**
 * config.gitlabHosts から、指定ホストのPAT本体を取得する（KT-140: GitLab API呼び出し用）。
 * PAT本体はフロントには絶対に返さないこと（server.js側でこの関数を使う場合も同様の注意が必要）。
 * @param {Object} configGitlabHosts
 * @param {string} host
 * @returns {string} PAT（未設定なら空文字）
 */
function getHostToken(configGitlabHosts, host) {
  const entry = (configGitlabHosts || {})[host];
  return (entry && entry.gitlabToken) || '';
}

/**
 * config.gitlabHosts の指定ホストにPATを保存する。
 * 呼び出し元（server.js）がconfig.json本体の読み書き・.bak取得・メモリ反映を担当し、
 * このモジュールは「渡されたgitlabHostsオブジェクトの該当ホストを書き換える」ロジックのみ提供する。
 * @param {Object} configGitlabHosts - config.gitlabHosts オブジェクト（参照。呼び出し元が書き込み前提）
 * @param {string} host
 * @param {string} token
 */
function setHostToken(configGitlabHosts, host, token) {
  if (!configGitlabHosts[host]) configGitlabHosts[host] = {};
  configGitlabHosts[host].gitlabToken = token;
}

/**
 * config.projects から、指定プロジェクトのGitLab接続設定を取得する。
 * PAT設定状況はプロジェクトのgitlabProjectUrlから解析したホストを基に
 * config.gitlabHostsを参照する（KT-139見直し: PATはホスト単位）。
 * @param {Array} configProjects - config.projects 配列
 * @param {Object} configGitlabHosts - config.gitlabHosts オブジェクト
 * @param {string} projectFileOrName - project.file または project.name
 * @returns {{ configured: boolean, gitlabProjectUrl: string, host: string, projectPath: string, hasToken: boolean }}
 */
function getGitlabConfigForProject(configProjects, configGitlabHosts, projectFileOrName) {
  const project = (configProjects || []).find(
    p => p.file === projectFileOrName || p.name === projectFileOrName
  );
  if (!project) {
    return { configured: false, gitlabProjectUrl: '', host: '', projectPath: '', hasToken: false };
  }
  const gitlabProjectUrl = project.gitlabProjectUrl || '';
  const parsed = parseGitlabProjectUrl(gitlabProjectUrl);
  const host = parsed ? parsed.host : '';
  const projectPath = parsed ? parsed.projectPath : '';
  const hasToken = host ? hasHostToken(configGitlabHosts, host) : false;
  return {
    configured: !!(host && projectPath && hasToken),
    gitlabProjectUrl,
    host,
    projectPath,
    hasToken, // PATの値そのものはフロントに返さない。設定済みかどうかのフラグのみ
  };
}

/**
 * config.projects の指定プロジェクトにGitLabプロジェクトURLを保存し、
 * URLから解析したホストにPAT（渡された場合のみ）を保存する。
 * @param {Array} configProjects - config.projects 配列（参照）
 * @param {Object} configGitlabHosts - config.gitlabHosts オブジェクト（参照）
 * @param {string} projectFileOrName
 * @param {{ gitlabProjectUrl?: string, gitlabToken?: string }} fields
 * @returns {{ success: boolean, error?: string, host?: string }}
 */
function setGitlabConfigForProject(configProjects, configGitlabHosts, projectFileOrName, fields) {
  const project = (configProjects || []).find(
    p => p.file === projectFileOrName || p.name === projectFileOrName
  );
  if (!project) {
    return { success: false, error: `Project "${projectFileOrName}" not found` };
  }

  let host = null;
  if (fields.gitlabProjectUrl !== undefined) {
    if (fields.gitlabProjectUrl === '') {
      project.gitlabProjectUrl = '';
    } else {
      const parsed = parseGitlabProjectUrl(fields.gitlabProjectUrl);
      if (!parsed) {
        return { success: false, error: 'GitLabのプロジェクトURL（またはissueページのURL）を入力してね' };
      }
      project.gitlabProjectUrl = fields.gitlabProjectUrl.trim();
      host = parsed.host;
    }
  }

  // PATはURLから解決したホスト、または既存のgitlabProjectUrlから解決したホストに保存する
  if (fields.gitlabToken !== undefined && fields.gitlabToken !== '') {
    if (!host) {
      const parsed = parseGitlabProjectUrl(project.gitlabProjectUrl);
      if (!parsed) {
        return { success: false, error: 'PATを保存するにはGitLabのプロジェクトURLが必要だよ' };
      }
      host = parsed.host;
    }
    setHostToken(configGitlabHosts, host, fields.gitlabToken);
  }

  return { success: true, host };
}

module.exports = {
  getLinksFilePath,
  readLinks,
  writeLinks,
  getProjectLinks,
  linkIssue,
  unlinkIssue,
  getLinkedIssueSet,
  parseGitlabProjectUrl,
  hasHostToken,
  getHostToken,
  setHostToken,
  getGitlabConfigForProject,
  setGitlabConfigForProject,
};
