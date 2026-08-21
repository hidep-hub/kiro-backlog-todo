'use strict';

/**
 * redmine-links.js
 *
 * KT-160: Redmine連携基盤モジュール。GitLab連携（gitlab-links.js, KT-139）と同じ役割分担方針を
 * 踏襲し、Redmine連携に関するロジックをserver.js/app.jsから外出しする。
 *
 * 責務は2つに分離する（gitlab-links.jsと同じ設計）：
 *   1. プロジェクト単位のRedmine接続設定（redmineProjectUrl）の取得・保存。
 *      実体はconfig.jsonのprojects[]エントリ。
 *   2. 「チケット番号 → 紐づいたタスクID」の存在チェック専用台帳（redmine-links.json）の
 *      読み書き。取り込み・紐付け実行時にのみ書き込み、タスクの削除・完了に連動して
 *      自動更新はしない（一度取り込んだチケットは「使用済み」のまま残る）。
 *      表示用の詳細復元（説明・成果物と同列のRedmineIssueフィールド）はこのモジュールの
     責務ではなく、既存の mergeArchiveDetails() 側で扱う。
 *
 * GitLab連携との違い（作業ログ docs/2026-08-13_kt138-gitlab-integration-work-log.md 参照）:
 *   - GitLabの host はプロトコル+ドメインのみだが、Redmineは `<host>/redmine/` のように
 *     サブパスにインストールされるケースが普通のため、host は「Redmineインストールの
 *     ベースURL」（issues.json等のAPIを叩く際の直前までのパス）を指す。
 *     URLの分解は `/projects/` をセパレータとして使う（GitLabの `/-/` と同じ発想）。
 *   - APIキーはRedmineサイト（host=インストール単位）ごとに保持する。
 */

const fs = require('fs');
const path = require('path');

const LINKS_FILE_NAME = 'redmine-links.json';

/**
 * redmine-links.json のフルパスを返す
 * @param {string} backlogDir - BACKLOG_DIR（呼び出し元のserver.jsから渡す）
 * @returns {string}
 */
function getLinksFilePath(backlogDir) {
  return path.join(backlogDir, LINKS_FILE_NAME);
}

/**
 * redmine-links.json を読み込む。存在しなければ空オブジェクトを返す（初回アクセス時にファイルは作らない）。
 * @param {string} backlogDir
 * @returns {Object} { [projectName]: { [issueId]: { taskId, isChild, title, linkedAt } } }
 */
function readLinks(backlogDir) {
  const filePath = getLinksFilePath(backlogDir);
  if (!fs.existsSync(filePath)) return {};
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return {};
    return JSON.parse(raw);
  } catch (e) {
    console.error('[redmine-links] Failed to read/parse redmine-links.json:', e.message);
    return {};
  }
}

/**
 * redmine-links.json に書き込む。書き込み前に既存ファイルがあれば .bak を作成する。
 * @param {string} backlogDir
 * @param {Object} data
 */
function writeLinks(backlogDir, data) {
  const filePath = getLinksFilePath(backlogDir);
  if (fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, `${filePath}.bak`);
    } catch (e) {
      console.error('[redmine-links] Failed to create .bak before write:', e.message);
    }
  }
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

/**
 * 指定プロジェクトの紐付け一覧を返す（チケットIDをキーとするオブジェクト）
 * @param {string} backlogDir
 * @param {string} projectName - config.projects[].name
 * @returns {Object} { [issueId]: { taskId, isChild, title, linkedAt } }
 */
function getProjectLinks(backlogDir, projectName) {
  const links = readLinks(backlogDir);
  return links[projectName] || {};
}

/**
 * チケット番号とタスクの紐付けを記録する（取り込み・紐付け実行時にのみ呼ぶ）。
 * 既に同じチケットが同プロジェクトに存在する場合は上書きする。
 * @param {string} backlogDir
 * @param {string} projectName
 * @param {string|number} issueId - Redmineチケットのid
 * @param {{ taskId: string, isChild?: boolean, title?: string }} info
 * @returns {{ success: boolean, error?: string }}
 */
function linkIssue(backlogDir, projectName, issueId, info) {
  if (!projectName) return { success: false, error: 'projectName is required' };
  if (issueId === undefined || issueId === null || issueId === '') {
    return { success: false, error: 'issueId is required' };
  }
  if (!info || !info.taskId) return { success: false, error: 'info.taskId is required' };

  const links = readLinks(backlogDir);
  if (!links[projectName]) links[projectName] = {};

  links[projectName][String(issueId)] = {
    taskId: info.taskId,
    isChild: !!info.isChild,
    title: info.title || '',
    linkedAt: new Date().toISOString(),
  };

  writeLinks(backlogDir, links);
  return { success: true };
}

/**
 * チケットの紐付けを解除する。
 * @param {string} backlogDir
 * @param {string} projectName
 * @param {string|number} issueId
 * @returns {{ success: boolean, error?: string }}
 */
function unlinkIssue(backlogDir, projectName, issueId) {
  const links = readLinks(backlogDir);
  if (!links[projectName] || !links[projectName][String(issueId)]) {
    return { success: false, error: 'Link not found' };
  }
  delete links[projectName][String(issueId)];
  writeLinks(backlogDir, links);
  return { success: true };
}

/**
 * 指定プロジェクトで、渡されたチケットIDの配列のうちどれが「取り込み済み」かを判定する。
 * Redmineチケット一覧画面のフィルタ用ヘルパー。
 * @param {string} backlogDir
 * @param {string} projectName
 * @param {Array<string|number>} issueIds
 * @returns {Set<string>} 取り込み済みのチケットID（文字列化済み）の集合
 */
function getLinkedIssueSet(backlogDir, projectName, issueIds) {
  const projectLinks = getProjectLinks(backlogDir, projectName);
  const linkedSet = new Set();
  for (const id of issueIds || []) {
    if (projectLinks[String(id)]) linkedSet.add(String(id));
  }
  return linkedSet;
}

// ============================================================
// Redmine接続設定（config.json の projects[] エントリ + redmineHosts 側）
// ============================================================
//
// KT-160方針（GitLab連携KT-139の見直しを踏襲）:
//   - RedmineのAPIキーはプロジェクト単位ではなくサイト（Redmineインストール）単位で
//     ユーザーに紐づく。APIキーは config.redmineHosts（ホスト単位）に持たせる。
//   - プロジェクト側は「RedmineのURL」「識別子」の2欄手入力ではなく、
//     プロジェクトページ等のURL（例: http://host/redmine/projects/vpp/issues）を
//     1本入力させ、サーバー側でホスト（Redmineインストールのベース）と
//     プロジェクト識別子に自動分解する（redmineProjectUrl）。

/**
 * RedmineのプロジェクトURL（issue一覧ページ等のサブリソースURLでも可）を
 * ホスト（Redmineインストールのベース）とプロジェクト識別子に分解する。
 * Redmineは `/projects/<identifier>` という決まったパターンを持つため、
 * `/projects/` をセパレータとして使う。
 * @param {string} url
 * @returns {{ host: string, projectIdentifier: string } | null} 解析失敗時はnull
 */
function parseRedmineProjectUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const m = trimmed.match(/^(https?:\/\/[^/]+(?:\/[^/]*)*?)\/projects\/([^/?#]+)/);
  if (!m) return null;
  const host = m[1].replace(/\/+$/, '');
  const projectIdentifier = m[2];
  if (!host || !projectIdentifier) return null;
  return { host, projectIdentifier };
}

/**
 * config.redmineHosts から、指定ホストのAPIキー設定済み状況を返す。
 * @param {Object} configRedmineHosts - config.redmineHosts オブジェクト（{ [host]: { apiKey } }）
 * @param {string} host
 * @returns {boolean} APIキーが設定済みか
 */
function hasHostToken(configRedmineHosts, host) {
  const entry = (configRedmineHosts || {})[host];
  return !!(entry && entry.apiKey && entry.apiKey.trim());
}

/**
 * config.redmineHosts から、指定ホストのAPIキー本体を取得する（Redmine API呼び出し用）。
 * APIキー本体はフロントには絶対に返さないこと（server.js側でこの関数を使う場合も同様の注意が必要）。
 * @param {Object} configRedmineHosts
 * @param {string} host
 * @returns {string} APIキー（未設定なら空文字）
 */
function getHostToken(configRedmineHosts, host) {
  const entry = (configRedmineHosts || {})[host];
  return (entry && entry.apiKey) || '';
}

/**
 * config.redmineHosts の指定ホストにAPIキーを保存する。
 * 呼び出し元（server.js）がconfig.json本体の読み書き・.bak取得・メモリ反映を担当し、
 * このモジュールは「渡されたredmineHostsオブジェクトの該当ホストを書き換える」ロジックのみ提供する。
 * @param {Object} configRedmineHosts - config.redmineHosts オブジェクト（参照。呼び出し元が書き込み前提）
 * @param {string} host
 * @param {string} apiKey
 */
function setHostToken(configRedmineHosts, host, apiKey) {
  if (!configRedmineHosts[host]) configRedmineHosts[host] = {};
  configRedmineHosts[host].apiKey = apiKey;
}

/**
 * config.projects から、指定プロジェクトのRedmine接続設定を取得する。
 * APIキー設定状況はプロジェクトのredmineProjectUrlから解析したホストを基に
 * config.redmineHostsを参照する。
 * @param {Array} configProjects - config.projects 配列
 * @param {Object} configRedmineHosts - config.redmineHosts オブジェクト
 * @param {string} projectFileOrName - project.file または project.name
 * @returns {{ configured: boolean, redmineProjectUrl: string, host: string, projectIdentifier: string, hasToken: boolean }}
 */
function getRedmineConfigForProject(configProjects, configRedmineHosts, projectFileOrName) {
  const project = (configProjects || []).find(
    p => p.file === projectFileOrName || p.name === projectFileOrName
  );
  if (!project) {
    return { configured: false, redmineProjectUrl: '', host: '', projectIdentifier: '', hasToken: false };
  }
  const redmineProjectUrl = project.redmineProjectUrl || '';
  const parsed = parseRedmineProjectUrl(redmineProjectUrl);
  const host = parsed ? parsed.host : '';
  const projectIdentifier = parsed ? parsed.projectIdentifier : '';
  const hasToken = host ? hasHostToken(configRedmineHosts, host) : false;
  return {
    configured: !!(host && projectIdentifier && hasToken),
    redmineProjectUrl,
    host,
    projectIdentifier,
    hasToken, // APIキーの値そのものはフロントに返さない。設定済みかどうかのフラグのみ
  };
}

/**
 * config.projects の指定プロジェクトにRedmineプロジェクトURLを保存し、
 * URLから解析したホストにAPIキー（渡された場合のみ）を保存する。
 * @param {Array} configProjects - config.projects 配列（参照）
 * @param {Object} configRedmineHosts - config.redmineHosts オブジェクト（参照）
 * @param {string} projectFileOrName
 * @param {{ redmineProjectUrl?: string, redmineApiKey?: string }} fields
 * @returns {{ success: boolean, error?: string, host?: string }}
 */
function setRedmineConfigForProject(configProjects, configRedmineHosts, projectFileOrName, fields) {
  const project = (configProjects || []).find(
    p => p.file === projectFileOrName || p.name === projectFileOrName
  );
  if (!project) {
    return { success: false, error: `Project "${projectFileOrName}" not found` };
  }

  let host = null;
  if (fields.redmineProjectUrl !== undefined) {
    if (fields.redmineProjectUrl === '') {
      project.redmineProjectUrl = '';
    } else {
      const parsed = parseRedmineProjectUrl(fields.redmineProjectUrl);
      if (!parsed) {
        return { success: false, error: 'Redmineのプロジェクトページ（またはチケット一覧ページ）のURLを入力してね（例: http://host/redmine/projects/xxx）' };
      }
      project.redmineProjectUrl = fields.redmineProjectUrl.trim();
      host = parsed.host;
    }
  }

  // APIキーはURLから解決したホスト、または既存のredmineProjectUrlから解決したホストに保存する
  if (fields.redmineApiKey !== undefined && fields.redmineApiKey !== '') {
    if (!host) {
      const parsed = parseRedmineProjectUrl(project.redmineProjectUrl);
      if (!parsed) {
        return { success: false, error: 'APIキーを保存するにはRedmineのプロジェクトURLが必要だよ' };
      }
      host = parsed.host;
    }
    setHostToken(configRedmineHosts, host, fields.redmineApiKey);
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
  parseRedmineProjectUrl,
  hasHostToken,
  getHostToken,
  setHostToken,
  getRedmineConfigForProject,
  setRedmineConfigForProject,
};
