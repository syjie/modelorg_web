/* ============================================================
   ModelOrg design v2 · 共享内核（Material 3 基准，主题驱动）
   - 路由：/login、/（工作台）、/entity、/entity/:id[/:tab]、/flow、/components
   - 主题：window.Core.boot(theme)，theme 见各变体 index.html
   - 结构/交互通用；视觉完全交给各变体独立 tokens.css + style.css
   ============================================================ */
(function () {
  'use strict';

  var Data = window.FakeData;
  var Mic = window.MaterialIcons;
  var ALIAS = {
    'chevron-down': 'arrow_drop_down', 'chevron-up': 'arrow_drop_up',
    'empty-box': 'inbox', 'paper-plane': 'send', 'file': 'description',
    'file-text': 'article', 'column': 'view_column', 'dashboard': 'space_dashboard',
    'flow': 'account_tree', 'components': 'component_exchange', 'user': 'person',
    'check-circle': 'check_circle', 'close-circle': 'cancel', 'info-circle': 'info',
    'loading': 'progress_activity', 'trash': 'delete', 'eye': 'visibility',
    'more': 'more_horiz', 'lock': 'lock', 'calendar': 'calendar_today',
    'clock': 'schedule', 'sort-asc': 'arrow_upward', 'sort-desc': 'arrow_downward',
    'upload-cloud': 'cloud_upload', 'question-circle': 'help', 'copy': 'content_copy',
    'arrow-left': 'arrow_back', 'plus': 'add', 'reload': 'refresh',
    'link': 'link', 'code': 'code', 'warning': 'warning',
  };
  function ic(name, cls) { return Mic.icon(ALIAS[name] || name, cls); }

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function setErr(m) {
    var el = document.getElementById('err-log');
    if (!el) { el = document.createElement('div'); el.id = 'err-log'; el.style.display = 'none'; document.body.appendChild(el); }
    el.textContent += ' | ' + m;
  }
  window.addEventListener('error', function (e) { setErr(e.message); });
  window.addEventListener('unhandledrejection', function (e) {
    setErr(String((e.reason && e.reason.message) || e.reason));
  });

  /* ---------- Toast ---------- */
  function toast(msg, type) {
    var root = document.getElementById('toast-root');
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    var n = type === 'success' ? 'check_circle' : type === 'error' ? 'cancel' : type === 'warning' ? 'warning' : 'info';
    el.innerHTML = ic(n) + '<span>' + esc(msg) + '</span>';
    root.appendChild(el);
    setTimeout(function () { el.classList.add('hide'); }, 2400);
    setTimeout(function () { el.remove(); }, 2750);
  }

  /* ---------- 弹层 ---------- */
  var overlayOpen = false;
  function closeOverlay() {
    var r = document.getElementById('overlay-root');
    r.innerHTML = '';
    document.body.style.overflow = '';
    overlayOpen = false;
  }
  function openOverlay(html, onMount) {
    closeOverlay();
    var r = document.getElementById('overlay-root');
    r.innerHTML = html;
    document.body.style.overflow = 'hidden';
    overlayOpen = true;
    $$('[data-close]', r).forEach(function (el) { el.addEventListener('click', closeOverlay); });
    if (onMount) onMount(r);
  }
  function showModal(opts) {
    var body = '<div class="mask" data-close><div class="modal' + (opts.wide ? ' modal-wide' : '') + '" role="dialog">' +
      '<div class="modal-head"><div class="modal-title">' + opts.title + '</div>' +
      '<button class="modal-close icon-btn" data-close>' + ic('close') + '</button></div>' +
      '<div class="modal-body">' + opts.body + '</div>' +
      '<div class="modal-foot">' +
      '<button class="btn" data-close>取消</button>' +
      '<button class="btn btn-primary" id="modal-ok">' + opts.okText + '</button></div></div></div>';
    openOverlay(body, function (root) {
      var okBtn = $('#modal-ok', root);
      okBtn.addEventListener('click', function () {
        if (okBtn.classList.contains('disabled')) return;
        opts.onOk(okBtn, root);
      });
      if (opts.onMount) opts.onMount(root);
    });
  }
  function showConfirm(opts) {
    var html = '<div class="mask" data-close><div class="modal confirm-modal" role="alertdialog">' +
      '<div class="confirm-body">' +
      '<span class="confirm-ico">' + ic('warning') + '</span>' +
      '<div><div class="confirm-title">' + esc(opts.title) + '</div>' +
      '<div class="confirm-desc">' + esc(opts.desc || '') + '</div></div></div>' +
      '<div class="modal-foot">' +
      '<button class="btn" data-close>取消</button>' +
      '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" id="confirm-ok">' + (opts.okText || '确定') + '</button>' +
      '</div></div></div>';
    openOverlay(html, function (root) {
      $('#confirm-ok', root).addEventListener('click', function () {
        closeOverlay();
        opts.onOk();
      });
    });
  }
  function showDrawer(opts) {
    var html = '<div class="drawer-mask" data-close></div><aside class="drawer" role="dialog">' +
      '<div class="drawer-head"><div class="drawer-title">' + opts.title + '</div>' +
      '<button class="modal-close icon-btn" data-close>' + ic('close') + '</button></div>' +
      '<div class="drawer-body">' + opts.body + '</div>' +
      '<div class="drawer-foot"><button class="btn" data-close>取消</button>' +
      '<button class="btn btn-primary" id="drawer-ok">' + (opts.okText || '保存') + '</button></div></aside>';
    openOverlay(html, function (root) {
      $('#drawer-ok', root).addEventListener('click', function () { opts.onOk(root); });
      if (opts.onMount) opts.onMount(root);
    });
  }

  /* ---------- 通用渲染 ---------- */
  function statusTag(s) {
    if (s === 1) return '<span class="tag tag-success">已发布</span>';
    if (s === 2) return '<span class="tag tag-warning">已下架</span>';
    return '<span class="tag">草稿</span>';
  }
  function statusOptions(selected) {
    var opts = [{ v: '', t: '全部状态' }, { v: '0', t: '草稿' }, { v: '1', t: '已发布' }, { v: '2', t: '已下架' }];
    return opts.map(function (o) {
      return '<option value="' + o.v + '"' + (String(selected) === o.v ? ' selected' : '') + '>' + o.t + '</option>';
    }).join('');
  }
  function selectHTML(options, placeholder, selected, attrs) {
    var html = '<select class="select" ' + (attrs || '') + '>';
    html += '<option value="">' + esc(placeholder || '') + '</option>';
    options.forEach(function (o) {
      html += '<option value="' + esc(o.value) + '"' + (String(selected) === String(o.value) ? ' selected' : '') + '>' + esc(o.label) + '</option>';
    });
    return html + '</select>';
  }
  function switchHTML(checked, disabled) {
    return '<span class="switch' + (checked ? ' on' : '') + '"' + (disabled ? ' disabled' : '') + '></span>';
  }
  function lookupOptions(f) {
    if (f.field === 'source_order') return Data.orderOptions;
    if (f.field === 'customer') return Data.customerOptions;
    return [];
  }
  function isInlineEditable(f) {
    return f.type !== 'serial' && f.type !== 'attachment' && f.type !== 'masterDetail';
  }
  function renderControl(f, v, attrs) {
    v = v == null ? '' : v;
    attrs = attrs || '';
    switch (f.type) {
      case 'textarea':
        return '<textarea class="textarea" rows="2" ' + attrs + '>' + esc(v) + '</textarea>';
      case 'number':
        return '<input class="input mono" type="number" step="any" ' + attrs + ' value="' + esc(v) + '" />';
      case 'date':
        return '<input class="input" type="date" ' + attrs + ' value="' + esc(v) + '" />';
      case 'datetime':
        return '<input class="input" type="datetime-local" ' + attrs + ' value="' + esc(String(v).replace(' ', 'T')) + '" />';
      case 'time':
        return '<input class="input" type="time" ' + attrs + ' value="' + esc(v) + '" />';
      case 'select':
        return selectHTML(f.options_json || [], '请选择', v, attrs);
      case 'member':
        return selectHTML(Data.members, '请选择成员', v, attrs);
      case 'department':
        return selectHTML([{ value: '市场部', label: '市场部' }, { value: '销售部', label: '销售部' }, { value: '技术部', label: '技术部' }], '请选择部门', v, attrs);
      case 'lookup':
        return selectHTML(lookupOptions(f), '请选择', v, attrs);
      case 'switch':
        return '<label class="switch-wrap" style="display:inline-flex;align-items:center"><input type="checkbox" class="sw-input"' + (v ? ' checked' : '') + ' ' + attrs + '/>' + switchHTML(v) + '</label>';
      default:
        return '<input class="input" ' + attrs + ' value="' + esc(v) + '" />';
    }
  }
  function readControl(container, f) {
    var input = $('input, select, textarea', container);
    if (!input) return undefined;
    if (input.type === 'number') return input.value === '' ? undefined : Number(input.value);
    if (input.type === 'checkbox') return input.checked;
    if (input.type === 'date') return input.value || undefined;
    if (input.type === 'datetime-local') return input.value ? input.value.replace('T', ' ') : undefined;
    return input.value;
  }
  function renderValue(f, v) {
    if (f.type === 'switch') return switchHTML(v, true);
    if (f.type === 'serial') return v ? '<span class="code">' + esc(v) + '</span>' : '<span class="muted">—</span>';
    if (f.type === 'select' || f.type === 'radio') {
      var o = (f.options_json || []).filter(function (x) { return String(x.value) === String(v); })[0];
      return o ? esc(o.label) : (v != null && v !== '' ? esc(v) : '<span class="muted">—</span>');
    }
    if (f.type === 'lookup') {
      var opts = lookupOptions(f);
      var lo = opts.filter(function (x) { return String(x.value) === String(v); })[0];
      if (lo) return esc(lo.label);
      return (v != null && v !== '' && v !== '0' ? esc(v) : '<span class="muted">—</span>');
    }
    if (v == null || v === '') return '<span class="muted">—</span>';
    if (f.type === 'datetime' || f.type === 'date' || f.type === 'number') return '<span class="mono">' + esc(v) + '</span>';
    if (f.type === 'checkbox' && Array.isArray(v)) return v.join('、') || '<span class="muted">—</span>';
    return esc(v);
  }
  function paginationHTML(page, size, total, actionPrefix) {
    var pages = Math.max(1, Math.ceil(total / size));
    if (page > pages) page = pages;
    var items = '';
    function btn(p, label, disabled, active) {
      var cls = 'pg-btn' + (active ? ' active' : '');
      var dis = disabled ? ' disabled' : '';
      return '<button class="' + cls + '" data-action="' + actionPrefix + '-page" data-p="' + p + '"' + dis + '>' + label + '</button>';
    }
    items += btn(page - 1, '‹', page <= 1);
    var start = Math.max(1, Math.min(page - 2, pages - 4));
    var end = Math.min(pages, start + 4);
    for (var i = start; i <= end; i++) items += btn(i, i, false, i === page);
    items += btn(page + 1, '›', page >= pages);
    return '<div class="pagination"><span class="muted">共 ' + total + ' 条</span>' + items +
      '<span class="pg-size">每页<select class="pg-size-select" data-action="' + actionPrefix + '-size">' +
      [10, 20, 50].map(function (s) { return '<option value="' + s + '"' + (size === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') +
      '</select>条</span></div>';
  }
  function skeletonTable() {
    return '<div class="panel"><div class="skeleton">' +
      '<div class="sk-line" style="width:30%"></div><div class="sk-line" style="width:55%"></div>' +
      '<div class="sk-line" style="width:45%"></div><div class="sk-line" style="width:60%"></div></div></div>';
  }
  function emptyState(icon, title, desc) {
    return '<div class="empty-state">' + ic(icon) + '<div class="es-title">' + esc(title) + '</div>' +
      '<div class="es-desc">' + esc(desc) + '</div></div>';
  }

  /* ---------- 状态 ---------- */
  var theme = null;
  if (/[?&]demo=1/.test(location.search)) sessionStorage.setItem('mo_authed_v2', '1');
  var state = {
    authed: sessionStorage.getItem('mo_authed_v2') === '1',
    list: { keyword: '', status: null, page: 1, size: 10, loading: false },
    page: null,
  };
  var submitCreateBusy = false;
  var submitFieldBusy = false;
  var actions = {};
  function on(name, fn) { actions[name] = fn; }

  document.addEventListener('click', function (e) {
    var nav = e.target.closest('[data-nav]');
    if (nav) {
      var target = nav.getAttribute('data-nav');
      if ('#' + target !== location.hash) location.hash = target;
      return;
    }
    var act = e.target.closest('[data-action]');
    if (act) {
      var fn = actions[act.getAttribute('data-action')];
      if (fn) fn(act, e);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (overlayOpen) closeOverlay();
    }
  });
  document.addEventListener('click', function (e) {
    var dd = document.getElementById('user-dd');
    var menu = document.getElementById('user-menu');
    if (dd && menu && !dd.contains(e.target)) menu.hidden = true;
  });

  /* ---------- 路由 ---------- */
  function parseHash() {
    var raw = (location.hash || '#/').replace(/^#/, '') || '/';
    var m = raw.match(/^\/entity\/(\d+)$/);
    if (m) return { path: '/entity/:id', id: +m[1] };
    var mt = raw.match(/^\/entity\/(\d+)\/(base|field|data|relation|acl)$/);
    if (mt) return { path: '/entity/:id/:tab', id: +mt[1], tab: mt[2] };
    if (['/login', '/', '/entity', '/flow', '/components'].indexOf(raw) >= 0) return { path: raw };
    return { path: '/' };
  }
  var route = null;
  function render() {
    route = parseHash();
    if (route.path !== '/login' && !state.authed) {
      if (location.hash !== '#/login') location.hash = '#/login';
      return;
    }
    if (route.path === '/login' && state.authed) {
      location.hash = '#/';
      return;
    }
    closeOverlay();
    var app = $('#app');
    if (route.path === '/login') {
      app.innerHTML = loginHTML();
      bindLogin();
      return;
    }
    state.page = null;
    app.innerHTML = shellHTML(route);
    var content = $('#page-content');
    content.innerHTML = pageHTML(route);
    bindPage(route);
    bindShell();
  }
  window.addEventListener('hashchange', render);

  /* ---------- 主题/壳 ---------- */
  function shellHTML(r) {
    var activeKey = r.path === '/entity/:id' || r.path === '/entity/:id/:tab' ? '/entity' : r.path;
    var nav = theme.layout.nav.map(function (it) {
      var active = activeKey === it.key && !it.disabled;
      return Object.assign({}, it, { active: active });
    });
    return '<div class="shell" data-variant="' + esc(theme.id) + '" data-mode="' + esc(theme.layout.mode) + '">' +
      '<aside class="nav">' +
      '<div class="nav-brand">' + (theme.brandMark || '<span class="brand-mark">M</span>') +
      '<span class="brand-name">' + esc(theme.brand || 'ModelOrg') + '</span></div>' +
      '<nav class="nav-menu">' + nav.map(function (it) {
        var cls = 'nav-item' + (it.active ? ' active' : '');
        var navAttr = it.disabled ? '' : ' data-nav="' + it.key + '"';
        return '<div class="' + cls + '"' + navAttr + '>' +
          '<span class="nav-ico">' + ic(it.icon) + '</span>' +
          '<span class="nav-label">' + esc(it.label) + '</span>' +
          (it.proto ? '<span class="nav-proto">原型</span>' : '') +
          (it.disabled ? '<span class="nav-lock">' + ic('lock') + '</span>' : '') +
          '</div>';
      }).join('') + '</nav>' +
      '<div class="nav-foot">' + esc(theme.foot || 'modelorg_web · design v2') + '</div>' +
      '</aside>' +
      '<div class="main">' +
      '<header class="topbar">' +
      (theme.layout.topbarTitle ? '<div class="topbar-title">' + esc(topTitle(r)) + '</div>' : '') +
      '<div class="topbar-extra">' +
      '<span class="variant-chip">' + esc(theme.name.split('·')[0]) + '</span>' +
      '<div class="dropdown-wrap" id="user-dd">' +
      '<button class="user-chip" id="user-chip">' +
      '<span class="avatar">' + esc((Data.user.nickname || 'U')[0]) + '</span>' +
      '<span class="user-name">' + esc(Data.user.nickname) + '</span>' + ic('arrow_drop_down') + '</button>' +
      '<div class="dropdown-menu" id="user-menu" hidden>' +
      '<div class="dm-head"><b>' + esc(Data.user.nickname) + '</b>' + esc(Data.user.username) + ' · 管理员</div>' +
      '<div class="dm-item" data-action="logout">' + ic('logout') + '退出登录</div>' +
      '</div></div></div></header>' +
      '<main class="content"><div class="page" id="page-content"></div></main>' +
      '</div></div>';
  }
  function topTitle(r) {
    var map = { '/': '工作台', '/entity': '实体', '/entity/:id': '实体设计', '/entity/:id/:tab': '实体设计', '/flow': '流程', '/components': '组件状态' };
    return map[r.path] || 'ModelOrg';
  }
  function variantMeta() {
    return '<div class="v-meta">' + ic('palette') + '<span>设计稿 ' + esc(theme.id.toUpperCase()) + '</span><span class="dot">·</span><span>' + esc(theme.densityLabel || '标准密度') + '</span></div>';
  }
  function bindShell() {
    var dd = $('#user-dd');
    if (!dd) return;
    var menu = $('#user-menu');
    $('#user-chip').addEventListener('click', function (e) {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
    });
    on('logout', function () {
      menu.hidden = true;
      state.authed = false;
      sessionStorage.removeItem('mo_authed_v2');
      toast('已退出登录');
      location.hash = '#/login';
    });
  }

  /* ---------- 页面分派 ---------- */
  function pageHTML(r) {
    if (r.path === '/') return dashboardHTML();
    if (r.path === '/entity') return entityListHTML();
    if (r.path === '/entity/:id') { state.page = ensureDesign(r.id); return designHTML(); }
    if (r.path === '/entity/:id/:tab') {
      state.page = ensureDesign(r.id);
      state.page.tab = r.tab;
      return designHTML();
    }
    if (r.path === '/flow') return flowHTML();
    if (r.path === '/components') return componentsHTML();
    return dashboardHTML();
  }
  function bindPage(r) {
    for (var k in actions) delete actions[k];
    if (r.path === '/') bindDashboard();
    else if (r.path === '/entity') bindEntityList();
    else if (r.path === '/entity/:id' || r.path === '/entity/:id/:tab') bindDesign();
    else if (r.path === '/flow') bindFlow();
    else if (r.path === '/components') bindComponents();
  }
  function rerender() {
    var content = $('#page-content');
    content.innerHTML = pageHTML(route);
    bindPage(route);
  }

  /* ---------- 登录 ---------- */
  function loginHTML() {
    return '<div class="login-page" data-variant="' + esc(theme.id) + '">' +
      '<div class="login-panel">' +
      '<div class="login-brand">' + (theme.brandMark || '<span class="brand-mark">M</span>') +
      '<span class="brand-name-lg">' + esc(theme.brand || 'ModelOrg') + '</span>' + variantMeta() + '</div>' +
      '<div class="login-title">登录</div>' +
      '<div class="login-sub">' + esc(theme.loginSub || '后台管理系统') + '</div>' +
      '<form id="login-form" novalidate>' +
      '<div class="field" id="f-username"><div class="field-label"><span class="req">*</span>用户名</div>' +
      '<input class="input" id="login-username" placeholder="请输入用户名" value="zhangwei" autocomplete="username" />' +
      '<div class="field-error">请输入用户名</div></div>' +
      '<div class="field" id="f-password"><div class="field-label"><span class="req">*</span>密码</div>' +
      '<input class="input" id="login-password" type="password" placeholder="请输入密码" value="123456" autocomplete="current-password" />' +
      '<div class="field-error">请输入密码</div></div>' +
      '<button class="btn btn-primary btn-lg btn-block" id="login-btn">登 录</button>' +
      '</form>' +
      '<div class="login-hint">演示环境：任意账号密码均可登录，回车或点击登录进入工作台。</div>' +
      '</div></div>';
  }
  function bindLogin() {
    var form = $('#login-form');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var u = $('#login-username'), p = $('#login-password');
      var ok = true;
      if (!u.value.trim()) { $('#f-username').classList.add('has-error'); ok = false; }
      if (!p.value) { $('#f-password').classList.add('has-error'); ok = false; }
      if (!ok) return;
      var btn = $('#login-btn');
      btn.classList.add('disabled');
      btn.innerHTML = ic('progress_activity', 'spin') + '登录中…';
      setTimeout(function () {
        state.authed = true;
        sessionStorage.setItem('mo_authed_v2', '1');
        toast('登录成功', 'success');
        location.hash = '#/';
      }, 600);
    });
    ['login-username', 'login-password'].forEach(function (id) {
      $('#' + id).addEventListener('input', function () { $('#' + id.replace('login-', 'f-')).classList.remove('has-error'); });
    });
  }

  /* ---------- 工作台 ---------- */
  function dashboardHTML() {
    var totalFields = Data.entities.reduce(function (a, e) { return a + e.field_count; }, 0);
    var totalRecords = Object.keys(Data.details).reduce(function (a, k) { return a + Data.details[k].records.length; }, 0);
    var published = Data.entities.filter(function (e) { return e.status === 1; }).length;
    var stats = [
      { n: Data.entities.length, l: '实体', i: 'database' },
      { n: published, l: '已发布', i: 'check_circle' },
      { n: totalFields, l: '字段', i: 'view_column' },
      { n: totalRecords, l: '记录', i: 'article' },
    ];
    return '<div class="page-head">' + variantMeta() + '<div><h1 class="page-title">工作台</h1>' +
      '<p class="page-desc">欢迎，' + esc(Data.user.nickname) + '。当前为阶段 0 骨架，后续能力将逐步接入。</p></div></div>' +
      '<div class="stat-row">' + stats.map(function (s) {
        return '<div class="stat-item">' + ic(s.i) +
          '<div><div class="stat-num">' + s.n + '</div><div class="stat-label">' + s.l + '</div></div></div>';
      }).join('') + '</div>' +
      '<div class="panel"><div class="panel-head"><h3 class="panel-title">阶段 0 骨架能力<span class="pill">共 ' + Data.phase0.length + ' 项</span></h3></div>' +
      '<div class="panel-body"><ul class="phase-list">' +
      Data.phase0.map(function (item) {
        return '<li>' + ic('check_circle') + '<span>' + esc(item) + '</span></li>';
      }).join('') + '</ul></div></div>' +
      '<div class="panel mt16"><div class="panel-head"><h3 class="panel-title">快捷入口</h3></div>' +
      '<div class="panel-body flex">' +
      '<button class="btn" data-nav="/entity">' + ic('database') + '实体列表</button>' +
      '<button class="btn btn-secondary" data-nav="/components">' + ic('component_exchange') + '组件状态示例</button>' +
      '</div></div>';
  }
  function bindDashboard() { /* 全局 data-nav 处理 */ }

  /* ---------- 实体列表 ---------- */
  function fabEnabled() { return !!theme.layout.fab; }
  function entityListHTML() {
    var l = state.list;
    var filtered = Data.entities.filter(function (e) {
      var kw = l.keyword.trim().toLowerCase();
      var okKw = !kw || e.name.toLowerCase().indexOf(kw) >= 0 || e.api_name.toLowerCase().indexOf(kw) >= 0;
      var okSt = l.status == null || e.status === l.status;
      return okKw && okSt;
    });
    var total = filtered.length;
    var pages = Math.max(1, Math.ceil(total / l.size));
    if (l.page > pages) l.page = pages;
    var rows = filtered.slice((l.page - 1) * l.size, l.page * l.size);
    var tableRows = rows.map(function (e) {
      var ops = '<button class="btn btn-text btn-sm" data-nav="/entity/' + e.id + '">设计</button>';
      if (e.status === 0) ops += '<button class="btn btn-text btn-sm" data-action="entity-publish" data-id="' + e.id + '">发布</button>';
      if (e.status === 1) ops += '<button class="btn btn-text btn-sm btn-text-danger" data-action="entity-offline" data-id="' + e.id + '">下架</button>';
      return '<tr><td><span class="link" data-nav="/entity/' + e.id + '">' + esc(e.name) + '</span></td>' +
        '<td><span class="code">' + esc(e.api_name) + '</span></td>' +
        '<td>' + statusTag(e.status) + '</td>' +
        '<td class="num">' + e.field_count + '</td>' +
        '<td class="num">v' + e.version + '</td>' +
        '<td class="actions">' + ops + '</td></tr>';
    }).join('');
    var body = l.loading ? skeletonTable() :
      '<div class="panel table-panel"><table class="tbl"><thead><tr>' +
      '<th>实体名称</th><th>API 名称</th><th>状态</th><th class="num">字段数</th><th class="num">版本</th><th>操作</th>' +
      '</tr></thead><tbody>' + (tableRows || '<tr class="empty-row"><td colspan="6">' +
        emptyState('inbox', '暂无实体', '点击右上角「新建实体」创建') + '</td></tr>') +
      '</tbody></table></div>';
    return '<div class="page-head"><div><h1 class="page-title">实体</h1>' +
      '<p class="page-desc">管理实体表结构、字段与发布状态（阶段 1）。</p></div></div>' +
      '<div class="toolbar">' +
      '<div class="input-wrap" style="width:260px"><input class="input" id="list-keyword" placeholder="搜索名称 / API 名称" value="' + esc(l.keyword) + '" />' + ic('search', 'search-ico') + '</div>' +
      '<select class="select" id="list-status" style="width:128px">' + statusOptions(l.status) + '</select>' +
      '<button class="btn icon-btn" data-action="list-refresh" title="刷新">' + ic('refresh') + '</button>' +
      '<div class="grow"></div>' +
      (fabEnabled() ? '' : '<button class="btn btn-primary" data-action="open-create">' + ic('add') + '新建实体</button>') +
      '</div>' +
      '<div id="list-table">' + body + '</div>' +
      (l.loading ? '' : '<div id="list-pager">' + paginationHTML(l.page, l.size, total, 'list') + '</div>') +
      (fabEnabled() ? '<button class="fab" data-action="open-create" title="新建实体">' + ic('add') + '</button>' : '');
  }
  function bindEntityList() {
    var kw = $('#list-keyword');
    kw.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { state.list.keyword = kw.value; state.list.page = 1; renderEntityList(); }
    });
    kw.addEventListener('search', function () {
      state.list.keyword = kw.value; state.list.page = 1; renderEntityList();
    });
    $('#list-status').addEventListener('change', function (e) {
      var v = e.target.value;
      state.list.status = v === '' ? null : +v;
      state.list.page = 1;
      renderEntityList();
    });
    on('list-refresh', function () {
      state.list.loading = true;
      renderEntityList();
      setTimeout(function () { state.list.loading = false; renderEntityList(); }, 450);
    });
    on('open-create', openCreateModal);
    on('list-page', function (el) {
      var p = +el.getAttribute('data-p');
      if (p > 0 && p <= Math.max(1, Math.ceil(Data.entities.length / state.list.size))) {
        state.list.page = p; renderEntityList();
      }
    });
    on('list-size', function (el) {
      state.list.size = +el.value; state.list.page = 1; renderEntityList();
    });
    on('entity-publish', function (el) {
      var id = +el.getAttribute('data-id');
      var e = Data.entities.filter(function (x) { return x.id === id; })[0];
      e.status = 1; e.version += 1;
      toast('发布成功 v' + e.version, 'success');
      renderEntityList();
    });
    on('entity-offline', function (el) {
      var id = +el.getAttribute('data-id');
      var e = Data.entities.filter(function (x) { return x.id === id; })[0];
      showConfirm({
        title: '确定下架「' + e.name + '」？',
        desc: '表与列保留，仅不可访问。',
        okText: '下架', danger: true,
        onOk: function () {
          if (state.page && state.page.entity.id === id) state.page.entity.status = 2;
          e.status = 2;
          toast('已下架');
          renderEntityList();
        },
      });
    });
  }
  function renderEntityList() {
    var content = $('#page-content');
    content.innerHTML = entityListHTML();
    bindEntityList();
  }

  /* ---------- 新建实体弹窗 ---------- */
  function openCreateModal() {
    submitCreateBusy = false;
    showModal({
      title: '新建实体', wide: false, okText: '创建',
      body: '<form id="create-form" novalidate>' +
        '<div class="field" id="cf-name"><div class="field-label"><span class="req">*</span>实体名称</div>' +
        '<input class="input" id="c-name" placeholder="如：客户" /><div class="field-error">请输入实体名称</div></div>' +
        '<div class="field" id="cf-api"><div class="field-label"><span class="req">*</span>API 名称<span class="tip">（小写字母/数字/下划线，发布后不可修改）</span></div>' +
        '<input class="input mono" id="c-api" placeholder="如：customer" /><div class="field-error">仅小写字母开头，2-64 位</div></div>' +
        '<div class="field"><div class="field-label">标题字段<span class="tip">（列表与关联展示使用的标题列，默认 title）</span></div>' +
        '<input class="input mono" id="c-title" value="title" /></div>' +
        '<div class="field"><div class="field-label">记录级权限</div>' +
        '<select class="select" id="c-acl">' +
        '<option value="all">全部可见</option><option value="dept">本部门可见</option><option value="private">仅创建人可见</option>' +
        '</select></div>' +
        '<div class="field"><div class="field-label">备注</div><textarea class="textarea" id="c-remark" rows="2" placeholder="选填"></textarea></div></form>',
      onMount: function (root) {
        var form = $('#create-form', root);
        var name = $('#c-name', root), api = $('#c-api', root);
        form.addEventListener('submit', function (e) { e.preventDefault(); submitCreate(root); });
        [name, api].forEach(function (el) {
          el.addEventListener('input', function () { el.closest('.field').classList.remove('has-error'); });
        });
      },
      onOk: function (btn, root) { submitCreate(root); },
    });
  }
  function submitCreate(root) {
    if (submitCreateBusy) return;
    submitCreateBusy = true;
    var name = $('#c-name', root), api = $('#c-api', root);
    var ok = true;
    if (!name.value.trim()) { $('#cf-name', root).classList.add('has-error'); ok = false; }
    if (!/^[a-z][a-z0-9_]{1,63}$/.test(api.value.trim())) { $('#cf-api', root).classList.add('has-error'); ok = false; }
    if (!ok) { submitCreateBusy = false; return; }
    var btn = $('#modal-ok', root);
    btn.classList.add('disabled');
    btn.innerHTML = ic('progress_activity', 'spin') + '创建中…';
    var acl = $('#c-acl', root).value;
    var remark = $('#c-remark', root).value;
    setTimeout(function () {
      if (!document.body.contains(root)) return;
      var e = {
        id: Math.max.apply(null, Data.entities.map(function (x) { return x.id; })) + 1,
        name: name.value.trim(),
        api_name: api.value.trim(),
        status: 0, version: 0, field_count: 0,
        acl_mode: acl,
        remark: remark,
        create_uid: Data.user.nickname,
        update_time: '2026-12-08 13:00:00',
      };
      Data.entities.unshift(e);
      closeOverlay();
      toast('实体已创建（草稿）', 'success');
      renderEntityList();
    }, 450);
  }

  /* ---------- 实体设计 ---------- */
  function ensureDesign(id) {
    if (state.page && state.page.entity.id === id) return state.page;
    var src = Data.details[id];
    var entity, fields, relations, acls, records, pendingDdl;
    if (src) {
      entity = Object.assign({}, src.entity);
      fields = src.fields.map(function (f) {
        return Object.assign({}, f, { validate_json: Object.assign({}, f.validate_json || {}), options_json: (f.options_json || []).slice() });
      });
      relations = src.relations.map(function (r) { return Object.assign({}, r); });
      acls = (src.acls || []).slice();
      records = src.records.map(function (r) { return Object.assign({}, r); });
      pendingDdl = (src.pendingDdl || []).slice();
    } else {
      var row = Data.entities.filter(function (x) { return x.id === id; })[0];
      entity = Object.assign({}, row);
      fields = [
        { id: 901, field: 'id', label: 'ID', type: 'serial', validate_json: {}, options_json: [], props_json: {}, default_source: '', sort: 1, status: 1, is_system: true },
        { id: 902, field: 'title', label: '标题', type: 'input', validate_json: { required: true }, options_json: [], props_json: {}, default_source: '', sort: 2, status: 1, is_system: false },
        { id: 903, field: 'remark', label: '备注', type: 'textarea', validate_json: {}, options_json: [], props_json: {}, default_source: '', sort: 3, status: 1, is_system: false },
        { id: 904, field: 'create_time', label: '录入时间', type: 'datetime', validate_json: {}, options_json: [], props_json: {}, default_source: '', sort: 4, status: 1, is_system: true },
      ];
      relations = []; acls = []; records = []; pendingDdl = [];
    }
    return {
      entity: entity, fields: fields, relations: relations, acls: acls,
      records: records, pendingDdl: pendingDdl,
      tab: 'base', dataPage: 1, dataSize: 10, dataKeyword: '',
    };
  }
  function designHTML() {
    var p = state.page;
    var tabs = [['base', '基础信息'], ['field', '字段（' + p.fields.length + '）'], ['data', '数据'], ['relation', '关联关系'], ['acl', '权限']];
    return '<div class="page-head">' +
      '<button class="btn icon-btn" data-nav="/entity" title="返回">' + ic('arrow_back') + '</button>' +
      '<h1 class="page-title">' + esc(p.entity.name) + ' <span class="code">' + esc(p.entity.api_name) + '</span> ' +
      statusTag(p.entity.status) + ' <span class="muted mono">v' + p.entity.version + '</span></h1></div>' +
      '<div class="tabs">' + tabs.map(function (t) {
        return '<button class="tab-item' + (p.tab === t[0] ? ' active' : '') + '" data-action="set-tab" data-tab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<div id="tab-content">' + tabHTML() + '</div>';
  }
  function tabHTML() {
    var p = state.page;
    if (p.tab === 'base') return baseTabHTML();
    if (p.tab === 'field') return fieldTabHTML();
    if (p.tab === 'data') return dataTabHTML();
    if (p.tab === 'relation') return relationTabHTML();
    return aclTabHTML();
  }
  function renderDesign() {
    var content = $('#page-content');
    content.innerHTML = designHTML();
    bindDesign();
  }

  function baseTabHTML() {
    var p = state.page;
    var e = p.entity;
    var aclSel = selectHTML([
      { value: 'all', label: '全部可见' }, { value: 'dept', label: '本部门可见' }, { value: 'private', label: '仅创建人可见' },
    ], '请选择', e.acl_mode);
    return '<div class="panel" style="max-width:640px"><div class="panel-body">' +
      '<div class="field"><div class="field-label"><span class="req">*</span>实体名称</div><input class="input" id="b-name" value="' + esc(e.name) + '" /></div>' +
      '<div class="field"><div class="field-label">标题字段<span class="tip">（默认 title，列表与关联展示使用）</span></div><input class="input mono" id="b-title" value="' + esc(e.title_field || 'title') + '" /></div>' +
      '<div class="field"><div class="field-label">记录级权限</div>' + aclSel + '</div>' +
      '<div class="field"><div class="field-label">备注</div><textarea class="textarea" id="b-remark" rows="3">' + esc(e.remark || '') + '</textarea></div>' +
      '<div class="flex">' +
      '<button class="btn btn-primary" data-action="b-save">' + ic('check') + '保存</button>' +
      '<button class="btn" data-action="b-publish">' + ic('send') + '发布</button>' +
      (e.status === 1 ? '<button class="btn btn-danger" data-action="b-offline">下架</button>' : '') +
      '</div>' +
      '<div class="muted mt16">发布将根据字段改动生成 DDL 并弹窗预览；已发布实体下架后不可访问。</div>' +
      '</div></div>';
  }
  function fieldTabHTML() {
    var p = state.page;
    var rows = p.fields.map(function (f) {
      var cells = '<td><span class="code">' + esc(f.field) + '</span></td>' +
        '<td>' + esc(f.label) + '</td>' +
        '<td><span class="tag">' + esc(Data.typeLabel[f.type] || f.type) + '</span></td>' +
        '<td>' + (f.validate_json.required ? '<span class="tag tag-error">必填</span>' : '<span class="muted">—</span>') + '</td>' +
        '<td class="num">' + f.sort + '</td>' +
        '<td>' + (f.status === 1 ? '<span class="tag tag-success">启用</span>' : '<span class="tag">停用</span>') + '</td>' +
        '<td class="actions">' +
        '<button class="btn btn-text btn-sm" data-action="field-edit" data-fid="' + f.id + '">编辑</button>' +
        (f.status === 1 && !f.is_system ? '<button class="btn btn-text btn-sm btn-text-danger" data-action="field-disable" data-fid="' + f.id + '">停用</button>' : '') +
        '</td>';
      return '<tr>' + cells + '</tr>';
    }).join('');
    return '<div class="toolbar">' +
      '<button class="btn btn-primary" data-action="field-add">' + ic('add') + '新增字段</button>' +
      '<span class="muted">已启用字段将映射为实体表列；草稿/下架实体在发布时统一建列，已发布实体新增字段立即加列。</span></div>' +
      '<div class="panel table-panel"><table class="tbl"><thead><tr>' +
      '<th>字段名</th><th>中文名</th><th>类型</th><th>必填</th><th class="num">排序</th><th>状态</th><th>操作</th>' +
      '</tr></thead><tbody>' + (rows || '<tr class="empty-row"><td colspan="7">' + emptyState('view_column', '暂无字段', '点击「新增字段」开始设计') + '</td></tr>') + '</tbody></table></div>';
  }
  function dataTabHTML() {
    var p = state.page;
    if (p.entity.status !== 1) {
      return '<div class="panel"><div class="panel-body">' + emptyState('lock', '实体尚未发布', '发布后才能录入数据。') + '</div></div>';
    }
    var kw = p.dataKeyword.trim().toLowerCase();
    var filtered = p.records.filter(function (r) { return !kw || String(r.title || '').toLowerCase().indexOf(kw) >= 0; });
    var total = filtered.length;
    var pages = Math.max(1, Math.ceil(total / p.dataSize));
    if (p.dataPage > pages) p.dataPage = pages;
    var rows = filtered.slice((p.dataPage - 1) * p.dataSize, p.dataPage * p.dataSize);
    var cols = p.fields.filter(function (f) { return f.status === 1 && f.field !== 'id'; });
    var head = '<th class="num" style="width:60px">ID</th><th style="min-width:140px">标题</th>' +
      cols.map(function (f) { return '<th>' + esc(f.label) + '<span class="muted" style="font-size:12px;font-weight:400;margin-left:4px">' + esc(f.field) + '</span></th>'; }).join('') +
      '<th style="width:90px">创建人</th><th style="width:150px">更新时间</th><th class="actions" style="width:70px">操作</th>';
    var body = rows.map(function (r) {
      return '<tr>' +
        '<td class="num">' + r.id + '</td>' +
        '<td title="' + esc(r.title || '') + '" style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(r.title || '—') + '</td>' +
        cols.map(function (f) {
          var cell;
          if (!isInlineEditable(f)) cell = renderValue(f, r[f.field]);
          else if (f.type === 'switch') cell = '<span class="cell-edit" data-row="' + r.id + '" data-field="' + f.field + '" title="点击切换">' + switchHTML(r[f.field]) + '</span>';
          else cell = '<span class="cell-edit" data-row="' + r.id + '" data-field="' + f.field + '" title="点击编辑">' + renderValue(f, r[f.field]) + ic('edit') + '</span>';
          return '<td style="min-width:150px">' + cell + '</td>';
        }).join('') +
        '<td>' + esc(r.create_uid || '—') + '</td>' +
        '<td class="mono" style="font-size:12.5px;white-space:nowrap">' + esc(r.update_time || '—') + '</td>' +
        '<td class="actions"><button class="btn btn-text btn-sm btn-text-danger" data-action="d-delete" data-id="' + r.id + '">删除</button></td>' +
        '</tr>';
    }).join('');
    var table = '<div class="panel table-panel table-scroll-panel"><table class="tbl" style="min-width:1100px"><thead><tr>' + head + '</tr></thead><tbody>' +
      (body || '<tr class="empty-row"><td colspan="' + (7 + cols.length) + '">' +
        emptyState('inbox', '暂无数据', '点击「新增记录」录入') + '</td></tr>') +
      '</tbody></table></div>';
    return '<div class="toolbar">' +
      '<div class="input-wrap" style="width:240px"><input class="input" id="d-keyword" placeholder="搜索标题关键字" value="' + esc(p.dataKeyword) + '" />' + ic('search', 'search-ico') + '</div>' +
      '<button class="btn icon-btn" data-action="d-refresh" title="刷新">' + ic('refresh') + '</button>' +
      '<div class="grow"></div>' +
      (fabEnabled() ? '' : '<button class="btn btn-primary" data-action="d-add">' + ic('add') + '新增记录</button>') +
      '</div>' +
      '<div id="data-table">' + table + '</div>' +
      '<div id="data-pager">' + paginationHTML(p.dataPage, p.dataSize, total, 'data') + '</div>' +
      (fabEnabled() ? '<button class="fab" data-action="d-add" title="新增记录">' + ic('add') + '</button>' : '');
  }
  function relationTabHTML() {
    var p = state.page;
    if (!p.relations.length) {
      return '<div class="panel"><div class="panel-body">' +
        emptyState('link', '暂无关联关系', '在「字段」中新增 lookup / 子表 字段时配置。') + '</div></div>';
    }
    var rows = p.relations.map(function (r) {
      return '<tr><td>' + esc(r.field_label || r.field) + ' <span class="code">' + esc(r.field) + '</span></td>' +
        '<td>' + (r.type === 'lookup' ? '关联记录' : '子表') + '</td>' +
        '<td class="num">' + r.target_entity_id + '</td>' +
        '<td><span class="code">' + esc(r.title_field || '—') + '</span></td>' +
        '<td>' + (r.cascade_delete ? '<span class="tag tag-error">是</span>' : '<span class="muted">否</span>') + '</td></tr>';
    }).join('');
    return '<div class="panel table-panel"><table class="tbl"><thead><tr>' +
      '<th>字段</th><th>类型</th><th>目标实体 ID</th><th>展示字段</th><th>级联删除</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function aclTabHTML() {
    var p = state.page;
    if (!p.acls.length) {
      return '<div class="panel"><div class="panel-body"><p class="muted" style="margin:0">未配置角色权限（无 ACL 行 = 不限角色）。角色权限编辑在系统权限模块接入后开放。</p></div></div>';
    }
    var rows = p.acls.map(function (a) {
      return '<tr><td>' + esc(a.role) + '</td>' +
        '<td>' + (a.can_view ? '<span class="tag tag-success">✓</span>' : '<span class="muted">—</span>') + '</td>' +
        '<td>' + (a.can_create ? '<span class="tag tag-success">✓</span>' : '<span class="muted">—</span>') + '</td>' +
        '<td>' + (a.can_edit ? '<span class="tag tag-success">✓</span>' : '<span class="muted">—</span>') + '</td>' +
        '<td>' + (a.can_delete ? '<span class="tag tag-success">✓</span>' : '<span class="muted">—</span>') + '</td></tr>';
    }).join('');
    return '<div class="panel table-panel"><table class="tbl"><thead><tr><th>角色</th><th>查看</th><th>新建</th><th>编辑</th><th>删除</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function bindDesign() {
    var p = state.page;
    function re() { renderDesign(); }
    on('set-tab', function (el) {
      p.tab = el.getAttribute('data-tab');
      re();
    });
    on('b-save', function () {
      p.entity.name = $('#b-name').value.trim() || p.entity.name;
      p.entity.title_field = $('#b-title').value.trim() || 'title';
      p.entity.acl_mode = $('select', $('#tab-content')).value;
      p.entity.remark = $('#b-remark').value;
      toast('已保存', 'success');
      re();
    });
    on('b-publish', openPublishPreview);
    on('b-offline', function () {
      showConfirm({
        title: '确定下架「' + p.entity.name + '」？',
        desc: '表与列保留，仅不可访问。',
        okText: '下架', danger: true,
        onOk: function () {
          p.entity.status = 2;
          toast('已下架');
          re();
        },
      });
    });
    on('field-add', function () { openFieldEditor(p, null); });
    on('field-edit', function (el) {
      var f = p.fields.filter(function (x) { return x.id === +el.getAttribute('data-fid'); })[0];
      openFieldEditor(p, f);
    });
    on('field-disable', function (el) {
      var f = p.fields.filter(function (x) { return x.id === +el.getAttribute('data-fid'); })[0];
      showConfirm({
        title: '确定停用字段「' + f.label + '」？',
        desc: '列保留，仅隐藏且不可写。',
        okText: '停用', danger: true,
        onOk: function () {
          f.status = 0;
          toast('已停用');
          re();
        },
      });
    });
    var kw = $('#d-keyword');
    if (kw) {
      kw.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { p.dataKeyword = kw.value; p.dataPage = 1; re(); }
      });
      on('d-refresh', function () {
        toast('已刷新');
        re();
      });
      on('d-add', function () { openCreateRecord(p); });
      on('d-delete', function (el) {
        var id = +el.getAttribute('data-id');
        showConfirm({
          title: '确定删除？',
          desc: '删除后不可恢复。',
          okText: '删除', danger: true,
          onOk: function () {
            p.records = p.records.filter(function (r) { return r.id !== id; });
            toast('已删除');
            re();
          },
        });
      });
      on('d-page', function (el) {
        var pg = +el.getAttribute('data-p');
        var pages = Math.max(1, Math.ceil(p.records.length / p.dataSize));
        if (pg >= 1 && pg <= pages) { p.dataPage = pg; re(); }
      });
      on('d-size', function (el) { p.dataSize = +el.value; p.dataPage = 1; re(); });
      attachInlineEditors($('#tab-content'));
    }
  }

  /* ---------- 行内编辑 ---------- */
  function attachInlineEditors(root) {
    if (!root) return;
    $$('.cell-edit', root).forEach(function (cell) {
      cell.addEventListener('click', function (e) {
        if (e.target.closest('input, select, textarea, .ie-btn')) return;
        startInlineEdit(cell);
      });
    });
  }
  function startInlineEdit(cell) {
    var p = state.page;
    var rowId = +cell.getAttribute('data-row');
    var fieldKey = cell.getAttribute('data-field');
    var row = p.records.filter(function (r) { return r.id === rowId; })[0];
    if (!row) return;
    var f = p.fields.filter(function (x) { return x.field === fieldKey; })[0];
    if (!f) return;
    if (f.type === 'switch') {
      row[f.field] = !row[f.field];
      toast('已保存', 'success');
      renderDesign();
      return;
    }
    var wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;gap:4px;align-items:center;min-width:180px';
    var editor = document.createElement('div');
    editor.style.cssText = 'flex:1;min-width:120px';
    editor.innerHTML = renderControl(f, row[f.field]);
    var okBtn = document.createElement('button');
    okBtn.className = 'btn icon-btn btn-sm ie-btn';
    okBtn.title = '保存（Enter）';
    okBtn.innerHTML = ic('check');
    var cancelBtn = document.createElement('button');
    cancelBtn.className = 'btn icon-btn btn-sm ie-btn';
    cancelBtn.title = '取消（Esc）';
    cancelBtn.innerHTML = ic('close');
    wrap.appendChild(editor); wrap.appendChild(okBtn); wrap.appendChild(cancelBtn);
    cell.innerHTML = '';
    cell.appendChild(wrap);
    function save() {
      var val = readControl(editor, f);
      row[f.field] = val;
      row.update_time = '2026-12-08 13:20:00';
      toast('已保存', 'success');
      renderDesign();
    }
    function cancel() { renderDesign(); }
    okBtn.addEventListener('click', save);
    cancelBtn.addEventListener('click', cancel);
    wrap.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); save(); }
      else if (e.key === 'Escape') { cancel(); }
    });
    var input = $('input, select, textarea', editor);
    if (input) {
      input.focus();
      if (input.tagName === 'INPUT' && input.type !== 'select') input.select();
    }
  }

  /* ---------- 发布预览 ---------- */
  function openPublishPreview() {
    var p = state.page;
    var lines = p.pendingDdl;
    var warning = p.relations.filter(function (r) { return r.cascade_delete; }).length
      ? '<p style="color:var(--md-status-warning-base);font-size:13px;margin:0 0 8px">存在级联删除关系的字段，发布时请确认外键约束。</p>' : '';
    showModal({
      title: '发布预览（仅显示待执行的 DDL）', wide: true, okText: '确认发布',
      body: warning + '<div class="ddl-box"><pre class="mono">' +
        esc(lines.length ? lines.join('\n\n') : '（无变更，已是最新结构）') + '</pre></div>',
      onOk: function (btn) {
        btn.classList.add('disabled');
        btn.innerHTML = ic('progress_activity', 'spin') + '发布中…';
        setTimeout(function () {
          p.entity.status = 1;
          p.entity.version += 1;
          p.pendingDdl = [];
          closeOverlay();
          toast('发布成功', 'success');
          renderDesign();
        }, 500);
      },
    });
  }

  /* ---------- 字段编辑器 ---------- */
  function openFieldEditor(p, editing) {
    submitFieldBusy = false;
    var published = p.entity.status === 1;
    var f = editing
      ? {
        id: editing.id, field: editing.field, label: editing.label, type: editing.type,
        validate_json: editing.validate_json, options_json: editing.options_json,
        default_source: editing.default_source || '', sort: editing.sort,
        props_json: editing.props_json || {},
      }
      : { id: 0, field: '', label: '', type: 'input', validate_json: {}, options_json: [{ label: '', value: '' }], default_source: '', sort: p.fields.length + 1, props_json: {} };
    var extras = { options: (f.options_json && f.options_json.length ? f.options_json : [{ label: '', value: '' }]).map(function (o) { return { label: o.label, value: o.value }; }) };
    var typeOpts = Data.fieldTypes.map(function (t) {
      return '<option value="' + t.type + '"' + (t.type === f.type ? ' selected' : '') + '>' + t.label + '（' + t.type + '）</option>';
    }).join('');
    var entityOpts = Data.entities.filter(function (e) { return e.id !== p.entity.id; }).map(function (e) {
      return '<option value="' + e.id + '">' + esc(e.name) + '（' + esc(e.api_name) + '）</option>';
    }).join('');
    showModal({
      title: editing ? '编辑字段' : '新增字段', wide: true, okText: '保存',
      body: '<form id="fe-form" novalidate>' +
        '<div class="grid-2">' +
        '<div class="field" id="fe-f-field"><div class="field-label"><span class="req">*</span>字段名</div>' +
        '<input class="input mono" id="fe-field" placeholder="如：customer_name" value="' + esc(f.field) + '"' + (published && editing ? ' disabled' : '') + ' />' +
        '<div class="field-error">必填，小写字母开头，2-64 位</div></div>' +
        '<div class="field"><div class="field-label"><span class="req">*</span>类型</div>' +
        '<select class="select" id="fe-type"' + (published && editing ? ' disabled' : '') + '>' + typeOpts + '</select></div></div>' +
        '<div class="field" id="fe-f-label"><div class="field-label"><span class="req">*</span>中文名</div>' +
        '<input class="input" id="fe-label" placeholder="如：客户名称" value="' + esc(f.label) + '" /><div class="field-error">请输入中文名</div></div>' +
        '<div class="grid-3">' +
        '<div class="field"><div class="field-label">默认值来源</div>' +
        '<select class="select" id="fe-default"><option value="">无</option><option value="fixed"' + (f.default_source === 'fixed' ? ' selected' : '') + '>固定值</option>' +
        '<option value="user"' + (f.default_source === 'user' ? ' selected' : '') + '>当前用户</option>' +
        '<option value="dept"' + (f.default_source === 'dept' ? ' selected' : '') + '>当前部门</option>' +
        '<option value="date"' + (f.default_source === 'date' ? ' selected' : '') + '>当前日期</option>' +
        '<option value="datetime"' + (f.default_source === 'datetime' ? ' selected' : '') + '>当前日期时间</option></select></div>' +
        '<div class="field" id="fe-fixed-wrap"' + (f.default_source === 'fixed' ? '' : ' style="display:none"') + '><div class="field-label">固定值</div>' +
        '<input class="input" id="fe-fixed" value="' + esc(f.props_json.default_value || '') + '" /></div>' +
        '<div class="field"><div class="field-label">排序</div><input class="input mono" id="fe-sort" type="number" value="' + f.sort + '" /></div></div>' +
        '<div class="flex" style="margin-bottom:16px">' +
        '<label class="checkbox"><input type="checkbox" id="fe-required"' + (f.validate_json.required ? ' checked' : '') + ' /><span class="cb-box"></span>必填</label>' +
        '<span style="width:24px"></span>' +
        '<div class="field" style="margin:0;width:180px"><div class="field-label">最大长度</div>' +
        '<input class="input mono" id="fe-maxlen" type="number" placeholder="不限" value="' + esc(f.validate_json.max_length || '') + '" /></div></div>' +
        '<div id="fe-extras">' + fieldExtrasHTML(f, extras, entityOpts) + '</div>' +
        '</form>',
      onMount: function (root) {
        var typeSel = $('#fe-type', root);
        var defSel = $('#fe-default', root);
        function renderExtras() {
          $('#fe-extras', root).innerHTML = fieldExtrasHTML({ type: typeSel.value }, extras, entityOpts);
          bindExtras(root);
        }
        function bindExtras(r) {
          var addOpt = $('#opt-add', r);
          if (addOpt) addOpt.addEventListener('click', function () {
            extras.options.push({ label: '', value: '' });
            renderExtras();
          });
          $$('[data-opt-del]', r).forEach(function (el) {
            el.addEventListener('click', function () {
              extras.options.splice(+el.getAttribute('data-opt-del'), 1);
              renderExtras();
            });
          });
        }
        typeSel.addEventListener('change', renderExtras);
        defSel.addEventListener('change', function () {
          $('#fe-fixed-wrap', root).style.display = defSel.value === 'fixed' ? '' : 'none';
        });
        bindExtras(root);
        var form = $('#fe-form', root);
        form.addEventListener('submit', function (e) { e.preventDefault(); submitField(root, p, editing, f, extras); });
      },
      onOk: function () { submitField($('#overlay-root'), p, editing, f, extras); },
    });
  }
  function fieldExtrasHTML(f, extras, entityOpts) {
    var html = '';
    if (f.type === 'select' || f.type === 'radio' || f.type === 'checkbox') {
      html += '<div class="field"><div class="field-label">选项（label 为展示名，value 为存储值）</div>' +
        '<div class="options-list">' + extras.options.map(function (o, i) {
          return '<div class="opt-row">' +
            '<input class="input" style="width:200px" data-opt-label="' + i + '" value="' + esc(o.label) + '" placeholder="选项名" />' +
            '<input class="input mono" style="width:200px" data-opt-value="' + i + '" value="' + esc(o.value) + '" placeholder="选项值" />' +
            '<button class="btn btn-text btn-sm btn-text-danger" data-opt-del="' + i + '">删除</button></div>';
        }).join('') + '</div>' +
        '<button class="btn btn-sm" id="opt-add">' + ic('add') + '添加选项</button></div>';
    }
    if (f.type === 'number') {
      html += '<div class="grid-3"><div class="field"><div class="field-label">整数位（默认 16）</div><input class="input mono" type="number" value="16" /></div>' +
        '<div class="field"><div class="field-label">小数位（默认 2）</div><input class="input mono" type="number" value="2" /></div></div>';
    }
    if (f.type === 'serial') {
      html += '<div class="grid-3"><div class="field"><div class="field-label">前缀</div><input class="input mono" placeholder="如：KH" /></div>' +
        '<div class="field"><div class="field-label">日期段</div><select class="select"><option value="Ymd">年月日</option><option value="Ym">年月</option><option value="Y">年</option><option value="">无日期</option></select></div>' +
        '<div class="field"><div class="field-label">位数</div><input class="input mono" type="number" placeholder="5" value="5" /></div></div>';
    }
    if (f.type === 'lookup' || f.type === 'masterDetail') {
      html += '<div class="grid-2"><div class="field"><div class="field-label"><span class="req">*</span>' + (f.type === 'lookup' ? '目标实体' : '子表实体') + '</div>' +
        '<select class="select" id="fe-rel-target"><option value="">选择已发布实体</option>' + entityOpts + '</select></div>' +
        (f.type === 'lookup'
          ? '<div class="field"><div class="field-label">展示字段<span class="tip">（默认取目标实体的标题字段）</span></div><input class="input mono" value="title" /></div>'
          : '<div class="field"><div class="field-label">主删从删</div><label class="checkbox"><input type="checkbox" /><span class="cb-box"></span>级联删除</label></div>') +
        '</div>';
    }
    return html;
  }
  function submitField(root, p, editing, f, extras) {
    if (submitFieldBusy) return;
    submitFieldBusy = true;
    var nameEl = $('#fe-field', root), labelEl = $('#fe-label', root);
    var ok = true;
    if (!/^[a-z][a-z0-9_]{1,63}$/.test(nameEl.value.trim())) { $('#fe-f-field', root).classList.add('has-error'); ok = false; }
    if (!labelEl.value.trim()) { $('#fe-f-label', root).classList.add('has-error'); ok = false; }
    if (!ok) { submitFieldBusy = false; return; }
    var type = $('#fe-type', root).value;
    var options = [];
    if (type === 'select' || type === 'radio' || type === 'checkbox') {
      options = extras.options.map(function (o, i) {
        return {
          label: $('[data-opt-label="' + i + '"]', root).value,
          value: $('[data-opt-value="' + i + '"]', root).value,
        };
      });
    }
    var payload = {
      id: editing ? editing.id : Date.now(),
      field: nameEl.value.trim(),
      label: labelEl.value.trim(),
      type: type,
      validate_json: {
        required: $('#fe-required', root).checked,
        max_length: $('#fe-maxlen', root).value ? +$('#fe-maxlen', root).value : undefined,
      },
      options_json: options, props_json: {},
      default_source: $('#fe-default', root).value || '',
      sort: $('#fe-sort', root).value ? +$('#fe-sort', root).value : 0,
      status: 1, is_system: false,
    };
    if (editing) {
      var target = p.fields.filter(function (x) { return x.id === editing.id; })[0];
      if (target) {
        target.field = payload.field; target.label = payload.label; target.type = payload.type;
        target.validate_json = payload.validate_json; target.options_json = payload.options_json;
        target.default_source = payload.default_source; target.sort = payload.sort;
      }
      toast('字段已更新', 'success');
    } else {
      p.fields.push(payload);
      p.fields.sort(function (a, b) { return a.sort - b.sort; });
      if (p.entity.status === 1) {
        var sqlMap = {
          number: 'numeric(16,2)', date: 'date', datetime: 'timestamptz', time: 'time',
          textarea: 'text', richtext: 'text', select: 'varchar(64)', radio: 'varchar(64)',
          checkbox: 'varchar(64)', switch: 'boolean', member: 'bigint', department: 'bigint',
          region: 'varchar(128)', location: 'varchar(128)', serial: 'varchar(32)',
          lookup: 'bigint', masterDetail: 'bigint', input: 'varchar(128)',
        };
        p.pendingDdl.push('ALTER TABLE "' + p.entity.api_name + '" ADD COLUMN "' + payload.field + '" ' + (sqlMap[payload.type] || 'varchar(128)') + (payload.validate_json.required ? ' NOT NULL DEFAULT ' : '') + ';');
        p.entity.field_count += 1;
      } else {
        p.entity.field_count += 1;
      }
      toast('字段已新增', 'success');
    }
    closeOverlay();
    renderDesign();
  }

  /* ---------- 新增记录 Drawer ---------- */
  function openCreateRecord(p) {
    var fields = p.fields.filter(function (f) { return f.status === 1 && !f.is_system && f.field !== 'id'; });
    var body = fields.map(function (f) {
      return '<div class="field" id="nrec-' + f.field + '"><div class="field-label">' +
        (f.validate_json.required ? '<span class="req">*</span>' : '') + esc(f.label) + '<span class="tip">（' + esc(f.field) + '）</span></div>' +
        renderControl(f, f.default_source === 'user' ? Data.user.nickname : '') + '</div>';
    }).join('');
    showDrawer({
      title: '新增记录：' + p.entity.name, okText: '保存',
      body: body,
      onMount: function () { },
      onOk: function (root) {
        var values = {};
        fields.forEach(function (f) {
          var wrap = $('#nrec-' + f.field, root);
          values[f.field] = readControl(wrap, f);
        });
        var newId = p.records.reduce(function (m, r) { return Math.max(m, r.id); }, 0) + 1;
        var record = {
          id: newId,
          title: values.title || values[String(p.entity.title_field || 'title')] || '记录 #' + newId,
          create_uid: Data.user.nickname,
          update_time: '2026-12-08 13:30:00',
        };
        fields.forEach(function (f) { record[f.field] = values[f.field]; });
        p.records.unshift(record);
        closeOverlay();
        toast('已创建', 'success');
        renderDesign();
      },
    });
  }

  /* ---------- 流程占位 ---------- */
  function flowHTML() {
    return '<div class="page-head"><div><h1 class="page-title">流程</h1>' +
      '<p class="page-desc">表单双入口 + LogicFlow 流程设计器（阶段 2 接入）。</p></div></div>' +
      '<div class="panel"><div class="panel-body">' +
      '<div class="empty-state">' + ic('account_tree') +
      '<div class="es-title">流程设计器 · 阶段 2 预留</div>' +
      '<div class="es-desc">侧边菜单入口当前与仓库一致保持禁用，正式版本接入后开放。</div>' +
      '<button class="btn btn-primary" data-nav="/">' + ic('space_dashboard') + '返回工作台</button>' +
      '</div></div></div>';
  }
  function bindFlow() { }

  /* ---------- 组件状态页 ---------- */
  function componentsHTML() {
    return '<div class="page-head">' + variantMeta() +
      '<div><h1 class="page-title">组件状态示例</h1>' +
      '<p class="page-desc">对应本套 tokens 的 M3 组件状态总览（原型专用入口）。</p></div></div>' +
      section('buttons', '按钮 Button',
        '<div class="demo-box"><h4>常规</h4><div class="demo-row">' +
        '<button class="btn btn-primary">Filled</button><button class="btn btn-secondary">Filled tonal</button>' +
        '<button class="btn">Outlined</button><button class="btn btn-text">Text</button>' +
        '<button class="btn btn-danger">Error</button><button class="btn btn-link">Link</button></div>' +
        '<div class="state-note">M3：Filled / Filled tonal / Outlined / Text 四档，elevation 由色阶表达而非阴影。</div></div>' +
        '<div class="demo-box"><h4>尺寸与状态</h4><div class="demo-row" style="align-items:center">' +
        '<button class="btn btn-sm">小号</button><button class="btn">默认</button><button class="btn btn-lg">大号</button>' +
        '<button class="btn icon-btn" title="图标按钮">' + ic('add') + '</button>' +
        '<button class="btn" disabled>禁用</button><button class="btn btn-primary" disabled>禁用主</button>' +
        '<button class="btn" id="c-loading" data-action="c-loading-btn">点击 loading</button></div>' +
        '<div class="state-note">禁用降低透明度（disabled=40%）；loading 保留文字 + 旋转图标。</div></div>') +
      section('table', '表格 Table',
        '<div class="demo-box demo-box-wide"><h4>数据表格（hover 行）</h4>' +
        '<div class="panel table-panel"><table class="tbl"><thead><tr><th>实体名称</th><th>API 名称</th><th>状态</th><th class="num">版本</th><th>操作</th></tr></thead><tbody>' +
        '<tr><td><a class="link">客户</a></td><td><span class="code">customer</span></td><td><span class="tag tag-success">已发布</span></td><td class="num">v3</td><td class="actions"><button class="btn btn-text btn-sm">设计</button></td></tr>' +
        '<tr><td><a class="link">订单</a></td><td><span class="code">order</span></td><td><span class="tag tag-success">已发布</span></td><td class="num">v2</td><td class="actions"><button class="btn btn-text btn-sm">设计</button></td></tr>' +
        '<tr><td><a class="link">产品</a></td><td><span class="code">product</span></td><td><span class="tag">草稿</span></td><td class="num">v0</td><td class="actions"><button class="btn btn-text btn-sm">设计</button><button class="btn btn-text btn-sm">发布</button></td></tr>' +
        '</tbody></table></div><div class="state-note">表头 surfaceContainerHighest / 行分隔 outlineVariant / flush 无圆角或 4px 容器圆角。</div></div>' +
        '<div class="demo-box"><h4>空表</h4><div class="panel table-panel"><table class="tbl"><thead><tr><th>实体名称</th><th>状态</th></tr></thead><tbody>' +
        '<tr class="empty-row"><td colspan="2">' + emptyState('inbox', '暂无数据', '统一线框空态，不加大幅插画') + '</td></tr>' +
        '</tbody></table></div></div>' +
        '<div class="demo-box"><h4>加载骨架</h4><div class="panel"><div class="skeleton">' +
        '<div class="sk-line" style="width:40%"></div><div class="sk-line" style="width:70%"></div><div class="sk-line" style="width:55%"></div></div></div></div>') +
      section('form', '表单 Form',
        '<div class="demo-box"><h4>垂直表单</h4><form id="c-form" novalidate>' +
        '<div class="field"><div class="field-label"><span class="req">*</span>实体名称</div><input class="input" value="客户" /><div class="field-help">必填项以红色 * 标识</div></div>' +
        '<div class="field has-error" id="c-err-field"><div class="field-label">API 名称</div><input class="input mono" value="Customer" />' +
        '<div class="field-error">仅小写字母开头，2-64 位</div></div>' +
        '<div class="field"><div class="field-label">记录级权限<span class="tip">（tooltip 说明）</span></div>' +
        '<select class="select"><option>全部可见</option><option>本部门可见</option><option>仅创建人可见</option></select></div>' +
        '<div class="demo-row"><label class="checkbox"><input type="checkbox" checked /><span class="cb-box"></span>必填</label>' +
        '<label class="radio"><input type="radio" name="r" checked /><span class="r-dot"></span>单选 A</label>' +
        '<label class="radio"><input type="radio" name="r" /><span class="r-dot"></span>单选 B</label>' +
        '<span class="switch on"></span><span class="muted" style="font-size:12px">开关</span></div>' +
        '<div class="field"><div class="field-label">禁用的输入框</div><input class="input" disabled value="只读示例" /></div>' +
        '</form><div class="state-note">M3 文本框：fill=surfaceContainerHighest，focus 用 primary 2px 端线。</div></div>') +
      section('overlay', '弹窗 / 抽屉 / Toast',
        '<div class="demo-box"><h4>弹层（elevation-3）</h4><div class="demo-row">' +
        '<button class="btn" data-action="demo-modal">' + ic('add') + '打开弹窗</button>' +
        '<button class="btn" data-action="demo-drawer">' + ic('description') + '打开抽屉</button>' +
        '<button class="btn" data-action="demo-confirm">' + ic('warning') + '确认弹窗</button></div>' +
        '<div class="state-note">Modal/Drawer 为 M3 浮层（Elevation 3，仅浮层有阴影）；Esc 或遮罩点击关闭。</div></div>' +
        '<div class="demo-box"><h4>Toast 消息</h4><div class="demo-row">' +
        '<button class="btn btn-text" data-action="demo-toast" data-msg="操作成功" data-type="success">成功</button>' +
        '<button class="btn btn-text" data-action="demo-toast" data-msg="保存失败，请重试" data-type="error">错误</button>' +
        '<button class="btn btn-text" data-action="demo-toast" data-msg="该操作不可恢复" data-type="warning">警告</button>' +
        '<button class="btn btn-text" data-action="demo-toast" data-msg="已刷新" data-type="info">信息</button></div></div>') +
      section('tags', '标签 Tag / 导航状态',
        '<div class="demo-box"><h4>标签</h4><div class="demo-row">' +
        '<span class="tag">草稿</span><span class="tag tag-success">已发布</span>' +
        '<span class="tag tag-warning">已下架</span><span class="tag tag-error">必填</span>' +
        '<span class="tag tag-info">启用</span><span class="tag" id="c-closeable-tag">可关闭 ×</span></div>' +
        '<div class="state-note">container 色阶 + onContainer 文字；可关闭标签点我试试。</div></div>' +
        '<div class="demo-box"><h4>导航项状态</h4>' +
        '<div class="nav-state-demo">' +
        '<div class="nav-item"><span class="nav-ico">' + ic('space_dashboard') + '</span><span class="nav-label">工作台</span></div>' +
        '<div class="nav-item active"><span class="nav-ico">' + ic('database') + '</span><span class="nav-label">实体</span></div>' +
        '<div class="nav-item"><span class="nav-ico">' + ic('account_tree') + '</span><span class="nav-label">流程</span></div>' +
        '<div class="nav-item disabled"><span class="nav-ico">' + ic('lock') + '</span><span class="nav-label">成员（禁用）</span></div>' +
        '</div><div class="state-note">selected：secondaryContainer 胶囊（rail）/ primaryContainer 条（sidebar）；disabled 透明度 38%。</div></div>') +
      section('states', '空态 / 错误态 / 加载态',
        '<div class="demo-box"><h4>空态</h4>' + emptyState('inbox', '暂无数据', '实体尚未发布，发布后才能录入数据。') +
        '<div class="state-note" style="text-align:center">统一线框图标 + 标题 + 说明 +（可选）主操作。</div></div>' +
        '<div class="demo-box"><h4>错误态</h4><div class="error-state">' + ic('cancel') +
        '<div class="es-title">加载失败</div><div class="es-desc">网络异常，请稍后重试。</div>' +
        '<button class="btn" data-action="c-retry">' + ic('refresh') + '重试</button></div>' +
        '<div class="state-note" style="text-align:center">错误文案具体可行动，不堆感叹号。</div></div>');
  }
  function section(id, title, inner) {
    return '<div class="demo-section" id="' + id + '"><h3>' + ic('component_exchange') + esc(title) + '</h3><div class="demo-row">' + inner + '</div></div>';
  }
  function bindComponents() {
    on('c-loading-btn', function (el) {
      if (el.classList.contains('disabled')) return;
      el.classList.add('disabled');
      el.innerHTML = ic('progress_activity', 'spin') + '加载中…';
      setTimeout(function () {
        el.classList.remove('disabled');
        el.innerHTML = '点击 loading';
        toast('加载完成', 'success');
      }, 1200);
    });
    on('demo-modal', function () {
      showModal({
        title: '示例弹窗', okText: '知道了',
        body: emptyState('info', '这是一个弹窗示例', 'Esc / 遮罩点击 / 取消按钮均可关闭，底部操作右对齐。'),
        onOk: function (btn) { closeOverlay(); toast('已确认', 'success'); },
      });
    });
    on('demo-drawer', function () {
      showDrawer({
        title: '示例抽屉', okText: '保存',
        body: '<div class="field"><div class="field-label">抽屉说明</div><p class="muted" style="margin:0">常用于新增/编辑记录等上下文明确的场景。</p></div>',
        onOk: function () { closeOverlay(); toast('已保存', 'success'); },
      });
    });
    on('demo-confirm', function () {
      showConfirm({
        title: '确定执行该操作？',
        desc: 'Popconfirm 的弹窗形态，危险操作为红色按钮。',
        okText: '执行', danger: false,
        onOk: function () { toast('已执行', 'success'); },
      });
    });
    on('demo-toast', function (el) {
      toast(el.getAttribute('data-msg'), el.getAttribute('data-type'));
    });
    on('c-retry', function () { toast('已重新加载', 'success'); });
    var tag = $('#c-closeable-tag');
    if (tag) tag.addEventListener('click', function () { tag.remove(); toast('已关闭标签'); });
  }

  /* ---------- boot ---------- */
  function boot(t) {
    theme = t;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', render);
    } else {
      render();
    }
  }
  window.Core = { boot: boot };
})();
