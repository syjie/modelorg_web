// 常用业务词优先，其他名称由翻译服务提供建议。
const names: Record<string, string> = {
  客户: 'customer', 客户名称: 'customer_name', 客户编号: 'customer_no', 签约客户: 'customer',
  销售合同: 'sales_contract', 合同名称: 'contract_name', 合同编号: 'contract_no',
  签订日期: 'sign_date', 合同金额: 'contract_amount', 合同总金额: 'total_amount',
  销售负责人: 'sales_owner', 联系人: 'contact', 联系电话: 'contact_phone',
  合同地址: 'contract_address', 产品: 'product', 产品明细: 'items', 商品: 'product',
  商品名称: 'product_name', 数量: 'quantity', 单价: 'unit_price', 金额: 'amount',
  付款方式: 'payment_method', 采购订单: 'purchase_order', 付款计划: 'payment_plan',
  备注: 'remarks', 附件: 'files', 合同附件: 'files', 税率: 'tax_rate', 税额: 'tax_amount',
  名称: 'name', 日期: 'date', 手机: 'mobile', 电话: 'phone', 邮箱: 'email', 地址: 'address',
  人员: 'member', 部门: 'department', 员工: 'employee', 供应商: 'supplier',
  设备: 'equipment', 设备维护计划: 'equipment_maintenance_plan', 维护计划: 'maintenance_plan',
  审批状态: 'approval_status', 状态: 'status', 待审批: 'pending_approval', 已审批: 'approved',
  已通过: 'approved', 已拒绝: 'rejected', 已驳回: 'rejected', 待处理: 'pending',
  处理中: 'in_progress', 已完成: 'completed', 已取消: 'cancelled', 未开始: 'not_started',
  启用: 'enabled', 禁用: 'disabled', 是: 'yes', 否: 'no', 正常: 'normal', 异常: 'abnormal',
  男: 'male', 女: 'female', 其他: 'other', 高: 'high', 中: 'medium', 低: 'low',
  优先级: 'priority', 创建时间: 'created_at', 更新时间: 'updated_at', 描述: 'description',
  设备名称: 'equipment_name', 设备编号: 'equipment_no', 维修记录: 'maintenance_record',
  项目: 'project', 项目名称: 'project_name', 项目编号: 'project_no', 负责人: 'owner',
  开始日期: 'start_date', 结束日期: 'end_date', 订单: 'order', 订单编号: 'order_no',
  地址信息: 'address_info', 类型: 'type', 类别: 'category', 付款状态: 'payment_status',
  未付款: 'unpaid', 已付款: 'paid', 现金: 'cash', 转账: 'bank_transfer',
  单行文本: 'text', 多行文本: 'textarea', 单选: 'radio', 多选: 'checkbox', 下拉选择: 'select',
  选项: 'option', 新选项: 'new_option', '选项 1': 'option_1', '选项 2': 'option_2',
  信息: 'information', 管理: 'management', 档案: 'profile', 记录: 'record', 明细: 'details',
  申请: 'application', 申请单: 'request', 报销: 'reimbursement', 报销单: 'reimbursement_request',
  采购: 'purchase', 销售: 'sales', 物料: 'material', 库存: 'inventory', 仓库: 'warehouse',
  入库: 'stock_in', 出库: 'stock_out', 资产: 'asset', 费用: 'expense', 合同: 'contract',
  维护: 'maintenance', 维修: 'repair', 巡检: 'inspection', 位置: 'location', 计划: 'plan',
  审批: 'approval', 审核: 'review', 分类: 'category', 编号: 'no', 成员: 'member',
  运输: 'transport', 物流: 'logistics', 配送: 'delivery', 车辆: 'vehicle', 司机: 'driver',
  任务: 'task', 进度: 'progress', 结果: 'result', 质量: 'quality', 检验: 'inspection',
  表: 'table', 列表: 'list', 管理员: 'administrator', 序号: 'sequence_no',
}

const terms = Object.keys(names).filter(term => /^[\p{Script=Han}]+$/u.test(term))
  .sort((left, right) => right.length - left.length)

/** 返回词表或完整业务词组合的英文 API Name，英文输入按命名规则规范化。 */
export function suggestEntityName(name: string): string {
  const text = name.trim()
  if (Object.prototype.hasOwnProperty.call(names, text)) return names[text]
  if (/^[\p{Script=Han}]+$/u.test(text)) {
    const words: string[] = []
    let remaining = text
    while (remaining) {
      const term = terms.find(value => remaining.startsWith(value))
      if (!term) return ''
      words.push(names[term])
      remaining = remaining.slice(term.length)
    }
    return words.join('_').slice(0, 53).replace(/_+$/, '')
  }
  if (!/^[a-zA-Z][a-zA-Z0-9_ .-]*$/.test(text)) return ''
  return text.replace(/([A-Z])([A-Z][a-z])/g, '$1_$2').replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 53).replace(/_+$/, '')
}
