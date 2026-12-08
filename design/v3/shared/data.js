/* ============================================================
   ModelOrg v3 原型 · 假数据（不接后端）
   菜单/页签/组件面板口径取自参考图 ref3/ref4
   ============================================================ */
(function () {
  'use strict';

  var RAIL = [
    { key: 'todo', label: '待办', icon: 'task_alt' },
    { key: 'crm', label: 'CRM', icon: 'sell', active: true },
    { key: 'im', label: '企信', icon: 'chat', badge: '2' },
    { key: 'work', label: '工作', icon: 'space_dashboard' },
    { key: 'mail', label: '邮箱', icon: 'mail', badge: '99+' },
    { key: 'disk', label: '网盘', icon: 'cloud_upload' },
    { key: 'ext', label: '外部', icon: 'groups' },
  ];

  var MENU = [
    { key: 'home', label: '首页', icon: 'home', href: '#/' },
    { key: 'recent', label: '最近使用', icon: 'history', badge: 'New' },
    { key: 'remind', label: 'CRM提醒', icon: 'notifications' },
    { key: 'crm-todo', label: 'CRM待办', icon: 'check_circle' },
    { key: 'record', label: '销售记录', icon: 'insert_chart' },
    { key: 'marketing', label: '营销管理', icon: 'campaign', group: true },
    { key: 'customer', label: '客户管理', icon: 'sell', group: true },
    { key: 'presale', label: '售前管理', icon: 'handshake', group: true },
    { key: 'contract', label: '合同管理', icon: 'receipt_long', group: true },
    {
      key: 'project', label: '项目管理', icon: 'folder', group: true, expanded: true,
      children: [
        { key: 'project-list', label: '项目', icon: 'folder_open', href: '#/entity', active: true },
        { key: 'project-adjust', label: '项目调整额', icon: 'flag' },
        { key: 'project-item', label: '项目明细', icon: 'label' },
        { key: 'project-sub', label: '子项目', icon: 'account_tree' },
        { key: 'project-doc', label: '项目文档', icon: 'description' },
        { key: 'project-report', label: '项目结题报告', icon: 'assignment' },
        { key: 'project-fee', label: '月度费用登记', icon: 'payments' },
        { key: 'animal', label: '动物采购', icon: 'pets' },
        { key: 'cage', label: '笼位信息', icon: 'biotech' },
        { key: 'mouse-order', label: '小鼠订单生产情况', icon: 'science' },
      ],
    },
  ];

  var TABS = [
    { key: 'all', label: '全部', count: '99+' },
    { key: 'wait-dispatch', label: '等待派工', count: 31 },
    { key: 'wait-dispatch-ok', label: '等待派工（可派工）', count: 63 },
    { key: 'not-start', label: '未开题', count: '99+' },
    { key: 'doing', label: '进行中', count: '99+' },
    { key: 'wait-deliver', label: '等待交付', count: '99+' },
    { key: 'wait-proof', label: '等结题凭证', count: '99+' },
    { key: 'objection', label: '等异议期', count: '99+' },
    { key: 'archive', label: '项目结题（可归档）', count: 63 },
    { key: 'apply-archive', label: '申请归档', count: 69 },
  ];

  var COLUMNS = [
    { key: 'code', label: '项目代号', link: true },
    { key: 'lock', label: '', icon: 'lock' },
    { key: 'created', label: '创建时间' },
    { key: 'isHistory', label: '是否历史数据' },
    { key: 'historyCode', label: '历史项目编号(原项目编号上)' },
    { key: 'projectCode', label: '项目编号' },
    { key: 'planFile', label: '方案附件' },
    { key: 'owner', label: '产权归属' },
    { key: 'leader', label: '项目总负责人' },
    { key: 'op', label: '操作', op: true },
  ];

  var ROWS = [
    { id: 1, code: 'N4-009249', created: '2026-12-05 14:32', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-118', planFile: '--', owner: '--', leader: '--', highlight: false },
    { id: 2, code: 'N4-009248', created: '2026-12-05 10:18', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-117', planFile: '--', owner: '--', leader: '--', highlight: false },
    { id: 3, code: 'N4-009247', created: '2026-12-04 17:45', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-116', planFile: '--', owner: '--', leader: '--', highlight: false },
    { id: 4, code: 'N4-007786', created: '2026-11-28 09:26', isHistory: '是', historyCode: 'NM-2024-032', projectCode: 'XH-2026-095', planFile: '2', owner: '本机构', leader: '王芳', highlight: true },
    { id: 5, code: 'N4-009245', created: '2026-12-03 15:02', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-114', planFile: '--', owner: '--', leader: '--', highlight: false },
    { id: 6, code: 'N4-009244', created: '2026-12-03 11:47', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-113', planFile: '--', owner: '--', leader: '--', highlight: false },
    { id: 7, code: 'N4-009243', created: '2026-12-02 16:20', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-112', planFile: '--', owner: '--', leader: '--', highlight: false },
    { id: 8, code: 'N4-009242', created: '2026-12-02 09:55', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-111', planFile: '--', owner: '--', leader: '--', highlight: false },
    { id: 9, code: 'N4-009241', created: '2026-12-01 14:08', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-110', planFile: '--', owner: '--', leader: '--', highlight: false },
    { id: 10, code: 'N4-009240', created: '2026-12-01 08:36', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-109', planFile: '--', owner: '--', leader: '--', highlight: false },
    { id: 11, code: 'N4-009239', created: '2026-11-30 17:21', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-108', planFile: '--', owner: '--', leader: '--', highlight: false },
    { id: 12, code: 'N4-009238', created: '2026-11-30 10:04', isHistory: '否', historyCode: '--', projectCode: 'XH-2026-107', planFile: '--', owner: '--', leader: '--', highlight: false },
  ];

  var PALETTE_GROUPS = [
    {
      key: 'common', label: '通用组件', open: true,
      items: ['标题和按钮', '摘要信息', '相关团队', '动态', '详细信息', '修改记录', '业务流程', '审批流程', '嵌入页面', '图表', '电子签', '通用关联组件', '表格组件', '文本框', '关键信息', '驾驶舱', '业务流程组件', '阶段推进器组件', '审批流组件', '轮廓图', '富文本'],
    },
    { key: 'ai', label: 'AI 组件', open: true, items: ['AI Chat', 'AI洞察', 'AI产物'] },
    { key: 'container', label: '容器', open: true, items: ['页签容器', '栅格容器'] },
    {
      key: 'field', label: '字段信息', open: true, tabs: ['字段', '(0)隐藏的字段'],
      items: ['单行文本', '多行文本', '长文本', '富文本', '协同富文本', '单选', '多选', '数字', '金额', '日期', '时间', '日期时间', '手机', '图片', '附件', '大附件', '邮箱', '布尔值', '百分数', '网址', '查找关联', '查找关联(多选)', '自增编号', '计算字段', '部门', '外部部门', '部门(多选)', '人员', '人员(多选)', '外部人员', '定位', '主从关系', '统计字段', '签名字段', '引用字段', '日期范围', '评星', '视频', '预约时间段', '支付(收款)组件', '签到组件', '地区定位', '字段分组'],
    },
  ];

  var CANVAS_BLOCKS = [
    { id: 'stage', label: '阶段推进组件', kind: 'skeleton' },
    { id: 'approval', label: '审批流组件', kind: 'skeleton' },
    { id: 'bizflow', label: '业务流程组件', kind: 'skeleton', selected: true },
    { id: 'detail', label: '详细信息', kind: 'detail' },
  ];

  var DESIGNER_FIELDS = [
    { id: 1, label: '名称', field: 'name', type: '单行文本', required: true, system: false },
    { id: 2, label: '项目代号', field: 'code', type: '单行文本', required: true, system: false },
    { id: 3, label: '项目编号', field: 'project_code', type: '单行文本', required: false, system: false },
    { id: 4, label: '预算金额', field: 'budget', type: '金额', required: false, system: false },
    { id: 5, label: '开始日期', field: 'start_date', type: '日期', required: false, system: false },
    { id: 6, label: '负责人', field: 'owner', type: '人员', required: true, system: false },
    { id: 7, label: '所属部门', field: 'dept', type: '部门', required: false, system: false },
    { id: 8, label: '关联客户', field: 'customer', type: '查找关联', required: false, system: false },
    { id: 9, label: '备注', field: 'remark', type: '多行文本', required: false, system: false },
    { id: 10, label: '创建人', field: 'create_uid', type: '人员', required: false, system: true },
    { id: 11, label: '创建时间', field: 'create_time', type: '日期时间', required: false, system: true },
  ];

  var ENTITY_DETAIL = {
    name: '自定义对象(示例)',
    status: '启用',
    icon: 'folder_open',
    desc: '示例实体，用于布局配置演示。',
    sections: [
      {
        key: 'base', title: '对象基本信息', anchor: 'sec-base',
        fields: [
          { label: '名称', required: true, help: '对象在系统中的显示名称', control: 'input', value: '自定义对象(示例)' },
          { label: '状态', required: false, control: 'radio', options: ['启用', '禁用'], value: '启用' },
          { label: '对象图标', required: false, control: 'icon' },
          { label: '描述', required: false, help: '对象的用途说明', control: 'textarea', value: '示例实体，用于布局配置演示。', full: true },
        ],
      },
      {
        key: 'options', title: '可选功能', anchor: 'sec-options',
        fields: [
          { label: '功能开关', required: false, control: 'checkbox', options: ['启用业务流程', '启用审批流程', '启用相关团队', '启用动态', '启用修改记录', '启用打印模板'], value: ['启用业务流程', '启用审批流程', '启用动态'] },
        ],
      },
      {
        key: 'mainField', title: '主属性字段设置', anchor: 'sec-main',
        fields: [
          { label: '主属性字段类型', required: true, help: '决定记录列表中显示的主要标识字段', control: 'radio', options: ['单行文本', '自增编号'], value: '单行文本' },
          { label: '显示格式', required: true, control: 'select', options: ['前缀+流水号', '纯流水号'], value: '前缀+流水号' },
          { label: '前缀', required: true, control: 'input', value: 'N4' },
          { label: '流水号长度', required: true, control: 'number', value: '6' },
        ],
      },
    ],
  };

  var DASH = {
    stats: [
      { label: '进行中项目', value: '31', sub: '较上周 +4', icon: 'folder_open' },
      { label: '本年新增客户', value: '128', sub: '较上周 +12', icon: 'sell' },
      { label: '待办审批', value: '9', sub: '其中 3 条已超期', icon: 'fact_check' },
      { label: '本月合同额(万元)', value: '8,400', sub: '完成率 72%', icon: 'payments' },
    ],
    todo: [
      { title: 'XH-2026-095 项目结题审批', tag: '审批', time: '10 分钟前' },
      { title: '动物采购单 AP-2026-118 待派工', tag: '派工', time: '1 小时前' },
      { title: '笼位信息变更申请待审核', tag: '审核', time: '3 小时前' },
      { title: '小鼠订单 MO-2026-076 待确认', tag: '订单', time: '昨天 17:40' },
    ],
    recent: [
      { code: 'N4-009249', name: 'XH-2026-118', user: '张伟', time: '10:24' },
      { code: 'N4-009248', name: 'XH-2026-117', user: '王芳', time: '09:12' },
      { code: 'N4-009247', name: 'XH-2026-116', user: '李静', time: '昨天 18:40' },
    ],
  };

  window.FakeData = {
    RAIL: RAIL, MENU: MENU, TABS: TABS, COLUMNS: COLUMNS, ROWS: ROWS,
    PALETTE_GROUPS: PALETTE_GROUPS, CANVAS_BLOCKS: CANVAS_BLOCKS,
    DESIGNER_FIELDS: DESIGNER_FIELDS, ENTITY_DETAIL: ENTITY_DETAIL, DASH: DASH,
  };
})();
