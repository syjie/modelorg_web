// 业务词表优先，未知中文由设计人员填写英文名称。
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
  人员: 'member', 部门: 'department',
}

/** 返回词表命中的英文 API Name，英文输入按命名规则规范化。 */
export function suggestEntityName(name: string): string {
  const text = name.trim()
  if (names[text]) return names[text]
  if (!/^[a-zA-Z][a-zA-Z0-9_ -]*$/.test(text)) return ''
  return text.toLowerCase().replace(/[ -]+/g, '_').slice(0, 53)
}
