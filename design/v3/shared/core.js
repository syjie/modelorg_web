/* ============================================================
   ModelOrg design v3 · 共享内核（参考图为准）
   - 路由：/login、/（工作台）、/entity、/entity/:id[/base|field|data]、/settings、/components
   - 视觉：v3 tokens.css + base.css + style.css（纷享销客参考图风格）
   ============================================================ */
(function () {
  'use strict';

  var Data = window.FakeData;
  var Mic = window.MaterialIcons;

  var app = document.getElementById('app');
  var overlayRoot = document.getElementById('overlay-root');
  var toastRoot = document.getElementById('toast-root');

  var state = {
    authed: false,
    user: { name: '张伟', role: '系统管理员' },
    tabActive: 'all',
    checked: {},
    selectedBlock: 'bizflow',
    paletteQuery: '',
    paletteTab: 0,
    paletteOpen: { common: true, ai: true, container: true, field: true },
    menuOpen: { project: true },
    settingsActive: 'sec-base',
    propsTab: 'global',
  };

  /* ---------------- utilities ---------------- */

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ic(name, cls) {
    return Mic.icon(name, cls);
  }

  var TOAST_ICON = { success: 'check_circle', warning: 'warning', error: 'error', info: 'info' };

  function toast(message, type) {
    var kind = type || 'success';
    var el = document.createElement('div');
    el.className = 'toast toast-' + kind;
    el.innerHTML = ic(TOAST_ICON[kind] || 'info') + '<span>' + esc(message) + '</span>';
    toastRoot.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('is-in'); });
    setTimeout(function () {
      el.classList.remove('is-in');
      setTimeout(function () { el.remove(); }, 260);
    }, 2200);
  }

  function openModal(opts) {
    var wrap = document.createElement('div');
    wrap.className = 'modal-mask';
    wrap.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true">' +
      '<div class="modal-head"><span class="modal-title">' + esc(opts.title || '弹窗') + '</span>' +
      '<button class="icon-btn" data-modal-close aria-label="关闭">' + ic('close') + '</button></div>' +
      '<div class="modal-body">' + (opts.body || '') + '</div>' +
      '<div class="modal-foot"><button class="btn" data-modal-close>取消</button>' +
      '<button class="btn btn-primary" data-modal-ok>' + esc(opts.okText || '确定') + '</button></div>' +
      '</div>';
    overlayRoot.appendChild(wrap);
    requestAnimationFrame(function () { wrap.classList.add('is-in'); });
    function close() {
      wrap.classList.remove('is-in');
      setTimeout(function () { wrap.remove(); }, 200);
    }
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap || e.target.closest('[data-modal-close]')) close();
      else if (e.target.closest('[data-modal-ok]')) {
        if (!opts.onOk || opts.onOk(wrap) !== false) close();
      }
    });
    return close;
  }

  function openDrawer(opts) {
    var wrap = document.createElement('div');
    wrap.className = 'drawer-mask';
    wrap.innerHTML =
      '<div class="drawer" role="dialog" aria-modal="true">' +
      '<div class="drawer-head"><span class="drawer-title">' + esc(opts.title || '抽屉') + '</span>' +
      '<button class="icon-btn" data-drawer-close aria-label="关闭">' + ic('close') + '</button></div>' +
      '<div class="drawer-body">' + (opts.body || '') + '</div>' +
      '<div class="drawer-foot"><button class="btn" data-drawer-close>关闭</button></div>' +
      '</div>';
    overlayRoot.appendChild(wrap);
    requestAnimationFrame(function () { wrap.classList.add('is-in'); });
    function close() {
      wrap.classList.remove('is-in');
      setTimeout(function () { wrap.remove(); }, 240);
    }
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap || e.target.closest('[data-drawer-close]')) close();
    });
    return close;
  }

  /* ---------------- router ---------------- */

  function parseRoute() {
    var hash = location.hash.replace(/^#/, '') || '/';
    var parts = hash.split('/').filter(Boolean);
    if (parts[0] === 'login') return { name: 'login' };
    if (parts.length === 0) return { name: 'dash' };
    if (parts[0] === 'entity' && parts.length === 1) return { name: 'list' };
    if (parts[0] === 'entity' && parts[1]) {
      return { name: 'designer', id: parts[1], view: parts[2] || 'field' };
    }
    if (parts[0] === 'settings') return { name: 'settings' };
    if (parts[0] === 'components') return { name: 'components' };
    return { name: 'dash' };
  }

  function nav(hash) {
    location.hash = hash;
  }

  /* ---------------- shell ---------------- */

  function brandMark() {
    return '<span class="brand-mark">' + ic('biotech') + '</span>';
  }

  function topbarHtml() {
    return (
      '<header class="topbar">' +
      '<div class="topbar-brand">' + brandMark() + '<span class="brand-name">南模生物</span></div>' +
      '<div class="topbar-right">' +
      '<span class="tb-scope" data-action="tb-scope">全部 ' + ic('keyboard_arrow_down') + '</span>' +
      '<span class="tb-search">' + ic('search') + '<input placeholder="搜索" data-role="global-search" /></span>' +
      '<span class="tb-ico" data-action="demo" data-tip="最近使用">' + ic('history') + '</span>' +
      '<span class="tb-ico" data-action="demo" data-tip="文档">' + ic('description') + '</span>' +
      '<span class="tb-ico" data-action="demo" data-tip="通讯录">' + ic('groups') + '</span>' +
      '<span class="tb-ico tb-badge" data-action="demo" data-tip="邮箱">' + ic('mail') + '<i>99+</i></span>' +
      '<span class="tb-ico" data-action="demo" data-tip="应用">' + ic('apps') + '</span>' +
      '<span class="tb-user" data-action="user-menu">' + ic('account_circle') + '<span>' + esc(state.user.name) + '</span>' + ic('keyboard_arrow_down') + '</span>' +
      '</div></header>'
    );
  }

  function railHtml() {
    var html = '<nav class="rail">';
    Data.RAIL.forEach(function (item) {
      html +=
        '<button class="rail-item' + (item.active ? ' is-active' : '') + '" data-action="rail" data-key="' + item.key + '">' +
        '<span class="rail-ico">' + ic(item.icon) + (item.badge ? '<i class="rail-badge">' + esc(item.badge) + '</i>' : '') + '</span>' +
        '<span class="rail-label">' + esc(item.label) + '</span></button>';
    });
    html += '<button class="rail-item rail-setting" data-action="demo" data-tip="设置">' + ic('settings') + '</button></nav>';
    return html;
  }

  function menuNode(item) {
    var isGroup = !!item.children;
    var open = isGroup && state.menuOpen[item.key] !== false;
    var html = '';
    if (isGroup) {
      html += '<button class="menu-item menu-group" data-action="menu-group" data-key="' + item.key + '">' +
        '<span class="mi-caret">' + ic(open ? 'arrow_drop_down' : 'chevron_right') + '</span>' +
        '<span class="mi-icon">' + ic(item.icon) + '</span><span class="mi-label">' + esc(item.label) + '</span></button>';
      if (open) {
        item.children.forEach(function (child) {
          html += '<button class="menu-item menu-sub' + (child.active ? ' is-active' : '') + '" data-action="menu-link" data-href="' + (child.href || '') + '">' +
            '<span class="mi-icon">' + ic(child.icon) + '</span><span class="mi-label">' + esc(child.label) + '</span></button>';
        });
      }
    } else {
      html += '<button class="menu-item" data-action="menu-link" data-href="' + (item.href || '') + '">' +
        '<span class="mi-icon">' + ic(item.icon) + '</span><span class="mi-label">' + esc(item.label) + '</span>' +
        (item.badge ? '<em class="mi-new">' + esc(item.badge) + '</em>' : '') + '</button>';
    }
    return html;
  }

  function sidebarHtml() {
    var html = '<aside class="sidebar"><div class="sb-head"><span class="sb-title">CRM</span></div>' +
      '<div class="sb-search">' + ic('search') + '<input placeholder="搜索" />' +
      '<button class="sb-add" data-action="demo" data-tip="新建" aria-label="新建">' + ic('add') + '</button></div><div class="sb-menu">';
    Data.MENU.forEach(function (item) { html += menuNode(item); });
    html += '</div><div class="sb-foot">' + ic('menu_open') + ic('chevron_left') + '</div></aside>';
    return html;
  }

  function shellHtml(contentHtml) {
    return (
      topbarHtml() +
      '<div class="frame">' + railHtml() + sidebarHtml() +
      '<main class="content" id="content">' + contentHtml + '</main></div>'
    );
  }

  /* ---------------- pages ---------------- */

  function loginPage() {
    return (
      '<div class="login-page"><div class="login-card">' +
      '<div class="login-brand">' + brandMark() + '<span>南模生物</span></div>' +
      '<h1 class="login-title">欢迎登录</h1>' +
      '<p class="login-sub">ModelOrg 后台管理系统</p>' +
      '<label class="f-label">账号</label>' +
      '<input class="f-input" placeholder="请输入账号" value="demo" data-role="login-user" />' +
      '<label class="f-label">密码</label>' +
      '<input class="f-input" type="password" placeholder="请输入密码" value="demo1234" data-role="login-pass" />' +
      '<button class="btn btn-primary btn-block" data-action="login">登 录</button>' +
      '<p class="login-foot">演示原型 · 任意账号密码可进入（或 URL 加 ?demo=1）</p>' +
      '</div></div>'
    );
  }

  function dashPage() {
    var d = Data.DASH;
    var stats = d.stats.map(function (s) {
      return '<div class="stat-card"><span class="stat-ico">' + ic(s.icon) + '</span>' +
        '<div><div class="stat-value">' + esc(s.value) + '</div>' +
        '<div class="stat-label">' + esc(s.label) + '</div>' +
        '<div class="stat-sub">' + esc(s.sub) + '</div></div></div>';
    }).join('');
    var todos = d.todo.map(function (t) {
      return '<div class="todo-row"><span class="todo-tag">' + esc(t.tag) + '</span>' +
        '<span class="todo-title">' + esc(t.title) + '</span><span class="todo-time">' + esc(t.time) + '</span></div>';
    }).join('');
    var recents = d.recent.map(function (r) {
      return '<div class="todo-row"><a class="link" data-action="demo">' + esc(r.code) + '</a>' +
        '<span class="todo-title">' + esc(r.name) + '</span><span class="todo-time">' + esc(r.user) + ' · ' + esc(r.time) + '</span></div>';
    }).join('');
    return (
      '<div class="page-head"><h2 class="page-title">工作台</h2>' +
      '<span class="v-meta">2026-12-08 星期二 · ' + esc(state.user.name) + '，早上好</span>' +
      '<div class="page-head-btns"><button class="btn" data-action="demo">刷新</button>' +
      '<button class="btn btn-primary" data-action="new-project">' + ic('add') + '新建项目</button></div></div>' +
      '<div class="stat-grid">' + stats + '</div>' +
      '<div class="dash-cols"><section class="panel"><div class="panel-head">待办事项' +
      '<button class="link-btn" data-action="demo">全部</button></div>' + todos + '</section>' +
      '<section class="panel"><div class="panel-head">最近使用</div>' + recents + '</section></div>'
    );
  }

  function listPage() {
    var tabs = Data.TABS.map(function (t) {
      var active = t.key === state.tabActive;
      return '<button class="tab' + (active ? ' is-active' : '') + '" data-action="list-tab" data-key="' + t.key + '">' +
        esc(t.label) + '(' + esc(t.count) + ')</button>';
    }).join('');
    var head = Data.COLUMNS.map(function (c) {
      return '<th' + (c.op ? ' class="th-op"' : '') + '>' + (c.icon ? ic(c.icon) : esc(c.label)) + '</th>';
    }).join('');
    var rows = Data.ROWS.map(function (row) {
      var cells = Data.COLUMNS.map(function (c) {
        if (c.key === 'lock') {
          return '<td>' + (row.id % 4 === 1 ? '<span class="cell-lock">' + ic('lock') + '</span>' : '') + '</td>';
        }
        if (c.key === 'code') return '<td><a class="link" href="#/entity/1">' + esc(row.code) + '</a></td>';
        if (c.op) {
          return '<td class="td-op"><button class="icon-btn" data-action="row-open" data-id="' + row.id + '" aria-label="打开">' + ic('account_circle') + '</button>' +
            '<button class="icon-btn" data-action="row-open" data-id="' + row.id + '" aria-label="展开">' + ic('chevron_right') + '</button></td>';
        }
        var v = row[c.key] != null ? row[c.key] : '--';
        return '<td>' + esc(v) + '</td>';
      }).join('');
      return '<tr class="' + (row.highlight ? 'row-highlight' : '') + '" data-id="' + row.id + '">' +
        '<td class="td-check"><input type="checkbox" data-action="row-check" data-id="' + row.id + '"' + (state.checked[row.id] ? ' checked' : '') + ' /></td>' + cells + '</tr>';
    }).join('');
    return (
      '<div class="list-head"><h2 class="page-title">项目</h2><span class="head-sep"></span>' +
      '<div class="tabs-line">' + tabs + '<button class="tab tab-more" data-action="demo">⋯</button></div>' +
      '<div class="list-head-btns"><button class="btn" data-action="demo">' + ic('more_horiz') + '</button>' +
      '<button class="btn btn-primary" data-action="new-project">' + ic('add') + '新建</button></div></div>' +
      '<div class="toolbar">' +
      '<button class="tb-btn" data-action="demo">全部业务类型 ' + ic('keyboard_arrow_down') + '</button>' +
      '<button class="tb-btn" data-action="filter">' + ic('filter_list') + '筛选</button>' +
      '<button class="tb-btn" data-action="demo">项目代号 ' + ic('keyboard_arrow_down') + '</button>' +
      '<span class="tb-search-inline">' + ic('search') + '<input placeholder="搜索" data-role="row-search" /></span>' +
      '<span class="toolbar-right">' +
      '<button class="icon-btn" data-action="demo">' + ic('table_view') + '</button>' +
      '<button class="icon-btn" data-action="demo">' + ic('view_agenda') + '</button>' +
      '<button class="icon-btn" data-action="demo">' + ic('settings') + '</button>' +
      '<button class="icon-btn" data-action="demo">' + ic('refresh') + '</button></span></div>' +
      '<div class="table-wrap"><table class="table"><thead><tr>' +
      '<th class="th-check"><input type="checkbox" data-action="check-all" /></th>' + head + '</tr></thead>' +
      '<tbody id="rows-body">' + rows + '</tbody></table></div>' +
      '<div class="table-foot"><span>当前页 项目结算额(人民币)：8,400.00</span>' +
      '<span class="pager">约1000+条 <a class="link" data-action="demo">精确总数</a> 1/50+' +
      '<button class="icon-btn" data-action="demo">' + ic('chevron_left') + '</button>' +
      '<button class="icon-btn" data-action="demo">' + ic('chevron_right') + '</button></span></div>'
    );
  }

  function paletteHtml() {
    var html = '<aside class="palette"><div class="palette-head"><span>组件</span>' +
      '<button class="icon-btn" data-action="demo" aria-label="收起">' + ic('close') + '</button></div>' +
      '<div class="palette-search">' + ic('search') + '<input placeholder="搜索组件" data-role="palette-search" value="' + esc(state.paletteQuery) + '" /></div><div class="palette-groups">';
    Data.PALETTE_GROUPS.forEach(function (group) {
      if (state.paletteQuery && group.key !== 'field' && !group.label.includes(state.paletteQuery) &&
          !group.items.some(function (it) { return it.includes(state.paletteQuery); })) return;
      var open = state.paletteOpen[group.key] !== false;
      html += '<div class="pg-group"><button class="pg-head" data-action="pg-toggle" data-key="' + group.key + '">' +
        ic(open ? 'arrow_drop_down' : 'chevron_right') + '<span>' + esc(group.label) + '</span></button>';
      if (group.tabs) {
        html += '<div class="pg-subtabs">' + group.tabs.map(function (t, i) {
          return '<button class="pg-subtab' + (i === state.paletteTab ? ' is-active' : '') + '" data-action="pg-tab" data-index="' + i + '">' + esc(t) + '</button>';
        }).join('') + '</div>';
      }
      if (open) {
        var items = group.items.filter(function (it) { return !state.paletteQuery || it.includes(state.paletteQuery); });
        html += '<div class="pg-grid">' + items.map(function (it) {
          return '<button class="pg-btn" data-action="pg-add" data-label="' + esc(it) + '">' + esc(it) + '</button>';
        }).join('') + '</div>';
      }
      html += '</div>';
    });
    html += '</div></aside>';
    return html;
  }

  function canvasHtml() {
    var blocks = Data.CANVAS_BLOCKS.map(function (b) {
      var selected = b.id === state.selectedBlock;
      var inner = '';
      if (b.kind === 'detail') {
        inner =
          '<div class="cv-detail-tabs"><span class="is-active">详细信息</span><span>业务流程</span><span>审批流程</span></div>' +
          '<div class="cv-detail-body">' +
          '<div class="cv-sec">基本信息</div>' +
          '<div class="cv-fields">' +
          '<div class="cv-field"><label>名称</label><input value="自定义对象(示例)" readonly /></div>' +
          '<div class="cv-field"><label>项目代号</label><input value="N4-009249" readonly /></div>' +
          '<div class="cv-field"><label>负责人</label><input value="张伟" readonly /></div>' +
          '<div class="cv-field"><label>所属部门</label><input value="模式生物中心" readonly /></div>' +
          '</div>' +
          '<div class="cv-sec">系统信息</div>' +
          '<div class="cv-fields">' +
          '<div class="cv-field"><label>创建人</label><input value="张伟" readonly /></div>' +
          '<div class="cv-field"><label>创建时间</label><input value="2026-12-05 14:32" readonly /></div>' +
          '</div></div>';
      } else {
        inner = '<div class="cv-skel"><i style="width:42%"></i><i style="width:78%"></i><i style="width:64%"></i></div>';
      }
      return '<div class="cv-block' + (selected ? ' is-selected' : '') + '" data-action="cv-select" data-id="' + b.id + '">' +
        (selected ? '<em class="cv-tag">' + esc(b.label) + '</em>' : '') +
        '<div class="cv-block-head">' + ic('drag_indicator') + '<span>' + esc(b.label) + '</span></div>' + inner + '</div>';
    }).join('');
    return '<div class="canvas" id="canvas">' + blocks + '</div>';
  }

  function propsHtml() {
    var block = null;
    Data.CANVAS_BLOCKS.forEach(function (b) { if (b.id === state.selectedBlock) block = b; });
    var global =
      '<label class="f-label"><em>*</em>布局名称</label><input class="f-input" value="默认布局" />' +
      '<label class="f-label"><em>*</em>API Name</label><input class="f-input" value="default_layout" />' +
      '<label class="f-label">布局描述</label><textarea class="f-input" rows="2">详情页默认布局</textarea>' +
      '<label class="f-label">布局</label><div class="layout-pick"><div class="lp-thumb"><i></i><i></i><i></i></div>' +
      '<span>上左右右布局</span><button class="btn btn-primary btn-sm" data-action="demo">更改</button></div>' +
      '<label class="f-label">PC端详情页PWC插件</label><select class="f-input"><option>不启用</option><option>启用</option></select>' +
      '<label class="f-label">移动端详情页布局</label><select class="f-input"><option>跟随PC端</option><option>独立配置</option></select>' +
      '<div class="f-switch-line"><span>字段布局</span><span class="switch is-on" data-action="switch" role="switch"><i></i></span></div>';
    var attr = block
      ? '<div class="attr-block-name">' + esc(block.label) + '</div>' +
        '<div class="f-switch-line"><span>显示标题</span><span class="switch is-on" data-action="switch" role="switch"><i></i></span></div>' +
        '<label class="f-label">宽度</label><select class="f-input"><option>整行</option><option>1/2</option><option>1/3</option></select>' +
        '<button class="btn btn-danger-ghost btn-sm" data-action="cv-remove" style="margin-top:12px">' + ic('delete') + '移除组件</button>'
      : '<p class="muted">请选择画布中的组件</p>';
    return '<aside class="props"><div class="props-tabs">' +
      '<button class="props-tab' + (state.propsTab === 'global' ? ' is-active' : '') + '" data-action="props-tab" data-key="global">全局</button>' +
      '<button class="props-tab' + (state.propsTab === 'attr' ? ' is-active' : '') + '" data-action="props-tab" data-key="attr">属性</button></div>' +
      '<div class="props-body">' + (state.propsTab === 'global' ? global : attr) + '</div></aside>';
  }

  function designerHeader() {
    return (
      '<div class="view-line"><span class="v-crumb">自定义对象(示例) / 布局配置</span>' +
      '<div class="view-tabs">' +
      '<button class="v-tab' + (state.route.view === 'base' ? ' is-active' : '') + '" data-action="view-tab" data-view="base">基础信息</button>' +
      '<button class="v-tab' + (state.route.view === 'field' ? ' is-active' : '') + '" data-action="view-tab" data-view="field">字段</button>' +
      '<button class="v-tab' + (state.route.view === 'data' ? ' is-active' : '') + '" data-action="view-tab" data-view="data">数据</button></div></div>' +
      '<div class="stepper-bar"><div class="stepper"><span class="st-title">新建自定义对象</span>' +
      '<span class="st-step is-done"><i>' + ic('check') + '</i>基础信息</span>' +
      '<span class="st-dash"></span>' +
      '<span class="st-step is-current"><i>2</i>布局配置</span></div>' +
      '<div class="stepper-btns"><button class="icon-btn" data-action="demo">' + ic('help') + '</button>' +
      '<button class="btn" data-action="demo">上一步</button>' +
      '<button class="btn btn-primary" data-action="save-layout">保存</button>' +
      '<button class="btn" data-action="save-layout">保存并退出</button>' +
      '<button class="btn" data-action="back-list">取消</button></div></div>'
    );
  }

  function designerPage() {
    var view = state.route.view;
    var header = designerHeader();
    if (view === 'base') {
      return header + '<div class="designer-body designer-simple"><section class="panel">' +
        '<div class="panel-head">基础信息</div>' +
        '<div class="form-grid">' +
        '<div><label class="f-label"><em>*</em>名称</label><input class="f-input" value="自定义对象(示例)" /></div>' +
        '<div><label class="f-label"><em>*</em>API Name</label><input class="f-input" value="custom_object_demo" /></div>' +
        '<div><label class="f-label">状态</label><div class="radio-line"><label class="radio is-checked" data-action="pick-radio"><i></i>启用</label><label class="radio" data-action="pick-radio"><i></i>禁用</label></div></div>' +
        '<div><label class="f-label">对象图标</label><span class="icon-pick is-active">' + ic('folder_open') + '</span></div>' +
        '</div></section></div>';
    }
    if (view === 'data') {
      var rows = Data.DESIGNER_FIELDS.map(function (f, i) {
        return '<tr><td>' + (i + 1) + '</td><td><span class="editable" data-action="inline-edit" data-id="' + f.id + '">' + esc(f.label) + '</span></td>' +
          '<td>' + esc(f.field) + '</td><td>' + esc(f.type) + '</td>' +
          '<td>' + (f.required ? '<span class="tag tag-orange">必填</span>' : '—') + '</td>' +
          '<td>' + (f.system ? '<span class="tag">系统</span>' : '—') + '</td></tr>';
      }).join('');
      return header + '<div class="designer-body designer-simple"><section class="panel">' +
        '<div class="panel-head">字段数据<button class="btn btn-primary btn-sm" data-action="demo" style="margin-left:auto">' + ic('add') + '新建字段</button></div>' +
        '<table class="table"><thead><tr><th style="width:48px">#</th><th>字段名</th><th>API Name</th><th>类型</th><th>必填</th><th>来源</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '</section></div>';
    }
    return header + '<div class="designer-body">' + paletteHtml() + canvasHtml() + propsHtml() + '</div>';
  }

  function settingsPage() {
    var ed = Data.ENTITY_DETAIL;
    var anchors = ed.sections.map(function (s) {
      return '<button class="anchor' + (state.settingsActive === s.anchor ? ' is-active' : '') + '" data-action="anchor" data-key="' + s.anchor + '">' + esc(s.title) + '</button>';
    }).join('');
    var sections = ed.sections.map(function (sec) {
      var fields = sec.fields.map(function (f) {
        var control = '';
        if (f.control === 'radio') {
          control = '<div class="radio-line">' + f.options.map(function (o) {
            return '<label class="radio' + (f.value === o ? ' is-checked' : '') + '" data-action="pick-radio"><i></i>' + esc(o) + '</label>';
          }).join('') + '</div>';
        } else if (f.control === 'checkbox') {
          control = '<div class="check-grid">' + f.options.map(function (o) {
            return '<label class="check' + ((f.value || []).indexOf(o) >= 0 ? ' is-checked' : '') + '" data-action="pick-check"><i></i>' + esc(o) + '</label>';
          }).join('') + '</div>';
        } else if (f.control === 'icon') {
          control = '<div class="icon-line"><span class="icon-pick is-active">' + ic(ed.icon) + '</span>' +
            '<button class="btn btn-primary btn-sm" data-action="demo">更换</button></div>';
        } else if (f.control === 'textarea') {
          control = '<textarea class="f-input" rows="2">' + esc(f.value || '') + '</textarea>';
        } else if (f.control === 'select') {
          control = '<select class="f-input">' + f.options.map(function (o) {
            return '<option' + (f.value === o ? ' selected' : '') + '>' + esc(o) + '</option>';
          }).join('') + '</select>';
        } else {
          control = '<input class="f-input" value="' + esc(f.value || '') + '" />';
        }
        return '<div class="f-field' + (f.full ? ' f-full' : '') + '"><label class="f-label">' +
          (f.required ? '<em>*</em>' : '') + esc(f.label) +
          (f.help ? '<span class="f-help" title="' + esc(f.help) + '">' + ic('help') + '</span>' : '') +
          '</label>' + control + '</div>';
      }).join('');
      return '<section class="set-section" id="' + sec.anchor + '"><h3 class="set-title">' + esc(sec.title) +
        '<span class="f-help">' + ic('help') + '</span></h3><div class="form-grid">' + fields + '</div></section>';
    }).join('');
    return (
      '<div class="page-head"><h2 class="page-title">对象设置</h2>' +
      '<span class="v-meta">自定义对象(示例) · 字段与功能配置</span>' +
      '<div class="page-head-btns"><button class="btn" data-action="demo">取消</button>' +
      '<button class="btn btn-primary" data-action="save-settings">保存</button></div></div>' +
      '<div class="settings-body"><nav class="anchor-nav">' + anchors + '</nav>' +
      '<div class="set-scroll" id="set-scroll">' + sections +
      '<div class="set-foot"><button class="btn btn-primary" data-action="save-settings">保存</button></div></div></div>'
    );
  }

  function componentsPage() {
    return (
      '<div class="page-head"><h2 class="page-title">组件状态</h2>' +
      '<span class="v-meta">v3 皮肤 · 按钮/表格/表单/弹窗/抽屉/Toast/空态/错误/加载</span></div>' +
      '<section class="panel"><div class="panel-head">按钮</div><div class="demo-line">' +
      '<button class="btn btn-primary">主要按钮</button><button class="btn">次要按钮</button>' +
      '<button class="btn btn-text">文字按钮</button><button class="btn btn-primary" disabled>禁用</button>' +
      '<button class="btn btn-primary btn-sm">小按钮</button><button class="btn btn-danger-ghost btn-sm">' + ic('delete') + '危险</button></div></section>' +
      '<section class="panel"><div class="panel-head">表格（紧凑 · hover · 高亮行）</div>' +
      '<table class="table"><thead><tr><th>项目代号</th><th>创建时间</th><th>负责人</th><th class="th-op">操作</th></tr></thead><tbody>' +
      '<tr><td><a class="link" data-action="demo">N4-009249</a></td><td>2026-12-05 14:32</td><td>张伟</td><td class="td-op"><button class="icon-btn" data-action="demo">' + ic('chevron_right') + '</button></td></tr>' +
      '<tr class="row-highlight"><td><a class="link" data-action="demo">N4-007786</a></td><td>2026-11-28 09:26</td><td>王芳</td><td class="td-op"><button class="icon-btn" data-action="demo">' + ic('chevron_right') + '</button></td></tr>' +
      '<tr><td><a class="link" data-action="demo">N4-009248</a></td><td>2026-12-05 10:18</td><td>李静</td><td class="td-op"><button class="icon-btn" data-action="demo">' + ic('chevron_right') + '</button></td></tr>' +
      '</tbody></table></section>' +
      '<section class="panel"><div class="panel-head">表单</div><div class="form-grid">' +
      '<div><label class="f-label"><em>*</em>名称<span class="f-help">' + ic('help') + '</span></label><input class="f-input" placeholder="请输入" /></div>' +
      '<div><label class="f-label">状态</label><div class="radio-line"><label class="radio is-checked" data-action="pick-radio"><i></i>启用</label><label class="radio" data-action="pick-radio"><i></i>禁用</label></div></div>' +
      '<div><label class="f-label">功能</label><div class="check-grid"><label class="check is-checked" data-action="pick-check"><i></i>业务流程</label><label class="check" data-action="pick-check"><i></i>审批流程</label></div></div>' +
      '<div><label class="f-label">开关</label><div class="f-switch-line"><span>启用动态</span><span class="switch is-on" data-action="switch" role="switch"><i></i></span></div></div>' +
      '</div></section>' +
      '<section class="panel"><div class="panel-head">弹窗 / 抽屉 / Toast</div><div class="demo-line">' +
      '<button class="btn btn-primary" data-action="open-modal">打开弹窗</button>' +
      '<button class="btn" data-action="open-drawer">打开抽屉</button>' +
      '<button class="btn" data-action="toast-success">成功 Toast</button>' +
      '<button class="btn" data-action="toast-error">错误 Toast</button></div></section>' +
      '<div class="demo-cols">' +
      '<section class="panel"><div class="panel-head">空态</div><div class="state-demo">' + ic('inbox') + '<p>暂无数据</p></div></section>' +
      '<section class="panel"><div class="panel-head">错误态</div><div class="state-demo is-error">' + ic('error') + '<p>加载失败，请重试</p><button class="btn btn-sm" data-action="toast-error">重试</button></div></section>' +
      '<section class="panel"><div class="panel-head">加载态</div><div class="state-demo"><span class="spin">' + ic('progress_activity') + '</span><p>正在加载…</p></div></section>' +
      '</div>'
    );
  }

  /* ---------------- render & bind ---------------- */

  function render() {
    state.route = parseRoute();
    var r = state.route;
    var html;
    if (r.name === 'login') {
      html = loginPage();
    } else if (r.name === 'dash') {
      html = shellHtml(dashPage());
    } else if (r.name === 'list') {
      html = shellHtml(listPage());
    } else if (r.name === 'designer') {
      html = shellHtml(designerPage());
    } else if (r.name === 'settings') {
      html = shellHtml(settingsPage());
    } else if (r.name === 'components') {
      html = shellHtml(componentsPage());
    } else {
      html = shellHtml(dashPage());
    }
    app.innerHTML = html;
    bindShell();
    bindPage();
    if (r.name === 'settings') bindSettings();
  }

  function bindShell() {
    var gs = app.querySelector('[data-role="global-search"]');
    if (gs) {
      gs.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && gs.value.trim()) toast('搜索“' + gs.value.trim() + '”（演示）', 'info');
      });
    }
  }

  function bindPage() {
    var r = state.route;
    if (r.name === 'list') {
      var rs = app.querySelector('[data-role="row-search"]');
      if (rs) rs.addEventListener('input', function () { filterRows(rs.value.trim()); });
    }
    if (r.name === 'designer' && r.view === 'field') {
      var ps = app.querySelector('[data-role="palette-search"]');
      if (ps) {
        ps.addEventListener('input', function () {
          state.paletteQuery = ps.value.trim();
          rerenderContentOnly();
        });
      }
    }
  }

  function rerenderContentOnly() {
    var r = state.route;
    var content = document.getElementById('content');
    if (r.name === 'designer' && r.view === 'field') {
      content.innerHTML = designerHeader() + '<div class="designer-body">' + paletteHtml() + canvasHtml() + propsHtml() + '</div>';
      bindPage();
    }
  }

  function filterRows(keyword) {
    var tbody = document.getElementById('rows-body');
    if (!tbody) return;
    var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
    rows.forEach(function (tr) {
      var id = tr.getAttribute('data-id');
      var row = null;
      Data.ROWS.forEach(function (x) { if (String(x.id) === id) row = x; });
      var text = row ? [row.code, row.created, row.projectCode, row.leader].join(' ') : '';
      tr.style.display = !keyword || text.indexOf(keyword) >= 0 ? '' : 'none';
    });
  }

  function bindSettings() {
    var scroller = document.getElementById('set-scroll');
    if (!scroller) return;
    var sections = Array.prototype.slice.call(scroller.querySelectorAll('.set-section'));
    scroller.addEventListener('scroll', function () {
      var top = scroller.scrollTop;
      var current = sections.length ? sections[0].id : null;
      sections.forEach(function (sec) {
        if (sec.offsetTop - 24 <= top) current = sec.id;
      });
      if (current && current !== state.settingsActive) {
        state.settingsActive = current;
        Array.prototype.forEach.call(document.querySelectorAll('.anchor'), function (a) {
          a.classList.toggle('is-active', a.getAttribute('data-key') === current);
        });
      }
    }, { passive: true });
  }

  /* ---------------- delegated actions ---------------- */

  document.addEventListener('click', function (e) {
    var target = e.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');
    var id = target.getAttribute('data-id');
    var key = target.getAttribute('data-key');
    switch (action) {
      case 'login':
        state.authed = true;
        toast('登录成功（演示）');
        nav('#/');
        break;
      case 'new-project':
        openModal({
          title: '新建项目',
          body: '<div class="modal-form"><label class="f-label"><em>*</em>项目代号</label><input class="f-input" placeholder="如 N4-009250" />' +
            '<label class="f-label"><em>*</em>项目名称</label><input class="f-input" placeholder="请输入" />' +
            '<label class="f-label">负责人</label><input class="f-input" value="张伟" /></div>',
          onOk: function () { toast('已创建（演示）'); },
        });
        break;
      case 'list-tab':
        state.tabActive = key;
        render();
        break;
      case 'row-open': {
        var row = null;
        Data.ROWS.forEach(function (x) { if (String(x.id) === id) row = x; });
        if (row) {
          openDrawer({
            title: '项目详情 · ' + row.code,
            body: '<div class="drawer-kv"><span>项目代号</span><b>' + esc(row.code) + '</b>' +
              '<span>创建时间</span><b>' + esc(row.created) + '</b>' +
              '<span>是否历史数据</span><b>' + esc(row.isHistory) + '</b>' +
              '<span>项目编号</span><b>' + esc(row.projectCode) + '</b>' +
              '<span>负责人</span><b>' + esc(row.leader === '--' ? '未填写' : row.leader) + '</b></div>',
          });
        }
        break;
      }
      case 'filter':
        openModal({ title: '筛选', body: '<div class="modal-form"><label class="f-label">创建时间</label><select class="f-input"><option>最近 7 天</option><option>最近 30 天</option><option>全部</option></select></div>' });
        break;
      case 'pg-toggle':
        state.paletteOpen[key] = state.paletteOpen[key] === false;
        rerenderContentOnly();
        break;
      case 'pg-tab':
        state.paletteTab = Number(target.getAttribute('data-index'));
        rerenderContentOnly();
        break;
      case 'pg-add':
        toast('已添加组件「' + target.getAttribute('data-label') + '」（演示）');
        break;
      case 'cv-select':
        state.selectedBlock = id;
        state.propsTab = 'attr';
        rerenderContentOnly();
        break;
      case 'cv-remove':
        toast('已移除组件（演示）', 'warning');
        break;
      case 'props-tab':
        state.propsTab = key;
        rerenderContentOnly();
        break;
      case 'switch':
        target.classList.toggle('is-on');
        break;
      case 'view-tab': {
        var view = target.getAttribute('data-view');
        nav(view === 'field' ? '#/entity/1' : '#/entity/1/' + view);
        break;
      }
      case 'save-layout':
        toast('布局已保存（演示）');
        break;
      case 'back-list':
        nav('#/entity');
        break;
      case 'inline-edit': {
        var span = target;
        if (span.querySelector('input')) break;
        var fieldId = span.getAttribute('data-id');
        var field = null;
        Data.DESIGNER_FIELDS.forEach(function (x) { if (String(x.id) === fieldId) field = x; });
        if (!field) break;
        span.innerHTML = '<input class="inline-input" value="' + esc(field.label) + '" />';
        var input = span.querySelector('input');
        input.focus();
        input.select();
        input.addEventListener('blur', function () {
          field.label = input.value.trim() || field.label;
          render();
          toast('字段已更新（演示）');
        });
        input.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') input.blur();
        });
        break;
      }
      case 'anchor': {
        state.settingsActive = key;
        var scroller = document.getElementById('set-scroll');
        var sec = document.getElementById(key);
        if (scroller && sec) scroller.scrollTop = sec.offsetTop - 16;
        Array.prototype.forEach.call(document.querySelectorAll('.anchor'), function (a) {
          a.classList.toggle('is-active', a.getAttribute('data-key') === key);
        });
        break;
      }
      case 'save-settings':
        toast('设置已保存（演示）');
        break;
      case 'pick-radio': {
        var line = target.closest('.radio-line');
        if (line) {
          Array.prototype.forEach.call(line.querySelectorAll('.radio'), function (r2) { r2.classList.remove('is-checked'); });
          target.classList.add('is-checked');
        }
        break;
      }
      case 'pick-check':
        target.classList.toggle('is-checked');
        break;
      case 'open-modal':
        openModal({ title: '示例弹窗', body: '<p style="padding:4px 0">这是一个标准弹窗，仅用于展示 v3 皮肤状态。</p>' });
        break;
      case 'open-drawer':
        openDrawer({ title: '示例抽屉', body: '<p style="padding:4px 0">这是右侧抽屉，用于详情/配置类内容。</p>' });
        break;
      case 'toast-success':
        toast('操作成功（演示）');
        break;
      case 'toast-error':
        toast('操作失败（演示）', 'error');
        break;
      case 'rail':
        if (key !== 'crm') toast('演示环境：仅 CRM 可用', 'info');
        break;
      case 'menu-link': {
        var href = target.getAttribute('data-href');
        if (href) nav(href);
        else toast('演示环境：该菜单未配置', 'info');
        break;
      }
      case 'menu-group':
        state.menuOpen[key] = !(state.menuOpen[key] !== false);
        render();
        break;
      case 'user-menu':
        openModal({
          title: state.user.name + '（' + state.user.role + '）',
          body: '<div class="modal-form"><button class="btn" data-action="demo" style="width:100%">个人设置</button>' +
            '<button class="btn btn-danger-ghost" data-action="logout" style="width:100%;margin-top:8px">' + ic('logout') + '退出登录</button></div>',
          okText: '关闭',
        });
        break;
      case 'logout':
        state.authed = false;
        overlayRoot.innerHTML = '';
        toast('已退出登录');
        nav('#/login');
        break;
      case 'tb-scope':
      case 'demo':
        toast(target.getAttribute('data-tip') ? (target.getAttribute('data-tip') + '（演示）') : '演示环境：该功能未实现', 'info');
        break;
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches && t.matches('[data-action="row-check"]')) {
      state.checked[t.getAttribute('data-id')] = t.checked;
    } else if (t.matches && t.matches('[data-action="check-all"]')) {
      var boxes = document.querySelectorAll('[data-action="row-check"]');
      Array.prototype.forEach.call(boxes, function (b) {
        b.checked = t.checked;
        state.checked[b.getAttribute('data-id')] = t.checked;
      });
    }
  });

  /* ---------------- boot ---------------- */

  window.addEventListener('hashchange', render);

  function boot() {
    if (new URLSearchParams(location.search).get('demo') === '1') state.authed = true;
    if (!state.authed) location.hash = '#/login';
    render();
  }

  window.Core = { boot: boot };
})();
