/* ============================================================
   ModelOrg 原型 · 统一图标集
   风格：antd Outlined 近似，viewBox 0 0 24 24，stroke 1.6，
   fill none，currentColor，严禁混用其他风格。
   ============================================================ */
(function () {
  'use strict';

  var P = 'M4 12a8 8 0 1 0 2.5-5.8'; // 通用圆弧片段
  var ICONS = {
    dashboard:
      '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    database:
      '<ellipse cx="12" cy="5.5" rx="7" ry="2.8"/><path d="M5 5.5v6.5c0 1.55 3.13 2.8 7 2.8s7-1.25 7-2.8V5.5"/><path d="M5 12v6.5c0 1.55 3.13 2.8 7 2.8s7-1.25 7-2.8V12"/>',
    flow:
      '<circle cx="5.5" cy="7" r="2.5"/><circle cx="18.5" cy="7" r="2.5"/><circle cx="12" cy="17" r="2.5"/><path d="M8 7h3.5a4 4 0 0 1 0 8H12"/>',
    components:
      '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
    user:
      '<path d="M12 12.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    logout:
      '<path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8"/><path d="M16 8l4 4-4 4"/><path d="M20 12H10"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    reload: '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 3.5V8h-4.5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.5-4.5"/>',
    'arrow-left': '<path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/>',
    'chevron-down': '<path d="M6 9l6 6 6-6"/>',
    'chevron-up': '<path d="M6 15l6-6 6 6"/>',
    'chevron-left': '<path d="M15 6l-6 6 6 6"/>',
    'chevron-right': '<path d="M9 6l6 6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    'check-circle':
      '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.5l2.5 2.5 4.8-5.5"/>',
    'close-circle': '<circle cx="12" cy="12" r="8.5"/><path d="M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6"/>',
    'info-circle':
      '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><circle cx="12" cy="8" r="0.5" fill="currentColor" stroke="none"/>',
    warning:
      '<path d="M10.3 4.3L2.8 17.5a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/><path d="M12 9v4.5"/><circle cx="12" cy="16.6" r="0.5" fill="currentColor" stroke="none"/>',
    'exclamation-circle':
      '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V13"/><circle cx="12" cy="16.5" r="0.5" fill="currentColor" stroke="none"/>',
    loading: '<path d="M12 3a9 9 0 1 0 9 9"/>',
    edit: '<path d="M4.5 19.5l.9-3.6L16.8 4.5a2.1 2.1 0 0 1 3 3L8.4 18.9l-3.9 1z"/><path d="M14.5 6.8l3 3"/>',
    trash:
      '<path d="M4.5 6.5h15"/><path d="M9 6.5V4.8A1.3 1.3 0 0 1 10.3 3.5h3.4A1.3 1.3 0 0 1 15 4.8v1.7"/><path d="M6.5 6.5l.8 12A2 2 0 0 0 9.3 20.5h5.4a2 2 0 0 0 2-2l.8-12"/><path d="M10 10.5v6M14 10.5v6"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    more: '<circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="19" cy="12" r="1.2" fill="currentColor"/>',
    code: '<path d="M8.5 7L4 12l4.5 5M15.5 7L20 12l-4.5 5"/><path d="M13.5 4.5l-3 15"/>',
    file: '<path d="M6 3.5h8l4 4V20.5H6z"/><path d="M14 3.5v4h4"/><path d="M9 12.5h6M9 16h6"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4L11.6 6"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.4-1.4"/>',
    setting:
      '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5"/>',
    lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    'empty-box': '<path d="M4 8.5l8-5 8 5v7l-8 5-8-5z"/><path d="M4 8.5l8 5 8-5"/><path d="M12 13.5v7"/>',
    'paper-plane': '<path d="M21 3L10.5 13.5"/><path d="M21 3l-6.5 18-4-7.5L3 9.5 21 3z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    'file-text': '<path d="M6 3.5h8l4 4V20.5H6z"/><path d="M14 3.5v4h4"/><path d="M9.5 12.5h5M9.5 16h5"/>',
    column: '<rect x="4" y="3.5" width="5" height="17" rx="1"/><rect x="15" y="3.5" width="5" height="17" rx="1"/>',
    'sort-asc': '<path d="M8 9l4-4 4 4M12 5v14"/><path d="M8 15l4 4 4-4"/>',
    'sort-desc': '<path d="M8 9l4-4 4 4M12 5v14"/><path d="M8 15l4 4 4-4"/>',
    'sidebar-fold': '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/><path d="M6.5 9.5l2.5 2.5-2.5 2.5"/>',
    'upload-cloud': '<path d="M16 16.5a5 5 0 0 0 .5-9.97A6.5 6.5 0 0 0 4.2 11a4.5 4.5 0 0 0 2.8 8h3.5"/><path d="M12 13v8M9 16l3-3 3 3"/>',
    'question-circle': '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.2a2.5 2.5 0 0 1 4.8 1c0 1.6-2.3 2-2.3 3.6"/><circle cx="12" cy="16.5" r="0.5" fill="currentColor" stroke="none"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 5.5H6a2 2 0 0 0-2 2v9.5"/>',
    'download': '<path d="M12 4v10"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 19.5h15"/>',
  };

  function icon(name, cls) {
    var svg = ICONS[name] || ICONS['empty-box'];
    var clsAttr = cls ? ' class="' + cls + '"' : '';
    return (
      '<svg' + clsAttr + ' viewBox="0 0 24 24" aria-hidden="true">' + svg + '</svg>'
    );
  }

  window.Icons = { icon: icon, names: Object.keys(ICONS) };
})();
