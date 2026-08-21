'use strict';

const boardEl = document.getElementById('board');
const headerEl = document.querySelector('.header');
const runningStatusbarEl = document.getElementById('running-statusbar');
const runningStatusbarListEl = document.getElementById('running-statusbar-list');
const statusEl = document.getElementById('status');
const projectFilterEl = document.getElementById('project-filter');
const themeSelectEl = document.getElementById('theme-select');
const settingsBtn = document.getElementById('settings-btn');
const settingsOverlay = document.getElementById('settings-overlay');
const settingsClose = document.getElementById('settings-close');
const settingsThemeEl = document.getElementById('settings-theme');
const settingsAccentEl = document.getElementById('settings-accent');

// KT-157: 絵文字アイコンをMaterial Symbols（Iconify, Apache-2.0license）のSVGに置き換える。
// 出典: https://icon-sets.iconify.design/material-symbols/ （pathデータをそのまま埋め込み、fill="currentColor"で色はCSS側管理）
// アイコンセットを差し替えたい場合はこのオブジェクトの値だけ書き換えれば全体に反映される。
const ICONS_SVG = {
  pin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m16 12l2 2v2h-5v6l-1 1l-1-1v-6H6v-2l2-2V5H7V3h10v2h-1z"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 14q-.425 0-.712-.288T11 13t.288-.712T12 12t.713.288T13 13t-.288.713T12 14m-4.712-.288Q7 13.426 7 13t.288-.712T8 12t.713.288T9 13t-.288.713T8 14t-.712-.288M16 14q-.425 0-.712-.288T15 13t.288-.712T16 12t.713.288T17 13t-.288.713T16 14m-4 4q-.425 0-.712-.288T11 17t.288-.712T12 16t.713.288T13 17t-.288.713T12 18m-4.712-.288Q7 17.426 7 17t.288-.712T8 16t.713.288T9 17t-.288.713T8 18t-.712-.288M16 18q-.425 0-.712-.288T15 17t.288-.712T16 16t.713.288T17 17t-.288.713T16 18M5 22q-.825 0-1.412-.587T3 20V6q0-.825.588-1.412T5 4h1V2h2v2h8V2h2v2h1q.825 0 1.413.588T21 6v14q0 .825-.587 1.413T19 22zm0-2h14V10H5z"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11 17H7q-2.075 0-3.537-1.463T2 12t1.463-3.537T7 7h4v2H7q-1.25 0-2.125.875T4 12t.875 2.125T7 15h4zm-3-4v-2h8v2zm5 4v-2h4q1.25 0 2.125-.875T20 12t-.875-2.125T17 9h-4V7h4q2.075 0 3.538 1.463T22 12t-1.463 3.538T17 17z"/></svg>',
  folderOpen: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 20q-.825 0-1.412-.587T2 18V6q0-.825.588-1.412T4 4h6l2 2h8q.825 0 1.413.588T22 8H4v10l2.4-8h17.1l-2.575 8.575q-.2.65-.737 1.038T19 20z"/></svg>',
  autoAwesome: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m19 9l-1.25-2.75L15 5l2.75-1.25L19 1l1.25 2.75L23 5l-2.75 1.25L19 9Zm0 14l-1.25-2.75L15 19l2.75-1.25L19 15l1.25 2.75L23 19l-2.75 1.25L19 23ZM9 20l-2.5-5.5L1 12l5.5-2.5L9 4l2.5 5.5L17 12l-5.5 2.5L9 20Z"/></svg>',
  warning: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M1 21L12 2l11 19zm11.713-3.287Q13 17.425 13 17t-.288-.712T12 16t-.712.288T11 17t.288.713T12 18t.713-.288M11 15h2v-5h-2z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m19.6 21l-6.3-6.3q-.75.6-1.725.95T9.5 16q-2.725 0-4.612-1.888T3 9.5t1.888-4.612T9.5 3t4.613 1.888T16 9.5q0 1.1-.35 2.075T14.7 13.3l6.3 6.3zM9.5 14q1.875 0 3.188-1.312T14 9.5t-1.312-3.187T9.5 5T6.313 6.313T5 9.5t1.313 3.188T9.5 14"/></svg>',
  // KT-158: 残りの絵文字を一括でMaterial Symbolsへ展開
  smartToy: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 15q-1.25 0-2.125-.875T1 12t.875-2.125T4 9V7q0-.825.588-1.412T6 5h3q0-1.25.875-2.125T12 2t2.125.875T15 5h3q.825 0 1.413.588T20 7v2q1.25 0 2.125.875T23 12t-.875 2.125T20 15v4q0 .825-.587 1.413T18 21H6q-.825 0-1.412-.587T4 19zm6.063-2.437q.437-.438.437-1.063t-.437-1.062T9 10t-1.062.438T7.5 11.5t.438 1.063T9 13t1.063-.437m6 0q.437-.438.437-1.063t-.437-1.062T15 10t-1.062.438T13.5 11.5t.438 1.063T15 13t1.063-.437M8 17h8v-2H8z"/></svg>',
  person: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9.175 10.825Q8 9.65 8 8t1.175-2.825T12 4t2.825 1.175T16 8t-1.175 2.825T12 12t-2.825-1.175M4 20v-2.8q0-.85.438-1.562T5.6 14.55q1.55-.775 3.15-1.162T12 13t3.25.388t3.15 1.162q.725.375 1.163 1.088T20 17.2V20z"/></svg>',
  attachFile: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18 15.75q0 2.6-1.825 4.425T11.75 22t-4.425-1.825T5.5 15.75V6.5q0-1.875 1.313-3.187T10 2t3.188 1.313T14.5 6.5v8.75q0 1.15-.8 1.95t-1.95.8t-1.95-.8t-.8-1.95V6h2v9.25q0 .325.213.538t.537.212t.538-.213t.212-.537V6.5q-.025-1.05-.737-1.775T10 4t-1.775.725T7.5 6.5v9.25q-.025 1.775 1.225 3.013T11.75 20q1.75 0 2.975-1.237T16 15.75V6h2z"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 21V9l8-6l8 6v12h-6v-7h-4v7z"/></svg>',
  // KT-191: Inbox（未分類の架空ワークスペース）レーンの目印
  inbox: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 21q-.825 0-1.412-.587T3 19V5q0-.825.588-1.412T5 3h14q.825 0 1.413.588T21 5v14q0 .825-.587 1.413T19 21zm8.725-5.55Q14.5 14.9 14.8 14H19V5H5v9h4.2q.3.9 1.075 1.45T12 16t1.725-.55"/></svg>',
  celebration: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 22L7 8l9 9zm12.55-9.45L13.5 11.5l5.6-5.6q.8-.8 1.925-.8t1.925.8l.6.6l-1.05 1.05l-.6-.6q-.35-.35-.875-.35t-.875.35zm-4-4L9.5 7.5l.6-.6q.35-.35.35-.85t-.35-.85l-.65-.65L10.5 3.5l.65.65q.8.8.8 1.9t-.8 1.9zm2 2L11.5 9.5l3.6-3.6q.35-.35.35-.875t-.35-.875l-1.6-1.6l1.05-1.05l1.6 1.6q.8.8.8 1.925t-.8 1.925zm4 4L15.5 13.5l1.6-1.6q.8-.8 1.925-.8t1.925.8l1.6 1.6l-1.05 1.05l-1.6-1.6q-.35-.35-.875-.35t-.875.35z"/></svg>',
  eco: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.25 22q-.825 0-1.662-.187t-1.713-.538q.3-3.025 1.75-5.65T13.35 11q-2.75 1.4-4.762 3.7t-2.813 5.25q-.1-.075-.187-.162L5.4 19.6q-1.175-1.175-1.787-2.625T3 13.95q0-1.7.675-3.25T5.55 7.95q2.025-2.025 5.25-2.637t9.05-.113q.45 5.975-.15 9.113t-2.6 5.137q-1.225 1.225-2.738 1.888T11.25 22"/></svg>',
  inventory2: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 22q-.825 0-1.412-.587T3 20V8.725q-.45-.275-.725-.712T2 7V4q0-.825.588-1.412T4 2h16q.825 0 1.413.588T22 4v3q0 .575-.275 1.013T21 8.724V20q0 .825-.587 1.413T19 22zM4 7h16V4H4zm5 7h6v-2H9z"/></svg>',
  pool: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 21v-2q.95 0 1.425-.5T5.3 18t1.925.5t1.425.5t1.425-.5T12 18t1.925.5t1.425.5t1.425-.5T18.7 18t1.875.5T22 19v2q-1.475 0-1.937-.5T18.7 20t-1.425.5t-1.925.5t-1.925-.5T12 20t-1.425.5t-1.925.5t-1.925-.5T5.3 20t-1.363.5T2 21m0-4.5v-2q.95 0 1.425-.5t1.875-.5t1.938.5t1.412.5q.9 0 1.425-.5T12 13.5t1.925.5t1.425.5t1.425-.5t1.925-.5t1.875.5t1.425.5v2q-1.475 0-1.937-.5t-1.363-.5t-1.388.5t-1.962.5q-1.425 0-1.937-.5T12 15.5q-.95 0-1.412.5t-1.938.5t-1.963-.5t-1.387-.5t-1.362.5T2 16.5m4.9-5.1l3.325-3.325l-1-1q-.825-.825-1.75-1.2T5.2 5.5V3q1.875 0 3.1.413T10.7 5l6.4 6.4q-.425.275-.825.438T15.35 12q-.9 0-1.425-.5T12 11t-1.925.5t-1.425.5q-.525 0-.925-.162T6.9 11.4m11.575-7.663q.725.738.725 1.763q0 1.05-.725 1.775T16.7 8t-1.775-.725T14.2 5.5q0-1.025.725-1.763T16.7 3t1.775.738"/></svg>',
  arrowForward: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.175 13H4v-2h12.175l-5.6-5.6L12 4l8 8l-8 8l-1.425-1.4z"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6.4 19L5 17.6l5.6-5.6L5 6.4L6.4 5l5.6 5.6L17.6 5L19 6.4L13.4 12l5.6 5.6l-1.4 1.4l-5.6-5.6z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m9.55 18l-5.7-5.7l1.425-1.425L9.55 15.15l9.175-9.175L20.15 7.4z"/></svg>',
  gridView: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 11V3h8v8zm0 10v-8h8v8zm10-10V3h8v8zm0 10v-8h8v8z"/></svg>',
  // KT-185: アクティビティー（作業履歴）ビュー用
  history: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21q-3.45 0-6.012-2.288T3.05 13h2.025q.35 2.6 2.313 4.3T12 19q2.925 0 4.963-2.037T19 12t-2.037-4.963T12 5q-1.725 0-3.225.8T6.25 8H9v2H3V4h2v2.35q1.275-1.6 3.113-2.475T12 3q1.875 0 3.513.713t2.85 1.925t1.925 2.85T21 12t-.712 3.513t-1.925 2.85t-2.85 1.925T12 21m2.8-4.8L11 12.4V7h2v4.6l3.2 3.2z"/></svg>',
  checkCircle: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m10.6 16.6l7.05-7.05l-1.4-1.4l-5.65 5.65l-2.85-2.85l-1.4 1.4zM12 22q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2t3.9.788t3.175 2.137T21.213 8.1T22 12t-.788 3.9t-2.137 3.175t-3.175 2.138T12 22"/></svg>',
  hub: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.875 22.125Q3 21.25 3 20t.875-2.125T6 17q.35 0 .65.075t.575.2L8.65 15.5q-.7-.775-.975-1.75T7.55 11.8l-2.025-.675q-.425.625-1.075 1T3 12.5q-1.25 0-2.125-.875T0 9.5t.875-2.125T3 6.5t2.125.875T6 9.5v.2l2.025.7q.5-.9 1.338-1.525t1.887-.8V5.9q-.975-.275-1.612-1.063T9 3q0-1.25.875-2.125T12 0t2.125.875T15 3q0 1.05-.65 1.838T12.75 5.9v2.175q1.05.175 1.888.8t1.337 1.525L18 9.7v-.2q0-1.25.875-2.125T21 6.5t2.125.875T24 9.5t-.875 2.125T21 12.5q-.8 0-1.463-.375t-1.062-1l-2.025.675q.15.975-.125 1.938T15.35 15.5l1.425 1.75q.275-.125.575-.187T18 17q1.25 0 2.125.875T21 20t-.875 2.125T18 23t-2.125-.875T15 20q0-.5.163-.962t.437-.838l-1.425-1.775Q13.15 17 11.988 17T9.8 16.425L8.4 18.2q.275.375.438.838T9 20q0 1.25-.875 2.125T6 23t-2.125-.875"/></svg>',
  // KT-158後の追加調整: EPICマーク・親から外す・移送・編集・子タスク追加・設定・ゴミ箱を指定アイコンへ変更
  stacks: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.513 13.663q-.238-.063-.463-.188l-8.45-4.6q-.275-.15-.388-.375T2.1 8t.113-.5t.387-.375l8.45-4.6q.225-.125.463-.188T12 2.275t.488.063t.462.187l8.45 4.6q.275.15.388.375t.112.5t-.112.5t-.388.375l-8.45 4.6q-.225.125-.462.188t-.488.062t-.488-.062M12 15.725l7.85-4.275q.05-.025.475-.125q.425 0 .713.288t.287.712q0 .275-.125.5t-.4.375l-7.85 4.275q-.225.125-.462.188t-.488.062t-.488-.062t-.462-.188L3.2 13.2q-.275-.15-.4-.375t-.125-.5q0-.425.288-.712t.712-.288q.125 0 .238.038t.237.087zm0 4l7.85-4.275q.05-.025.475-.125q.425 0 .713.288t.287.712q0 .275-.125.5t-.4.375l-7.85 4.275q-.225.125-.462.188t-.488.062t-.488-.062t-.462-.188L3.2 17.2q-.275-.15-.4-.375t-.125-.5q0-.425.288-.712t.712-.288q.125 0 .238.038t.237.087z"/></svg>',
  linkOff: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.625 12.775L13.85 11H15q.425 0 .713.288T16 12q0 .25-.1.45t-.275.325M20.5 21.9q-.275.275-.7.275t-.7-.275l-17-17q-.275-.275-.275-.7t.275-.7t.7-.275t.7.275l17 17q.275.275.275.7t-.275.7M7 17q-2.075 0-3.537-1.463T2 12q0-1.725 1.05-3.075t2.7-1.775L7.6 9H7q-1.25 0-2.125.875T4 12t.875 2.125T7 15h3q.425 0 .713.288T11 16t-.288.713T10 17zm2-4q-.425 0-.712-.288T8 12t.288-.712T9 11h.625l1.975 2zm9.5 2.8q-.225-.35-.162-.75t.412-.625q.575-.425.913-1.05T20 12q0-1.25-.875-2.125T17 9h-3q-.425 0-.712-.288T13 8t.288-.712T14 7h3q2.075 0 3.538 1.463T22 12q0 1.225-.562 2.288t-1.563 1.762q-.35.225-.75.163T18.5 15.8"/></svg>',
  moveItem: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.15 13H9q-.425 0-.712-.288T8 12t.288-.712T9 11h11.15l-.85-.85q-.3-.3-.288-.7t.288-.7q.3-.3.712-.312t.713.287L23.3 11.3q.3.3.3.7t-.3.7l-2.575 2.575q-.3.3-.712.288t-.713-.313q-.275-.3-.288-.7t.288-.7zM15 8V5H5v14h10v-3q0-.425.288-.712T16 15t.713.288T17 16v3q0 .825-.587 1.413T15 21H5q-.825 0-1.412-.587T3 19V5q0-.825.588-1.412T5 3h10q.825 0 1.413.588T17 5v3q0 .425-.288.713T16 9t-.712-.288T15 8"/></svg>',
  inkPen: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.275 12.475L11.525 8.7L14.3 5.95l-.725-.725L8.8 10q-.3.3-.7.3t-.7-.3t-.3-.712t.3-.713l4.75-4.75q.6-.6 1.413-.6t1.412.6l.725.725l1.25-1.25q.3-.3.713-.3t.712.3L20.7 5.625q.3.3.3.713t-.3.712zM4 21q-.425 0-.712-.288T3 20v-1.925q0-.4.15-.763t.425-.637l6.525-6.55l3.775 3.75l-6.55 6.55q-.275.275-.637.425t-.763.15z"/></svg>',
  addCard: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 19h-2q-.425 0-.712-.288T16 18t.288-.712T17 17h2v-2q0-.425.288-.712T20 14t.713.288T21 15v2h2q.425 0 .713.288T24 18t-.288.713T23 19h-2v2q0 .425-.288.713T20 22t-.712-.288T19 21zM4 12h16V8H4zm0 8q-.825 0-1.412-.587T2 18V6q0-.825.588-1.412T4 4h16q.825 0 1.413.588T22 6v5q0 .425-.288.713T21 12h-2q-2.075 0-3.537 1.463T14 17v2q0 .425-.288.713T13 20z"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m9.25 22l-.4-3.2q-.325-.125-.612-.3t-.563-.375L4.7 19.375l-2.75-4.75l2.575-1.95Q4.5 12.5 4.5 12.338v-.675q0-.163.025-.338L1.95 9.375l2.75-4.75l2.975 1.25q.275-.2.575-.375t.6-.3l.4-3.2h5.5l.4 3.2q.325.125.613.3t.562.375l2.975-1.25l2.75 4.75l-2.575 1.95q.025.175.025.338v.674q0 .163-.05.338l2.575 1.95l-2.75 4.75l-2.95-1.25q-.275.2-.575.375t-.6.3l-.4 3.2zm2.8-6.5q1.45 0 2.475-1.025T15.55 12t-1.025-2.475T12.05 8.5q-1.475 0-2.488 1.025T8.55 12t1.013 2.475T12.05 15.5"/></svg>',
  restoreFromTrash: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 21q-.825 0-1.412-.587T5 19V6q-.425 0-.712-.288T4 5t.288-.712T5 4h4q0-.425.288-.712T10 3h4q.425 0 .713.288T15 4h4q.425 0 .713.288T20 5t-.288.713T19 6v13q0 .825-.587 1.413T17 21zm4-9.15V15q0 .425.288.713T12 16t.713-.288T13 15v-3.15l.9.875q.275.275.688.275t.712-.3q.275-.275.275-.7t-.275-.7l-2.6-2.6q-.3-.3-.7-.3t-.7.3l-2.6 2.6q-.275.275-.287.688t.287.712q.275.275.688.288t.712-.263z"/></svg>',
};
// アイコン名 → <span class="ui-icon ui-icon-xxx">svg</span> のHTMLを組み立てる（extraClassで追加クラス指定可）
function iconHtml(name, extraClass = '') {
  const svg = ICONS_SVG[name];
  if (!svg) return '';
  const cls = ['ui-icon', `ui-icon-${name}`, extraClass].filter(Boolean).join(' ');
  return `<span class="${cls}" aria-hidden="true">${svg}</span>`;
}

// --- State ---
let currentBoardData = null;
let currentFilter = ''; // '' = all projects
let todayFilterActive = localStorage.getItem('todayFilterActive') === 'true';
let doneTodayOnly = localStorage.getItem('doneTodayOnly') === 'true'; // 完了カラム「本日完了だけ」表示（達成感モード）
let swimlaneEnabled = localStorage.getItem('swimlaneEnabled') === 'true'; // KT-108: レーン表示（today/thisweek/stock）ON/OFF。デフォルトOFF（押し付けない）
// KT-191: レーンの軸。'flag'=今日/今週/ストック（KT-108の従来レーン）、'project'=ワークスペース単位。
// 'project' は All Projects 選択時のみ意味を持つ（個別WS選択中はレーンが1本になるだけなので flag に自動フォールバックする）。
// 設定値そのものは保持しておき、All に戻したらワークスペース軸へ復帰させる。
let laneAxis = localStorage.getItem('laneAxis') === 'project' ? 'project' : 'flag';
// KT-108: 折りたたみ中のレーン（today/thisweek/stock）。見出しクリックでトグル、localStorageで記憶
// KT-191: ワークスペース軸のレーンは 'ws:<表示名>' というキーで同じSetに入れる（キー空間が混ざらないようプレフィクスで分ける）
let collapsedLanes = new Set();
try {
  collapsedLanes = new Set(JSON.parse(localStorage.getItem('collapsedLanes') || '[]'));
} catch { collapsedLanes = new Set(); }
// KT-108: Epicミニボードのレーン表示ON/OFFはメインボードとは別に持つ（Epicごとに記憶しない、直近の状態を1つだけ保持）。
// アイコンはpool（レーン分けボタン）で統一。calendarは「今週やる」ボタンで使用中のため被らないようにする。
let miniSwimlaneEnabled = localStorage.getItem('miniSwimlaneEnabled') === 'true';
let modalParentEpic = null; // 子タスク詳細表示中の親Epic（戻る用）
let modalEditingId = null; // KT-019: 通常/Epicモーダルで編集モード中のタスクID
let childModalEditingId = null; // KT-019: 子タスクスタックモーダルで編集モード中のタスクID
let expandedCols = new Set(); // 完了カラム等で「他N件」を展開表示中のカラムID
let expandedMiniCols = new Set(); // ミニボードの完了カラムで「他N件」展開中のカラムID
let workspaceFilterMap = null; // サーバーから取得: { workspaceKey -> projectName }
let wsDefaultFilter = ''; // URLパラメータから決まるデフォルトフィルタ（プロジェクト名）
// KT-094: 「今いるワークスペース」の恒久マーカー。wsDefaultFilterと同じ値だが、
// ユーザーがフィルタを手動で切り替えても変わらない（バッジの「ここだよ」枠・開くボタン非活性化に使う）
let homeWorkspace = '';

// --- Workspace Filter: sessionStorage + URLパラメータ ハイブリッド ---
// 優先順位: sessionStorage(ユーザー操作記憶) > URLパラメータ(ワークスペースのデフォルト) > All
const WS_FILTER_KEY = 'backlog-ws-filter'; // sessionStorage key

function getUrlWorkspaceParam() {
  const params = new URLSearchParams(window.location.search);
  return params.get('workspace') || '';
}

function getSessionFilter() {
  return sessionStorage.getItem(WS_FILTER_KEY);
}

function setSessionFilter(projectName) {
  sessionStorage.setItem(WS_FILTER_KEY, projectName);
}

/**
 * フィルタの初期値を決定する
 * - sessionStorageに値があればそれを使う（ユーザーが手動で選んだ記憶）
 * - なければ URLパラメータ → workspaceFilterMap で変換
 * - どちらもなければ '' (All Projects)
 */
function resolveInitialFilter() {
  const stored = getSessionFilter();
  if (stored !== null) return stored; // '' (All) も含めて記憶を尊重
  // sessionStorage未設定 → URLパラメータから初期値を決定
  return wsDefaultFilter;
}

/**
 * URLパラメータからデフォルトフィルタを解決する（workspaceFilterMapが必要）
 */
function resolveWsDefault(filterMap) {
  const wsParam = getUrlWorkspaceParam();
  if (!wsParam || !filterMap) return '';
  const key = wsParam.toLowerCase();
  return filterMap[key] || '';
}

// --- Settings (persisted to localStorage) ---
function loadSettings() {
  try {
    const raw = localStorage.getItem('backlog-dashboard-settings');
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

function saveSettings(settings) {
  localStorage.setItem('backlog-dashboard-settings', JSON.stringify(settings));
}

function applySettings() {
  const settings = loadSettings();
  const theme = settings.theme || 'dark';
  const accent = settings.accent || '#7c8fff';

  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.setProperty('--accent', accent);

  themeSelectEl.value = theme;
  settingsThemeEl.value = theme;
  settingsAccentEl.value = accent;
}

// --- Theme & Settings UI ---
themeSelectEl.addEventListener('change', () => {
  const settings = loadSettings();
  settings.theme = themeSelectEl.value;
  saveSettings(settings);
  applySettings();
});

settingsBtn.addEventListener('click', () => {
  settingsOverlay.classList.add('settings-visible');
});

settingsClose.addEventListener('click', () => {
  settingsOverlay.classList.remove('settings-visible');
});

settingsOverlay.addEventListener('click', (e) => {
  if (e.target === settingsOverlay) settingsOverlay.classList.remove('settings-visible');
});

settingsThemeEl.addEventListener('change', () => {
  const settings = loadSettings();
  settings.theme = settingsThemeEl.value;
  saveSettings(settings);
  applySettings();
});

settingsAccentEl.addEventListener('input', () => {
  const settings = loadSettings();
  settings.accent = settingsAccentEl.value;
  saveSettings(settings);
  applySettings();
});

// --- Project Filter ---
projectFilterEl.addEventListener('change', () => {
  currentFilter = projectFilterEl.value;
  setSessionFilter(currentFilter); // ユーザー操作を記憶
  if (currentBoardData) renderBoard(currentBoardData);
});

// ワークスペースバッジクリック → フィルタ連携（トグル対応）
const projectBadgesEl = document.getElementById('project-badges');
if (projectBadgesEl) {
  projectBadgesEl.addEventListener('click', (e) => {
    const badge = e.target.closest('.proj-badge');
    if (!badge) return;
    const proj = badge.dataset.project;
    currentFilter = (currentFilter === proj) ? '' : proj; // 同じバッジ再クリックで解除
    projectFilterEl.value = currentFilter;
    setSessionFilter(currentFilter);
    if (currentBoardData) renderBoard(currentBoardData);
  });
}

// --- Today Filter ---
const todayFilterBtn = document.getElementById('today-filter-btn');
const todayPinCountEl = document.getElementById('today-pin-count');
if (todayFilterActive) todayFilterBtn.classList.add('filter-active');
todayFilterBtn.addEventListener('click', () => {
  todayFilterActive = !todayFilterActive;
  localStorage.setItem('todayFilterActive', todayFilterActive);
  todayFilterBtn.classList.toggle('filter-active', todayFilterActive);
  if (currentBoardData) renderBoard(currentBoardData);
});

// --- KT-108: Swimlane Toggle (today / thisweek / stock) ---
// --- KT-191: 軸セレクト（今日・今週・ストック / ワークスペース）を併設 ---
const swimlaneToggleBtn = document.getElementById('swimlane-toggle-btn');
const laneAxisSelectEl = document.getElementById('lane-axis-select');
if (swimlaneEnabled) swimlaneToggleBtn.classList.add('filter-active');
swimlaneToggleBtn.addEventListener('click', () => {
  swimlaneEnabled = !swimlaneEnabled;
  localStorage.setItem('swimlaneEnabled', swimlaneEnabled);
  swimlaneToggleBtn.classList.toggle('filter-active', swimlaneEnabled);
  syncLaneAxisUI();
  if (currentBoardData) renderBoard(currentBoardData);
});

if (laneAxisSelectEl) {
  laneAxisSelectEl.value = laneAxis;
  laneAxisSelectEl.addEventListener('change', () => {
    laneAxis = laneAxisSelectEl.value === 'project' ? 'project' : 'flag';
    localStorage.setItem('laneAxis', laneAxis);
    if (currentBoardData) renderBoard(currentBoardData);
  });
}

/**
 * KT-191: 実際に使うレーン軸を返す。
 * ワークスペース軸は All Projects のときだけ有効（個別WS選択中はレーンが1本になるだけなので flag に落とす）。
 * @returns {'flag'|'project'}
 */
function effectiveLaneAxis() {
  return (laneAxis === 'project' && !currentFilter) ? 'project' : 'flag';
}

/**
 * KT-191: 軸セレクトの表示状態を現在の設定に合わせる。
 * - レーン表示OFFのときは軸セレクト自体を隠す（使えない選択肢を見せない）
 * - 個別ワークスペース選択中は「ワークスペース」を選べなくする（選択済みなら表示は flag にフォールバックする）
 */
function syncLaneAxisUI() {
  if (!laneAxisSelectEl) return;
  laneAxisSelectEl.hidden = !swimlaneEnabled;
  const projectOpt = laneAxisSelectEl.querySelector('option[value="project"]');
  if (projectOpt) {
    const disabled = !!currentFilter;
    projectOpt.disabled = disabled;
    projectOpt.textContent = disabled ? 'ワークスペース（All Projects時のみ）' : 'ワークスペース';
  }
  // 設定値は保持したまま、表示は実効値に合わせる（Allに戻したときワークスペース軸へ自然に復帰する）
  laneAxisSelectEl.value = effectiveLaneAxis();
}

function updateProjectFilter(projects) {
  const current = currentFilter; // currentFilter を使う（sessionStorage/URL由来の値を反映）
  projectFilterEl.innerHTML = '<option value="">All Projects</option>';
  for (const p of projects) {
    const opt = document.createElement('option');
    opt.value = p;
    opt.textContent = p;
    projectFilterEl.appendChild(opt);
  }
  projectFilterEl.value = current;
}

// --- WebSocket ---
let ws;
let reconnectTimer;

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${location.host}`);

  ws.addEventListener('open', () => {
    setStatus('connected', 'live');
    if (reconnectTimer) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }
  });

  ws.addEventListener('message', (event) => {
    try {
      const data = JSON.parse(event.data);
      currentBoardData = data;

      // workspaceFilterMap を反映
      // KT-175: 以前は初回受信時のみ取り込んでいたため、ダッシュボードを開いた後に
      // ワークスペースがconfigへ登録されても ?workspace= が解決できず「ここだよ」が付かなかった。
      // マップ自体は毎回最新に差し替え、未解決だった場合のみ再解決する。
      if (data.workspaceFilterMap) {
        const isFirstMap = !workspaceFilterMap;
        workspaceFilterMap = data.workspaceFilterMap;
        if (isFirstMap) {
          wsDefaultFilter = resolveWsDefault(workspaceFilterMap);
          homeWorkspace = wsDefaultFilter; // KT-094: URLの?workspace=で開いたWSを「ここ」として固定記憶
          // 初期フィルタを適用（sessionStorage優先）
          currentFilter = resolveInitialFilter();
        } else if (!homeWorkspace) {
          // 開いた時点ではconfig未登録で解決できなかったケース。登録された瞬間に「ここ」を確定させる。
          const resolved = resolveWsDefault(workspaceFilterMap);
          if (resolved) {
            wsDefaultFilter = resolved;
            homeWorkspace = resolved;
            // ユーザーがまだ手動でフィルタを触っていない時だけ自動で寄せる（操作の記憶を尊重）
            if (getSessionFilter() === null) currentFilter = resolved;
          }
        }
      }

      if (data.projects) updateProjectFilter(data.projects);
      renderBoard(currentBoardData);
      handleConfigNotice(data.configNotice); // KT-175: config再読込のお知らせをステータスバーに流す
      refreshModalIfOpen();
    } catch (e) {
      console.error('[app] Failed to parse message:', e);
    }
  });

  ws.addEventListener('close', () => {
    setStatus('disconnected', 'reconnecting...');
    scheduleReconnect();
  });

  ws.addEventListener('error', () => {
    ws.close();
  });
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setInterval(() => {
    connect();
  }, 3000);
}

function setStatus(cls, text) {
  statusEl.className = `status ${cls}`;
  statusEl.textContent = text;
}

// KT-132: 実行中スピナーのHTMLを生成する。クリックで停止できるボタンとしても機能する
// （実行中のタスクにしか表示されないため、クリック＝常に「止める」操作になる）。
function buildSpinnerHtml(item, isChild, extraClass = '') {
  if (!item.running) return '';
  const cls = 'running-spinner running-spinner-btn' + (extraClass ? ' ' + extraClass : '');
  return `<span class="${cls}" data-task-id="${escapeAttr(item.id || '')}" data-is-child="${isChild ? 'true' : 'false'}" data-title="${escapeAttr(item.title || '')}" title="クリックで実行中を止める"></span>`;
}

// KT-141: GitLab issue番号バッジ（アイコン＋#番号）。クリックで新規タブでissueを開く。
// issue URLは currentBoardData.gitlabProjectInfo[projectName] のhost/projectPathから組み立てる
// （issue番号だけタスク側に保持し、URL自体はプロジェクト設定側の最新値を使う。KT-139の方針通り）。
function buildGitlabIssueBadgeHtml(item) {
  if (!item.gitlabIssue) return '';
  const info = currentBoardData && currentBoardData.gitlabProjectInfo && currentBoardData.gitlabProjectInfo[item.project];
  if (!info) return ''; // GitLab連携未設定/設定解除済みのプロジェクトではリンクを組み立てられない
  const url = `${info.host}/${info.projectPath}/-/issues/${encodeURIComponent(item.gitlabIssue)}`;
  return `<a class="card-tag gitlab-issue-badge" href="${escapeAttr(url)}" target="_blank" rel="noopener" title="GitLabで開く（#${escapeAttr(item.gitlabIssue)}）" onclick="event.stopPropagation()"><img src="gitlab-icon.svg" alt="" class="gitlab-icon-inline"> #${escapeHtml(item.gitlabIssue)}</a>`;
}

// KT-162: Redmineチケット番号バッジ（アイコン＋#番号）。クリックで新規タブでチケット画面を開く。
// buildGitlabIssueBadgeHtml（KT-141）と同じ設計。URLは currentBoardData.redmineProjectInfo[projectName]
// のhostから組み立てる（チケット番号だけタスク側に保持し、URL自体はプロジェクト設定側の最新値を使う）。
function buildRedmineIssueBadgeHtml(item) {
  if (!item.redmineIssue) return '';
  const info = currentBoardData && currentBoardData.redmineProjectInfo && currentBoardData.redmineProjectInfo[item.project];
  if (!info) return ''; // Redmine連携未設定/設定解除済みのプロジェクトではリンクを組み立てられない
  const url = `${info.host}/issues/${encodeURIComponent(item.redmineIssue)}`;
  return `<a class="card-tag redmine-issue-badge" href="${escapeAttr(url)}" target="_blank" rel="noopener" title="Redmineで開く（#${escapeAttr(item.redmineIssue)}）" onclick="event.stopPropagation()"><img src="redmine-icon.svg" alt="" class="gitlab-icon-inline"> #${escapeHtml(item.redmineIssue)}</a>`;
}

// KT-108: メインボードのカード1枚を構築する（レーン分割の有無に関わらず共通で使う）
function buildCardElement(item, col, isCompact) {
  const fields = col.visibleFields || ['id', 'title', 'badge', 'project', 'category', 'completedDate'];
  const card = document.createElement('div');
  card.className = 'card' + (isCompact ? ' card-compact' : '');
  const isEpic = item.childrenTotal > 0;
  if (isEpic) card.classList.add('card-epic');
  card.dataset.project = item.project;
  if (item.lane) card.dataset.lane = item.lane;
  // KT-128: DnDでの「親につける」判定に使う（Epicは付け先/対象いずれにもできないガード）
  card.dataset.isEpic = isEpic ? 'true' : 'false';
  card.dataset.status = item.status || '';

  if (item.id && item.id !== '-') {
    card.dataset.taskId = item.id;
    // KT-079 論点3: 完了カラムに統合表示するh4子カードはビュー専用（ドラッグ不可）。
    // h3扱いのDnDで並べ替え/ステータス変更が誤動作するのを防ぐ。クリック/親リンク/ハイライトは有効。
    if (!item.isChild) {
      setupDragAndDrop(card, item, col.id, false);
    }
  }

  card.classList.add('card-clickable');
  setupCardClick(card, item);

  // 今日やるフラグ（Epic: 子の集約、単発: 自身のフラグ）
  const hasTodayFlag = isEpic ? (item.todayCount > 0) : item.todayFlag;
  if (hasTodayFlag) card.classList.add('card-today');

  // KT-054: 実行中カードの強調（カード全体グロー点滅、B案）
  if (item.running) card.classList.add('is-running');

  const showField = (name) => fields.includes(name);

  const id = (showField('id') && item.id && item.id !== '-') ? item.id : '';
  const completedDate = (showField('completedDate') && item.completedDate) ? `<span class="card-tag">${item.completedDate}</span>` : '';
  const category = (showField('category') && item.category && item.category !== '-') ? `<span class="card-tag category">${item.category}</span>` : '';

  // GitHub風ピルバッジ
  let badge = '';
  if (showField('badge') && item.childrenTotal) {
    const allDone = item.childrenDone === item.childrenTotal;
    const badgeClass = allDone ? 'badge-done' : '';
    badge = `<span class="card-badge ${badgeClass}"><span class="badge-num">${item.childrenDone}</span><span class="badge-den">/${item.childrenTotal}</span></span>`;
  }

  // 起源マーク
  const originIcon = item.origin === 'kiro' ? `<span class="origin-mark" title="Kiro">${iconHtml('smartToy')}</span>`
    : item.origin === 'user' ? `<span class="origin-mark" title="User">${iconHtml('person')}</span>` : '';

  // 実行中スピナー（KT-132: クリックで停止できる）
  const spinnerHtml = buildSpinnerHtml(item, !!item.isChild);

  // Epicハブアイコン（子タスクを束ねる親タスクの目印）
  const epicIcon = isEpic ? `<span class="epic-icon" title="親タスク（子タスクを束ねるEpic）">${iconHtml('stacks')}</span>` : '';

  // 親EPICインライン表示（KT-072）: IDと同じ行に「｜ 親番号（親タイトル…）」を並べる。
  // クリックで親EPICボードを開き、対象の子タスクを一時ハイライトする（下でイベント付与）。
  let parentInlineHtml = '';
  if (showField('parent') && item.parentId) {
    const fullTitle = '親EPIC ' + item.parentId + (item.parentTitle ? '（' + item.parentTitle + '）' : '') + ' を開く';
    const parentTitleSpan = item.parentTitle ? `<span class="parent-title">（${escapeHtml(item.parentTitle)}）</span>` : '';
    parentInlineHtml = `<span class="card-parent" data-parent-id="${escapeHtml(item.parentId)}" data-child-id="${escapeHtml(item.id || '')}" title="${escapeHtml(fullTitle)}">` +
      `<span class="parent-sep">｜</span><span class="parent-icon">${iconHtml('stacks')}</span><span class="parent-id">${escapeHtml(item.parentId)}</span>${parentTitleSpan}</span>`;
  }

  const idHtml = id ? `<div class="card-id">${spinnerHtml}${epicIcon}<span>${id}</span>${parentInlineHtml}${badge}${originIcon}</div>` : (badge || originIcon || epicIcon || parentInlineHtml ? `<div class="card-id">${spinnerHtml}${epicIcon}${parentInlineHtml}${badge}${originIcon}</div>` : '');
  const titleHtml = showField('title') ? `<div class="card-title">${escapeHtml(item.title)}</div>` : '';
  const projectTag = showField('project') ? `<span class="card-tag project">${escapeHtml(item.project)}</span>` : '';
  const artifactIndicator = (item.artifacts && item.artifacts.length > 0) ? `<span class="card-tag artifact-indicator" title="成果物あり">${iconHtml('attachFile')}</span>` : '';
  const gitlabBadge = buildGitlabIssueBadgeHtml(item);
  const redmineBadge = buildRedmineIssueBadgeHtml(item);
  const metaParts = [projectTag, category, artifactIndicator, gitlabBadge, redmineBadge, completedDate].filter(Boolean);
  const metaHtml = metaParts.length > 0 ? `<div class="card-meta">${metaParts.join('')}</div>` : '';

  // ピンボタン（完了カラムには不要）
  let pinHtml = '';
  // 今週やるボタン（KT-108。完了カラムには不要）
  let thisWeekHtml = '';
  if (!isCompact && item.id && item.id !== '-') {
    if (isEpic) {
      // Epic: 子の集約表示。ピンn（一括操作ボタン）
      const pinActive = item.todayCount > 0;
      const pinLabel = iconHtml('pin') + (pinActive ? `<span class="pin-count">${item.todayCount}</span>` : '');
      pinHtml = `<button class="today-pin-btn${pinActive ? ' pin-active' : ''}" data-task-id="${item.id}" data-is-child="false" title="今日やる（一括）">${pinLabel}</button>`;
      const weekActive = item.thisWeekCount > 0;
      const weekLabel = iconHtml('calendar') + (weekActive ? `<span class="pin-count">${item.thisWeekCount}</span>` : '');
      thisWeekHtml = `<button class="thisweek-pin-btn${weekActive ? ' pin-active' : ''}" data-task-id="${item.id}" data-is-child="false" title="今週やる（一括）">${weekLabel}</button>`;
    } else {
      // 単発タスク: 通常トグル
      pinHtml = `<button class="today-pin-btn${item.todayFlag ? ' pin-active' : ''}" data-task-id="${item.id}" data-is-child="false" title="今日やる">${iconHtml('pin')}</button>`;
      thisWeekHtml = `<button class="thisweek-pin-btn${item.thisWeekFlag ? ' pin-active' : ''}" data-task-id="${item.id}" data-is-child="false" title="今週やる">${iconHtml('calendar')}</button>`;
    }
  }

  // 削除ボタン（KT-096。完了カラムには不要）。Epicで有効な子が残っている場合は非活性。
  let deleteHtml = '';
  if (!isCompact && item.id && item.id !== '-') {
    const blockedByChildren = isEpic && (item.activeChildrenCount || 0) > 0;
    const title = blockedByChildren ? '子タスクが残っているため削除できません' : '削除する';
    deleteHtml = `<button class="delete-task-btn${blockedByChildren ? ' delete-disabled' : ''}" data-task-id="${item.id}" data-is-child="false" data-title="${escapeHtml(item.title)}" ${blockedByChildren ? 'disabled' : ''} title="${escapeHtml(title)}">${iconHtml('restoreFromTrash')}</button>`;
  }

  card.innerHTML = `${pinHtml}${thisWeekHtml}${deleteHtml}${idHtml}${titleHtml}${metaHtml}`;
  return card;
}

// KT-172: フッターの実行中ステータスバーを描画する。
// 親タスク(EPIC)自身は対象外（サーバー側のrunningTasksが既に子タスク/単発タスクのみに絞っている）。
// クリックすると該当タスクの詳細を開く（子タスクは親EPICを開いて一時ハイライト、既存のKT-072資産を再利用）。
function renderRunningStatusbar(runningTasks) {
  if (!runningStatusbarListEl) return;
  // KT-175: お知らせを流している間は上書きしない（表示し終わったらこの関数で元に戻る）
  if (Date.now() < statusbarFlashUntil) return;
  if (!runningTasks || runningTasks.length === 0) {
    runningStatusbarListEl.innerHTML = '<span class="running-statusbar-empty">実行中のタスクはありません</span>';
    return;
  }
  runningStatusbarListEl.innerHTML = runningTasks.map(t => {
    const spinner = '<span class="running-spinner"></span>';
    const titleAttr = escapeAttr(`[${t.id}] ${t.title || ''}`);
    return `<span class="running-statusbar-item" data-task-id="${escapeAttr(t.id)}" data-is-child="${t.isChild ? 'true' : 'false'}" data-parent-id="${escapeAttr(t.parentId || '')}" title="${titleAttr}">` +
      `${spinner}<span class="running-statusbar-id">${escapeHtml(t.id)}</span><span class="running-statusbar-title">${escapeHtml(t.title || '')}</span></span>`;
  }).join('');
}

// --- KT-175: ステータスバーに一時的なお知らせを流す ---
// config.json のホットリロードは基本「黙って反映」だが、ワークスペースの増減のような
// 気づきたい変化だけはフッターに数秒流して、流し終わったら元の実行中表示に戻す。
let statusbarFlashUntil = 0; // この時刻まではrenderRunningStatusbarの描画を抑止する
let statusbarFlashTimer = null;
let lastConfigNoticeTs = null; // 同じお知らせを再表示しないための既読マーカー
let configNoticeReady = false; // 最初のボード受信を既読の基準点にするためのフラグ

function flashStatusbar(text, isWarn = false, ms = 6000) {
  if (!runningStatusbarListEl) return;
  statusbarFlashUntil = Date.now() + ms;
  runningStatusbarListEl.innerHTML =
    `<span class="statusbar-flash${isWarn ? ' statusbar-flash-warn' : ''}">${escapeHtml(text)}</span>`;
  if (statusbarFlashTimer) clearTimeout(statusbarFlashTimer);
  statusbarFlashTimer = setTimeout(() => {
    statusbarFlashTimer = null;
    statusbarFlashUntil = 0;
    renderRunningStatusbar((currentBoardData && currentBoardData.runningTasks) || []);
  }, ms);
}

/**
 * サーバーから届いたconfig再読込のお知らせを処理する（KT-175）。
 * 初回受信分は「ページを開く前に起きた出来事」なので既読扱いにして流さない。
 */
function handleConfigNotice(notice) {
  const ts = (notice && notice.ts) || null;
  // 最初のボード受信時点の状態を既読の基準にする。
  // お知らせが無い(null)場合もここで基準点を確定させないと、次に届いた本物のお知らせを
  // 「初回だから」と飲み込んでしまう（実装時にこれで一度ハマった）。
  if (!configNoticeReady) {
    configNoticeReady = true;
    lastConfigNoticeTs = ts;
    return;
  }
  if (!ts || ts === lastConfigNoticeTs) return;
  lastConfigNoticeTs = ts;

  if (notice.error) {
    flashStatusbar('config.jsonを読めなかったよ（前の設定のまま動いてる）', true);
    return;
  }
  const parts = [];
  if (notice.added && notice.added.length) parts.push(`ワークスペース追加: ${notice.added.join(', ')}`);
  if (notice.removed && notice.removed.length) parts.push(`ワークスペース削除: ${notice.removed.join(', ')}`);
  if (notice.restartRequired && notice.restartRequired.length) {
    parts.push(`${notice.restartRequired.join(' / ')} の変更は再起動が必要だよ`);
  }
  if (parts.length === 0) return;
  const isWarn = !!(notice.restartRequired && notice.restartRequired.length);
  flashStatusbar(`設定を再読込したよ ／ ${parts.join(' ／ ')}`, isWarn);
}

if (runningStatusbarListEl) {
  runningStatusbarListEl.addEventListener('click', (e) => {
    const item = e.target.closest('.running-statusbar-item');
    if (!item) return;
    const taskId = item.dataset.taskId;
    const isChild = item.dataset.isChild === 'true';
    const parentId = item.dataset.parentId;
    if (isChild && parentId) {
      const epic = findItemById(parentId);
      if (epic) {
        openEpicWithHighlight(epic, taskId);
        return;
      }
    }
    const task = findItemById(taskId);
    if (task) openCardDetail(task);
  });
}

// KT-172: ヘッダーと同様、フッターの実測高さをCSS変数--statusbar-hに反映する
// （ボードのpadding-bottomがフッターに隠れないよう追従させる）。
if (runningStatusbarEl) {
  const updateStatusbarHeight = () => {
    const h = runningStatusbarEl.getBoundingClientRect().height;
    if (h > 0) document.documentElement.style.setProperty('--statusbar-h', h + 'px');
  };
  updateStatusbarHeight();
  if (window.ResizeObserver) {
    new ResizeObserver(updateStatusbarHeight).observe(runningStatusbarEl);
  } else {
    window.addEventListener('resize', updateStatusbarHeight);
  }
}

// --- Render: Board ---
let lastBoardData = null;
function renderBoard(data) {
  lastBoardData = data;
  boardEl.innerHTML = '';

  // KT-133: 「今日やる」ピンの総数をヘッダーのピンボタン横に表示
  if (todayPinCountEl) {
    const count = data.todayPinCount || 0;
    todayPinCountEl.textContent = count > 0 ? String(count) : '';
  }

  // KT-172: フッターの実行中ステータスバー（親タスクEPICは表示対象外）
  renderRunningStatusbar(data.runningTasks || []);

  // プロジェクト別残タスクバッジ表示（クリックでフィルタ連携）
  const badgesEl = document.getElementById('project-badges');
  if (badgesEl && data.remainingByProject) {
    const entries = Object.entries(data.remainingByProject)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1]);
    badgesEl.innerHTML = entries.map(([proj, count]) => {
      const isActive = currentFilter === proj;
      const isDimmed = !!currentFilter && !isActive;
      // KT-094: 今いるワークスペース（?workspace=で開いた先）に恒久的な枠をつける。
      // フィルタを他WSに切り替えても「ここが自分の家」がわかるようにする。
      const isHome = !!homeWorkspace && homeWorkspace === proj;
      const cls = ['proj-badge', isActive ? 'active' : '', isDimmed ? 'dimmed' : '', isHome ? 'home' : ''].filter(Boolean).join(' ');
      const homeMark = isHome ? `<span class="proj-badge-home" title="今いるワークスペース">${iconHtml('home')}</span>` : '';
      // KT-172: 実行中タスクがあるワークスペースは、数字の代わりに回転スピナーを表示する
      // （「今いくつ実行中か」より「実行中があるかどうか」の気づきを優先。件数はホバーで確認）。
      const isRunning = !!(data.runningByProject && data.runningByProject[proj]);
      const countHtml = isRunning
        ? `<span class="proj-badge-count proj-badge-running" title="実行中のタスクがあります"><span class="proj-badge-spinner"></span></span>`
        : `<span class="proj-badge-count">${count}</span>`;
      return `<span class="${cls}" data-project="${escapeHtml(proj)}">${homeMark}${proj}${countHtml}</span>`;
    }).join('');
  }

  // KT-108(v2): 列(ステータス)ごとの下ごしらえ（フィルタ・limit計算）を先に済ませ、
  // その後で「フラット表示」か「Redmine風マトリクス表示」かをまとめて決める。
  const colMetas = data.columns.map(col => {
    const isCompact = col.compact || false;

    let items = col.items;
    if (currentFilter) {
      items = items.filter(item => item.project === currentFilter);
    }
    if (todayFilterActive) {
      if (isCompact) {
        // KT-134: 完了カラムは「ピンが付いていたか」ではなく「今日完了したか」で判定する（案B）。
        // 完了時にtodayFlagは自動解除されるため、そのまま同条件で絞ると
        // 今日ピンを立てて今日完了させたタスクまで消えてしまう。
        const todayStrForPin = getTodayJST();
        items = items.filter(item => item.completedDate === todayStrForPin);
      } else {
        items = items.filter(item => item.todayFlag || item.todayCount > 0);
      }
    }
    const doneTodayActive = isCompact && doneTodayOnly;
    if (doneTodayActive) {
      const todayStr = getTodayJST();
      items = items.filter(item => item.completedDate === todayStr);
    }

    const defaultLimit = col.limit || null;
    const limitKey = 'colLimit_' + col.id;
    const currentLimit = defaultLimit ? parseInt(localStorage.getItem(limitKey) || defaultLimit, 10) : null;
    const totalBeforeLimit = items.length;
    const isExpanded = expandedCols.has(col.id);
    let hiddenCount = 0;
    if (currentLimit && totalBeforeLimit > currentLimit && !(isCompact && isExpanded) && !doneTodayActive) {
      hiddenCount = totalBeforeLimit - currentLimit;
      items = items.slice(0, currentLimit);
    }

    return { col, isCompact, items, doneTodayActive, currentLimit, totalBeforeLimit, isExpanded, hiddenCount };
  });

  // 列ヘッダー（ラベル・件数/limit・today達成トグル・＋ボタン）のHTMLを共通生成
  function buildColumnHeaderHtml(meta) {
    const { col, isCompact, items, doneTodayActive, currentLimit, totalBeforeLimit } = meta;
    const doneTodayToggleHtml = isCompact
      ? `<button class="done-today-btn${doneTodayOnly ? ' filter-active' : ''}" data-col-id="${col.id}" title="本日完了分のみ表示（達成感モード）">${iconHtml('celebration')} 今日</button>`
      : '';
    let countAreaHtml;
    if (doneTodayActive) {
      countAreaHtml = `<span class="count done-today-count">${iconHtml('celebration')} ${items.length}</span>`;
    } else if (currentLimit) {
      countAreaHtml = `<input type="number" class="limit-input" value="${currentLimit}" min="1" max="${totalBeforeLimit}" data-col-id="${col.id}" title="表示件数 (全${totalBeforeLimit}件)">
               <span class="count-total">/ ${totalBeforeLimit}</span>`;
    } else {
      countAreaHtml = `<span class="count">${items.length}</span>`;
    }
    return `
      <span>${col.label}</span>
      <div class="column-header-right">
        ${doneTodayToggleHtml}
        ${countAreaHtml}
        ${!isCompact ? `<button class="add-task-btn" data-col-id="${col.id}" data-col-status="${col.match[0]}" title="タスク追加">+</button>` : ''}
      </div>
    `;
  }

  // 完了カラム等（compact）は今まで通り「フラット表示」の.columnとして描画（レーン分割の対象外）
  function renderFlatColumn(meta) {
    const { col, isCompact, items, doneTodayActive, currentLimit, totalBeforeLimit, isExpanded, hiddenCount } = meta;
    const colEl = document.createElement('div');
    colEl.className = 'column' + (isCompact ? ' column-compact' : '');
    colEl.innerHTML = `
      <div class="column-header">${buildColumnHeaderHtml(meta)}</div>
      <div class="column-body"></div>
    `;
    const body = colEl.querySelector('.column-body');
    setupDropZone(body, col.id, col.match, false, null);
    for (const item of items) {
      body.appendChild(buildCardElement(item, col, isCompact));
    }

    if (isCompact && doneTodayActive) {
      if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'done-today-empty';
        empty.innerHTML = `<span class="done-today-empty-emoji">${iconHtml('eco')}</span><span>今日の達成はまだないよ<br>ひとつ片付けてこ！</span>`;
        body.appendChild(empty);
      }
    } else if (isCompact) {
      if (hiddenCount > 0) {
        const summary = document.createElement('div');
        summary.className = 'card card-compact card-summary';
        summary.innerHTML = `<span class="summary-label">他 ${hiddenCount} 件</span><span class="summary-chevron">▾</span>`;
        summary.title = 'クリックで全件表示';
        summary.addEventListener('click', () => {
          expandedCols.add(col.id);
          renderBoard(lastBoardData);
        });
        body.appendChild(summary);
      } else if (isExpanded && currentLimit && totalBeforeLimit > currentLimit) {
        const collapse = document.createElement('div');
        collapse.className = 'card card-compact card-summary card-summary-collapse';
        collapse.innerHTML = `<span class="summary-label">折りたたむ</span><span class="summary-chevron">▴</span>`;
        collapse.title = 'クリックで折りたたむ';
        collapse.addEventListener('click', () => {
          expandedCols.delete(col.id);
          renderBoard(lastBoardData);
        });
        body.appendChild(collapse);
      }
    }
    return colEl;
  }

  // KT-108: 今日/今週/ストック軸のレーン定義。
  // KT-191: レーン軸を差し替えられるよう { key, collapseKey, label, match } の形に統一した
  // （どのカードがそのレーンに属するかは match で判定する。以前は it.lane との直接比較だった）。
  const FLAG_LANE_DEFS = [
    { key: 'today', collapseKey: 'today', label: `${iconHtml('pin')} today`, match: (it) => (it.lane || 'stock') === 'today' },
    { key: 'thisweek', collapseKey: 'thisweek', label: `${iconHtml('calendar')} thisweek`, match: (it) => (it.lane || 'stock') === 'thisweek' },
    { key: 'stock', collapseKey: 'stock', label: `${iconHtml('inventory2')} stock`, match: (it) => (it.lane || 'stock') === 'stock' },
  ];

  /**
   * KT-191: ワークスペース単位のレーン定義を作る（All Projects のときだけ使う）。
   * - レーンはマトリクスに実際にカードが出ているワークスペースだけ作る（0件のWSで行が増えるのを防ぐ）
   * - 並び順: Inbox（未分類）→ 今いるワークスペース → 残タスク数の多い順（バッジの並びと揃える）。
   *   Inbox は「まずここを見て、どのワークスペースへ振り分けるか決める」起点なので最優先で先頭に置く
   * @param {Array} matrixMetas - 完了カラムを除いた列メタ
   * @returns {Array<{key:string,collapseKey:string,label:string,match:Function,project:string,isHome:boolean,isInbox:boolean}>}
   */
  function buildProjectLaneDefs(matrixMetas) {
    const present = new Set();
    for (const m of matrixMetas) {
      for (const it of m.items) {
        if (it.project) present.add(it.project);
      }
    }
    const remaining = data.remainingByProject || {};
    // inboxProject はサーバーが config の file === 'inbox' から解決して返す。
    // サーバー未再起動などで届かない場合は workspaceFilterMap の 'inbox' キー（file名由来）で代替する。
    const inboxName = data.inboxProject || (workspaceFilterMap && workspaceFilterMap['inbox']) || '';
    const sorted = [...present].sort((a, b) => {
      if (inboxName) {
        if (a === inboxName) return -1;
        if (b === inboxName) return 1;
      }
      if (homeWorkspace) {
        if (a === homeWorkspace) return -1;
        if (b === homeWorkspace) return 1;
      }
      const diff = (remaining[b] || 0) - (remaining[a] || 0);
      return diff !== 0 ? diff : a.localeCompare(b);
    });
    return sorted.map(proj => {
      const isInbox = !!inboxName && inboxName === proj;
      const isHome = homeWorkspace === proj;
      // Inboxは受信箱アイコン、今いるワークスペースは🏠。Inboxが自ワークスペースを兼ねることは無い想定だが、
      // 両方立った場合はInbox（振り分けの起点）の目印を優先する
      const mark = isInbox
        ? `<span class="lane-inbox-mark" title="未分類（ここから各ワークスペースへ振り分ける）">${iconHtml('inbox')}</span>`
        : isHome
          ? `<span class="lane-home-mark" title="今いるワークスペース">${iconHtml('home')}</span>`
          : '';
      return {
        key: 'ws:' + proj,
        collapseKey: 'ws:' + proj, // 折りたたみ記憶キーはフラグ軸と混ざらないよう 'ws:' プレフィクスを付ける
        label: mark + escapeHtml(proj),
        match: (it) => it.project === proj,
        project: proj,
        isHome,
        isInbox,
      };
    });
  }

  // KT-108(v2): Redmine風マトリクス（行=レーン, 列=ステータス）。完了カラムはマトリクス対象外（次で別途フラット描画）。
  // KT-191: レーン軸（flag / project）と、その軸で作ったレーン定義を受け取る。
  function renderMatrix(matrixMetas, axis, laneDefs) {
    const isProjectAxis = axis === 'project';
    const wrap = document.createElement('div');
    wrap.className = 'board-matrix' + (isProjectAxis ? ' board-matrix-project' : '');
    // ワークスペース名は today/thisweek より長いため、見出し列を広げる
    const laneColWidth = isProjectAxis ? '150px' : '90px';
    const gridCols = `${laneColWidth} repeat(${matrixMetas.length}, minmax(180px, 1fr))`;
    wrap.style.gridTemplateColumns = gridCols;

    // ヘッダー行: 左上の角(空) + 各ステータス列のヘッダー
    const corner = document.createElement('div');
    corner.className = 'matrix-corner';
    wrap.appendChild(corner);
    for (const meta of matrixMetas) {
      const header = document.createElement('div');
      header.className = 'matrix-col-header';
      header.innerHTML = buildColumnHeaderHtml(meta);
      wrap.appendChild(header);
    }

    // レーン行: 左に行見出し(today/thisweek/stock、またはワークスペース名) + 各列とのセル
    laneDefs.forEach((laneDef, laneIdx) => {
      // KT-108: レーン間の区切り線。セルのborderではなく、グリッドの行全体を横断する独立要素として1本引く
      // （1行目=ヘッダーの後、各レーンの前に挿入。1本の<hr>的な行としてgridに追加する）
      if (laneIdx > 0) {
        const divider = document.createElement('div');
        divider.className = 'matrix-lane-divider';
        divider.style.gridColumn = `1 / span ${matrixMetas.length + 1}`;
        wrap.appendChild(divider);
      }

      const isCollapsed = collapsedLanes.has(laneDef.collapseKey);
      const laneHeader = document.createElement('div');
      laneHeader.className = 'matrix-lane-header' + (isCollapsed ? ' lane-collapsed' : '') + (isProjectAxis ? ' lane-header-project' : '');
      laneHeader.dataset.lane = laneDef.key;
      if (laneDef.isHome) laneHeader.dataset.laneHome = 'true';
      if (laneDef.isInbox) laneHeader.dataset.laneInbox = 'true';
      if (laneDef.project) laneHeader.title = laneDef.project; // 見出し列に収まらない長いWS名でもホバーで読める
      const laneTotal = matrixMetas.reduce((sum, m) => sum + m.items.filter(laneDef.match).length, 0);
      laneHeader.innerHTML = `<button class="lane-collapse-toggle" data-lane="${escapeHtml(laneDef.collapseKey)}" title="${isCollapsed ? '開く' : '折りたたむ'}">${isCollapsed ? '▸' : '▾'}</button><span class="lane-label">${laneDef.label}</span><span class="lane-group-count">${laneTotal}</span>`;
      wrap.appendChild(laneHeader);

      for (const meta of matrixMetas) {
        const { col, isCompact, items } = meta;
        const cell = document.createElement('div');
        cell.className = 'matrix-cell' + (isCollapsed ? ' lane-collapsed' : '');
        cell.dataset.colId = col.id;
        cell.dataset.lane = laneDef.key;
        if (!isCollapsed) {
          const laneItems = items.filter(laneDef.match);
          // KT-191: ワークスペース軸では「レーンまたぎ」がワークスペース移送（ID再採番あり）に相当してしまうため、
          // レーン移動(moveToLane)は一切発生させない（laneKey=null）。代わりに laneProject を渡して、
          // 自ワークスペースの行以外へのドロップそのものを禁止する。同一ワークスペース行内では従来通り
          // ステータス変更・並べ替えができる。
          setupDropZone(cell, col.id, col.match, false, null, isProjectAxis ? null : laneDef.key, laneDef.project || null);
          for (const item of laneItems) {
            cell.appendChild(buildCardElement(item, col, isCompact));
          }
        }
        wrap.appendChild(cell);
      }
    });

    // レーン折りたたみボタンのイベント
    wrap.querySelectorAll('.lane-collapse-toggle').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const laneKey = btn.dataset.lane;
        if (collapsedLanes.has(laneKey)) {
          collapsedLanes.delete(laneKey);
        } else {
          collapsedLanes.add(laneKey);
        }
        localStorage.setItem('collapsedLanes', JSON.stringify([...collapsedLanes]));
        renderBoard(lastBoardData);
      });
    });

    return wrap;
  }

  const matrixMetas = colMetas.filter(m => !m.isCompact);
  const flatOnlyMetas = colMetas.filter(m => m.isCompact); // 完了カラム等。常にフラット

  // KT-191: 軸セレクトの表示状態を現在のフィルタ状況に合わせる（All以外では「ワークスペース」を選べなくする）
  syncLaneAxisUI();
  const usedAxis = effectiveLaneAxis();
  const usedLaneDefs = usedAxis === 'project' ? buildProjectLaneDefs(matrixMetas) : FLAG_LANE_DEFS;

  // KT-191: ワークスペース軸でカードが1枚もない（=レーンが0本になる）ときは、
  // 見出しだけの空マトリクスにならないようフラット表示に落とす
  if (swimlaneEnabled && matrixMetas.length > 0 && usedLaneDefs.length > 0) {
    boardEl.appendChild(renderMatrix(matrixMetas, usedAxis, usedLaneDefs));
    for (const meta of flatOnlyMetas) {
      boardEl.appendChild(renderFlatColumn(meta));
    }
  } else {
    for (const meta of colMetas) {
      boardEl.appendChild(renderFlatColumn(meta));
    }
  }

  // +ボタンのイベントリスナーを設定
  boardEl.querySelectorAll('.add-task-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openAddTaskForm(btn.dataset.colStatus, currentFilter || '', '');
    });
  });

  // 「本日完了だけ」トグルのイベントリスナー
  boardEl.querySelectorAll('.done-today-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      doneTodayOnly = !doneTodayOnly;
      localStorage.setItem('doneTodayOnly', doneTodayOnly);
      renderBoard(lastBoardData);
    });
  });

  // limit入力欄のイベントリスナー
  boardEl.querySelectorAll('.limit-input').forEach(input => {
    input.addEventListener('change', (e) => {
      const colId = e.target.dataset.colId;
      const val = parseInt(e.target.value, 10);
      if (val > 0) {
        localStorage.setItem('colLimit_' + colId, val);
        renderBoard(lastBoardData);
      }
    });
  });

  // ピンボタンのイベントリスナー
  boardEl.querySelectorAll('.today-pin-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const taskId = btn.dataset.taskId;
      const isChild = btn.dataset.isChild === 'true';
      const isActive = btn.classList.contains('pin-active');
      toggleTodayFlag(taskId, isChild, !isActive);
    });
  });

  // 今週やるボタンのイベントリスナー（KT-108）
  boardEl.querySelectorAll('.thisweek-pin-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const taskId = btn.dataset.taskId;
      const isChild = btn.dataset.isChild === 'true';
      const isActive = btn.classList.contains('pin-active');
      toggleThisWeekFlag(taskId, isChild, !isActive);
    });
  });

  // 削除ボタンのイベントリスナー（KT-096）
  boardEl.querySelectorAll('.delete-task-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (btn.disabled) return;
      const taskId = btn.dataset.taskId;
      const isChild = btn.dataset.isChild === 'true';
      const title = btn.dataset.title || taskId;
      confirmAndDeleteTask(taskId, isChild, title);
    });
  });

  // ⏹ 実行中スピナーのクリックで停止（KT-132）
  setupSpinnerStopEvents(boardEl);

  // 親EPICリンク（KT-072）: 完了カードの「親番号」クリックで親EPICボードを開き、
  // その中の対象子タスクを一時ハイライトする。カード自体のクリック(子詳細)とは分離。
  boardEl.querySelectorAll('.card-parent[data-parent-id]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const parentId = el.dataset.parentId;
      const childId = el.dataset.childId;
      const epic = findItemById(parentId);
      if (epic) {
        openEpicWithHighlight(epic, childId);
      } else {
        // KT-113: 子が全て完了したEpicはbuildBoard()で完了カラムから除外されるため、
        // ボードデータ上に存在せずfindItemByIdがnullを返す（無反応の原因）。
        // 検索パレット側（KT-066/openSearchHit）と同じ方針で、子タスク自身の
        // 単体詳細モーダルへフォールバックする。
        const child = findItemById(childId);
        if (child) openCardDetail(child);
      }
    });
  });
}

// KT-072: 親EPICボードを開き、指定した子タスクを一時ハイライトする。
// buildMiniBoard 側で pendingHighlightChildId を参照してフラッシュ演出を付ける。
let pendingHighlightChildId = null;
function openEpicWithHighlight(epic, childId) {
  pendingHighlightChildId = childId || null;
  openCardDetail(epic); // 親を通常のEpic詳細として開く → 内部で buildMiniBoard が走る
}

function buildArtifactsHtml(item) {
  if (!item.artifacts || item.artifacts.length === 0) return '';
  const workspaceMap = currentBoardData && currentBoardData.workspaceMap || {};
  const wsPath = workspaceMap[item.project] || '';
  const artifactItems = item.artifacts.map((art, idx) => {
    const escaped = escapeHtml(art);
    const fullPath = wsPath ? (wsPath + '/' + art.replace(/\\/g, '/')) : art;
    return `<li class="artifact-item"><code>${escaped}</code> <button class="artifact-copy-btn" data-path="${escapeHtml(fullPath)}" title="パスをコピー">&#128203;</button></li>`;
  }).join('');
  return `<div class="detail-section"><h4>成果物</h4><ul class="detail-artifacts">${artifactItems}</ul></div>`;
}

function setupArtifactCopyButtons(container) {
  container.querySelectorAll('.artifact-copy-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pathText = btn.dataset.path;
      navigator.clipboard.writeText(pathText).then(() => {
        btn.innerHTML = iconHtml('check');
        btn.classList.add('copied');
        setTimeout(() => { btn.innerHTML = '&#128203;'; btn.classList.remove('copied'); }, 1500);
      }).catch(() => {
        // fallback
        btn.innerHTML = iconHtml('close');
        setTimeout(() => { btn.innerHTML = '&#128203;'; }, 1500);
      });
    });
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// 属性値(value="...")に埋め込む用のエスケープ。escapeHtmlはテキストノード用で引用符を
// エスケープしないため、value属性に直接埋め込むと " を含む値で壊れる（KT-019）。
function escapeAttr(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// --- KT-019: インライン編集機能 ---
// 既存バックログ全体から抽出した分類の初期候補（decisions/KT-019.md 参照）
const CATEGORY_OPTIONS = ['テスト', 'ドキュメント', 'バグ修正', '改善', '機能追加', '作業', '設計', '調査'];

/**
 * 件名・分類・説明の編集フォームHTMLを生成する（詳細モーダル編集モード・新規作成フォーム共用）
 * @param {{title?:string, category?:string, description?:string}} values - 初期値
 * @param {string} idPrefix - フォーム内input要素のクラス衝突を避けるための接頭辞（例: 'edit', 'add'）
 */
function buildTaskFieldsFormHtml(values, idPrefix) {
  const title = values.title || '';
  const category = values.category || '';
  const description = values.description || '';
  const isKnownCategory = CATEGORY_OPTIONS.includes(category);
  const isOtherCategory = !!category && !isKnownCategory;

  const optionsHtml = CATEGORY_OPTIONS.map(c =>
    `<option value="${escapeAttr(c)}"${category === c ? ' selected' : ''}>${escapeHtml(c)}</option>`
  ).join('');

  return `
    <div class="edit-field-group">
      <label>件名</label>
      <input type="text" class="${idPrefix}-title-input" value="${escapeAttr(title)}" placeholder="件名">
    </div>
    <div class="edit-field-group">
      <label>分類</label>
      <select class="${idPrefix}-category-select">
        <option value="">（未設定）</option>
        ${optionsHtml}
        <option value="__other__"${isOtherCategory ? ' selected' : ''}>その他（自由入力）</option>
      </select>
      <input type="text" class="${idPrefix}-category-other edit-category-other" placeholder="分類を入力"
        style="display:${isOtherCategory ? 'block' : 'none'}" value="${isOtherCategory ? escapeAttr(category) : ''}">
    </div>
    <div class="edit-field-group">
      <label>説明</label>
      <textarea class="${idPrefix}-desc-input" placeholder="説明">${escapeHtml(description)}</textarea>
    </div>
  `;
}

/**
 * 分類select（その他選択時に自由入力欄を表示）のトグル動作を配線する
 */
function wireCategoryOtherToggle(container, idPrefix) {
  const select = container.querySelector(`.${idPrefix}-category-select`);
  const other = container.querySelector(`.${idPrefix}-category-other`);
  if (!select || !other) return;
  select.addEventListener('change', () => {
    const show = select.value === '__other__';
    other.style.display = show ? 'block' : 'none';
    if (show) other.focus();
  });
}

/**
 * 分類select+自由入力欄の現在値から、保存すべき分類文字列を取り出す
 */
function readCategoryValue(container, idPrefix) {
  const select = container.querySelector(`.${idPrefix}-category-select`);
  const other = container.querySelector(`.${idPrefix}-category-other`);
  if (!select) return '';
  if (select.value === '__other__') return (other && other.value.trim()) || '';
  return select.value;
}

/**
 * 詳細モーダルの編集フォーム（保存/キャンセル付き）を構築する
 * @param {object} item - タスクアイテム
 * @param {boolean} isChild - h4子タスクか
 * @returns {string} HTML
 */
function buildDetailEditFormHtml(item) {
  const fieldsHtml = buildTaskFieldsFormHtml(
    { title: item.title, category: (item.category && item.category !== '-') ? item.category : '', description: item.description || '' },
    'edit'
  );
  return `
    <div class="edit-fields" data-edit-form>
      ${fieldsHtml}
      <div class="edit-error" style="display:none"></div>
      <div class="edit-actions">
        <button type="button" class="edit-cancel-btn">キャンセル</button>
        <button type="button" class="edit-save-btn">保存</button>
      </div>
    </div>
  `;
}

/**
 * buildDetailEditFormHtml で生成したフォームにイベントを配線する。
 * @param {HTMLElement} container - フォームを含むDOM（modal-body等）
 * @param {object} item - タスクアイテム（保存成功時にtitle/category/descriptionをローカル更新）
 * @param {boolean} isChild - h4子タスクか
 * @param {(saved: boolean) => void} onDone - キャンセル/保存完了時に呼ばれる（編集モード終了→再描画をトリガーする想定）
 */
function setupDetailEditForm(container, item, isChild, onDone) {
  const form = container.querySelector('[data-edit-form]');
  if (!form) return;

  wireCategoryOtherToggle(form, 'edit');

  form.querySelector('.edit-cancel-btn').addEventListener('click', () => onDone(false));

  form.querySelector('.edit-save-btn').addEventListener('click', async () => {
    const errorEl = form.querySelector('.edit-error');
    errorEl.style.display = 'none';

    const title = form.querySelector('.edit-title-input').value.trim();
    if (!title) {
      errorEl.textContent = '件名は必須だよ';
      errorEl.style.display = 'block';
      return;
    }
    if (/[\r\n]/.test(title)) {
      errorEl.textContent = '件名に改行は入れられないよ';
      errorEl.style.display = 'block';
      return;
    }

    const category = readCategoryValue(form, 'edit');
    const description = form.querySelector('.edit-desc-input').value;

    const saveBtn = form.querySelector('.edit-save-btn');
    saveBtn.disabled = true;

    try {
      const resp = await fetch('/api/update-task', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: item.id, isChild, title, description, category }),
      });
      if (resp.ok) {
        item.title = title;
        item.category = category || '-';
        item.description = description;
        onDone(true);
      } else {
        const err = await resp.json().catch(() => ({}));
        errorEl.textContent = err.error || '保存に失敗したよ';
        errorEl.style.display = 'block';
        saveBtn.disabled = false;
      }
    } catch (e) {
      errorEl.textContent = 'ネットワークエラーだよ';
      errorEl.style.display = 'block';
      saveBtn.disabled = false;
    }
  });
}

// 本日（JST）の日付文字列 YYYY-MM-DD を返す。サーバーの完了日採番(JST)と揃える。
function getTodayJST() {
  const now = new Date();
  const jst = new Date(now.getTime() + (now.getTimezoneOffset() + 540) * 60000);
  return jst.toISOString().slice(0, 10);
}

// 詳細モーダル用の完了日時表示。完了ts(YYYY-MM-DDThh:mm:ss+09:00)があれば時刻(HH:mm)まで、
// 無ければ日付のみを返す（KT-053）。過去の完了tsなしタスクは日付のみで表示される。
function formatCompletedDetail(item) {
  if (!item.completedDate) return '';
  if (item.completedTs) {
    const m = item.completedTs.match(/T(\d{2}:\d{2})/);
    if (m) return `${item.completedDate} ${m[1]}`;
  }
  return item.completedDate;
}

// 説明テキストを適度に改行して表示用HTMLにする
function formatDescription(desc) {
  if (!desc) return '';
  // まずエスケープ
  let html = escapeHtml(desc);
  // \n はそのまま改行として表示（white-space: pre-wrapで効く）
  // 句点 (。) の後にスペースや区切りを追加（長い1行の場合）
  // → CSSの word-break + pre-wrap で自然に折り返すので、\n だけ <br> に変換
  html = html.replace(/\n/g, '<br>');
  return html;
}

// KT-110: 説明文が長い場合はスクロール枠(detail-desc-scroll)で囲んでモーダル全体のバランスを保つ。
// 枠なしの通常表示との切り替え閾値（文字数）。
const DESC_SCROLL_THRESHOLD = 200;
// EPICはミニボード分のスペースを取られて表示領域が狭いため、より少ない文字数で枠に切り替える。
const EPIC_DESC_SCROLL_THRESHOLD = 80;

// 説明セクションのHTMLを構築する（長文なら枠+スクロール、短文ならそのまま表示）
function buildDescriptionHtml(item) {
  if (!item.description) return '';
  const isLong = item.description.length > DESC_SCROLL_THRESHOLD;
  const boxClass = isLong ? ' detail-desc-scroll' : '';
  return `<div class="detail-section"><h4>説明</h4><p class="detail-desc${boxClass}">${formatDescription(item.description)}</p></div>`;
}

// KT-110: EPIC用の説明セクション。KT-064の「1行省略＋トグル展開」方式は
// クリック操作が分かりにくく統一感を欠くため廃止し、通常タスクと同じ枠+スクロール方式に統一。
// タイトル直下（epic-scrollの外）に固定表示する点はKT-064のレイアウトを継承。
function buildEpicDescriptionHtml(item) {
  if (!item.description) return '';
  const isLong = item.description.length > EPIC_DESC_SCROLL_THRESHOLD;
  const boxClass = isLong ? ' detail-desc-scroll epic-desc-box' : '';
  return `<div class="detail-section epic-desc" id="epic-desc"><h4>説明</h4><p class="detail-desc${boxClass}">${formatDescription(item.description)}</p></div>`;
}

// --- Drag & Drop ---
let dragData = null;

function setupDragAndDrop(card, item, colId, isChild = false, parentId = null) {
  card.setAttribute('draggable', 'true');
  card.classList.add('card-draggable');

  card.addEventListener('dragstart', (e) => {
    // KT-108: sourceLaneを記憶（レーン表示OFF時はnull=レーン非対象）
    // KT-128: isEpic（子を持つタスク）・completed statusは「親につける」ドラッグの対象外にするためのフラグ
    // KT-191: project（ワークスペース表示名）はワークスペース軸レーンで
    // 「自分の行以外にはドロップさせない」判定に使う
    dragData = { id: item.id, isChild, sourceColId: colId, parentId, sourceLane: item.lane || null, isEpic: (item.childrenTotal || 0) > 0, status: item.status, project: item.project || null };
    card.classList.add('card-dragging');
    // KT-190: effectAllowedに'copy'を含めておく（'copyMove'）。これによりdragover側で
    // attach候補時にdropEffect='copy'が有効になり、+付きカーソルが表示される。
    // 'move'のままだとdropEffect='copy'は仕様上矛盾として無視され、カーソルが変わらない。
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', item.id);
  });

  card.addEventListener('dragend', () => {
    card.classList.remove('card-dragging');
    dragData = null;
    document.querySelectorAll('.column-body.drop-over, .mini-col-body.drop-over, .lane-group-body.drop-over').forEach(el => el.classList.remove('drop-over'));
    document.querySelectorAll('.card-drop-above').forEach(el => el.classList.remove('card-drop-above'));
    document.querySelectorAll('.card-drop-below').forEach(el => el.classList.remove('card-drop-below'));
    document.querySelectorAll('.card-drop-attach').forEach(el => el.classList.remove('card-drop-attach'));
  });
}

// KT-108: laneKey を渡すとレーングループ単位のドロップゾーンになる（laneKey=nullはレーン非対象＝従来動作）
// KT-191: laneProject を渡すと「そのワークスペースのタスクしか受け付けないゾーン」になる
// （ワークスペース軸レーン用。レーンまたぎ＝ワークスペース移送は現状サポートしないため、ドロップ自体を止める）
function setupDropZone(bodyEl, colId, colMatch, isChildZone = false, parentId = null, laneKey = null, laneProject = null) {
  let lastDropTarget = { card: null, position: 'below' }; // dragoverで計算した最後のターゲットを保持

  /**
   * KT-191: ワークスペース軸レーンで、他ワークスペースのカードを受け付けないかどうか
   */
  function isForeignWorkspaceDrag() {
    return !!laneProject && !!dragData && dragData.project !== laneProject;
  }

  bodyEl.addEventListener('dragover', (e) => {
    // KT-191: 他ワークスペースのレーンには落とせない。
    // ここで preventDefault を呼ばないことでブラウザ標準の「ドロップ不可」カーソルになり、dropも発火しない。
    if (isForeignWorkspaceDrag()) {
      bodyEl.classList.remove('drop-over');
      clearDropIndicators(bodyEl);
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!dragData) return;

    // KT-128: 「親につける」ドラッグはメインボード（isChildZone=false）のカード同士のみ対象
    const target = getDropTarget(bodyEl, e.clientY, !isChildZone);
    lastDropTarget = target; // 記憶
    clearDropIndicators(bodyEl);
    if (target.card) {
      if (target.position === 'attach') {
        target.card.classList.add('card-drop-attach');
        // KT-190: EPIC配下に付ける候補（緑枠）の間は+付きカーソルにして「追加」を示す。
        // ネイティブD&D中のカーソルはCSSのcursorではなくdropEffectで決まるため'copy'に切り替える。
        e.dataTransfer.dropEffect = 'copy';
      } else {
        target.card.classList.add(target.position === 'above' ? 'card-drop-above' : 'card-drop-below');
      }
    }

    const sameColumn = dragData.sourceColId === colId;
    const sameLane = laneKey === null || dragData.sourceLane === laneKey;
    // attach候補の時は「別カラムへ移動する」枠ハイライトは出さない（意図が競合して見えるため）
    if ((!sameColumn || !sameLane) && target.position !== 'attach') {
      bodyEl.classList.add('drop-over');
    } else {
      bodyEl.classList.remove('drop-over');
    }
  });

  bodyEl.addEventListener('dragleave', (e) => {
    if (!bodyEl.contains(e.relatedTarget)) {
      bodyEl.classList.remove('drop-over');
      clearDropIndicators(bodyEl);
    }
  });

  bodyEl.addEventListener('drop', (e) => {
    e.preventDefault();
    bodyEl.classList.remove('drop-over');
    clearDropIndicators(bodyEl);

    if (!dragData) return;
    // KT-191: dragoverで止めているので通常ここには来ないが、念のため二重に防ぐ（誤って移送扱いにならないように）
    if (isForeignWorkspaceDrag()) return;

    // dragoverで記憶した位置を使う（drop時のclientYはブラウザで不安定なため）
    const target = lastDropTarget;

    // KT-128: カード中央ドロップ＝「親につける」。並べ替え/ステータス変更より優先して処理する
    if (target.position === 'attach' && target.card) {
      const taskId = dragData.id;
      const newParentId = target.card.dataset.taskId;
      dragData = null;
      if (taskId && newParentId && taskId !== newParentId) {
        attachTaskViaDrag(taskId, newParentId);
      }
      return;
    }

    const sameColumn = dragData.sourceColId === colId;
    const sameLane = laneKey === null || dragData.sourceLane === laneKey;

    if (sameColumn && sameLane) {
      // 同一カラム・同一レーン内: 純粋な並べ替えのみ
      const cards = Array.from(bodyEl.querySelectorAll('.card[data-task-id]'));
      const currentIds = cards.map(c => c.dataset.taskId);
      const dragId = dragData.id;
      if (!currentIds.includes(dragId)) return;

      const filteredIds = currentIds.filter(id => id !== dragId);

      let insertIdx;
      if (!target.card) {
        insertIdx = filteredIds.length;
      } else {
        const targetId = target.card.dataset.taskId;
        const targetIdx = filteredIds.indexOf(targetId);
        insertIdx = target.position === 'above' ? targetIdx : targetIdx + 1;
      }
      filteredIds.splice(insertIdx, 0, dragId);

      if (JSON.stringify(filteredIds) === JSON.stringify(currentIds)) return;
      reorderItems(filteredIds, dragData.isChild, dragData.parentId || parentId);
    } else {
      // 別カラム or 別レーンへ移動 → ステータス変更/レーン変更 + ドロップ位置での並び替え
      const dragInfo = { ...dragData };

      // ドロップ先の既存カードID配列を取得（挿入位置算出用。dragIdはまだこのbodyElには無い）
      const existingCards = Array.from(bodyEl.querySelectorAll('.card[data-task-id]'));
      const existingIds = existingCards.map(c => c.dataset.taskId);

      let insertIdx;
      if (!target.card) {
        insertIdx = existingIds.length; // 末尾
      } else {
        const targetId = target.card.dataset.taskId;
        const targetIdx = existingIds.indexOf(targetId);
        insertIdx = target.position === 'above' ? targetIdx : targetIdx + 1;
      }
      existingIds.splice(insertIdx, 0, dragInfo.id);

      const tasks = [];
      if (!sameColumn) {
        tasks.push(updateStatus(dragInfo.id, colMatch[0], dragInfo.isChild));
      }
      if (laneKey !== null && !sameLane) {
        tasks.push(moveToLane(dragInfo.id, dragInfo.isChild, laneKey));
      }
      Promise.all(tasks).then(() => {
        if (existingIds.length >= 2) {
          reorderItems(existingIds, dragInfo.isChild, dragInfo.parentId || parentId);
        }
      });
    }
    dragData = null;
  });
}

// KT-128: カード中央(上下30%を除いた中央帯)にドロップされたら「親につける」候補として扱う。
// 対象は単発タスクのみ（Epic自身は付け先/対象いずれにもできない）＝呼び出し側でガードする。
const ATTACH_ZONE_RATIO = 0.3; // 上下それぞれ30%は並べ替え、中央40%がattachゾーン

function getDropTarget(bodyEl, clientY, allowAttach = false) {
  const cards = Array.from(bodyEl.querySelectorAll('.card[data-task-id]'));
  for (const card of cards) {
    if (card.classList.contains('card-dragging')) continue;
    const rect = card.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;

    if (allowAttach && card.dataset.isEpic === 'false' && card.dataset.status !== '完了' && dragData && !dragData.isChild && !dragData.isEpic && dragData.status !== '完了' && card.dataset.taskId !== dragData.id) {
      const attachTop = rect.top + rect.height * ATTACH_ZONE_RATIO;
      const attachBottom = rect.bottom - rect.height * ATTACH_ZONE_RATIO;
      if (clientY >= attachTop && clientY <= attachBottom) {
        return { card, position: 'attach' };
      }
    }

    if (clientY < midY) return { card, position: 'above' };
  }
  const lastCard = cards.filter(c => !c.classList.contains('card-dragging')).pop();
  return lastCard ? { card: lastCard, position: 'below' } : { card: null, position: 'below' };
}

function clearDropIndicators(bodyEl) {
  bodyEl.querySelectorAll('.card-drop-above').forEach(el => el.classList.remove('card-drop-above'));
  bodyEl.querySelectorAll('.card-drop-below').forEach(el => el.classList.remove('card-drop-below'));
  bodyEl.querySelectorAll('.card-drop-attach').forEach(el => el.classList.remove('card-drop-attach'));
}

async function reorderItems(orderedIds, isChild, parentId) {
  try {
    const resp = await fetch('/api/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds, isChild, parentId }),
    });
    if (!resp.ok) {
      const err = await resp.json();
      console.error('[dnd] Reorder failed:', err.error);
    }
  } catch (e) {
    console.error('[dnd] Network error:', e);
  }
}

// KT-128: ドラッグ&ドロップで「親につける」を実行する（ボタン操作のsubmitAttachTaskと違い、
// 選択モーダルを経由せずドロップ先IDで直接確定する）
async function attachTaskViaDrag(taskId, newParentId) {
  try {
    const resp = await fetch('/api/attach-parent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, newParentId }),
    });
    const result = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      showNoticeDialog(result.error || '親につける処理に失敗したよ');
    }
    // 成功時はWebSocket broadcastでボードが再描画されるため、ここでは何もしない
  } catch (e) {
    showNoticeDialog('ネットワークエラーだよ: ' + e.message);
  }
}

async function updateStatus(taskId, newStatus, isChild) {
  try {
    const resp = await fetch('/api/update-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, newStatus, isChild }),
    });
    if (!resp.ok) {
      const err = await resp.json();
      console.error('[dnd] Update failed:', err.error);
      return;
    }
    const result = await resp.json();
    // EPICを保留にしても子タスクの進捗で上書き表示される場合、理由を通知する
    // （「なんでだっけ？」を解消するための説明。KT-保留判定）
    if (result.blockedInfo) {
      showNoticeDialog(`「保留」にしたけど、${result.blockedInfo.message}`);
    }
  } catch (e) {
    console.error('[dnd] Network error:', e);
  }
}

// --- KT-132: Running Flag Stop (実行中スピナーをクリックして止める) ---
async function toggleRunning(taskId, isChild, value, onSuccess) {
  try {
    const resp = await fetch('/api/toggle-running', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, isChild, value }),
    });
    if (resp.ok) {
      if (onSuccess) onSuccess();
    } else {
      const err = await resp.json().catch(() => ({}));
      showNoticeDialog(err.error || '実行中フラグの更新に失敗したよ');
    }
  } catch (e) {
    showNoticeDialog('ネットワークエラーだよ: ' + e.message);
  }
}

function confirmAndStopRunning(taskId, isChild, title, onSuccess) {
  showConfirmDialog(
    `「[${taskId}] ${title}」の実行中スピナーを止める？\n（ステータスは変わらないよ）`,
    () => toggleRunning(taskId, isChild, false, onSuccess),
    '止める'
  );
}

// スピナー(.running-spinner-btn)のクリックで停止確認ダイアログを出す。
// 各描画関数(renderBoard/モーダル/ミニボード)から共通で呼ばれるイベント配線。
// onSuccessが渡された場合、停止成功時にそれを呼ぶ（モーダル等でwebsocket再描画を待たず
// その場でスピナーを消すためのローカル再描画に使う）。
function setupSpinnerStopEvents(container, onSuccess) {
  container.querySelectorAll('.running-spinner-btn').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const taskId = el.dataset.taskId;
      const isChild = el.dataset.isChild === 'true';
      const title = el.dataset.title || taskId;
      if (!taskId) return;
      confirmAndStopRunning(taskId, isChild, title, onSuccess);
    });
  });
}

// --- Today Flag Toggle ---
async function toggleTodayFlag(taskId, isChild, value) {
  try {
    const resp = await fetch('/api/toggle-today', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, isChild, value }),
    });
    if (!resp.ok) {
      const err = await resp.json();
      console.error('[today] Toggle failed:', err.error);
    }
  } catch (e) {
    console.error('[today] Network error:', e);
  }
}

// --- KT-108: This-week Flag Toggle (スイムレーン用) ---
async function toggleThisWeekFlag(taskId, isChild, value) {
  try {
    const resp = await fetch('/api/toggle-thisweek', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, isChild, value }),
    });
    if (!resp.ok) {
      const err = await resp.json();
      console.error('[thisweek] Toggle failed:', err.error);
    }
  } catch (e) {
    console.error('[thisweek] Network error:', e);
  }
}

/**
 * KT-108: レーン間のD&D移動を今日やる/今週やるフラグに変換して反映する。
 * @param {string} taskId
 * @param {boolean} isChild
 * @param {'today'|'thisweek'|'stock'} lane - 移動先レーン
 */
async function moveToLane(taskId, isChild, lane) {
  if (lane === 'today') {
    await toggleTodayFlag(taskId, isChild, true);
    await toggleThisWeekFlag(taskId, isChild, false);
  } else if (lane === 'thisweek') {
    await toggleTodayFlag(taskId, isChild, false);
    await toggleThisWeekFlag(taskId, isChild, true);
  } else {
    // stock: 両方OFF
    await toggleTodayFlag(taskId, isChild, false);
    await toggleThisWeekFlag(taskId, isChild, false);
  }
}

// --- Delete Task (KT-096: 論理削除) ---
// window.confirm() はKiroの内蔵ブラウザ(Webview)ではブロックされて反応しないことがあるため、
// 自前の確認オーバーレイを使う（環境非依存で確実に動く）。
let confirmDialogEl = null;
function getOrCreateConfirmDialog() {
  if (confirmDialogEl) return confirmDialogEl;
  confirmDialogEl = document.createElement('div');
  confirmDialogEl.className = 'confirm-overlay';
  confirmDialogEl.innerHTML = `
    <div class="confirm-box">
      <p class="confirm-message"></p>
      <div class="confirm-actions">
        <button type="button" class="confirm-cancel-btn">キャンセル</button>
        <button type="button" class="confirm-ok-btn">削除する</button>
      </div>
    </div>
  `;
  document.body.appendChild(confirmDialogEl);
  confirmDialogEl.addEventListener('click', (e) => {
    if (e.target === confirmDialogEl) closeConfirmDialog();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && confirmDialogEl.classList.contains('confirm-visible')) closeConfirmDialog();
  });
  return confirmDialogEl;
}

function closeConfirmDialog() {
  if (confirmDialogEl) confirmDialogEl.classList.remove('confirm-visible');
}

function showConfirmDialog(message, onConfirm, okLabel = '削除する') {
  const dialog = getOrCreateConfirmDialog();
  dialog.querySelector('.confirm-message').textContent = message;
  dialog.classList.add('confirm-visible');

  const okBtn = dialog.querySelector('.confirm-ok-btn');
  const cancelBtn = dialog.querySelector('.confirm-cancel-btn');

  // 直前のリスナーが残らないようボタンを複製して置き換える
  const newOkBtn = okBtn.cloneNode(true);
  okBtn.parentNode.replaceChild(newOkBtn, okBtn);
  const newCancelBtn = cancelBtn.cloneNode(true);
  cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);

  newOkBtn.textContent = okLabel;
  newOkBtn.style.display = '';
  newCancelBtn.style.display = '';
  // 「削除する」ボタンは赤で強調するが、汎用の確認（開く等）は通常色にする（KT-102）
  dialog.classList.toggle('confirm-danger', okLabel === '削除する');
  dialog.classList.remove('confirm-notice-only');

  newOkBtn.addEventListener('click', () => {
    closeConfirmDialog();
    onConfirm();
  });
  newCancelBtn.addEventListener('click', closeConfirmDialog);
}

function confirmAndDeleteTask(taskId, isChild, title) {
  showConfirmDialog(
    `「[${taskId}] ${title}」を削除しますか？\n削除してもデータは残り、後で復元できます。`,
    () => deleteTask(taskId, isChild),
  );
}

// window.alert() も同じ理由でWebview環境では反応しないことがあるため、
// 確認ダイアログのボックスを流用してOKボタンのみのお知らせ表示にする。
function showNoticeDialog(message) {
  const dialog = getOrCreateConfirmDialog();
  dialog.querySelector('.confirm-message').textContent = message;
  dialog.classList.add('confirm-visible', 'confirm-notice-only');

  const okBtn = dialog.querySelector('.confirm-ok-btn');
  const cancelBtn = dialog.querySelector('.confirm-cancel-btn');
  const newOkBtn = okBtn.cloneNode(true);
  newOkBtn.textContent = 'OK';
  okBtn.parentNode.replaceChild(newOkBtn, okBtn);
  const newCancelBtn = cancelBtn.cloneNode(true);
  cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);

  newOkBtn.addEventListener('click', () => {
    dialog.classList.remove('confirm-notice-only');
    closeConfirmDialog();
  });
  newCancelBtn.style.display = 'none';
}

async function deleteTask(taskId, isChild) {
  try {
    const resp = await fetch('/api/toggle-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, isChild, deletedBy: 'user' }),
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      if (resp.status === 409) {
        showNoticeDialog(`子タスクが残っているため削除できないよ（残り${err.activeChildrenCount || '?'}件）`);
      } else {
        showNoticeDialog(err.error || '削除に失敗したよ');
      }
      return;
    }
    // 成功: 開いていたモーダルは閉じる（削除済みタスクの詳細を表示し続けない）
    if (currentModalItemId === taskId) closeModal();
    closeChildModal(); // 子タスク削除時、スタック表示中の子モーダルも一緒に閉じる（無害なので常に実行）
  } catch (e) {
    console.error('[delete] Network error:', e);
    showNoticeDialog('通信エラーで削除できなかったよ');
  }
}

// --- Card Detail Modal ---
let modalEl = null;
let currentModalItemId = null;

function getOrCreateModal() {
  if (modalEl) return modalEl;
  modalEl = document.createElement('div');
  modalEl.className = 'modal-overlay';
  modalEl.innerHTML = `
    <div class="modal-content">
      <button class="modal-close">&times;</button>
      <div class="modal-body"></div>
    </div>
  `;
  document.body.appendChild(modalEl);

  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });
  modalEl.querySelector('.modal-close').addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalEl.classList.contains('modal-visible')) closeModal();
  });

  return modalEl;
}

function closeModal() {
  if (modalEl) {
    modalEl.classList.remove('modal-visible');
    currentModalItemId = null;
    modalParentEpic = null;
    closeChildModal();
  }
}

function findItemById(id) {
  if (!currentBoardData) return null;
  for (const col of currentBoardData.columns) {
    for (const item of col.items) {
      if (item.id === id) return item;
    }
  }
  return null;
}

function refreshModalIfOpen() {
  if (!currentModalItemId || !modalEl || !modalEl.classList.contains('modal-visible')) return;
  const item = findItemById(currentModalItemId);
  if (item) renderModalContent(item);
}

function openCardDetail(item, parentEpic = null) {
  if (parentEpic) {
    // 子タスク詳細 → 2枚目モーダルを重ねる
    openChildModal(item);
  } else {
    // 通常のカード詳細
    const modal = getOrCreateModal();
    currentModalItemId = item.id;
    modalParentEpic = null;
    renderModalContent(item);
    modal.classList.add('modal-visible');
  }
}

function getOrCreateChildModal() {
  let el = document.getElementById('child-modal-overlay');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'child-modal-overlay';
  // KT-112: EPICモーダル上に重ねて開く子タスク詳細も二次モーダル扱いにする
  el.className = 'modal-overlay modal-overlay-secondary child-modal-overlay';
  el.innerHTML = `
    <div class="modal-content child-modal-content">
      <button class="modal-close" id="child-modal-close">&times;</button>
      <div class="modal-body"></div>
    </div>
  `;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    if (e.target === el) closeChildModal();
  });
  el.querySelector('#child-modal-close').addEventListener('click', closeChildModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && el.classList.contains('modal-visible')) {
      e.stopImmediatePropagation();
      closeChildModal();
    }
  });
  return el;
}

function closeChildModal() {
  const el = document.getElementById('child-modal-overlay');
  if (el) el.classList.remove('modal-visible');
}

function openChildModal(item) {
  childModalEditingId = null; // 別カードを開く時は編集モードをリセット
  renderChildModalContent(item);
  const modal = getOrCreateChildModal();
  modal.classList.add('modal-visible');
}

// KT-019: 子タスクのスタック詳細モーダル。通常表示 / 編集モードを切り替えて描画する。
function renderChildModalContent(item) {
  const modal = getOrCreateChildModal();
  const body = modal.querySelector('.modal-body');
  const content = modal.querySelector('.modal-content');
  content.classList.remove('modal-wide');

  const isEditing = childModalEditingId === item.id;

  const statusBadge = `<span class="detail-status">${escapeHtml(item.status || '-')}</span>`;
  const category = (item.category && item.category !== '-') ? `<span class="detail-tag category">${escapeHtml(item.category)}</span>` : '';
  const project = item.project ? `<span class="detail-tag project">${escapeHtml(item.project)}</span>` : '';

  const detailSpinner = buildSpinnerHtml(item, true, 'detail-spinner');

  const headerHtml = `
    <div class="detail-header">
      ${detailSpinner}<span class="detail-id">${escapeHtml(item.id || '-')}</span>
      ${statusBadge}
      ${project}${category}
    </div>
  `;

  if (isEditing) {
    body.innerHTML = `
      ${headerHtml}
      ${buildDetailEditFormHtml(item)}
    `;
    setupDetailEditForm(body, item, true, (saved) => {
      childModalEditingId = null;
      renderChildModalContent(item);
      if (saved && lastBoardData) renderBoard(lastBoardData);
    });
    return;
  }

  // ピンボタン（KT-097）: 子タスクは常に自身のフラグをトグル
  const pinBtn = (item.id && item.id !== '-')
    ? `<button type="button" class="today-pin-btn detail-pin-btn${item.todayFlag ? ' pin-active' : ''}" title="今日やる">${iconHtml('pin')}</button>`
    : '';
  // 今週やるボタン（KT-108）
  const weekBtn = (item.id && item.id !== '-')
    ? `<button type="button" class="thisweek-pin-btn detail-pin-btn${item.thisWeekFlag ? ' pin-active' : ''}" title="今週やる">${iconHtml('calendar')}</button>`
    : '';
  // KT-019(改): 編集ボタンはタイトル行の右端に配置
  const editBtn = (item.id && item.id !== '-') ? `<button type="button" class="edit-toggle-btn" title="編集する">${iconHtml('inkPen')}</button>` : '';
  // 削除ボタン（KT-096）
  const deleteBtn = (item.id && item.id !== '-') ? `<button type="button" class="delete-toggle-btn" title="削除する">${iconHtml('restoreFromTrash')}</button>` : '';
  const desc = buildDescriptionHtml(item);

  // 成果物セクション
  const artifactsHtml = buildArtifactsHtml(item);

  const metaParts = [];
  if (item.assignee) metaParts.push(`<li><strong>担当:</strong> ${escapeHtml(item.assignee)}</li>`);
  if (item.startDate) metaParts.push(`<li><strong>開始日:</strong> ${escapeHtml(item.startDate)}</li>`);
  if (item.dueDate) metaParts.push(`<li><strong>期日:</strong> ${escapeHtml(item.dueDate)}</li>`);
  if (item.completedDate) metaParts.push(`<li><strong>完了:</strong> ${escapeHtml(formatCompletedDetail(item))}</li>`);
  const metaHtml = metaParts.length > 0 ? `<div class="detail-section"><h4>情報</h4><ul class="detail-meta">${metaParts.join('')}</ul></div>` : '';

  // 移送アクション（KT-061）: h4子タスクは常に対象（子を持つことはないため）
  const transferActionHtml = buildTransferActionHtml(item, true);
  // 親から外すアクション（KT-120）: h4子タスクは常に対象
  const attachActionHtml = buildAttachActionHtml(item, true);
  // GitLab issue紐付けアクション（KT-142）
  const gitlabLinkActionHtml = buildGitlabLinkActionHtml(item);
  // Redmineチケット紐付けアクション（KT-163）
  const redmineLinkActionHtml = buildRedmineLinkActionHtml(item);

  body.innerHTML = `
    ${headerHtml}
    <div class="detail-title-row"><h3 class="detail-title">${escapeHtml(item.title)}</h3>${pinBtn}${weekBtn}${editBtn}${deleteBtn}</div>
    ${desc}
    ${artifactsHtml}
    ${metaHtml}
    ${gitlabLinkActionHtml}
    ${redmineLinkActionHtml}
    ${transferActionHtml}
    ${attachActionHtml}
  `;

  // 成果物コピーボタンのイベント
  setupArtifactCopyButtons(body);

  // ⏹ 実行中スピナーのクリックで停止（KT-132）: 成功時はローカルフラグも即時反映して再描画
  setupSpinnerStopEvents(body, () => {
    item.running = false;
    renderChildModalContent(item);
    if (lastBoardData) renderBoard(lastBoardData);
  });

  // 移送アクションのイベント（KT-061）
  setupTransferActionEvents(body, item, true);

  // 親につける/親から外すアクションのイベント（KT-120）
  setupAttachActionEvents(body, item, true);

  // GitLab issue紐付けアクションのイベント（KT-142）
  setupGitlabLinkActionEvents(body, item, true, () => {
    renderChildModalContent(item);
    if (lastBoardData) renderBoard(lastBoardData);
  });

  // Redmineチケット紐付けアクションのイベント（KT-163）
  setupRedmineLinkActionEvents(body, item, true, () => {
    renderChildModalContent(item);
    if (lastBoardData) renderBoard(lastBoardData);
  });

  // ピンボタンのイベント（KT-097）: サーバー反映後、楽観的にローカル状態を更新して再描画
  const pinToggle = body.querySelector('.today-pin-btn');
  if (pinToggle) {
    pinToggle.addEventListener('click', async () => {
      const isActive = pinToggle.classList.contains('pin-active');
      await toggleTodayFlag(item.id, true, !isActive);
      item.todayFlag = !isActive;
      renderChildModalContent(item);
    });
  }

  // 今週やるボタンのイベント（KT-108）
  const weekToggle = body.querySelector('.thisweek-pin-btn');
  if (weekToggle) {
    weekToggle.addEventListener('click', async () => {
      const isActive = weekToggle.classList.contains('pin-active');
      await toggleThisWeekFlag(item.id, true, !isActive);
      item.thisWeekFlag = !isActive;
      renderChildModalContent(item);
    });
  }

  const editToggle = body.querySelector('.edit-toggle-btn');
  if (editToggle) {
    editToggle.addEventListener('click', () => {
      childModalEditingId = item.id;
      renderChildModalContent(item);
    });
  }

  const deleteToggle = body.querySelector('.delete-toggle-btn');
  if (deleteToggle) {
    deleteToggle.addEventListener('click', () => {
      confirmAndDeleteTask(item.id, true, item.title);
    });
  }
}

function renderModalContent(item) {
  const modal = getOrCreateModal();
  const body = modal.querySelector('.modal-body');
  const content = modal.querySelector('.modal-content');

  const isEpic = item.children && item.children.length > 0;
  content.classList.toggle('modal-wide', isEpic);

  const statusBadge = `<span class="detail-status">${escapeHtml(item.status || '-')}</span>`;
  const category = (item.category && item.category !== '-') ? `<span class="detail-tag category">${escapeHtml(item.category)}</span>` : '';
  const project = item.project ? `<span class="detail-tag project">${escapeHtml(item.project)}</span>` : '';

  let badgeHtml = '';
  if (item.childrenTotal) {
    const allDone = item.childrenDone === item.childrenTotal;
    const badgeClass = allDone ? 'badge-done' : '';
    badgeHtml = `<span class="card-badge ${badgeClass}"><span class="badge-num">${item.childrenDone}</span><span class="badge-den">/${item.childrenTotal}</span></span>`;
  }

  const detailSpinner = buildSpinnerHtml(item, false, 'detail-spinner');

  const headerHtml = `
    <div class="detail-header">
      ${detailSpinner}<span class="detail-id">${escapeHtml(item.id || '-')}</span>
      ${statusBadge}
      ${badgeHtml}
      ${project}${category}
    </div>`;

  const isEditing = modalEditingId === item.id;

  if (isEditing) {
    // 編集モード: 件名・分類・説明を入力フォームに切り替える（Epicでもミニボードは一時的に隠す）
    body.innerHTML = `
      ${headerHtml}
      ${buildDetailEditFormHtml(item)}
    `;
    setupDetailEditForm(body, item, false, (saved) => {
      modalEditingId = null;
      renderModalContent(item);
      if (saved && lastBoardData) renderBoard(lastBoardData);
    });
    return;
  }

  // ピンボタン（KT-097）: Epicは子の集約表示で一括操作、単発は自身のフラグをトグル
  let pinBtn = '';
  // 今週やるボタン（KT-108）: 同じロジック
  let weekBtn = '';
  if (item.id && item.id !== '-') {
    if (isEpic) {
      const pinActive = item.todayCount > 0;
      const pinLabel = iconHtml('pin') + (pinActive ? `<span class="pin-count">${item.todayCount}</span>` : '');
      pinBtn = `<button type="button" class="today-pin-btn detail-pin-btn${pinActive ? ' pin-active' : ''}" title="今日やる（一括）">${pinLabel}</button>`;
      const weekActive = item.thisWeekCount > 0;
      const weekLabel = iconHtml('calendar') + (weekActive ? `<span class="pin-count">${item.thisWeekCount}</span>` : '');
      weekBtn = `<button type="button" class="thisweek-pin-btn detail-pin-btn${weekActive ? ' pin-active' : ''}" title="今週やる（一括）">${weekLabel}</button>`;
    } else {
      pinBtn = `<button type="button" class="today-pin-btn detail-pin-btn${item.todayFlag ? ' pin-active' : ''}" title="今日やる">${iconHtml('pin')}</button>`;
      weekBtn = `<button type="button" class="thisweek-pin-btn detail-pin-btn${item.thisWeekFlag ? ' pin-active' : ''}" title="今週やる">${iconHtml('calendar')}</button>`;
    }
  }
  // KT-019(改): 編集ボタンはタイトル行の右端に配置（ステータスバッジ内だと埋もれて気づきにくいため）
  const editBtn = (item.id && item.id !== '-') ? `<button type="button" class="edit-toggle-btn" title="編集する">${iconHtml('inkPen')}</button>` : '';
  // 削除ボタン（KT-096）。Epicで有効な子が残っている場合は非活性。
  let deleteBtn = '';
  if (item.id && item.id !== '-') {
    const blockedByChildren = isEpic && (item.activeChildrenCount || 0) > 0;
    const dTitle = blockedByChildren ? '子タスクが残っているため削除できません' : '削除する';
    deleteBtn = `<button type="button" class="delete-toggle-btn${blockedByChildren ? ' delete-disabled' : ''}" ${blockedByChildren ? 'disabled' : ''} title="${escapeHtml(dTitle)}">${iconHtml('restoreFromTrash')}</button>`;
  }
  const titleHtml = `<div class="detail-title-row"><h3 class="detail-title">${escapeHtml(item.title)}</h3>${pinBtn}${weekBtn}${editBtn}${deleteBtn}</div>`;
  const desc = buildDescriptionHtml(item);

  // 成果物セクション
  const artifactsHtml = buildArtifactsHtml(item);

  const metaParts = [];
  if (item.assignee) metaParts.push(`<li><strong>担当:</strong> ${escapeHtml(item.assignee)}</li>`);
  if (item.startDate) metaParts.push(`<li><strong>開始日:</strong> ${escapeHtml(item.startDate)}</li>`);
  if (item.dueDate) metaParts.push(`<li><strong>期日:</strong> ${escapeHtml(item.dueDate)}</li>`);
  if (item.completedDate) metaParts.push(`<li><strong>完了:</strong> ${escapeHtml(formatCompletedDetail(item))}</li>`);
  const metaHtml = metaParts.length > 0 ? `<div class="detail-section"><h4>情報</h4><ul class="detail-meta">${metaParts.join('')}</ul></div>` : '';

  // 子タスク追加ボタン（Epicでも非Epicでも表示）
  const addChildBtn = (item.id && item.id !== '-')
    ? `<div class="detail-add-child"><button class="add-child-btn" id="modal-add-child-btn">${iconHtml('addCard')} 子タスクを追加</button></div>`
    : '';

  // ワークスペースアクション（KT-057/060）: 割り当て済み→開く／未割り当て→作成して開く
  const workspaceActionHtml = buildWorkspaceActionHtml(item);
  // 移送アクション（KT-061）: Epic（子を持つ親）は対象外
  const transferActionHtml = buildTransferActionHtml(item, false);
  // 親につけるアクション（KT-120）: Epic（子を持つ親）は対象外
  const attachActionHtml = buildAttachActionHtml(item, false);
  // GitLab issue紐付けアクション（KT-142）: EpicもOK（Epic自体をissueに紐づけたい場面もあるため）
  const gitlabLinkActionHtml = buildGitlabLinkActionHtml(item);
  // Redmineチケット紐付けアクション（KT-163）: EpicもOK
  const redmineLinkActionHtml = buildRedmineLinkActionHtml(item);

  if (isEpic) {
    // KT-064: タイトル(detail-header + detail-title + 説明)は固定し、
    // 残り（成果物・情報・子タスク追加・ミニボード）を epic-scroll 1つのスクロール領域にまとめる。
    // ミニボードのカラム見出しは epic-scroll に対して sticky 固定される。
    // KT-110: 説明は1行省略+トグル展開ではなく、通常タスクと同じ枠+スクロール方式で常時全文表示する。
    const epicDescHtml = buildEpicDescriptionHtml(item);
    body.innerHTML = `
      ${headerHtml}
      ${titleHtml}
      ${epicDescHtml}
      <div class="epic-scroll">
        ${artifactsHtml}
        ${metaHtml}
        ${workspaceActionHtml}
        ${gitlabLinkActionHtml}
        ${redmineLinkActionHtml}
        ${addChildBtn}
        <div class="mini-swimlane-toggle-row">
          <button class="swimlane-toggle-btn mini-swimlane-toggle-btn${miniSwimlaneEnabled ? ' filter-active' : ''}" id="mini-swimlane-toggle-btn" title="このEPIC内でレーン表示（today/thisweek/stock）">${iconHtml('pool')} レーン</button>
        </div>
        <div class="mini-board" id="mini-board"></div>
      </div>
    `;
  } else {
    body.innerHTML = `
      ${headerHtml}
      ${titleHtml}
      ${desc}
      ${artifactsHtml}
      ${metaHtml}
      ${workspaceActionHtml}
      ${gitlabLinkActionHtml}
      ${redmineLinkActionHtml}
      ${transferActionHtml}
      ${attachActionHtml}
      ${addChildBtn}
    `;
  }

  // 「戻る」ボタンのイベント
  const backBtn = body.querySelector('#modal-back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const epic = modalParentEpic;
      modalParentEpic = null;
      currentModalItemId = epic.id;
      renderModalContent(epic);
    });
  }

  // 子タスク追加ボタンのイベント
  const childBtn = body.querySelector('#modal-add-child-btn');
  if (childBtn) {
    childBtn.addEventListener('click', () => {
      openAddTaskForm('未着手', item.project, item.id);
    });
  }

  // ピンボタンのイベント（KT-097）: Epicは一括操作、単発は自身のトグル。サーバー反映後、楽観的に再描画
  const pinToggle = body.querySelector('.today-pin-btn');
  if (pinToggle) {
    pinToggle.addEventListener('click', async () => {
      const isActive = pinToggle.classList.contains('pin-active');
      await toggleTodayFlag(item.id, false, !isActive);
      if (isEpic) {
        (item.children || []).forEach(c => { c.todayFlag = !isActive; });
        item.todayCount = !isActive ? (item.children || []).length : 0;
      } else {
        item.todayFlag = !isActive;
      }
      renderModalContent(item);
      if (lastBoardData) renderBoard(lastBoardData);
    });
  }

  // 今週やるボタンのイベント（KT-108）: Epicは一括操作、単発は自身のトグル
  const weekToggle = body.querySelector('.thisweek-pin-btn');
  if (weekToggle) {
    weekToggle.addEventListener('click', async () => {
      const isActive = weekToggle.classList.contains('pin-active');
      await toggleThisWeekFlag(item.id, false, !isActive);
      if (isEpic) {
        (item.children || []).forEach(c => { c.thisWeekFlag = !isActive; });
        item.thisWeekCount = !isActive ? (item.children || []).length : 0;
      } else {
        item.thisWeekFlag = !isActive;
      }
      renderModalContent(item);
      if (lastBoardData) renderBoard(lastBoardData);
    });
  }

  // 編集ボタンのイベント（KT-019）
  const editToggle = body.querySelector('.edit-toggle-btn');
  if (editToggle) {
    editToggle.addEventListener('click', () => {
      modalEditingId = item.id;
      renderModalContent(item);
    });
  }

  // 削除ボタンのイベント（KT-096）
  const deleteToggle = body.querySelector('.delete-toggle-btn');
  if (deleteToggle && !deleteToggle.disabled) {
    deleteToggle.addEventListener('click', () => {
      confirmAndDeleteTask(item.id, false, item.title);
    });
  }

  // 成果物コピーボタンのイベント
  setupArtifactCopyButtons(body);

  // ⏹ 実行中スピナーのクリックで停止（KT-132）: 成功時はローカルフラグも即時反映して再描画
  setupSpinnerStopEvents(body, () => {
    item.running = false;
    renderModalContent(item);
    if (lastBoardData) renderBoard(lastBoardData);
  });

  // ワークスペースアクションのイベント（KT-057/060）
  setupWorkspaceActionEvents(body, item);

  // 移送アクションのイベント（KT-061）
  setupTransferActionEvents(body, item, false);

  // 親につける/親から外すアクションのイベント（KT-120）
  setupAttachActionEvents(body, item, false);

  // GitLab issue紐付けアクションのイベント（KT-142）
  setupGitlabLinkActionEvents(body, item, false, () => {
    renderModalContent(item);
    if (lastBoardData) renderBoard(lastBoardData);
  });

  // Redmineチケット紐付けアクションのイベント（KT-163）
  setupRedmineLinkActionEvents(body, item, false, () => {
    renderModalContent(item);
    if (lastBoardData) renderBoard(lastBoardData);
  });

  // KT-108: Epicミニボード専用のレーン表示トグル
  const miniLaneToggle = body.querySelector('#mini-swimlane-toggle-btn');
  if (miniLaneToggle) {
    miniLaneToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      miniSwimlaneEnabled = !miniSwimlaneEnabled;
      localStorage.setItem('miniSwimlaneEnabled', miniSwimlaneEnabled);
      miniLaneToggle.classList.toggle('filter-active', miniSwimlaneEnabled);
      buildMiniBoard(item);
    });
  }

  if (isEpic) buildMiniBoard(item);
}

// KT-157: ws-open-btnの表示文言は非同期処理中に何度もinnerHTMLで書き換えるため、1ヶ所に集約する
const WS_OPEN_BTN_LABEL = `${iconHtml('folderOpen')} ワークスペースを開く`;

// --- Workspace Action (KT-057/058/059/060/094) ---
// item.project が割り当て済み(workspaceMapに存在)なら「開く」、未割り当てなら「作成して開く」を出す。
function buildWorkspaceActionHtml(item) {
  if (!item.id || item.id === '-') return '';
  const workspaceMap = (currentBoardData && currentBoardData.workspaceMap) || {};
  const hasWorkspace = item.project && workspaceMap[item.project];

  if (hasWorkspace) {
    // KT-094: 今いるワークスペースと同じタスクなら「開く」を非活性にする（自分自身を開く操作は無意味）
    const isHere = !!homeWorkspace && item.project === homeWorkspace;
    if (isHere) {
      return `
        <div class="detail-section workspace-action">
          <button type="button" class="ws-open-btn" id="ws-open-btn" disabled title="今このワークスペースを開いているよ">
            ${iconHtml('home')} 今ここだよ
          </button>
        </div>`;
    }
    return `
      <div class="detail-section workspace-action">
        <button type="button" class="ws-open-btn" id="ws-open-btn" data-project="${escapeHtml(item.project)}">
          ${WS_OPEN_BTN_LABEL}
        </button>
      </div>`;
  }
  return `
    <div class="detail-section workspace-action">
      <button type="button" class="ws-create-btn" id="ws-create-btn" data-task-id="${escapeHtml(item.id)}">
        ${iconHtml('autoAwesome')} ワークスペースを作成して開く
      </button>
    </div>`;
}

function setupWorkspaceActionEvents(body, item) {
  const openBtn = body.querySelector('#ws-open-btn');
  if (openBtn) {
    openBtn.addEventListener('click', () => {
      const project = openBtn.dataset.project;
      // KT-102: window.confirm()はKiro内蔵ブラウザ(Webview)で反応しないことがあるため、
      // KT-096で用意した自前の確認ダイアログを使う
      showConfirmDialog(`「${project}」のワークスペースを開くよ。いい？`, () => {
        openBtn.disabled = true;
        openBtn.textContent = '起動中...';
        fetch('/api/open-workspace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project }),
        }).then(async (resp) => {
          if (resp.ok) {
            openBtn.innerHTML = WS_OPEN_BTN_LABEL;
            openBtn.disabled = false;
          } else {
            const err = await resp.json().catch(() => ({}));
            showNoticeDialog(err.error || 'ワークスペースを開けなかったよ');
            openBtn.innerHTML = WS_OPEN_BTN_LABEL;
            openBtn.disabled = false;
          }
        }).catch((e) => {
          showNoticeDialog('ネットワークエラーだよ: ' + e.message);
          openBtn.innerHTML = WS_OPEN_BTN_LABEL;
          openBtn.disabled = false;
        });
      }, '開く');
    });
  }

  const createBtn = body.querySelector('#ws-create-btn');
  if (createBtn) {
    createBtn.addEventListener('click', () => {
      openCreateWorkspaceForm(item);
    });
  }
}

// --- GitLab Issue Link Action (KT-142) ---
// KT-140で作った一覧UI（gitlab-import.js の window.gitlabIssuePicker）を再利用し、
// 既存タスクにGitLab issueを紐づける/外すボタンを詳細モーダルに追加する。
// 対象: GitLab連携設定済みプロジェクトのタスクのみ（Epicも対象。Epic自体をissueに紐づけたい場面もあるため制限しない）。
function buildGitlabLinkActionHtml(item) {
  if (!item.id || item.id === '-') return '';
  const gitlabInfo = (currentBoardData && currentBoardData.gitlabProjectInfo) || {};
  if (!item.project || !gitlabInfo[item.project]) return ''; // GitLab連携未設定のプロジェクトでは出さない

  if (item.gitlabIssue) {
    return `
      <div class="detail-section gitlab-link-action">
        <button type="button" class="gitlab-link-btn" id="gitlab-link-btn" data-task-id="${escapeHtml(item.id)}">
          <img src="gitlab-icon.svg" alt="" class="gitlab-icon-inline"> #${escapeHtml(item.gitlabIssue)} に紐付き中（変更する）
        </button>
        <button type="button" class="gitlab-unlink-btn" id="gitlab-unlink-btn" data-task-id="${escapeHtml(item.id)}" title="紐付けを外す">${iconHtml('close')}</button>
      </div>`;
  }
  // KT-151: 既存issueに紐づける（既存の一覧から選ぶ）／このタスクからissueを新規作成する、の2択を並べる
  return `
    <div class="detail-section gitlab-link-action">
      <button type="button" class="gitlab-link-btn" id="gitlab-link-btn" data-task-id="${escapeHtml(item.id)}">
        <img src="gitlab-icon.svg" alt="" class="gitlab-icon-inline"> GitLab issueを紐づける
      </button>
      <button type="button" class="gitlab-create-issue-btn" id="gitlab-create-issue-btn" data-task-id="${escapeHtml(item.id)}" title="このタスクの内容でGitLab issueを新規作成する">
        <img src="gitlab-icon.svg" alt="" class="gitlab-icon-inline"> ＋ issueにする
      </button>
    </div>`;
}

async function saveGitlabIssueLink(taskId, isChild, gitlabIssue, project, title) {
  const resp = await fetch('/api/update-task', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ taskId, isChild, gitlabIssue }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.ok) {
    showNoticeDialog((data && data.error) || 'GitLab issueの紐付けに失敗したよ');
    return false;
  }
  // KT-139の決定通り、gitlab-links.json（取り込み・紐付け実行時にのみ書き込む専用台帳）も更新する。
  // これにより取り込み画面の「取り込み済み」フィルタにKT-142で紐付けたissueも反映される。
  // KT-149: このAPI内でGitLab側issueへの目印付与（タイトルマーカー＋ラベル）も行われる。
  try {
    const linkResp = await fetch('/api/gitlab-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ project, iid: gitlabIssue, taskId, isChild, title: title || '' }),
    });
    const linkData = await linkResp.json().catch(() => ({}));
    if (linkData && linkData.warning) showNoticeDialog(linkData.warning);
  } catch (e) {
    // 台帳更新の失敗はタスク側の紐付け自体を無効にしない（表示用の付随情報のため）
  }
  return true;
}

function setupGitlabLinkActionEvents(body, item, isChild, onSaved) {
  const linkBtn = body.querySelector('#gitlab-link-btn');
  if (linkBtn) {
    linkBtn.addEventListener('click', () => {
      if (!window.gitlabIssuePicker) return;
      window.gitlabIssuePicker.open(item.project, async (iid, title) => {
        const ok = await saveGitlabIssueLink(item.id, isChild, String(iid), item.project, title);
        if (ok) {
          item.gitlabIssue = String(iid);
          onSaved();
        }
      });
    });
  }
  const unlinkBtn = body.querySelector('#gitlab-unlink-btn');
  if (unlinkBtn) {
    unlinkBtn.addEventListener('click', () => {
      showConfirmDialog(`#${item.gitlabIssue} との紐付けを外すよ。いい？`, async () => {
        const ok = await saveGitlabIssueLink(item.id, isChild, '', item.project, '');
        if (ok) {
          item.gitlabIssue = '';
          onSaved();
        }
      }, '外す');
    });
  }
  // KT-151: このタスクの内容でGitLab issueを新規作成し、そのまま紐付ける（逆方向連携）
  const createBtn = body.querySelector('#gitlab-create-issue-btn');
  if (createBtn) {
    createBtn.addEventListener('click', () => {
      showConfirmDialog(`「${item.title}」の内容でGitLab issueを新規作成するよ。いい？`, async () => {
        createBtn.disabled = true;
        createBtn.textContent = '作成中...';
        try {
          const resp = await fetch('/api/gitlab-create-issue', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({
              taskId: item.id, isChild, project: item.project,
              title: item.title, description: item.description || '',
            }),
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data.ok) {
            showNoticeDialog((data && data.error) || 'GitLab issueの作成に失敗したよ');
            return;
          }
          item.gitlabIssue = data.iid;
          if (data.warning) showNoticeDialog(data.warning);
          onSaved();
        } catch (e) {
          showNoticeDialog('ネットワークエラーだよ: ' + e.message);
        } finally {
          createBtn.disabled = false;
          createBtn.innerHTML = '<img src="gitlab-icon.svg" alt="" class="gitlab-icon-inline"> ＋ issueにする';
        }
      }, '作成する');
    });
  }
}

// --- Redmine Issue Link Action (KT-163) ---
// KT-161で作った一覧UI（redmine-import.js の window.redmineIssuePicker）を再利用し、
// 既存タスクにRedmineチケットを紐づける/外すボタンを詳細モーダルに追加する。
// buildGitlabLinkActionHtml（KT-142）と同じ設計。対象: Redmine連携設定済みプロジェクトのタスクのみ。
function buildRedmineLinkActionHtml(item) {
  if (!item.id || item.id === '-') return '';
  const redmineInfo = (currentBoardData && currentBoardData.redmineProjectInfo) || {};
  if (!item.project || !redmineInfo[item.project]) return ''; // Redmine連携未設定のプロジェクトでは出さない

  if (item.redmineIssue) {
    return `
      <div class="detail-section gitlab-link-action redmine-link-action">
        <button type="button" class="gitlab-link-btn redmine-link-btn" id="redmine-link-btn" data-task-id="${escapeHtml(item.id)}">
          <img src="redmine-icon.svg" alt="" class="gitlab-icon-inline"> #${escapeHtml(item.redmineIssue)} に紐付き中（変更する）
        </button>
        <button type="button" class="gitlab-unlink-btn redmine-unlink-btn" id="redmine-unlink-btn" data-task-id="${escapeHtml(item.id)}" title="紐付けを外す">${iconHtml('close')}</button>
      </div>`;
  }
  // KT-165: 既存チケットに紐づける（既存の一覧から選ぶ）／このタスクからチケットを新規作成する、の2択を並べる
  return `
    <div class="detail-section gitlab-link-action redmine-link-action">
      <button type="button" class="gitlab-link-btn redmine-link-btn" id="redmine-link-btn" data-task-id="${escapeHtml(item.id)}">
        <img src="redmine-icon.svg" alt="" class="gitlab-icon-inline"> Redmineチケットを紐づける
      </button>
      <button type="button" class="gitlab-create-issue-btn redmine-create-issue-btn" id="redmine-create-issue-btn" data-task-id="${escapeHtml(item.id)}" title="このタスクの内容でRedmineチケットを新規作成する">
        <img src="redmine-icon.svg" alt="" class="gitlab-icon-inline"> ＋ チケットにする
      </button>
    </div>`;
}

async function saveRedmineIssueLink(taskId, isChild, redmineIssue, project, title) {
  const resp = await fetch('/api/update-task', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ taskId, isChild, redmineIssue }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.ok) {
    showNoticeDialog((data && data.error) || 'Redmineチケットの紐付けに失敗したよ');
    return false;
  }
  // KT-160方針通り、redmine-links.json（取り込み・紐付け実行時にのみ書き込む専用台帳）も更新する。
  try {
    await fetch('/api/redmine-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ project, id: redmineIssue, taskId, isChild, title: title || '' }),
    });
  } catch (e) {
    // 台帳更新の失敗はタスク側の紐付け自体を無効にしない（表示用の付随情報のため）
  }
  return true;
}

function setupRedmineLinkActionEvents(body, item, isChild, onSaved) {
  const linkBtn = body.querySelector('#redmine-link-btn');
  if (linkBtn) {
    linkBtn.addEventListener('click', () => {
      if (!window.redmineIssuePicker) return;
      window.redmineIssuePicker.open(item.project, async (id, title) => {
        const ok = await saveRedmineIssueLink(item.id, isChild, String(id), item.project, title);
        if (ok) {
          item.redmineIssue = String(id);
          onSaved();
        }
      });
    });
  }
  const unlinkBtn = body.querySelector('#redmine-unlink-btn');
  if (unlinkBtn) {
    unlinkBtn.addEventListener('click', () => {
      showConfirmDialog(`#${item.redmineIssue} との紐付けを外すよ。いい？`, async () => {
        const ok = await saveRedmineIssueLink(item.id, isChild, '', item.project, '');
        if (ok) {
          item.redmineIssue = '';
          onSaved();
        }
      }, '外す');
    });
  }
  // KT-165: このタスクの内容でRedmineチケットを新規作成し、そのまま紐付ける（逆方向連携）
  // Redmineはトラッカーで業務を明確に分ける運用のため（GitLab版KT-151と異なり）、
  // 確認と同時にトラッカー選択もさせる（openRedmineTrackerPicker）。
  const createBtn = body.querySelector('#redmine-create-issue-btn');
  if (createBtn) {
    createBtn.addEventListener('click', () => {
      openRedmineTrackerPicker(item.project, async (trackerId) => {
        createBtn.disabled = true;
        createBtn.textContent = '作成中...';
        try {
          const resp = await fetch('/api/redmine-create-issue', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({
              taskId: item.id, isChild, project: item.project,
              title: item.title, description: item.description || '', trackerId,
            }),
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data.ok) {
            showNoticeDialog((data && data.error) || 'Redmineチケットの作成に失敗したよ');
            return;
          }
          item.redmineIssue = data.id;
          if (data.warning) showNoticeDialog(data.warning);
          onSaved();
        } catch (e) {
          showNoticeDialog('ネットワークエラーだよ: ' + e.message);
        } finally {
          createBtn.disabled = false;
          createBtn.innerHTML = '<img src="redmine-icon.svg" alt="" class="gitlab-icon-inline"> ＋ チケットにする';
        }
      });
    });
  }
}

// --- Redmine Tracker Picker (KT-165追加修正) ---
// RedmineはGitLabと違い、トラッカー単位で仕事を明確に分ける運用のため、チケット新規作成時は
// 必ずトラッカーを選ばせる必要がある（未指定だとプロジェクトのデフォルトトラッカーに落ちて
// 実際の業務トラッカーと不一致になる）。KT-161取り込み画面のトラッカー絞り込みセレクトと同じ
// GET /api/redmine-project-info を使ってプロジェクトのトラッカー一覧を取得する。
let redmineTrackerPickerEl = null;

function getOrCreateRedmineTrackerPicker() {
  if (redmineTrackerPickerEl) return redmineTrackerPickerEl;
  redmineTrackerPickerEl = document.createElement('div');
  redmineTrackerPickerEl.className = 'modal-overlay modal-overlay-secondary';
  redmineTrackerPickerEl.innerHTML = `
    <div class="modal-content create-ws-modal">
      <button class="modal-close" id="redmine-tracker-picker-close">&times;</button>
      <h3 class="add-form-title"><img src="redmine-icon.svg" alt="" class="gitlab-icon-inline"> トラッカーを選んでチケット作成</h3>
      <p class="transfer-desc" id="redmine-tracker-picker-desc"></p>
      <div class="settings-group">
        <label>トラッカー</label>
        <select id="redmine-tracker-picker-select"></select>
      </div>
      <div class="edit-error" id="redmine-tracker-picker-error" style="display:none"></div>
      <button class="add-task-submit" id="redmine-tracker-picker-submit">作成する</button>
    </div>
  `;
  document.body.appendChild(redmineTrackerPickerEl);

  redmineTrackerPickerEl.addEventListener('click', (e) => {
    if (e.target === redmineTrackerPickerEl) closeRedmineTrackerPicker();
  });
  redmineTrackerPickerEl.querySelector('#redmine-tracker-picker-close').addEventListener('click', closeRedmineTrackerPicker);

  return redmineTrackerPickerEl;
}

function closeRedmineTrackerPicker() {
  if (redmineTrackerPickerEl) redmineTrackerPickerEl.classList.remove('modal-visible');
}

async function openRedmineTrackerPicker(project, onConfirm) {
  const picker = getOrCreateRedmineTrackerPicker();
  const select = picker.querySelector('#redmine-tracker-picker-select');
  const errorEl = picker.querySelector('#redmine-tracker-picker-error');
  const submitBtn = picker.querySelector('#redmine-tracker-picker-submit');
  const descEl = picker.querySelector('#redmine-tracker-picker-desc');

  errorEl.style.display = 'none';
  descEl.textContent = 'チケット新規作成にはトラッカーの指定が必要だよ。';
  select.innerHTML = '<option value="">読み込み中...</option>';
  submitBtn.disabled = true;
  picker.classList.add('modal-visible');

  try {
    const resp = await fetch(`/api/redmine-project-info?project=${encodeURIComponent(project)}`);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok || !Array.isArray(data.trackers) || data.trackers.length === 0) {
      select.innerHTML = '';
      errorEl.textContent = (data && data.error) || 'トラッカー一覧を取得できなかったよ';
      errorEl.style.display = '';
      return;
    }
    select.innerHTML = '';
    for (const t of data.trackers) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.name;
      select.appendChild(opt);
    }
    submitBtn.disabled = false;
  } catch (e) {
    select.innerHTML = '';
    errorEl.textContent = 'ネットワークエラーだよ: ' + e.message;
    errorEl.style.display = '';
    return;
  }

  // 直前のリスナーが残らないようボタンを複製して置き換える
  const newSubmitBtn = submitBtn.cloneNode(true);
  submitBtn.parentNode.replaceChild(newSubmitBtn, submitBtn);
  newSubmitBtn.addEventListener('click', () => {
    const trackerId = select.value;
    if (!trackerId) return;
    closeRedmineTrackerPicker();
    onConfirm(trackerId);
  });
}

// --- Transfer Task Action (KT-061) ---
// 対象: 完了していない・子タスクを持たない単発h3タスク or h4子タスク。
function buildTransferActionHtml(item, isChild) {
  if (!item.id || item.id === '-') return '';
  if (item.status === '完了') return '';
  if (!isChild && item.childrenTotal > 0) return ''; // Epicは対象外
  return `
    <div class="detail-section transfer-action">
      <button type="button" class="transfer-btn" id="transfer-btn" data-task-id="${escapeHtml(item.id)}">
        ${iconHtml('moveItem')} 他のワークスペースへ移送
      </button>
    </div>`;
}

function setupTransferActionEvents(body, item, isChild) {
  const transferBtn = body.querySelector('#transfer-btn');
  if (transferBtn) {
    transferBtn.addEventListener('click', () => {
      openTransferForm(item, isChild);
    });
  }
}

// --- Transfer Task Dialog (KT-061) ---
let transferFormEl = null;

function getOrCreateTransferForm() {
  if (transferFormEl) return transferFormEl;
  transferFormEl = document.createElement('div');
  transferFormEl.className = 'modal-overlay modal-overlay-secondary';
  transferFormEl.innerHTML = `
    <div class="modal-content create-ws-modal">
      <button class="modal-close" id="transfer-form-close">&times;</button>
      <h3 class="add-form-title">タスクを移送</h3>
      <p class="transfer-desc">移送先ワークスペースに新しいIDでコピーされ、元のタスクは削除（復元可）されるよ。</p>
      <div class="settings-group">
        <label>移送先ワークスペース</label>
        <select id="transfer-target-project"></select>
      </div>
      <div class="edit-error" id="transfer-error" style="display:none"></div>
      <button class="add-task-submit" id="transfer-submit">移送する</button>
    </div>
  `;
  document.body.appendChild(transferFormEl);

  transferFormEl.addEventListener('click', (e) => {
    if (e.target === transferFormEl) closeTransferForm();
  });
  transferFormEl.querySelector('#transfer-form-close').addEventListener('click', closeTransferForm);
  transferFormEl.querySelector('#transfer-submit').addEventListener('click', submitTransferTask);

  return transferFormEl;
}

function openTransferForm(item, isChild) {
  const form = getOrCreateTransferForm();
  const select = form.querySelector('#transfer-target-project');
  select.innerHTML = '';
  const currentProject = item.project;
  // KT-061論点3: currentBoardData.projectsはconfig.projects全件の名前を含む（KT-103対応済み）ため、
  // workspaceパス未設定のプロジェクト（Inbox等）も自然に候補へ入る
  const projectList = (currentBoardData && currentBoardData.projects) || [];
  for (const name of projectList) {
    if (name === currentProject) continue; // 移送元自身は除外
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    select.appendChild(opt);
  }
  form.querySelector('#transfer-error').style.display = 'none';
  form.dataset.taskId = item.id;
  form.dataset.isChild = isChild ? 'true' : 'false';
  form.dataset.title = item.title;
  form.classList.add('modal-visible');
}

function closeTransferForm() {
  if (transferFormEl) transferFormEl.classList.remove('modal-visible');
}

async function submitTransferTask() {
  const form = getOrCreateTransferForm();
  const errorEl = form.querySelector('#transfer-error');
  errorEl.style.display = 'none';

  const taskId = form.dataset.taskId;
  const isChild = form.dataset.isChild === 'true';
  const targetProject = form.querySelector('#transfer-target-project').value;

  if (!targetProject) {
    errorEl.textContent = '移送先を選んでね';
    errorEl.style.display = 'block';
    return;
  }

  const submitBtn = form.querySelector('#transfer-submit');
  submitBtn.disabled = true;
  submitBtn.textContent = '移送中...';

  try {
    const resp = await fetch('/api/transfer-task', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, isChild, targetProject }),
    });
    const result = await resp.json().catch(() => ({}));
    if (resp.ok) {
      closeTransferForm();
      showNoticeDialog(`「${form.dataset.title}」を ${targetProject} へ ${result.newId} として移送したよ`);
      if (currentModalItemId === taskId) closeModal();
      closeChildModal();
    } else {
      errorEl.textContent = result.error || '移送に失敗したよ';
      errorEl.style.display = 'block';
    }
  } catch (e) {
    errorEl.textContent = 'ネットワークエラーだよ: ' + e.message;
    errorEl.style.display = 'block';
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = '移送する';
  }
}

// --- Reparent Task Action (KT-120): 単独タスク⇄子タスクの付け替え ---
// 単独タスク(h3・子なし・完了以外): 親につける
// 子タスク(h4・完了以外): 親から外す
function buildAttachActionHtml(item, isChild) {
  if (!item.id || item.id === '-') return '';
  if (item.status === '完了') return '';
  if (isChild) {
    return `
      <div class="detail-section attach-action">
        <button type="button" class="attach-btn detach-btn" id="detach-parent-btn" data-task-id="${escapeHtml(item.id)}">
          ${iconHtml('linkOff')} 親から外す
        </button>
      </div>`;
  }
  if (item.childrenTotal > 0) return ''; // Epic（子を持つ）は親につける操作の対象外
  return `
    <div class="detail-section attach-action">
      <button type="button" class="attach-btn" id="attach-parent-btn" data-task-id="${escapeHtml(item.id)}">
        ${iconHtml('link')} 親につける
      </button>
    </div>`;
}

function setupAttachActionEvents(body, item, isChild) {
  const attachBtn = body.querySelector('#attach-parent-btn');
  if (attachBtn) {
    attachBtn.addEventListener('click', () => {
      openAttachForm(item);
    });
  }
  const detachBtn = body.querySelector('#detach-parent-btn');
  if (detachBtn) {
    detachBtn.addEventListener('click', () => {
      confirmAndDetachTask(item.id, item.title);
    });
  }
}

// --- Attach (親につける) Dialog ---
let attachFormEl = null;

function getOrCreateAttachForm() {
  if (attachFormEl) return attachFormEl;
  attachFormEl = document.createElement('div');
  attachFormEl.className = 'modal-overlay modal-overlay-secondary';
  attachFormEl.innerHTML = `
    <div class="modal-content create-ws-modal">
      <button class="modal-close" id="attach-form-close">&times;</button>
      <h3 class="add-form-title">親につける</h3>
      <p class="transfer-desc">選んだタスクの子タスクになるよ。付け先は同じワークスペース内・完了していないタスクのみ選べるよ。</p>
      <div class="settings-group">
        <label>付け先タスク</label>
        <select id="attach-target-parent"></select>
      </div>
      <div class="edit-error" id="attach-error" style="display:none"></div>
      <button class="add-task-submit" id="attach-submit">親につける</button>
    </div>
  `;
  document.body.appendChild(attachFormEl);

  attachFormEl.addEventListener('click', (e) => {
    if (e.target === attachFormEl) closeAttachForm();
  });
  attachFormEl.querySelector('#attach-form-close').addEventListener('click', closeAttachForm);
  attachFormEl.querySelector('#attach-submit').addEventListener('click', submitAttachTask);

  return attachFormEl;
}

// 同ワークスペース内の付け先候補（単独タスク・Epic問わずh3、完了以外、自分以外）を集める
function collectAttachCandidates(project, excludeId) {
  if (!lastBoardData) return [];
  const seen = new Map();
  for (const col of lastBoardData.columns) {
    for (const item of col.items) {
      if (item.isChild) continue; // h4子タスクは付け先にできない（親の親禁止）
      if (item.project !== project) continue;
      if (item.id === excludeId) continue;
      if (!item.id || item.id === '-') continue;
      if (item.status === '完了') continue;
      seen.set(item.id, item);
    }
  }
  return [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function openAttachForm(item) {
  const form = getOrCreateAttachForm();
  const select = form.querySelector('#attach-target-parent');
  select.innerHTML = '';
  const candidates = collectAttachCandidates(item.project, item.id);
  for (const c of candidates) {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = `[${c.id}] ${c.title}`;
    select.appendChild(opt);
  }
  const errorEl = form.querySelector('#attach-error');
  if (candidates.length === 0) {
    errorEl.textContent = '同じワークスペース内に付け先にできるタスクがないよ';
    errorEl.style.display = 'block';
  } else {
    errorEl.style.display = 'none';
  }
  form.dataset.taskId = item.id;
  form.dataset.title = item.title;
  form.classList.add('modal-visible');
}

function closeAttachForm() {
  if (attachFormEl) attachFormEl.classList.remove('modal-visible');
}

async function submitAttachTask() {
  const form = getOrCreateAttachForm();
  const errorEl = form.querySelector('#attach-error');
  errorEl.style.display = 'none';

  const taskId = form.dataset.taskId;
  const select = form.querySelector('#attach-target-parent');
  const newParentId = select.value;

  if (!newParentId) {
    errorEl.textContent = '付け先を選んでね';
    errorEl.style.display = 'block';
    return;
  }

  const submitBtn = form.querySelector('#attach-submit');
  submitBtn.disabled = true;
  submitBtn.textContent = '処理中...';

  try {
    const resp = await fetch('/api/attach-parent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, newParentId }),
    });
    const result = await resp.json().catch(() => ({}));
    if (resp.ok) {
      closeAttachForm();
      showNoticeDialog(`「${form.dataset.title}」を ${newParentId} の親につけたよ`);
      if (currentModalItemId === taskId) closeModal();
      closeChildModal();
    } else {
      errorEl.textContent = result.error || '親につける処理に失敗したよ';
      errorEl.style.display = 'block';
    }
  } catch (e) {
    errorEl.textContent = 'ネットワークエラーだよ: ' + e.message;
    errorEl.style.display = 'block';
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = '親につける';
  }
}

// --- Detach (親から外す) ---
function confirmAndDetachTask(taskId, title) {
  showConfirmDialog(
    `「[${taskId}] ${title}」を親から外して単独タスクにしますか？`,
    () => submitDetachTask(taskId, title),
    '親から外す'
  );
}

async function submitDetachTask(taskId, title) {
  try {
    const resp = await fetch('/api/detach-parent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId }),
    });
    const result = await resp.json().catch(() => ({}));
    if (resp.ok) {
      showNoticeDialog(`「${title}」を親から外して単独タスクにしたよ`);
      if (currentModalItemId === taskId) closeModal();
      closeChildModal();
    } else {
      showNoticeDialog(result.error || '親から外す処理に失敗したよ');
    }
  } catch (e) {
    showNoticeDialog('ネットワークエラーだよ: ' + e.message);
  }
}

// --- Create Workspace Dialog (KT-060) ---
let createWsFormEl = null;

function getOrCreateCreateWsForm() {
  if (createWsFormEl) return createWsFormEl;
  createWsFormEl = document.createElement('div');
  // KT-112: 詳細モーダル上から開くため二次モーダル扱いにする
  createWsFormEl.className = 'modal-overlay modal-overlay-secondary';
  createWsFormEl.innerHTML = `
    <div class="modal-content create-ws-modal">
      <button class="modal-close" id="create-ws-close">&times;</button>
      <h3 class="add-form-title">ワークスペースを作成</h3>
      <div class="settings-group">
        <label>表示名</label>
        <input type="text" id="ws-name" placeholder="例: my-tool" />
      </div>
      <div class="settings-group">
        <label>ディレクトリ名</label>
        <input type="text" id="ws-dirname" placeholder="例: my-tool" />
      </div>
      <div class="settings-group">
        <label>親ディレクトリ</label>
        <input type="text" id="ws-parentdir" placeholder="C:/shinano/dev/kiro" />
      </div>
      <div class="settings-group">
        <label>プレフィクス（英大字2文字）</label>
        <input type="text" id="ws-prefix" placeholder="例: MT" maxlength="2" style="text-transform:uppercase" />
      </div>
      <div class="settings-group">
        <label>backlogファイル名</label>
        <input type="text" id="ws-backlogfile" placeholder="例: my-tool" />
      </div>
      <div class="ws-cli-warning" id="create-ws-cli-warning" style="display:none">
        ${iconHtml('warning')} kiro CLIが見つかっていないよ。ワークスペースの作成自体はできるけど、作成後にkiroで自動的に開くことはできないよ。
      </div>
      <div class="edit-error" id="create-ws-error" style="display:none"></div>
      <button class="add-task-submit" id="create-ws-submit">作成して開く</button>
    </div>
  `;
  document.body.appendChild(createWsFormEl);

  createWsFormEl.addEventListener('click', (e) => {
    if (e.target === createWsFormEl) closeCreateWsForm();
  });
  createWsFormEl.querySelector('#create-ws-close').addEventListener('click', closeCreateWsForm);
  createWsFormEl.querySelector('#create-ws-submit').addEventListener('click', submitCreateWorkspace);

  // 表示名 → ディレクトリ名/backlogファイル名を自動追従（未編集時のみ）
  const nameInput = createWsFormEl.querySelector('#ws-name');
  const dirInput = createWsFormEl.querySelector('#ws-dirname');
  const backlogInput = createWsFormEl.querySelector('#ws-backlogfile');
  let dirTouched = false;
  let backlogTouched = false;
  dirInput.addEventListener('input', () => { dirTouched = true; });
  backlogInput.addEventListener('input', () => { backlogTouched = true; });
  nameInput.addEventListener('input', () => {
    const slug = nameInput.value.trim();
    if (!dirTouched) dirInput.value = slug;
    if (!backlogTouched) backlogInput.value = slug;
  });
  createWsFormEl.dataset.dirTouchedReset = '1';

  return createWsFormEl;
}

function openCreateWorkspaceForm(item) {
  const form = getOrCreateCreateWsForm();
  form.querySelector('#ws-name').value = '';
  form.querySelector('#ws-dirname').value = '';
  form.querySelector('#ws-parentdir').value = (currentBoardData && currentBoardData.defaultParentDir) || 'C:/shinano/dev/kiro';
  form.querySelector('#ws-prefix').value = '';
  form.querySelector('#ws-backlogfile').value = '';
  form.querySelector('#create-ws-error').style.display = 'none';
  // KT-118: kiro CLI未検出なら作成前に警告しておく（作成自体は止めない。事後の起動失敗で気づかせない）
  const cliWarning = form.querySelector('#create-ws-cli-warning');
  cliWarning.style.display = (currentBoardData && currentBoardData.kiroCliAvailable === false) ? 'block' : 'none';
  form.dataset.taskId = (item && item.id) || '';
  form.classList.add('modal-visible');
  setTimeout(() => form.querySelector('#ws-name').focus(), 100);
}

function closeCreateWsForm() {
  if (createWsFormEl) createWsFormEl.classList.remove('modal-visible');
}

async function submitCreateWorkspace() {
  const form = getOrCreateCreateWsForm();
  const errorEl = form.querySelector('#create-ws-error');
  errorEl.style.display = 'none';

  const name = form.querySelector('#ws-name').value.trim();
  const dirName = form.querySelector('#ws-dirname').value.trim();
  const parentDir = form.querySelector('#ws-parentdir').value.trim();
  const prefix = form.querySelector('#ws-prefix').value.trim().toUpperCase();
  const backlogFile = form.querySelector('#ws-backlogfile').value.trim();

  if (!name) {
    errorEl.textContent = '表示名を入れてね';
    errorEl.style.display = 'block';
    return;
  }
  if (!/^[A-Za-z0-9_-]+$/.test(dirName)) {
    errorEl.textContent = 'ディレクトリ名は英数字・-・_のみ使えるよ';
    errorEl.style.display = 'block';
    return;
  }
  if (!/^[A-Z]{2}$/.test(prefix)) {
    errorEl.textContent = 'プレフィクスは英大字2文字にしてね（例: MT）';
    errorEl.style.display = 'block';
    return;
  }
  // 既存prefixとの重複チェック（フロント側の早期フィードバック。サーバー側でも検証する）
  if (currentBoardData && currentBoardData.projects) {
    // projectsは表示名一覧なのでprefix直接チェックはできないため、サーバー側の400に委ねる
  }
  if (!/^[A-Za-z0-9_-]+$/.test(backlogFile)) {
    errorEl.textContent = 'backlogファイル名は英数字・-・_のみ使えるよ';
    errorEl.style.display = 'block';
    return;
  }

  const submitBtn = form.querySelector('#create-ws-submit');
  submitBtn.disabled = true;
  submitBtn.textContent = '作成中...';

  try {
    const resp = await fetch('/api/create-workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, dirName, parentDir, prefix, backlogFile }),
    });
    const result = await resp.json().catch(() => ({}));
    if (resp.ok) {
      closeCreateWsForm();
      if (result.warning) showNoticeDialog(result.warning); // KT-102: alert()はWebviewで反応しないため置き換え
    } else {
      errorEl.textContent = result.error || '作成に失敗したよ';
      errorEl.style.display = 'block';
    }
  } catch (e) {
    errorEl.textContent = 'ネットワークエラーだよ: ' + e.message;
    errorEl.style.display = 'block';
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = '作成して開く';
  }
}

// KT-108: ミニボード子カード1枚を構築する（フラット表示・マトリクス表示の両方から呼ばれる共通関数）
function buildMiniBoardCard(epic, col, child, isDoneCol, highlightId) {
  const card = document.createElement('div');
  card.className = 'card card-child card-draggable';
  if (child.todayFlag) card.classList.add('card-today');
  if (child.running) card.classList.add('is-running');
  card.dataset.project = epic.project;
  if (child.lane) card.dataset.lane = child.lane;
  card.setAttribute('draggable', 'true');
  card.dataset.taskId = child.id;

  card.addEventListener('dragstart', (e) => {
    dragData = { id: child.id, isChild: true, sourceColId: col.id, parentId: epic.id, sourceLane: child.lane || null };
    card.classList.add('card-dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', child.id);
  });
  card.addEventListener('dragend', () => {
    card.classList.remove('card-dragging');
    dragData = null;
    document.querySelectorAll('.mini-col-body.drop-over, .mini-matrix-cell.drop-over').forEach(el => el.classList.remove('drop-over'));
    document.querySelectorAll('.card-drop-above').forEach(el => el.classList.remove('card-drop-above'));
    document.querySelectorAll('.card-drop-below').forEach(el => el.classList.remove('card-drop-below'));
    document.querySelectorAll('.card-drop-attach').forEach(el => el.classList.remove('card-drop-attach'));
  });

  const childSpinner = buildSpinnerHtml(child, true);
  const childId = child.id ? `<div class="card-id">${childSpinner}${escapeHtml(child.id)}</div>` : '';
  const childTitle = `<div class="card-title">${escapeHtml(child.title)}</div>`;

  const mParts = [];
  if (child.category && child.category !== '-') {
    mParts.push(`<span class="card-tag category">${escapeHtml(child.category)}</span>`);
  }
  if (child.assignee) {
    mParts.push(`<span class="card-tag">${escapeHtml(child.assignee)}</span>`);
  }
  if (child.artifacts && child.artifacts.length > 0) {
    mParts.push(`<span class="card-tag artifact-indicator" title="成果物あり">${iconHtml('attachFile')}</span>`);
  }
  const childGitlabBadge = buildGitlabIssueBadgeHtml({ ...child, project: epic.project });
  if (childGitlabBadge) mParts.push(childGitlabBadge);
  const childRedmineBadge = buildRedmineIssueBadgeHtml({ ...child, project: epic.project });
  if (childRedmineBadge) mParts.push(childRedmineBadge);
  if (child.completedDate) {
    mParts.push(`<span class="card-tag completed-date" title="完了日">${escapeHtml(child.completedDate)}</span>`);
  }
  const mHtml = mParts.length > 0 ? `<div class="card-meta">${mParts.join('')}</div>` : '';

  // ピンボタン（ミニボード子カード）
  const childPinHtml = child.id
    ? `<button class="today-pin-btn${child.todayFlag ? ' pin-active' : ''}" data-task-id="${child.id}" data-is-child="true" title="今日やる">${iconHtml('pin')}</button>`
    : '';
  // 今週やるボタン（ミニボード子カード。KT-108）
  const childWeekHtml = child.id
    ? `<button class="thisweek-pin-btn${child.thisWeekFlag ? ' pin-active' : ''}" data-task-id="${child.id}" data-is-child="true" title="今週やる">${iconHtml('calendar')}</button>`
    : '';

  // 削除ボタン（ミニボード子カード。完了カラムには不要, KT-096）
  const childDeleteHtml = (child.id && !isDoneCol)
    ? `<button class="delete-task-btn" data-task-id="${child.id}" data-is-child="true" data-title="${escapeHtml(child.title)}" title="削除する">${iconHtml('restoreFromTrash')}</button>`
    : '';

  card.innerHTML = `${childPinHtml}${childWeekHtml}${childDeleteHtml}${childId}${childTitle}${mHtml}`;
  card.classList.add('card-clickable');
  card.addEventListener('click', (e) => {
    if (e.defaultPrevented) return;
    // childにproject情報を付与（リンク生成用）
    const childWithProject = { ...child, project: epic.project };
    openCardDetail(childWithProject, epic);
  });

  // KT-072: 親リンクから開いた対象子タスクを一時ハイライト＋スクロール
  if (highlightId && child.id === highlightId) {
    card.classList.add('card-flash');
    setTimeout(() => {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    setTimeout(() => card.classList.remove('card-flash'), 2800);
  }

  return card;
}

function buildMiniBoard(epic) {
  const container = document.getElementById('mini-board');
  if (!container) return;
  container.innerHTML = '';

  // KT-072: 親リンク経由で開いた時のハイライト対象子タスクID（この描画で1回だけ消費）
  const highlightId = pendingHighlightChildId;

  const children = epic.children || [];
  const columns = currentBoardData.columns;

  // KT-108: 列ごとの下ごしらえ（フィルタ・limit計算）を先に済ませる（メインボードのcolMetasと同じ思想）
  const colMetas = columns.map(col => {
    const isDoneCol = col.compact || col.id === 'done';
    let matchedChildren = children.filter(c => col.match.includes(c.status));
    if (isDoneCol) {
      matchedChildren = [...matchedChildren].sort((a, b) => {
        if (a.completedDate && b.completedDate) {
          const dateCmp = b.completedDate.localeCompare(a.completedDate);
          if (dateCmp !== 0) return dateCmp;
          if (a.completedTs && b.completedTs) {
            const tsCmp = b.completedTs.localeCompare(a.completedTs);
            if (tsCmp !== 0) return tsCmp;
          }
          return (b.id || '').localeCompare(a.id || '');
        }
        if (a.completedDate && !b.completedDate) return -1;
        if (!a.completedDate && b.completedDate) return 1;
        return 0;
      });
    }

    const miniDoneTodayActive = isDoneCol && doneTodayOnly;
    if (miniDoneTodayActive) {
      const todayStr = getTodayJST();
      matchedChildren = matchedChildren.filter(c => c.completedDate === todayStr);
    }

    const miniLimitDefault = isDoneCol ? (col.limit || null) : null;
    const miniLimitKey = 'miniColLimit_' + col.id;
    const miniLimit = miniLimitDefault ? parseInt(localStorage.getItem(miniLimitKey) || miniLimitDefault, 10) : null;
    const miniTotalBeforeLimit = matchedChildren.length;
    const miniExpanded = expandedMiniCols.has(col.id);
    const highlightBeyondLimit = highlightId && miniLimit && matchedChildren.slice(miniLimit).some(c => c.id === highlightId);
    let miniHidden = 0;
    if (miniLimit && miniTotalBeforeLimit > miniLimit && !miniExpanded && !miniDoneTodayActive && !highlightBeyondLimit) {
      miniHidden = miniTotalBeforeLimit - miniLimit;
      matchedChildren = matchedChildren.slice(0, miniLimit);
    }

    return { col, isDoneCol, matchedChildren, miniDoneTodayActive, miniLimit, miniTotalBeforeLimit, miniExpanded, miniHidden };
  });

  // 列ヘッダー（ラベル・件数/limit・達成トグル・＋ボタン）のHTMLを共通生成
  function buildMiniColumnHeaderHtml(meta) {
    const { col, isDoneCol, matchedChildren, miniDoneTodayActive, miniLimit, miniTotalBeforeLimit } = meta;
    const doneTodayToggleHtml = isDoneCol
      ? `<button class="done-today-btn${doneTodayOnly ? ' filter-active' : ''}" data-mini-done-today="1" title="本日完了分のみ表示（達成感モード）">${iconHtml('celebration')} 今日</button>`
      : '';
    let countHtml;
    if (miniDoneTodayActive) {
      countHtml = `<span class="count done-today-count">${iconHtml('celebration')} ${matchedChildren.length}</span>`;
    } else if (miniLimit) {
      countHtml = `<input type="number" class="limit-input mini-limit-input" value="${miniLimit}" min="1" max="${miniTotalBeforeLimit}" data-col-id="${col.id}" title="表示件数 (全${miniTotalBeforeLimit}件)"><span class="count-total">/ ${miniTotalBeforeLimit}</span>`;
    } else {
      countHtml = `<span class="count">${matchedChildren.length}</span>`;
    }
    return `
      <span>${col.label}</span>
      <div class="column-header-right">
        ${doneTodayToggleHtml}
        ${countHtml}
        <button class="add-task-btn add-task-btn-mini" data-col-status="${col.match[0]}" data-parent-id="${epic.id}" data-project="${epic.project}" title="子タスク追加">+</button>
      </div>
    `;
  }

  // 完了カラムは今まで通りフラット表示の.mini-colとして描画（レーン分割の対象外）
  function renderMiniFlatColumn(meta) {
    const { col, isDoneCol, matchedChildren, miniDoneTodayActive, miniLimit, miniTotalBeforeLimit, miniExpanded, miniHidden } = meta;
    const colEl = document.createElement('div');
    colEl.className = 'mini-col';
    colEl.innerHTML = `
      <div class="mini-col-header">${buildMiniColumnHeaderHtml(meta)}</div>
      <div class="mini-col-body"></div>
    `;
    const body = colEl.querySelector('.mini-col-body');
    setupDropZone(body, col.id, col.match, true, epic.id);
    for (const child of matchedChildren) {
      body.appendChild(buildMiniBoardCard(epic, col, child, isDoneCol, highlightId));
    }

    if (miniDoneTodayActive && matchedChildren.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'done-today-empty done-today-empty-mini';
      empty.innerHTML = `<span class="done-today-empty-emoji">${iconHtml('eco')}</span><span>今日はまだ</span>`;
      body.appendChild(empty);
    } else if (isDoneCol && !miniDoneTodayActive) {
      if (miniHidden > 0) {
        const summary = document.createElement('div');
        summary.className = 'card card-child card-summary';
        summary.innerHTML = `<span class="summary-label">他 ${miniHidden} 件</span><span class="summary-chevron">▾</span>`;
        summary.title = 'クリックで全件表示';
        summary.addEventListener('click', () => {
          expandedMiniCols.add(col.id);
          buildMiniBoard(epic);
        });
        body.appendChild(summary);
      } else if (miniExpanded && miniLimit && miniTotalBeforeLimit > miniLimit) {
        const collapse = document.createElement('div');
        collapse.className = 'card card-child card-summary card-summary-collapse';
        collapse.innerHTML = `<span class="summary-label">折りたたむ</span><span class="summary-chevron">▴</span>`;
        collapse.title = 'クリックで折りたたむ';
        collapse.addEventListener('click', () => {
          expandedMiniCols.delete(col.id);
          buildMiniBoard(epic);
        });
        body.appendChild(collapse);
      }
    }
    return colEl;
  }

  const MINI_LANE_DEFS = [
    { key: 'today', label: `${iconHtml('pin')} today` },
    { key: 'thisweek', label: `${iconHtml('calendar')} thisweek` },
    { key: 'stock', label: `${iconHtml('inventory2')} stock` },
  ];

  // KT-108: メインボードと同じ「行=レーン, 列=ステータス」のマトリクス。各セルが独立した背景の箱になる。
  function renderMiniMatrix(matrixMetas) {
    const wrap = document.createElement('div');
    wrap.className = 'mini-board-matrix';
    wrap.style.gridTemplateColumns = `60px repeat(${matrixMetas.length}, minmax(100px, 1fr))`;

    const corner = document.createElement('div');
    corner.className = 'mini-matrix-corner';
    wrap.appendChild(corner);
    for (const meta of matrixMetas) {
      const header = document.createElement('div');
      header.className = 'mini-matrix-col-header';
      header.innerHTML = buildMiniColumnHeaderHtml(meta);
      wrap.appendChild(header);
    }

    MINI_LANE_DEFS.forEach((laneDef, laneIdx) => {
      if (laneIdx > 0) {
        const divider = document.createElement('div');
        divider.className = 'mini-matrix-lane-divider';
        divider.style.gridColumn = `1 / span ${matrixMetas.length + 1}`;
        wrap.appendChild(divider);
      }

      const laneHeader = document.createElement('div');
      laneHeader.className = 'mini-matrix-lane-header';
      laneHeader.dataset.lane = laneDef.key;
      const laneTotal = matrixMetas.reduce((sum, m) => sum + m.matchedChildren.filter(c => (c.lane || 'stock') === laneDef.key).length, 0);
      laneHeader.innerHTML = `<span>${laneDef.label}</span><span class="lane-group-count">${laneTotal}</span>`;
      wrap.appendChild(laneHeader);

      for (const meta of matrixMetas) {
        const { col, isDoneCol, matchedChildren } = meta;
        const cell = document.createElement('div');
        cell.className = 'mini-matrix-cell';
        cell.dataset.colId = col.id;
        cell.dataset.lane = laneDef.key;
        const laneChildren = matchedChildren.filter(c => (c.lane || 'stock') === laneDef.key);
        setupDropZone(cell, col.id, col.match, true, epic.id, laneDef.key);
        for (const child of laneChildren) {
          cell.appendChild(buildMiniBoardCard(epic, col, child, isDoneCol, highlightId));
        }
        wrap.appendChild(cell);
      }
    });

    return wrap;
  }

  const miniMatrixMetas = colMetas.filter(m => !m.isDoneCol);
  const miniFlatOnlyMetas = colMetas.filter(m => m.isDoneCol);

  if (miniSwimlaneEnabled && miniMatrixMetas.length > 0) {
    container.appendChild(renderMiniMatrix(miniMatrixMetas));
    for (const meta of miniFlatOnlyMetas) {
      container.appendChild(renderMiniFlatColumn(meta));
    }
  } else {
    for (const meta of colMetas) {
      container.appendChild(renderMiniFlatColumn(meta));
    }
  }

  // ミニボード完了カラムのlimit入力欄にイベント設定
  container.querySelectorAll('.mini-limit-input').forEach(input => {
    input.addEventListener('change', (e) => {
      const colId = e.target.dataset.colId;
      const val = parseInt(e.target.value, 10);
      if (val > 0) {
        localStorage.setItem('miniColLimit_' + colId, val);
        buildMiniBoard(epic);
      }
    });
  });

  // ミニボード内「本日完了だけ」トグルにイベント設定（状態はメインと共有）
  container.querySelectorAll('[data-mini-done-today]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      doneTodayOnly = !doneTodayOnly;
      localStorage.setItem('doneTodayOnly', doneTodayOnly);
      buildMiniBoard(epic);         // ミニボードを再描画
      if (lastBoardData) renderBoard(lastBoardData); // メインボードも同期
    });
  });

  // ミニボード内の+ボタンにイベント設定
  container.querySelectorAll('.add-task-btn-mini').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openAddTaskForm(btn.dataset.colStatus, btn.dataset.project, btn.dataset.parentId);
    });
  });

  // ミニボード内のピンボタンにイベント設定
  container.querySelectorAll('.today-pin-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const taskId = btn.dataset.taskId;
      const isChild = btn.dataset.isChild === 'true';
      const isActive = btn.classList.contains('pin-active');
      toggleTodayFlag(taskId, isChild, !isActive);
    });
  });

  // ミニボード内の今週やるボタンにイベント設定（KT-108）
  container.querySelectorAll('.thisweek-pin-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const taskId = btn.dataset.taskId;
      const isChild = btn.dataset.isChild === 'true';
      const isActive = btn.classList.contains('pin-active');
      toggleThisWeekFlag(taskId, isChild, !isActive);
    });
  });

  // ミニボード内の削除ボタンにイベント設定（KT-096）
  container.querySelectorAll('.delete-task-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (btn.disabled) return;
      const taskId = btn.dataset.taskId;
      const isChild = btn.dataset.isChild === 'true';
      const title = btn.dataset.title || taskId;
      confirmAndDeleteTask(taskId, isChild, title);
    });
  });

  // ⏹ ミニボード内の実行中スピナークリックで停止（KT-132）
  setupSpinnerStopEvents(container, () => buildMiniBoard(epic));

  // ハイライト対象は1回の描画で消費する（ws更新等での再描画で再フラッシュさせない, KT-072）
  pendingHighlightChildId = null;
}

function setupCardClick(card, item) {
  card.addEventListener('click', (ev) => {
    if (ev.defaultPrevented) return;
    openCardDetail(item);
  });
}

// --- Add Task Form ---
// KT-019: 件名・分類・説明の入力部分は編集モードと同じ共通部品(buildTaskFieldsFormHtml)を使う。
// プロジェクト選択・初期ステータス選択のみ新規作成専用フィールドとして残す。
let addFormEl = null;

function getOrCreateAddForm() {
  if (addFormEl) return addFormEl;
  addFormEl = document.createElement('div');
  // KT-112: 詳細/EPICモーダルの上に重ねて開くため、通常モーダル(z-index:1000)より
  // 手前に来る二次モーダル用クラスを付与する（同一z-indexだとDOM追加順で背面に隠れる）
  addFormEl.className = 'modal-overlay modal-overlay-secondary';
  addFormEl.innerHTML = `
    <div class="modal-content add-task-modal">
      <button class="modal-close" id="add-form-close">&times;</button>
      <h3 class="add-form-title">タスク追加</h3>
      <div class="settings-group" id="add-task-project-group">
        <label>ワークスペース</label>
        <select id="add-task-project">
          <option value="inbox">未ワークスペース (Inbox)</option>
        </select>
      </div>
      <div class="add-task-quick-row">
        <div class="settings-group">
          <label>ステータス</label>
          <select id="add-task-status">
            <option value="未着手">未着手</option>
            <option value="進行中">進行中</option>
            <option value="保留">保留</option>
          </select>
        </div>
        <div class="settings-group">
          <label>いつやる？（KT-108）</label>
          <select id="add-task-lane">
            <option value="stock" selected>stock（未定）</option>
            <option value="thisweek">thisweek（今週）</option>
            <option value="today">today（今日）</option>
          </select>
        </div>
      </div>
      <div class="edit-fields" id="add-task-fields"></div>
      <div class="edit-error" id="add-task-error" style="display:none"></div>
      <button class="add-task-submit" id="add-task-submit">追加</button>
    </div>
  `;
  document.body.appendChild(addFormEl);

  addFormEl.addEventListener('click', (e) => {
    if (e.target === addFormEl) closeAddForm();
  });
  addFormEl.querySelector('#add-form-close').addEventListener('click', closeAddForm);

  addFormEl.querySelector('#add-task-submit').addEventListener('click', submitAddTask);

  return addFormEl;
}

function openAddTaskForm(defaultStatus, defaultProject, parentId) {
  const form = getOrCreateAddForm();

  // 件名・分類・説明フィールドを編集モードと同じ部品で再構築（毎回クリア状態）
  const fieldsContainer = form.querySelector('#add-task-fields');
  fieldsContainer.innerHTML = buildTaskFieldsFormHtml({}, 'add');
  wireCategoryOtherToggle(fieldsContainer, 'add');
  form.querySelector('#add-task-error').style.display = 'none';

  // Enterキーで送信（件名inputのみ。説明textareaはEnterで改行させたいので対象外）
  const titleInput = fieldsContainer.querySelector('.add-title-input');
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitAddTask();
  });

  // プロジェクト選択肢を更新
  const projectSelect = form.querySelector('#add-task-project');
  projectSelect.innerHTML = '<option value="inbox">未ワークスペース (Inbox)</option>';
  if (currentBoardData && currentBoardData.projects) {
    for (const p of currentBoardData.projects) {
      const opt = document.createElement('option');
      opt.value = p;
      opt.textContent = p;
      projectSelect.appendChild(opt);
    }
  }

  // デフォルトプロジェクト設定
  if (defaultProject) {
    projectSelect.value = defaultProject;
  }

  // 親ID保持（子タスク追加用）
  form.dataset.parentId = parentId || '';

  // 子タスク追加時はラベルを変える
  const titleLabel = form.querySelector('.add-form-title');
  if (parentId) {
    titleLabel.textContent = `子タスク追加 (${parentId})`;
    projectSelect.disabled = true;
  } else {
    titleLabel.textContent = 'タスク追加';
    projectSelect.disabled = false;
  }

  // ステータスのデフォルト値
  if (defaultStatus) {
    form.querySelector('#add-task-status').value = defaultStatus;
  }

  // KT-108: 「いつやる？」は毎回デフォルトstockにリセット（前回選択を持ち越さない）
  form.querySelector('#add-task-lane').value = 'stock';

  form.classList.add('modal-visible');
  setTimeout(() => titleInput.focus(), 100);
}

function closeAddForm() {
  if (addFormEl) addFormEl.classList.remove('modal-visible');
}

async function submitAddTask() {
  const form = getOrCreateAddForm();
  const fieldsContainer = form.querySelector('#add-task-fields');
  const errorEl = form.querySelector('#add-task-error');
  errorEl.style.display = 'none';

  const title = fieldsContainer.querySelector('.add-title-input').value.trim();
  const project = form.querySelector('#add-task-project').value;
  const status = form.querySelector('#add-task-status').value;
  const parentId = form.dataset.parentId || '';
  const category = readCategoryValue(fieldsContainer, 'add');
  const description = fieldsContainer.querySelector('.add-desc-input').value;

  if (!title) {
    fieldsContainer.querySelector('.add-title-input').focus();
    return;
  }
  if (/[\r\n]/.test(title)) {
    errorEl.textContent = '件名に改行は入れられないよ';
    errorEl.style.display = 'block';
    return;
  }

  // KT-108: 新規タスクの「いつやる？」（デフォルトstock）
  const laneSelectEl = form.querySelector('#add-task-lane');
  const lane = laneSelectEl ? laneSelectEl.value : 'stock';

  try {
    const body = { title, project, status, origin: 'user', category, description };
    if (parentId) body.parentId = parentId;

    const resp = await fetch('/api/add-task', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (resp.ok) {
      // KT-108: stock以外を選んだ場合のみ、追加直後のタスクにレーンフラグを立てる
      // （stockはフラグ無しがデフォルト状態なので何もしなくてよい）
      if (lane !== 'stock') {
        const created = await resp.json().catch(() => null);
        const newId = created && created.id;
        if (newId && newId !== '未採番') {
          const isChildFlag = !!parentId;
          await moveToLane(newId, isChildFlag, lane);
        }
      }
      closeAddForm();
    } else {
      const err = await resp.json().catch(() => ({}));
      errorEl.textContent = err.error || '追加に失敗したよ';
      errorEl.style.display = 'block';
      console.error('[add-task] Failed:', err.error);
    }
  } catch (e) {
    errorEl.textContent = 'ネットワークエラーだよ';
    errorEl.style.display = 'block';
    console.error('[add-task] Network error:', e);
  }
}

// --- Init ---
applySettings();
connect();

// KT-122: ヘッダー(.header)は position:sticky top:0 で常に上部に固定表示される。
// スイムレーン表示(レーンON)時のステータス列見出し(.matrix-col-header/.matrix-corner)を
// ヘッダーの直下にstickyで固定するため、ヘッダーの実測高さをCSS変数--header-hに反映する。
// プロジェクトバッジの折り返し等でヘッダー高さは可変なため、ResizeObserverで追従させる。
if (headerEl) {
  const updateHeaderHeight = () => {
    const h = headerEl.getBoundingClientRect().height;
    if (h > 0) document.documentElement.style.setProperty('--header-h', h + 'px');
  };
  updateHeaderHeight();
  if (window.ResizeObserver) {
    new ResizeObserver(updateHeaderHeight).observe(headerEl);
  } else {
    window.addEventListener('resize', updateHeaderHeight);
  }
}

// ============================================================
// KT-066: タスク検索パレット（コマンドパレット型）
// ============================================================
// 仕様書: docs/plans/kt066-search-palette-spec.md
//
// 設計のポイント:
//  - サーバー変更なし。currentBoardData から検索インデックスを組む（実体約200件なので同期処理で足りる）
//  - 未完了h4子タスクは columns[].items[] に単独では存在せず Epic の children 内にしか居ないため、
//    2パス走査＋ID重複排除でインデックスを作る
//  - 常に全ワークスペース横断。結果はWS単位でグルーピングし、今いるWSのグループを最上位に置く
//  - 着地は既存資産を再利用（h3 → openCardDetail / h4 → openEpicWithHighlight[KT-072]）
//  - 検索でタスクを開いても、ボードのワークスペースフィルタは変更しない

const SEARCH_RESULT_LIMIT = 60;

let searchPaletteEl = null;
let searchIndexCache = null;   // { stamp, entries }
let searchQuery = '';          // 直前のクエリ（メモリのみ。localStorageには保存しない）
let searchHitEntries = [];     // 描画中のヒット（グループ見出しを含まないフラット配列）
let searchSelectedIdx = 0;

// --- 正規化ヘルパー ---
// NFKC + 小文字化で「全角で打っても半角に当たる／大文字小文字を無視する」を実現する
function searchNorm(s) {
  if (s === null || s === undefined) return '';
  let str = String(s);
  if (str.normalize) str = str.normalize('NFKC');
  return str.toLowerCase();
}
// ID用: ハイフン・アンダースコア・空白を除去（KT-066 → kt066）
function searchNormIdFlat(s) {
  return searchNorm(s).replace(/[-_\s]/g, '');
}
// ID用: 数字部分のみ、ゼロ埋めを外した数値文字列（KT-066 → 66）
function searchNormIdNum(s) {
  const m = searchNorm(s).match(/(\d+)/);
  return m ? String(parseInt(m[1], 10)) : '';
}
// ID用: プレフィクスの英字部分のみ（KT-066 → kt）
function searchNormIdPrefix(s) {
  const m = searchNormIdFlat(s).match(/^([a-z]+)/);
  return m ? m[1] : '';
}

// --- 検索インデックス ---
function searchMakeEntry(item, extra) {
  const artifacts = Array.isArray(item.artifacts) ? item.artifacts : [];
  const category = (item.category && item.category !== '-') ? item.category : '';
  const e = {
    id: item.id || '',
    title: item.title || '',
    description: item.description || '',
    status: item.status || '',
    category,
    assignee: item.assignee || '',
    origin: item.origin || '',
    artifacts,
    completedDate: item.completedDate || '',
    project: extra.project || item.project || '',
    isChild: !!(extra.isChild || item.isChild),
    parentId: item.parentId || extra.parentId || null,
    parentTitle: item.parentTitle || extra.parentTitle || '',
    epicRef: extra.epicRef || null,
    item,
  };
  e.norm = {
    id: searchNorm(e.id),
    idFlat: searchNormIdFlat(e.id),
    idNum: searchNormIdNum(e.id),
    idPrefix: searchNormIdPrefix(e.id),
    title: searchNorm(e.title),
    description: searchNorm(e.description),
    status: searchNorm(e.status),
    category: searchNorm(e.category),
    assignee: searchNorm(e.assignee),
    origin: searchNorm(e.origin),
    artifacts: searchNorm(artifacts.join(' ')),
    project: searchNorm(e.project),
  };
  return e;
}

function buildSearchIndex() {
  if (!currentBoardData || !currentBoardData.columns) return [];
  const stamp = currentBoardData.updatedAt || '';
  if (searchIndexCache && searchIndexCache.stamp === stamp) return searchIndexCache.entries;

  const byId = new Map();
  const entries = [];
  const addEntry = (item, extra) => {
    if (!item || !item.id || item.id === '-') return null;
    if (byId.has(item.id)) return byId.get(item.id);
    const e = searchMakeEntry(item, extra);
    byId.set(item.id, e);
    entries.push(e);
    return e;
  };

  // Pass 1: 各カラムの単独カード（h3タスク＋完了h4子タスク[KT-079]）
  for (const col of currentBoardData.columns) {
    for (const item of (col.items || [])) addEntry(item, {});
  }
  // Pass 2: Epicのchildren（未完了h4子タスクはここにしか居ない）。
  // 既存IDに当たった場合はサーバー付与済みのPass1側を残し、epicRef/親タイトルだけ補完する。
  for (const col of currentBoardData.columns) {
    for (const item of (col.items || [])) {
      if (!item.children || item.children.length === 0) continue;
      for (const child of item.children) {
        const existing = byId.get(child.id);
        if (existing) {
          if (!existing.epicRef) existing.epicRef = item;
          if (!existing.parentTitle) existing.parentTitle = item.title || '';
          continue;
        }
        addEntry(child, {
          project: item.project,
          isChild: true,
          parentId: item.id,
          parentTitle: item.title || '',
          epicRef: item,
        });
      }
    }
  }

  searchIndexCache = { stamp, entries };
  return entries;
}

// --- スコアリング ---
// 1トークンにつき「当たったフィールドの中で最も高い点」を返す。0なら不一致。
function searchScoreToken(entry, token) {
  const n = entry.norm;
  const tokenFlat = token.replace(/[-_\s]/g, '');

  if (tokenFlat) {
    if (n.idFlat && n.idFlat === tokenFlat) return 1000;
    // ゼロ埋めの差を吸収する（kt-66 / kt66 / kt006 → KT-066 / KT-006 に当てる）
    const pn = tokenFlat.match(/^([a-z]+)(\d+)$/);
    if (pn && n.idPrefix && n.idPrefix === pn[1] && n.idNum && n.idNum === String(parseInt(pn[2], 10))) return 1000;
    if (/^\d+$/.test(tokenFlat) && n.idNum && n.idNum === String(parseInt(tokenFlat, 10))) return 800;
    if (n.idFlat && n.idFlat.includes(tokenFlat)) return 400;
  }
  if (n.title) {
    if (n.title.startsWith(token)) return 300;
    if (n.title.includes(token)) return 200;
  }
  if (n.status && n.status === token) return 120;
  if (n.category && n.category.includes(token)) return 100;
  if (n.project && n.project.includes(token)) return 80;
  if (n.assignee && n.assignee.includes(token)) return 80;
  if (n.artifacts && n.artifacts.includes(token)) return 60;
  if (n.description && n.description.includes(token)) return 40;
  if (n.origin && n.origin === token) return 10;
  return 0;
}

// --- 検索本体 ---
function searchTasks(rawQuery) {
  const q = searchNorm(rawQuery).trim();
  const tokens = q ? q.split(/[\s\u3000]+/).filter(Boolean) : [];
  if (tokens.length === 0) return { groups: [], hits: [], total: 0, tokens: [] };

  const entries = buildSearchIndex();
  const scored = [];
  for (const e of entries) {
    let total = 0;
    let ok = true;
    for (const t of tokens) {
      const s = searchScoreToken(e, t);
      if (s === 0) { ok = false; break; }  // AND条件: 1つでも当たらなければ除外
      total += s;
    }
    if (ok) scored.push({ entry: e, score: total });
  }

  // ワークスペース単位にグルーピング
  const homeProject = homeWorkspace || currentFilter || '';
  const groupMap = new Map();
  for (const s of scored) {
    const key = s.entry.project || '(未分類)';
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key).push(s);
  }

  const groups = [...groupMap.entries()].map(([project, list]) => {
    // グループ内: 未完了→完了 → スコア降順 → ID降順（新しい番号が上）
    list.sort((a, b) => {
      const da = a.entry.status === '完了' ? 1 : 0;
      const db = b.entry.status === '完了' ? 1 : 0;
      if (da !== db) return da - db;
      if (b.score !== a.score) return b.score - a.score;
      return (b.entry.id || '').localeCompare(a.entry.id || '');
    });
    return { project, isHome: !!homeProject && project === homeProject, list };
  });

  // グループ順: 今いるWSを最上位 → ヒット件数降順 → WS名昇順
  groups.sort((a, b) => {
    if (a.isHome !== b.isHome) return a.isHome ? -1 : 1;
    if (b.list.length !== a.list.length) return b.list.length - a.list.length;
    return a.project.localeCompare(b.project);
  });

  // 上限まで詰める
  const hits = [];
  const shownGroups = [];
  for (const g of groups) {
    if (hits.length >= SEARCH_RESULT_LIMIT) break;
    const take = g.list.slice(0, SEARCH_RESULT_LIMIT - hits.length);
    shownGroups.push({ project: g.project, isHome: g.isHome, total: g.list.length, items: take });
    for (const s of take) hits.push(s.entry);
  }

  return { groups: shownGroups, hits, total: scored.length, tokens };
}

// --- ハイライト / スニペット ---
// 注: NFKC正規化は文字数が変わり得るためインデックスがずれる。ハイライトは見た目の話なので
// 長さの変わらない小文字化のみで位置を求める（全角クエリでは色が付かないだけで検索自体は当たる）。
function searchFindRanges(text, tokens) {
  const lower = text.toLowerCase();
  const ranges = [];
  for (const t of tokens) {
    if (!t) continue;
    let from = 0;
    while (ranges.length < 200) {
      const idx = lower.indexOf(t, from);
      if (idx < 0) break;
      ranges.push([idx, idx + t.length]);
      from = idx + t.length;
    }
  }
  if (ranges.length === 0) return [];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [ranges[0].slice()];
  for (let i = 1; i < ranges.length; i++) {
    const last = merged[merged.length - 1];
    if (ranges[i][0] <= last[1]) last[1] = Math.max(last[1], ranges[i][1]);
    else merged.push(ranges[i].slice());
  }
  return merged;
}

function searchHighlight(text, tokens) {
  if (!text) return '';
  const ranges = searchFindRanges(text, tokens);
  if (ranges.length === 0) return escapeHtml(text);
  let out = '';
  let pos = 0;
  for (const [s, e] of ranges) {
    out += escapeHtml(text.slice(pos, s)) + '<mark>' + escapeHtml(text.slice(s, e)) + '</mark>';
    pos = e;
  }
  return out + escapeHtml(text.slice(pos));
}

function searchBuildSnippet(desc, tokens) {
  if (!desc) return '';
  const flat = desc.replace(/\s+/g, ' ').trim();
  const ranges = searchFindRanges(flat, tokens);
  if (ranges.length === 0) return '';
  const first = ranges[0][0];
  const start = Math.max(0, first - 20);
  const end = Math.min(flat.length, first + 60);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < flat.length ? '…' : '';
  return prefix + searchHighlight(flat.slice(start, end), tokens) + suffix;
}

// ステータス表示はカラムのラベル（絵文字入り）を流用する
function searchStatusLabel(status) {
  if (!status) return '';
  if (currentBoardData && currentBoardData.columns) {
    for (const col of currentBoardData.columns) {
      if (col.match && col.match.includes(status)) return col.label;
    }
  }
  return status;
}

// --- パレットUI ---
function getOrCreateSearchPalette() {
  if (searchPaletteEl) return searchPaletteEl;
  searchPaletteEl = document.createElement('div');
  searchPaletteEl.className = 'search-overlay';
  searchPaletteEl.innerHTML = `
    <div class="search-palette">
      <div class="search-input-row">
        <span class="search-input-icon">${iconHtml('search')}</span>
        <input type="text" class="search-input" id="search-input" placeholder="タスクを検索（ID・件名・説明・分類・成果物…）" autocomplete="off" spellcheck="false">
        <span class="search-count" id="search-count"></span>
        <button class="search-close" id="search-close" title="閉じる">&times;</button>
      </div>
      <div class="search-results" id="search-results"></div>
      <div class="search-footer">
        <span class="search-hint"><kbd>↑</kbd><kbd>↓</kbd> 選択　<kbd>Enter</kbd> 開く　<kbd>Esc</kbd> 閉じる</span>
        <span class="search-more" id="search-more"></span>
      </div>
    </div>
  `;
  document.body.appendChild(searchPaletteEl);

  const input = searchPaletteEl.querySelector('#search-input');
  input.addEventListener('input', () => {
    searchQuery = input.value;
    searchSelectedIdx = 0;
    renderSearchResults();
  });

  searchPaletteEl.addEventListener('click', (e) => {
    if (e.target === searchPaletteEl) closeSearchPalette();
  });
  searchPaletteEl.querySelector('#search-close').addEventListener('click', closeSearchPalette);

  // 結果のクリック（ホバーで選択も追従させる）
  const results = searchPaletteEl.querySelector('#search-results');
  results.addEventListener('click', (e) => {
    const hit = e.target.closest('.search-hit');
    if (!hit) return;
    openSearchHit(parseInt(hit.dataset.idx, 10));
  });
  results.addEventListener('mousemove', (e) => {
    const hit = e.target.closest('.search-hit');
    if (!hit) return;
    const idx = parseInt(hit.dataset.idx, 10);
    if (idx === searchSelectedIdx) return;
    searchSelectedIdx = idx;
    updateSearchSelection(false);
  });

  return searchPaletteEl;
}

function isSearchPaletteOpen() {
  return !!searchPaletteEl && searchPaletteEl.classList.contains('search-visible');
}

function openSearchPalette() {
  const el = getOrCreateSearchPalette();
  const input = el.querySelector('#search-input');
  el.classList.add('search-visible');
  input.value = searchQuery;
  searchSelectedIdx = 0;
  renderSearchResults();
  input.focus();
  input.select(); // 直前のクエリは全選択しておき、打ち直しで上書きできるようにする
}

function closeSearchPalette() {
  if (searchPaletteEl) searchPaletteEl.classList.remove('search-visible');
}

function renderSearchResults() {
  if (!searchPaletteEl) return;
  const resultsEl = searchPaletteEl.querySelector('#search-results');
  const countEl = searchPaletteEl.querySelector('#search-count');
  const moreEl = searchPaletteEl.querySelector('#search-more');

  const result = searchTasks(searchQuery);
  searchHitEntries = result.hits;

  if (result.tokens.length === 0) {
    countEl.textContent = '';
    moreEl.textContent = '';
    resultsEl.innerHTML = `
      <div class="search-empty">
        <div class="search-empty-title">キーワードを入力してね</div>
        <ul class="search-empty-tips">
          <li>IDは数字だけでもOK（<code>66</code> → KT-066）</li>
          <li>件名・説明・分類・成果物パスも検索対象</li>
          <li>空白区切りで絞り込み（AND条件）</li>
          <li>全ワークスペース横断。今いるWSが上に出るよ</li>
        </ul>
      </div>
    `;
    return;
  }

  countEl.textContent = `${result.total} 件`;
  const shown = result.hits.length;
  moreEl.textContent = result.total > shown ? `他 ${result.total - shown} 件` : '';

  if (shown === 0) {
    resultsEl.innerHTML = `
      <div class="search-empty">
        <div class="search-empty-title">該当なし</div>
        <ul class="search-empty-tips">
          <li>キーワードを減らしてみて（空白区切りはAND条件だよ）</li>
          <li>削除済みタスクは検索対象外なの</li>
        </ul>
      </div>
    `;
    return;
  }

  let idx = 0;
  let html = '';
  for (const g of result.groups) {
    const homeMark = g.isHome ? `<span class="search-group-home" title="今いるワークスペース">${iconHtml('home')}</span>` : '';
    html += `<div class="search-group">
      <div class="search-group-header">${homeMark}<span class="search-group-name">${escapeHtml(g.project)}</span><span class="search-group-count">${g.total}</span></div>
      <div class="search-group-items">`;
    for (const s of g.items) {
      const e = s.entry;
      const statusLabel = searchStatusLabel(e.status);
      const metaParts = [];
      if (statusLabel) metaParts.push(`<span class="search-hit-status">${escapeHtml(statusLabel)}</span>`);
      if (e.category) metaParts.push(`<span class="search-hit-tag category">${searchHighlight(e.category, result.tokens)}</span>`);
      if (e.parentId) {
        const parentText = e.parentTitle ? `${e.parentId}（${e.parentTitle}）` : e.parentId;
        metaParts.push(`<span class="search-hit-parent" title="${escapeAttr('親EPIC ' + parentText)}">${iconHtml('stacks')} ${escapeHtml(parentText)}</span>`);
      }
      if (e.artifacts.length > 0) metaParts.push(`<span class="search-hit-tag" title="成果物あり">${iconHtml('attachFile')}</span>`);
      if (e.completedDate) metaParts.push(`<span class="search-hit-tag">${escapeHtml(e.completedDate)}</span>`);

      const snippet = searchBuildSnippet(e.description, result.tokens);
      html += `<div class="search-hit" data-idx="${idx}" data-task-id="${escapeAttr(e.id)}">
        <div class="search-hit-main">
          <span class="search-hit-id">${searchHighlight(e.id, result.tokens)}</span>
          <span class="search-hit-title">${searchHighlight(e.title, result.tokens)}</span>
        </div>
        <div class="search-hit-meta">${metaParts.join('')}</div>
        ${snippet ? `<div class="search-hit-snippet">${snippet}</div>` : ''}
      </div>`;
      idx++;
    }
    html += '</div></div>';
  }
  resultsEl.innerHTML = html;

  if (searchSelectedIdx >= searchHitEntries.length) searchSelectedIdx = 0;
  updateSearchSelection(true);
}

function updateSearchSelection(scroll) {
  if (!searchPaletteEl) return;
  const hits = searchPaletteEl.querySelectorAll('.search-hit');
  hits.forEach((el, i) => el.classList.toggle('selected', i === searchSelectedIdx));
  if (scroll && hits[searchSelectedIdx]) {
    hits[searchSelectedIdx].scrollIntoView({ block: 'nearest' });
  }
}

function moveSearchSelection(delta) {
  if (searchHitEntries.length === 0) return;
  searchSelectedIdx = (searchSelectedIdx + delta + searchHitEntries.length) % searchHitEntries.length;
  updateSearchSelection(true);
}

// --- 着地（タスクを開く） ---
// h3 → 通常の詳細モーダル / h4子 → 親Epicを開いて該当子をハイライト（KT-072の既存資産）。
// 親Epicがボードデータに居ない場合（完了Epic問題: KT-113）は単体詳細モーダルにフォールバックし、
// 「クリックしても無反応」にならないようにする。
function openSearchHit(idx) {
  const entry = searchHitEntries[idx];
  if (!entry) return;
  closeSearchPalette();
  if (entry.isChild && entry.epicRef) {
    openEpicWithHighlight(entry.epicRef, entry.id);
  } else {
    openCardDetail(entry.item);
  }
}

// --- キーボード / 起動導線 ---
// capture段で拾い、既存モーダルのEscapeハンドラより先に処理する（パレットだけを閉じる）
document.addEventListener('keydown', (e) => {
  const isPaletteOpen = isSearchPaletteOpen();

  // Ctrl+K / Cmd+K: 開く（既に開いていればクエリを全選択）
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault();
    openSearchPalette();
    return;
  }

  // "/": 入力欄にフォーカスが無いときだけ開く（通常の文字入力を邪魔しない）
  if (!isPaletteOpen && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const t = e.target;
    const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable);
    if (!isTyping) {
      e.preventDefault();
      openSearchPalette();
    }
    return;
  }

  if (!isPaletteOpen) return;

  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopImmediatePropagation(); // 背後のモーダルまで一緒に閉じない
    closeSearchPalette();
    return;
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    moveSearchSelection(1);
    return;
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    moveSearchSelection(-1);
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    e.stopImmediatePropagation();
    openSearchHit(searchSelectedIdx);
    return;
  }
}, true);

const searchOpenBtn = document.getElementById('search-open-btn');
if (searchOpenBtn) {
  searchOpenBtn.addEventListener('click', () => openSearchPalette());
}

// ============================================================================
// KT-043: 全タスク・グリッド一覧ビュー
// かんばん（進行中/未着手/保留/完了のカラム表示）とは別の「viewモデル」として、
// 全タスクを表形式で俯瞰する専用ビュー。既存の検索パレット（KT-066, Ctrl+K）とは別物。
// 仕様書: docs/plans/kt043-grid-view-spec.md
// ============================================================================

// --- 列定義 ---
const GRID_COLUMNS = [
  { key: 'project', label: 'WS', minWidth: 70, defaultWidth: 110, filterable: true },
  { key: 'title', label: 'タイトル', minWidth: 160, defaultWidth: 320, editable: 'title', filterable: false },
  { key: 'status', label: '状態', minWidth: 60, defaultWidth: 90, editable: 'status', filterable: true },
  { key: 'category', label: '分類', minWidth: 60, defaultWidth: 100, editable: 'category', filterable: true },
  { key: 'description', label: '説明', minWidth: 120, defaultWidth: 260, editable: 'description', filterable: false },
  { key: 'assignee', label: '担当', minWidth: 50, defaultWidth: 90, filterable: false },
  { key: 'startDate', label: '開始日', minWidth: 80, defaultWidth: 100, filterable: false },
  { key: 'dueDate', label: '期日', minWidth: 80, defaultWidth: 100, filterable: false },
  { key: 'completedDate', label: '完了日', minWidth: 80, defaultWidth: 100, filterable: false },
  { key: 'artifacts', label: '成果物', minWidth: 100, defaultWidth: 200, filterable: false },
  { key: 'flags', label: 'フラグ', minWidth: 70, defaultWidth: 90, editable: 'flags', filterable: false },
  { key: 'origin', label: '起源', minWidth: 50, defaultWidth: 80, filterable: true },
];
const GRID_ROW_HEIGHT = 32;
const GRID_BUFFER_ROWS = 10;
const GRID_STATUS_OPTIONS = ['未着手', '進行中', '保留', '完了'];

// --- State ---
let gridModalEl = null;
let gridRowsFlat = [];      // ツリー構築済みのフラット行配列（絞り込み前）
let gridDisplayRows = [];   // 絞り込み適用後、実際に表示している行配列
let gridSearchQuery = '';
let gridColumnFilters = { status: null, category: null, project: null, origin: null }; // null=フィルタなし、Set=選択された値のみ表示
let gridFocus = { row: 0, col: 1 }; // 論理フォーカス位置（roving tabindex）
let gridEditing = null;     // { rowIndex, colKey, rowId, isChild } or null
let gridFilterPopoverEl = null;

let gridCollapsedEpics = new Set(); // 折りたたみ中のEpic ID（localStorageで記憶）
try {
  gridCollapsedEpics = new Set(JSON.parse(localStorage.getItem('gridCollapsedEpics') || '[]'));
} catch { gridCollapsedEpics = new Set(); }

let gridColumnWidths = {}; // 列幅（localStorageで記憶）
try {
  gridColumnWidths = JSON.parse(localStorage.getItem('gridColumnWidths') || '{}');
} catch { gridColumnWidths = {}; }

// --- 行モデル構築 ---

// KT-043: 生タスクデータから統一された行オブジェクトを作る。
// orphan=true の場合、実体はh4子タスクだが親が見つからないケース（KT-113系の残存エッジケース）。
// isChildはAPI呼び出し（update-status等）に渡すフラグとして正しく設定する必要がある
// （depth>0の行は常にh4子タスク。orphan行も実体はh4子タスクなので同様にtrue）。
function makeGridRow(raw, depth, hasChildren, childrenTotal, childrenDone, orphan) {
  return {
    id: raw.id || '-',
    title: raw.title || '',
    status: raw.status || '',
    category: raw.category || '-',
    description: raw.description || '',
    assignee: raw.assignee || '',
    startDate: raw.startDate || '',
    dueDate: raw.dueDate || '',
    completedDate: raw.completedDate || '',
    artifacts: Array.isArray(raw.artifacts) ? raw.artifacts : [],
    origin: raw.origin || '',
    todayFlag: !!raw.todayFlag,
    thisWeekFlag: !!raw.thisWeekFlag,
    running: !!raw.running,
    project: raw.project || '',
    isChild: !!orphan || depth > 0,
    parentId: raw.parentId || null,
    parentTitle: raw.parentTitle || '',
    childrenTotal: childrenTotal || 0,
    childrenDone: childrenDone || 0,
    depth,
    hasChildren: !!hasChildren,
    orphan: !!orphan,
  };
}

// currentBoardData（columns + completedEpics）から、ツリー順に並んだフラット行配列を構築する。
// KT-066のbuildSearchIndex()と同じ2パス方式。KT-043で第3のソース(completedEpics)を追加統合する。
function buildGridRowsFlat() {
  if (!currentBoardData) return [];
  const rootsById = new Map();       // id -> 生タスクオブジェクト（depth0候補）
  const childrenByParent = new Map(); // parentId -> [生子タスク配列]

  for (const col of currentBoardData.columns) {
    for (const item of col.items) {
      if (item.isChild) {
        // Pass1: 完了h4子タスク（KT-079で完了カラムに統合済み）。
        // 同じ子がEpic自身のchildren配列経由（Pass2、他カラム処理時）で既に追加済みの場合があるため重複チェックする。
        const list = childrenByParent.get(item.parentId) || [];
        if (!list.some(c => c.id === item.id)) list.push(item);
        childrenByParent.set(item.parentId, list);
      } else if (!rootsById.has(item.id)) {
        rootsById.set(item.id, item);
      }
      // Pass2: 未完了h4子タスク（Epicのchildren配列内にしかいない）
      if (item.children && item.children.length > 0) {
        for (const ch of item.children) {
          const list = childrenByParent.get(item.id) || [];
          if (!list.some(c => c.id === ch.id)) {
            list.push({ ...ch, project: item.project, parentId: item.id, parentTitle: item.title });
          }
          childrenByParent.set(item.id, list);
        }
      }
    }
  }

  // KT-043: かんばんの完了カラムでは重複回避のため意図的に非表示にしている
  // 「子が全員完了した親EPIC」を、サーバーが返す completedEpics 経由で統合する。
  if (Array.isArray(currentBoardData.completedEpics)) {
    for (const epic of currentBoardData.completedEpics) {
      if (!rootsById.has(epic.id)) rootsById.set(epic.id, epic);
    }
  }

  // ワークスペース → ID昇順でルート行を並べる
  const roots = [...rootsById.values()].sort((a, b) => {
    const pc = (a.project || '').localeCompare(b.project || '');
    if (pc !== 0) return pc;
    return (a.id || '').localeCompare(b.id || '');
  });

  const flat = [];
  const usedChildIds = new Set();
  for (const root of roots) {
    const children = (childrenByParent.get(root.id) || []).slice()
      .sort((a, b) => (a.id || '').localeCompare(b.id || ''));
    const hasChildren = children.length > 0;
    const total = (root.childrenTotal != null) ? root.childrenTotal : children.length;
    const done = (root.childrenDone != null) ? root.childrenDone : children.filter(c => c.status === '完了').length;
    flat.push(makeGridRow(root, 0, hasChildren, total, done));
    if (hasChildren) {
      children.forEach(c => usedChildIds.add(c.id));
      if (!gridCollapsedEpics.has(root.id)) {
        for (const ch of children) flat.push(makeGridRow(ch, 1, false, 0, 0));
      }
    }
  }

  // 孤立子（親がrootsByIdに見つからない場合。理論上は稀。KT-113系の残存エッジケースに対する安全策）
  for (const [pid, children] of childrenByParent.entries()) {
    if (rootsById.has(pid)) continue;
    for (const ch of children) {
      if (usedChildIds.has(ch.id)) continue;
      flat.push(makeGridRow(ch, 0, false, 0, 0, true));
    }
  }

  return flat;
}

// --- 検索・フィルタ ---

// KT-043: 現在の検索クエリからトークン配列を求める（フィルタ判定・ハイライト表示の両方で使う共通ヘルパー）
function getGridSearchTokens() {
  const q = searchNorm(gridSearchQuery).trim();
  return q ? q.split(/[\s\u3000]+/).filter(Boolean) : [];
}

function gridRowMatchesSearch(row, tokens) {
  if (tokens.length === 0) return true;
  const hay = [
    searchNorm(row.id), searchNormIdFlat(row.id), searchNormIdNum(row.id),
    searchNorm(row.title), searchNorm(row.description), searchNorm(row.category),
    searchNorm(row.assignee), searchNorm(row.origin), searchNorm(row.artifacts.join(' ')),
  ];
  return tokens.every(tok => hay.some(h => h.includes(tok)));
}

// 自由入力の絞り込み＋列オートフィルタ（AND条件）を適用する。
// マッチした行＋その祖先Epic行は残す（ツリーの文脈を保つ。孤立した子だけが浮かないようにする）。
function applyGridFilters(rowsFlat) {
  const tokens = getGridSearchTokens();
  const hasColumnFilter = Object.values(gridColumnFilters).some(v => v);
  if (tokens.length === 0 && !hasColumnFilter) return rowsFlat;

  // 各子行 → 直前に出現したdepth0行（親）のIDを引けるようにする
  const rootOfChild = new Map();
  let lastRootId = null;
  for (const row of rowsFlat) {
    if (row.depth === 0) lastRootId = row.id;
    else rootOfChild.set(row.id, lastRootId);
  }

  const matchedIds = new Set();
  for (const row of rowsFlat) {
    let ok = gridRowMatchesSearch(row, tokens);
    if (ok && hasColumnFilter) {
      if (gridColumnFilters.status && !gridColumnFilters.status.has(row.status || '(なし)')) ok = false;
      if (ok && gridColumnFilters.category && !gridColumnFilters.category.has(row.category || '-')) ok = false;
      if (ok && gridColumnFilters.project && !gridColumnFilters.project.has(row.project || '(なし)')) ok = false;
      if (ok && gridColumnFilters.origin && !gridColumnFilters.origin.has(row.origin || '(なし)')) ok = false;
    }
    if (ok) {
      matchedIds.add(row.id);
      if (row.depth > 0) {
        const rid = rootOfChild.get(row.id);
        if (rid) matchedIds.add(rid);
      }
    }
  }
  return rowsFlat.filter(row => matchedIds.has(row.id));
}

function getGridDisplayRows() {
  return applyGridFilters(gridRowsFlat);
}

// 列ヘッダーのオートフィルタ用: その列に現れる値の種類と件数を集計する
function getGridDistinctValues(colKey) {
  const counts = new Map();
  for (const row of gridRowsFlat) {
    let v;
    if (colKey === 'category') v = row.category || '-';
    else v = row[colKey] || '(なし)';
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

// --- ダイアログの開閉・段階構築（プログレスバー） ---

function getOrCreateGridModal() {
  if (gridModalEl) return gridModalEl;
  gridModalEl = document.createElement('div');
  gridModalEl.className = 'grid-modal-overlay';
  gridModalEl.innerHTML = `
    <div class="grid-modal-content">
      <div class="grid-modal-header">
        <h3>&#128193;&#65039; 全タスク一覧</h3>
        <div class="grid-search-wrap">
          <input type="text" class="grid-search-input" placeholder="絞り込みキーワード（ID・件名・説明・分類など）">
          <button type="button" class="grid-search-clear-btn" title="絞込解除">&#10005; 解除</button>
        </div>
        <button type="button" class="grid-modal-close" title="閉じる">&times;</button>
      </div>
      <div class="grid-progress-wrap">
        <div class="grid-progress-bar"><div class="grid-progress-fill"></div></div>
        <div class="grid-progress-label">読み込み中...</div>
      </div>
      <div class="grid-table-wrap" style="display:none">
        <div class="grid-table" role="grid" aria-label="全タスク一覧" tabindex="-1">
          <div class="grid-header-row" role="row"></div>
          <div class="grid-body">
            <div class="grid-spacer"></div>
            <div class="grid-viewport"></div>
          </div>
        </div>
        <div class="grid-footer">
          <span class="grid-help">&#8593;&#8595;&#8592;&#8594; セル移動 ／ Enter・F2 編集 ／ 説明はCtrl+Enterで確定 ／ Esc 閉じる（編集中はキャンセル）</span>
          <span class="grid-count-label"></span>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(gridModalEl);

  gridModalEl.addEventListener('click', (e) => {
    if (e.target === gridModalEl) closeGridView();
  });
  gridModalEl.querySelector('.grid-modal-close').addEventListener('click', closeGridView);

  const bodyEl = gridModalEl.querySelector('.grid-body');
  const headerRowEl = gridModalEl.querySelector('.grid-header-row');
  // .grid-bodyの横スクロール位置を.grid-header-rowにも反映し、常に列位置を一致させる。
  bodyEl.addEventListener('scroll', () => {
    headerRowEl.scrollLeft = bodyEl.scrollLeft;
    renderGridBody();
  });

  setupGridSearchAndFilters(gridModalEl);
  setupGridKeyboardNav(gridModalEl);

  return gridModalEl;
}

function closeGridView() {
  if (gridModalEl) gridModalEl.classList.remove('modal-visible');
  closeGridFilterPopover();
}

// ダイアログを開いて、行モデルの段階構築（プログレスバー表示）→ グリッド表示、の流れを実行する。
// 実データ規模なら一瞬で終わるが、将来のデータ増にも耐える作りとして意図的に段階構築にしている。
function openGridView() {
  const modal = getOrCreateGridModal();
  modal.classList.add('modal-visible');
  gridSearchQuery = '';
  // KT-043: かんばんで選択中のワークスペースフィルタ（currentFilter）を初期絞り込みとして引き継ぐ。
  // 「今見ているワークスペースの中で探したい」場面を想定した導線。全体を見たい/他WSを見たい場合は
  // 開いた後にユーザーが列オートフィルタ（WS列）で自由に変更できる（一方的な絞り込み固定ではない）。
  gridColumnFilters = {
    status: null,
    category: null,
    project: currentFilter ? new Set([currentFilter]) : null,
    origin: null,
  };
  const searchInput = modal.querySelector('.grid-search-input');
  if (searchInput) searchInput.value = '';

  const progressWrap = modal.querySelector('.grid-progress-wrap');
  const tableWrap = modal.querySelector('.grid-table-wrap');
  progressWrap.style.display = 'flex';
  tableWrap.style.display = 'none';

  let totalEstimate = 1;
  if (currentBoardData) {
    for (const col of currentBoardData.columns) totalEstimate += col.items.length;
    if (Array.isArray(currentBoardData.completedEpics)) totalEstimate += currentBoardData.completedEpics.length;
  }
  const progressFill = modal.querySelector('.grid-progress-fill');
  const progressLabel = modal.querySelector('.grid-progress-label');

  let progress = 0;
  const chunk = Math.max(1, Math.ceil(totalEstimate / 6));
  function step() {
    progress = Math.min(progress + chunk, totalEstimate);
    const pct = Math.round((progress / totalEstimate) * 100);
    progressFill.style.width = pct + '%';
    progressLabel.textContent = `読み込み中... ${progress}/${totalEstimate} 行`;
    if (progress < totalEstimate) {
      requestAnimationFrame(step);
    } else {
      finishBuild();
    }
  }
  function finishBuild() {
    gridRowsFlat = buildGridRowsFlat();
    gridFocus = { row: 0, col: 1 };
    progressWrap.style.display = 'none';
    tableWrap.style.display = 'flex';
    renderGridColumnHeader();
    renderGridBody();
    setTimeout(() => focusGridCell(0, 1), 0);
  }
  requestAnimationFrame(step);
}

// --- 列ヘッダー・列幅リサイズ ---

function renderGridColumnHeader() {
  const modal = gridModalEl;
  if (!modal) return;
  const headerRow = modal.querySelector('.grid-header-row');
  headerRow.innerHTML = GRID_COLUMNS.map((col, colIndex) => {
    const width = gridColumnWidths[col.key] || col.defaultWidth;
    const filterBtn = col.filterable
      ? `<button type="button" class="grid-filter-btn${gridColumnFilters[col.key] ? ' grid-filter-active' : ''}" data-filter-col="${col.key}" title="絞り込み">&#9660;</button>`
      : '';
    const resizeHandle = `<span class="grid-resize-handle" data-col-index="${colIndex}"></span>`;
    return `<div class="grid-header-cell" role="columnheader" style="width:${width}px" data-col-index="${colIndex}">${escapeHtml(col.label)}${filterBtn}${resizeHandle}</div>`;
  }).join('');
  setupGridResizeHandles(headerRow);
  setupGridFilterButtons(headerRow);
}

function setupGridResizeHandles(headerRow) {
  headerRow.querySelectorAll('.grid-resize-handle').forEach(handle => {
    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const colIndex = parseInt(handle.dataset.colIndex, 10);
      const col = GRID_COLUMNS[colIndex];
      const startX = e.clientX;
      const startWidth = gridColumnWidths[col.key] || col.defaultWidth;
      function onMove(ev) {
        const delta = ev.clientX - startX;
        const newWidth = Math.max(col.minWidth || 40, startWidth + delta);
        gridColumnWidths[col.key] = newWidth;
        applyGridColumnWidths();
      }
      function onUp() {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        localStorage.setItem('gridColumnWidths', JSON.stringify(gridColumnWidths));
      }
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  });
}

function applyGridColumnWidths() {
  const modal = gridModalEl;
  if (!modal) return;
  GRID_COLUMNS.forEach((col, colIndex) => {
    const width = gridColumnWidths[col.key] || col.defaultWidth;
    modal.querySelectorAll(`.grid-header-cell[data-col-index="${colIndex}"], .grid-cell[data-col-index="${colIndex}"]`)
      .forEach(el => { el.style.width = width + 'px'; });
  });
}

// --- 仮想スクロール描画 ---

function renderGridBody() {
  const modal = gridModalEl;
  if (!modal) return;
  const bodyEl = modal.querySelector('.grid-body');
  const headerRowEl = modal.querySelector('.grid-header-row');
  const spacerEl = modal.querySelector('.grid-spacer');
  const viewportEl = modal.querySelector('.grid-viewport');

  // KT-043バグ修正: 右端までスクロールするとヘッダーとボディがずれる不具合。
  // .grid-bodyは縦スクロールバー分（環境依存だが概ね15〜17px）だけ実際の表示幅が.grid-header-rowより
  // 狭くなっており、最大スクロール位置(scrollWidth - clientWidth)が両者で異なっていた。
  // 描画のたびにスクロールバー幅を計測し、ヘッダー側に同じ幅の余白を確保して最大スクロール位置を揃える。
  const scrollbarWidth = bodyEl.offsetWidth - bodyEl.clientWidth;
  headerRowEl.style.marginRight = scrollbarWidth > 0 ? scrollbarWidth + 'px' : '0';

  const rows = getGridDisplayRows();
  gridDisplayRows = rows;
  const total = rows.length;
  spacerEl.style.height = (total * GRID_ROW_HEIGHT) + 'px';

  const scrollTop = bodyEl.scrollTop;
  const startIdx = Math.max(0, Math.floor(scrollTop / GRID_ROW_HEIGHT) - GRID_BUFFER_ROWS);
  const visibleCount = Math.ceil((bodyEl.clientHeight || 400) / GRID_ROW_HEIGHT) + GRID_BUFFER_ROWS * 2;
  const endIdx = Math.min(total, startIdx + visibleCount);

  const tokens = getGridSearchTokens();
  viewportEl.style.transform = `translateY(${startIdx * GRID_ROW_HEIGHT}px)`;
  viewportEl.innerHTML = rows.slice(startIdx, endIdx)
    .map((row, i) => buildGridRowHtml(row, startIdx + i, tokens))
    .join('');

  setupGridRowEvents(viewportEl);
  updateGridCountLabel(total);
  applyGridFocusVisual();
}

function buildGridTitleCellHtml(row, tokens) {
  const indent = row.depth * 20;
  let toggle;
  if (row.hasChildren) {
    const collapsed = gridCollapsedEpics.has(row.id);
    toggle = `<button type="button" class="grid-tree-toggle" data-epic-id="${escapeAttr(row.id)}">${collapsed ? '\u25b8' : '\u25be'}</button>`;
  } else if (row.depth > 0) {
    toggle = `<span class="grid-tree-leaf">\u2517</span>`;
  } else {
    toggle = `<span class="grid-tree-spacer"></span>`;
  }
  const badge = row.hasChildren ? `<span class="grid-progress-badge">${row.childrenDone}/${row.childrenTotal}</span>` : '';
  // KT-043: 子行(depth>0)のID番号クリックで親EPICボードを開けるようにする（既存カードの親リンクと同じ導線）
  const parentHint = row.orphan && row.parentTitle
    ? `<span class="grid-parent-hint" title="${escapeAttr(row.parentTitle)}">&#10707; ${escapeHtml(row.parentTitle)}</span>`
    : '';
  const idBadge = row.depth > 0 && row.parentId
    ? `<span class="grid-id-badge grid-id-badge-link" data-open-parent-id="${escapeAttr(row.parentId)}" data-open-child-id="${escapeAttr(row.id)}" title="親EPICボードを開く">${escapeHtml(row.id)}</span>`
    : `<span class="grid-id-badge grid-id-badge-link" data-open-id="${escapeAttr(row.id)}" title="詳細を開く">${escapeHtml(row.id)}</span>`;
  // KT-043: 検索マッチ部分をKT-066と同じ<mark>ハイライトで表示する
  const titleHtml = tokens.length > 0 ? searchHighlight(row.title, tokens) : escapeHtml(row.title);
  return `<span class="grid-tree-cell" style="padding-left:${indent}px">${toggle}${idBadge}<span class="grid-title-text">${titleHtml}</span>${badge}${parentHint}</span>`;
}

function buildGridFlagsCellHtml(row) {
  const todayCls = row.todayFlag ? '' : ' grid-flag-off';
  const weekCls = row.thisWeekFlag ? '' : ' grid-flag-off';
  const runCls = row.running ? '' : ' grid-flag-off';
  return `<span class="grid-flags">` +
    `<button type="button" class="grid-flag-btn${todayCls}" data-flag="today" title="今日やる">&#128204;</button>` +
    `<button type="button" class="grid-flag-btn${weekCls}" data-flag="thisweek" title="今週やる">&#128197;</button>` +
    `<button type="button" class="grid-flag-btn${runCls}" data-flag="running" title="実行中">&#9654;</button>` +
    `</span>`;
}

// KT-043: 検索マッチ部分を<mark>ハイライトする。tokensが空なら通常のescapeHtmlと同じ結果になる。
function gridHighlightOrEscape(text, tokens) {
  if (!text) return '';
  return tokens.length > 0 ? searchHighlight(text, tokens) : escapeHtml(text);
}

function getGridCellHtml(row, colKey, tokens) {
  switch (colKey) {
    case 'project': return gridHighlightOrEscape(row.project, tokens);
    case 'title': return buildGridTitleCellHtml(row, tokens);
    case 'status': return escapeHtml(row.status);
    case 'category': return gridHighlightOrEscape(row.category || '-', tokens);
    case 'description': {
      const snippet = (row.description || '').replace(/\n/g, ' / ').slice(0, 100);
      return `<span class="grid-desc-snippet" title="${escapeAttr(row.description || '')}">${gridHighlightOrEscape(snippet, tokens)}</span>`;
    }
    case 'assignee': return gridHighlightOrEscape(row.assignee, tokens);
    case 'startDate': return escapeHtml(row.startDate);
    case 'dueDate': return escapeHtml(row.dueDate);
    case 'completedDate': return escapeHtml(row.completedDate);
    case 'artifacts': {
      const joined = row.artifacts.join(', ');
      return `<span class="grid-artifacts-cell" title="${escapeAttr(joined)}">${gridHighlightOrEscape(joined, tokens)}</span>`;
    }
    case 'flags': return buildGridFlagsCellHtml(row);
    case 'origin': return escapeHtml(row.origin);
    default: return '';
  }
}

function buildGridRowHtml(row, rowIndex, tokens) {
  const cellsHtml = GRID_COLUMNS.map((col, colIndex) => {
    const width = gridColumnWidths[col.key] || col.defaultWidth;
    // KT-043: data-editableは「編集モードに入り得る列か」ではなく「isCellEditableが実際にtrueか」で
    // 付与する（完了タスクの件名/分類/説明は編集不可にするため、カーソル表示等の見た目も連動させる）。
    const editable = isCellEditable(row, col.key);
    const editableAttr = editable ? ` data-editable="${col.editable}"` : '';
    return `<div class="grid-cell" role="gridcell" data-row-index="${rowIndex}" data-col-index="${colIndex}" data-col-key="${col.key}"${editableAttr} tabindex="-1" style="width:${width}px">${getGridCellHtml(row, col.key, tokens)}</div>`;
  }).join('');
  const stripe = rowIndex % 2 === 0 ? 'grid-row-even' : 'grid-row-odd';
  const childCls = row.depth > 0 ? ' grid-row-child' : '';
  return `<div class="grid-row ${stripe}${childCls}" role="row" data-row-index="${rowIndex}" data-row-id="${escapeAttr(row.id)}">${cellsHtml}</div>`;
}

function updateGridCountLabel(displayedCount) {
  const modal = gridModalEl;
  if (!modal) return;
  const label = modal.querySelector('.grid-count-label');
  const total = gridRowsFlat.length;
  label.textContent = (displayedCount === total) ? `${total}行` : `絞込 ${displayedCount}行 / 全${total}行`;
}

// --- 行内イベント（展開トグル・フラグ・セルクリック） ---

function toggleGridEpicCollapse(epicId) {
  if (gridCollapsedEpics.has(epicId)) gridCollapsedEpics.delete(epicId);
  else gridCollapsedEpics.add(epicId);
  localStorage.setItem('gridCollapsedEpics', JSON.stringify([...gridCollapsedEpics]));
  // buildGridRowsFlat()は構築時にgridCollapsedEpicsの状態を見て子行を差し込むかどうか決めるため、
  // 折りたたみ状態が変わったらフラット配列自体を再構築する必要がある（renderGridBodyだけでは反映されない）。
  gridRowsFlat = buildGridRowsFlat();
  renderGridBody();
}

function setupGridRowEvents(viewportEl) {
  viewportEl.querySelectorAll('.grid-tree-toggle').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleGridEpicCollapse(btn.dataset.epicId);
    });
  });

  viewportEl.querySelectorAll('.grid-flag-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const cellEl = btn.closest('.grid-cell');
      const rowIndex = parseInt(cellEl.dataset.rowIndex, 10);
      const row = (gridDisplayRows || [])[rowIndex];
      if (!row) return;
      const flag = btn.dataset.flag;
      const isChild = row.isChild;
      if (flag === 'today') {
        row.todayFlag = !row.todayFlag;
        renderGridBody();
        await toggleTodayFlag(row.id, isChild, row.todayFlag);
      } else if (flag === 'thisweek') {
        row.thisWeekFlag = !row.thisWeekFlag;
        renderGridBody();
        await toggleThisWeekFlag(row.id, isChild, row.thisWeekFlag);
      } else if (flag === 'running') {
        if (row.running) {
          confirmAndStopRunning(row.id, isChild, row.title, () => { row.running = false; renderGridBody(); });
        } else {
          row.running = true;
          renderGridBody();
          await toggleRunning(row.id, isChild, true);
        }
      }
    });
  });

  viewportEl.querySelectorAll('.grid-cell').forEach(cellEl => {
    cellEl.addEventListener('click', (e) => {
      // ID番号バッジのクリックはセルフォーカスより優先し、詳細/EPICモーダルを開く（下のリンク用ハンドラで処理）
      if (e.target.closest('.grid-id-badge-link')) return;
      const rowIndex = parseInt(cellEl.dataset.rowIndex, 10);
      const colIndex = parseInt(cellEl.dataset.colIndex, 10);
      if (gridEditing) commitGridCellEdit();
      // KT-043: ダブルクリック不具合の修正。クリック済みのセルは既に画面内にあるため
      // renderGridBody()（DOM全体を再構築）ではなく、フォーカス表示だけを更新する軽量パスを使う。
      // ここでDOMを再構築すると、ダブルクリックの2発目が別要素をヒットして認識されなくなる。
      gridFocus.row = rowIndex;
      gridFocus.col = colIndex;
      applyGridFocusVisual();
    });
    cellEl.addEventListener('dblclick', () => {
      const rowIndex = parseInt(cellEl.dataset.rowIndex, 10);
      const colIndex = parseInt(cellEl.dataset.colIndex, 10);
      gridFocus.row = rowIndex;
      gridFocus.col = colIndex;
      startGridCellEdit(rowIndex, colIndex);
    });
  });

  // KT-043: ID番号クリック → 詳細/EPICモーダルを開く。
  // 子タスク行(親IDあり)は親EPICボード＋該当子ハイライト、それ以外は単体の詳細モーダル。
  // グリッド専用（completedEpics経由等）のためcurrentBoardDataに実体が無い場合はフォールバック表示にする。
  viewportEl.querySelectorAll('[data-open-parent-id]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const parentId = el.dataset.openParentId;
      const childId = el.dataset.openChildId;
      const epic = findItemById(parentId);
      if (epic) {
        openEpicWithHighlight(epic, childId);
      } else {
        const childRow = gridRowsFlat.find(r => r.id === childId);
        const fallbackItem = findItemById(childId) || childRow;
        if (fallbackItem) openCardDetail(fallbackItem);
      }
    });
  });
  viewportEl.querySelectorAll('[data-open-id]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.openId;
      const item = findItemById(id) || gridRowsFlat.find(r => r.id === id);
      if (item) openCardDetail(item);
    });
  });
}

// --- キーボードナビゲーション（WAI-ARIA Grid パターン・roving tabindex） ---

function applyGridFocusVisual() {
  const modal = gridModalEl;
  if (!modal) return;
  modal.querySelectorAll('.grid-cell.grid-cell-focused').forEach(el => {
    el.classList.remove('grid-cell-focused');
    el.setAttribute('tabindex', '-1');
  });
  const el = modal.querySelector(`.grid-cell[data-row-index="${gridFocus.row}"][data-col-index="${gridFocus.col}"]`);
  if (el) {
    el.classList.add('grid-cell-focused');
    el.setAttribute('tabindex', '0');
    // KT-043バグ修正: 検索ボックスに文字入力中、renderGridBody()経由でここが毎回呼ばれると
    // el.focus()がグリッドセルへフォーカスを奪ってしまい「1文字打つとカーソルが消える」不具合になっていた。
    // 検索ボックス・列フィルタのチェックボックス等、フォーム入力要素にフォーカスがある間は奪わない
    // （セル編集中のinput/select/textareaは.grid-edit-inputクラスを持つので対象外にする）。
    const active = document.activeElement;
    const isTypingElsewhere = active &&
      (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT') &&
      !active.classList.contains('grid-edit-input');
    if (!gridEditing && !isTypingElsewhere && active !== el) el.focus({ preventScroll: true });
  }
}

function scrollGridRowIntoView(rowIndex) {
  const modal = gridModalEl;
  if (!modal) return;
  const bodyEl = modal.querySelector('.grid-body');
  const top = rowIndex * GRID_ROW_HEIGHT;
  const bottom = top + GRID_ROW_HEIGHT;
  if (top < bodyEl.scrollTop) bodyEl.scrollTop = top;
  else if (bottom > bodyEl.scrollTop + bodyEl.clientHeight) bodyEl.scrollTop = bottom - bodyEl.clientHeight;
}

// KT-043: →キーでフォーカスを進めても横スクロールされない不具合の修正。
// 列の左端/右端座標（列幅の累積）を求め、可視範囲外なら.grid-bodyを横スクロールする
// （.grid-header-rowはscrollイベント側で追従するため、ここでは.grid-bodyだけ動かせば良い）。
function scrollGridColIntoView(colIndex) {
  const modal = gridModalEl;
  if (!modal) return;
  const bodyEl = modal.querySelector('.grid-body');
  let left = 0;
  for (let i = 0; i < colIndex; i++) {
    const col = GRID_COLUMNS[i];
    left += gridColumnWidths[col.key] || col.defaultWidth;
  }
  const width = gridColumnWidths[GRID_COLUMNS[colIndex].key] || GRID_COLUMNS[colIndex].defaultWidth;
  const right = left + width;
  if (left < bodyEl.scrollLeft) bodyEl.scrollLeft = left;
  else if (right > bodyEl.scrollLeft + bodyEl.clientWidth) bodyEl.scrollLeft = right - bodyEl.clientWidth;
  const headerRowEl = modal.querySelector('.grid-header-row');
  if (headerRowEl) headerRowEl.scrollLeft = bodyEl.scrollLeft;
}

function focusGridCell(rowIndex, colIndex) {
  const rows = gridDisplayRows || [];
  const maxRow = Math.max(0, rows.length - 1);
  const maxCol = GRID_COLUMNS.length - 1;
  gridFocus.row = Math.min(Math.max(0, rowIndex), maxRow);
  gridFocus.col = Math.min(Math.max(0, colIndex), maxCol);
  scrollGridRowIntoView(gridFocus.row);
  scrollGridColIntoView(gridFocus.col);
  renderGridBody();
}

function moveGridFocusAfterEdit(delta) {
  focusGridCell(gridFocus.row, gridFocus.col + delta);
}

function setupGridKeyboardNav(modal) {
  const gridTableEl = modal.querySelector('.grid-table');
  gridTableEl.addEventListener('keydown', (e) => {
    if (gridEditing) {
      if (e.key === 'Enter' && (e.ctrlKey || e.target.tagName !== 'TEXTAREA')) {
        e.preventDefault();
        commitGridCellEdit();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        commitGridCellEdit();
        moveGridFocusAfterEdit(e.shiftKey ? -1 : 1);
      }
      // Escapeは document 側のcaptureハンドラで一括処理する（下記参照）
      return;
    }

    const rows = gridDisplayRows || [];

    if (e.ctrlKey && e.key === 'Home') { e.preventDefault(); focusGridCell(0, 0); return; }
    if (e.ctrlKey && e.key === 'End') { e.preventDefault(); focusGridCell(rows.length - 1, GRID_COLUMNS.length - 1); return; }

    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault();
        focusGridCell(gridFocus.row - 1, gridFocus.col);
        break;
      case 'ArrowDown':
        e.preventDefault();
        focusGridCell(gridFocus.row + 1, gridFocus.col);
        break;
      case 'ArrowLeft': {
        e.preventDefault();
        const row = rows[gridFocus.row];
        if (row && row.hasChildren && gridFocus.col === 1 && !gridCollapsedEpics.has(row.id)) {
          toggleGridEpicCollapse(row.id);
        } else {
          focusGridCell(gridFocus.row, gridFocus.col - 1);
        }
        break;
      }
      case 'ArrowRight': {
        e.preventDefault();
        const row = rows[gridFocus.row];
        if (row && row.hasChildren && gridFocus.col === 1 && gridCollapsedEpics.has(row.id)) {
          toggleGridEpicCollapse(row.id);
        } else {
          focusGridCell(gridFocus.row, gridFocus.col + 1);
        }
        break;
      }
      case 'Home':
        e.preventDefault();
        focusGridCell(gridFocus.row, 0);
        break;
      case 'End':
        e.preventDefault();
        focusGridCell(gridFocus.row, GRID_COLUMNS.length - 1);
        break;
      case 'F2':
      case 'Enter':
        e.preventDefault();
        startGridCellEdit(gridFocus.row, gridFocus.col);
        break;
    }
  });
}

// grid表示中のEscapeを一括処理する（フィルタポップオーバー > 編集中 > ダイアログ自体、の優先順）。
// capture段＋stopPropagationで、.grid-table側のkeydownリスナーに二重に処理させない。
document.addEventListener('keydown', (e) => {
  if (!gridModalEl || !gridModalEl.classList.contains('modal-visible')) return;
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  if (gridFilterPopoverEl) { closeGridFilterPopover(); return; }
  if (gridEditing) { cancelGridCellEdit(); return; }
  closeGridView();
}, true);

// --- セル編集（既存APIの範囲内のみ。KT-043 決定事項#5） ---

function isCellEditable(row, colKey) {
  if (!row) return false;
  const col = GRID_COLUMNS.find(c => c.key === colKey);
  if (!col || !col.editable) return false;
  if (col.editable === 'flags') return false; // flagsはトグル方式（ボタン直押し）で編集モードには入らない
  if (row.orphan) return false; // 親が特定できない孤立行は安全側で編集不可にする
  // KT-043: 完了タスクは件名・分類・説明を編集不可にする（完了テーブル直書きの旧エントリはh3実体を
  // 持たず既存APIが対象を特定できず保存に失敗するため。状態だけは変更可能にし、進行中等に戻して
  // 直したい場合はステータス変更経由で行える導線を残す）。
  if (row.status === '完了' && col.editable !== 'status') return false;
  return true;
}

function startGridCellEdit(rowIndex, colIndex) {
  const rows = gridDisplayRows || [];
  const row = rows[rowIndex];
  const col = GRID_COLUMNS[colIndex];
  if (!row || !col || !isCellEditable(row, col.key)) return;

  const modal = gridModalEl;
  const cellEl = modal.querySelector(`.grid-cell[data-row-index="${rowIndex}"][data-col-index="${colIndex}"]`);
  if (!cellEl) return;

  gridEditing = { rowIndex, colKey: col.key, rowId: row.id, isChild: row.isChild };

  if (col.editable === 'title') {
    cellEl.innerHTML = `<input type="text" class="grid-edit-input grid-edit-title" value="${escapeAttr(row.title)}">`;
    const input = cellEl.querySelector('input');
    input.focus();
    input.select();
  } else if (col.editable === 'status') {
    cellEl.innerHTML = `<select class="grid-edit-input grid-edit-select">${GRID_STATUS_OPTIONS.map(o =>
      `<option value="${escapeAttr(o)}" ${o === row.status ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select>`;
    const sel = cellEl.querySelector('select');
    sel.focus();
    sel.addEventListener('change', () => commitGridCellEdit());
  } else if (col.editable === 'category') {
    cellEl.innerHTML = `<select class="grid-edit-input grid-edit-select"><option value="-">-</option>${CATEGORY_OPTIONS.map(o =>
      `<option value="${escapeAttr(o)}" ${o === row.category ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select>`;
    const sel = cellEl.querySelector('select');
    sel.focus();
    sel.addEventListener('change', () => commitGridCellEdit());
  } else if (col.editable === 'description') {
    cellEl.innerHTML = `<textarea class="grid-edit-input grid-edit-textarea">${escapeHtml(row.description)}</textarea>`;
    const ta = cellEl.querySelector('textarea');
    ta.focus();
  }
}

async function commitGridCellEdit() {
  if (!gridEditing) return;
  const { rowIndex, colKey, rowId, isChild } = gridEditing;
  const modal = gridModalEl;
  const colIndex = GRID_COLUMNS.findIndex(c => c.key === colKey);
  const cellEl = modal ? modal.querySelector(`.grid-cell[data-row-index="${rowIndex}"][data-col-index="${colIndex}"]`) : null;
  gridEditing = null;
  if (!cellEl) { renderGridBody(); return; }

  const row = (gridDisplayRows || [])[rowIndex];
  if (!row) { renderGridBody(); return; }

  try {
    if (colKey === 'title') {
      const val = cellEl.querySelector('input').value.trim();
      if (!val || val === row.title) { renderGridBody(); return; }
      if (/[\r\n]/.test(val)) { showNoticeDialog('件名に改行は入れられないよ'); renderGridBody(); return; }
      const resp = await fetch('/api/update-task', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: rowId, isChild, title: val }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        showNoticeDialog(err.error || '保存に失敗したよ');
      } else {
        row.title = val; // 成功時のみローカル反映（失敗時は表示を書き換えない）
      }
    } else if (colKey === 'status') {
      const val = cellEl.querySelector('select').value;
      if (val === row.status) { renderGridBody(); return; }
      const resp = await fetch('/api/update-status', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: rowId, newStatus: val, isChild }),
      });
      const result = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        showNoticeDialog(result.error || '保存に失敗したよ');
      } else {
        if (result.blockedInfo) showNoticeDialog(`「${val}」にしたけど、${result.blockedInfo.message}`);
        row.status = val;
      }
    } else if (colKey === 'category') {
      const val = cellEl.querySelector('select').value;
      if (val === row.category) { renderGridBody(); return; }
      const resp = await fetch('/api/update-task', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: rowId, isChild, category: val }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        showNoticeDialog(err.error || '保存に失敗したよ');
      } else {
        row.category = val;
      }
    } else if (colKey === 'description') {
      const val = cellEl.querySelector('textarea').value;
      if (val === row.description) { renderGridBody(); return; }
      const resp = await fetch('/api/update-task', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: rowId, isChild, description: val }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        showNoticeDialog(err.error || '保存に失敗したよ');
      } else {
        row.description = val;
      }
    }
  } catch (e) {
    showNoticeDialog('ネットワークエラーだよ: ' + e.message);
  }
  renderGridBody();
}

function cancelGridCellEdit() {
  gridEditing = null;
  renderGridBody();
}

// --- グリッド内検索・列オートフィルタ ---

function setupGridSearchAndFilters(modal) {
  const searchInput = modal.querySelector('.grid-search-input');
  searchInput.addEventListener('input', () => {
    gridSearchQuery = searchInput.value;
    renderGridBody();
  });
  const clearBtn = modal.querySelector('.grid-search-clear-btn');
  clearBtn.addEventListener('click', () => {
    gridSearchQuery = '';
    searchInput.value = '';
    gridColumnFilters = { status: null, category: null, project: null, origin: null };
    renderGridBody();
    renderGridColumnHeader();
    applyGridColumnWidths();
  });
}

function setupGridFilterButtons(headerRow) {
  headerRow.querySelectorAll('.grid-filter-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openGridFilterPopover(btn, btn.dataset.filterCol);
    });
  });
}

function closeGridFilterPopover() {
  if (gridFilterPopoverEl) {
    gridFilterPopoverEl.remove();
    gridFilterPopoverEl = null;
  }
}

function onOutsideClickCloseFilterPopover(e) {
  if (gridFilterPopoverEl && !gridFilterPopoverEl.contains(e.target)) closeGridFilterPopover();
}

function openGridFilterPopover(anchorBtn, colKey) {
  closeGridFilterPopover();
  const values = getGridDistinctValues(colKey);
  const selected = gridColumnFilters[colKey]; // null = 全選択扱い

  gridFilterPopoverEl = document.createElement('div');
  gridFilterPopoverEl.className = 'grid-filter-popover';
  gridFilterPopoverEl.innerHTML = `
    <div class="grid-filter-popover-list">
      ${values.map(([v, count]) => {
        const checked = !selected || selected.has(v);
        return `<label class="grid-filter-popover-item"><input type="checkbox" value="${escapeAttr(v)}" ${checked ? 'checked' : ''}> ${escapeHtml(v)} <span class="grid-filter-popover-count">(${count})</span></label>`;
      }).join('')}
    </div>
    <div class="grid-filter-popover-actions">
      <button type="button" class="grid-filter-all-btn">全選択</button>
      <button type="button" class="grid-filter-none-btn">全解除</button>
      <button type="button" class="grid-filter-apply-btn">適用</button>
    </div>
  `;
  document.body.appendChild(gridFilterPopoverEl);
  const rect = anchorBtn.getBoundingClientRect();
  gridFilterPopoverEl.style.top = (rect.bottom + 4) + 'px';
  gridFilterPopoverEl.style.left = rect.left + 'px';

  gridFilterPopoverEl.querySelector('.grid-filter-all-btn').addEventListener('click', () => {
    gridFilterPopoverEl.querySelectorAll('input[type="checkbox"]').forEach(cb => { cb.checked = true; });
  });
  gridFilterPopoverEl.querySelector('.grid-filter-none-btn').addEventListener('click', () => {
    gridFilterPopoverEl.querySelectorAll('input[type="checkbox"]').forEach(cb => { cb.checked = false; });
  });
  gridFilterPopoverEl.querySelector('.grid-filter-apply-btn').addEventListener('click', () => {
    const checkedVals = [...gridFilterPopoverEl.querySelectorAll('input[type="checkbox"]:checked')].map(cb => cb.value);
    gridColumnFilters[colKey] = (checkedVals.length === values.length) ? null : new Set(checkedVals);
    closeGridFilterPopover();
    renderGridColumnHeader();
    applyGridColumnWidths();
    renderGridBody();
  });

  setTimeout(() => {
    document.addEventListener('click', onOutsideClickCloseFilterPopover, { once: true, capture: true });
  }, 0);
}

// --- 起動導線 ---

const gridViewOpenBtn = document.getElementById('grid-view-open-btn');
if (gridViewOpenBtn) {
  gridViewOpenBtn.addEventListener('click', () => openGridView());
}
