/* ============================================================
   ModelOrg 原型 · 假数据（不接后端）
   ============================================================ */
(function () {
  'use strict';

  var FIELD_TYPES = [
    { type: 'input', label: '单行文本', group: '基础' },
    { type: 'textarea', label: '多行文本', group: '基础' },
    { type: 'richtext', label: '富文本', group: '基础' },
    { type: 'number', label: '数字', group: '基础' },
    { type: 'date', label: '日期', group: '基础' },
    { type: 'datetime', label: '日期时间', group: '基础' },
    { type: 'time', label: '时间', group: '基础' },
    { type: 'select', label: '下拉选择', group: '选择' },
    { type: 'radio', label: '单选', group: '选择' },
    { type: 'switch', label: '开关', group: '选择' },
    { type: 'checkbox', label: '多选', group: '选择' },
    { type: 'member', label: '成员', group: '组织' },
    { type: 'department', label: '部门', group: '组织' },
    { type: 'region', label: '区域', group: '组织' },
    { type: 'location', label: '定位', group: '组织' },
    { type: 'serial', label: '流水号', group: '系统' },
    { type: 'attachment', label: '附件', group: '系统' },
    { type: 'lookup', label: '关联记录', group: '关联' },
    { type: 'masterDetail', label: '子表', group: '关联' },
  ];
  var TYPE_LABEL = {};
  FIELD_TYPES.forEach(function (t) { TYPE_LABEL[t.type] = t.label; });

  var MEMBERS = [
    { value: '张伟', label: '张伟' },
    { value: '王芳', label: '王芳' },
    { value: '李强', label: '李强' },
    { value: '李静', label: '李静' },
    { value: '刘洋', label: '刘洋' },
  ];

  var ENTITIES = [
    { id: 1, name: '客户', api_name: 'customer', status: 1, version: 3, field_count: 10, acl_mode: 'all', remark: 'CRM 主实体，管理客户主数据与跟进记录。', create_uid: '张伟', update_time: '2026-12-08 10:24:31' },
    { id: 2, name: '订单', api_name: 'order', status: 1, version: 2, field_count: 7, acl_mode: 'dept', remark: '销售订单，关联客户与产品。', create_uid: '李静', update_time: '2026-12-08 09:12:05' },
    { id: 3, name: '产品', api_name: 'product', status: 0, version: 0, field_count: 5, acl_mode: 'all', remark: '产品目录（草稿）。', create_uid: '王芳', update_time: '2026-12-07 18:40:22' },
    { id: 4, name: '供应商', api_name: 'supplier', status: 2, version: 1, field_count: 6, acl_mode: 'all', remark: '供应商档案，已下架。', create_uid: '李强', update_time: '2026-12-05 15:33:47' },
    { id: 5, name: '合同', api_name: 'contract', status: 0, version: 0, field_count: 8, acl_mode: 'private', remark: '合同台账（草稿）。', create_uid: '刘洋', update_time: '2026-12-04 11:02:19' },
  ];

  function F(id, field, label, type, opts) {
    var o = opts || {};
    return {
      id: id, field: field, label: label, type: type,
      validate_json: o.validate_json || {},
      options_json: o.options_json || [],
      props_json: o.props_json || {},
      default_source: o.default_source || '', sort: o.sort || 0,
      status: o.status == null ? 1 : o.status,
      is_system: !!o.is_system,
    };
  }

  var CUSTOMER_FIELDS = [
    F(101, 'id', 'ID', 'serial', { is_system: true, sort: 1 }),
    F(102, 'title', '标题', 'input', { validate_json: { required: true }, sort: 2 }),
    F(103, 'customer_name', '客户名称', 'input', { validate_json: { required: true }, sort: 3 }),
    F(104, 'level', '客户等级', 'select', { options_json: [{ label: 'A 类', value: 'A' }, { label: 'B 类', value: 'B' }, { label: 'C 类', value: 'C' }], sort: 4 }),
    F(105, 'phone', '联系电话', 'input', { sort: 5 }),
    F(106, 'owner', '负责人', 'member', { sort: 6 }),
    F(107, 'status', '启用', 'switch', { sort: 7 }),
    F(108, 'source_order', '来源订单', 'lookup', { sort: 8 }),
    F(109, 'remark', '备注', 'textarea', { sort: 9 }),
    F(110, 'create_time', '录入时间', 'datetime', { is_system: true, sort: 10 }),
  ];

  var CUSTOMER_RECORDS = [
    { id: 1, title: '华东区重点项目', customer_name: '华信科技', level: 'A', phone: '021-5888 1024', owner: '张伟', status: true, remark: '二期扩容，本月底前确认方案。', create_uid: '李静', update_time: '2026-12-08 09:41:12' },
    { id: 2, title: '华南区新签合同', customer_name: '深蓝电子', level: 'B', phone: '0755-2666 8901', owner: '张伟', status: true, remark: '已签框架协议，待下单。', create_uid: '李静', update_time: '2026-12-08 09:02:48' },
    { id: 3, title: '老客户回访', customer_name: '恒达机械', level: 'B', phone: '010-8877 3344', owner: '王芳', status: true, remark: '', create_uid: '王芳', update_time: '2026-12-07 17:26:33' },
    { id: 4, title: '竞品替换计划', customer_name: '中科智创', level: 'A', phone: '0512-6688 0011', owner: '李强', status: true, remark: '关注迁移成本。', create_uid: '李强', update_time: '2026-12-07 15:11:57' },
    { id: 5, title: '渠道合作洽谈', customer_name: '云帆信息', level: 'C', phone: '021-2233 4455', owner: '王芳', status: false, remark: '', create_uid: '刘洋', update_time: '2026-12-06 14:05:26' },
    { id: 6, title: '售后回访记录', customer_name: '联创新材', level: 'B', phone: '0571-8899 3322', owner: '张伟', status: true, remark: '设备问题已闭环。', create_uid: '王芳', update_time: '2026-12-06 10:48:02' },
    { id: 7, title: '二期采购意向', customer_name: '天工智能', level: 'A', phone: '028-6688 9900', owner: '李强', status: true, remark: '预算已批，12 月底招标。', create_uid: '李强', update_time: '2026-12-05 16:39:41' },
    { id: 8, title: '展厅演示跟进', customer_name: '本源生物', level: 'C', phone: '0591-8765 4321', owner: '王芳', status: false, remark: '', create_uid: '刘洋', update_time: '2026-12-05 11:20:18' },
  ];

  var ORDER_FIELDS = [
    F(201, 'id', 'ID', 'serial', { is_system: true, sort: 1 }),
    F(202, 'title', '标题', 'input', { validate_json: { required: true }, sort: 2 }),
    F(203, 'customer', '客户', 'lookup', { sort: 3 }),
    F(204, 'amount', '订单金额', 'number', { sort: 4 }),
    F(205, 'order_date', '下单日期', 'date', { sort: 5 }),
    F(206, 'progress', '进度', 'select', { options_json: [{ label: '待确认', value: 'pending' }, { label: '执行中', value: 'doing' }, { label: '已完成', value: 'done' }], sort: 6 }),
    F(207, 'create_time', '录入时间', 'datetime', { is_system: true, sort: 7 }),
  ];

  var ORDER_RECORDS = [
    { id: 1, title: 'SO-20261201', customer: '1', amount: 1280000, order_date: '2026-12-01', progress: 'doing', create_uid: '张伟', update_time: '2026-12-08 10:02:11' },
    { id: 2, title: 'SO-20261202', customer: '2', amount: 460000, order_date: '2026-12-02', progress: 'done', create_uid: '李静', update_time: '2026-12-07 18:21:44' },
    { id: 3, title: 'SO-20261203', customer: '3', amount: 235000, order_date: '2026-12-03', progress: 'pending', create_uid: '王芳', update_time: '2026-12-07 09:33:28' },
    { id: 4, title: 'SO-20261204', customer: '4', amount: 890000, order_date: '2026-12-04', progress: 'doing', create_uid: '李强', update_time: '2026-12-06 15:52:07' },
    { id: 5, title: 'SO-20261205', customer: '7', amount: 1500000, order_date: '2026-12-05', progress: 'doing', create_uid: '李强', update_time: '2026-12-06 11:08:36' },
  ];

  function genericDetail(entity) {
    return {
      entity: entity,
      fields: [
        F(901, 'id', 'ID', 'serial', { is_system: true, sort: 1 }),
        F(902, 'title', '标题', 'input', { validate_json: { required: true }, sort: 2 }),
        F(903, 'remark', '备注', 'textarea', { sort: 3 }),
        F(904, 'create_time', '录入时间', 'datetime', { is_system: true, sort: 4 }),
      ],
      relations: [],
      acls: [],
      records: [],
      pendingDdl: [],
    };
  }

  var DETAILS = {
    1: {
      entity: ENTITIES[0],
      fields: CUSTOMER_FIELDS.slice(),
      relations: [
        { id: 1, field: 'source_order', field_label: '来源订单', type: 'lookup', target_entity_id: 2, target_name: '订单', title_field: 'title', cascade_delete: false },
      ],
      acls: [],
      records: CUSTOMER_RECORDS.slice(),
      pendingDdl: [],
    },
    2: {
      entity: ENTITIES[1],
      fields: ORDER_FIELDS.slice(),
      relations: [
        { id: 2, field: 'customer', field_label: '客户', type: 'lookup', target_entity_id: 1, target_name: '客户', title_field: 'customer_name', cascade_delete: false },
      ],
      acls: [
        { id: 1, role: '销售经理', can_view: true, can_create: true, can_edit: true, can_delete: false },
        { id: 2, role: '销售专员', can_view: true, can_create: true, can_edit: false, can_delete: false },
      ],
      records: ORDER_RECORDS.slice(),
      pendingDdl: [],
    },
    3: genericDetail(ENTITIES[2]),
    4: genericDetail(ENTITIES[3]),
    5: genericDetail(ENTITIES[4]),
  };

  window.FakeData = {
    user: { nickname: '张伟', username: 'zhangwei', is_super: true },
    entities: ENTITIES,
    details: DETAILS,
    fieldTypes: FIELD_TYPES,
    typeLabel: TYPE_LABEL,
    members: MEMBERS,
    orderOptions: (function () {
      var names = {};
      CUSTOMER_RECORDS.forEach(function (c) { names[c.id] = c.customer_name; });
      return ORDER_RECORDS.map(function (r) {
        return { value: r.id + '', label: r.title + '（' + (names[+r.customer] || r.customer) + '）' };
      });
    })(),
    customerOptions: CUSTOMER_RECORDS.map(function (r) { return { value: r.id + '', label: r.customer_name }; }),
    phase0: [
      '两仓骨架：modelorg_api（Go）+ modelorg_web（React）',
      '登录/用户/部门/菜单（阶段 0 骨架）',
      '统一响应契约 {code, msg, data} + JWT 鉴权',
      '审计：ya_system_log 字段级',
      'golden 口径清单（随阶段 0/1 抽取）',
    ],
  };
})();
