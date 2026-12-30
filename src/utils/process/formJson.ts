import type { IconName } from '../../components/icons'
import type {
  FlowConditionGroup,
  FlowFieldPermission,
  ProcessFlowNode,
  ProcessFormJson,
  ProcessFormOptions,
  ProcessFormRule,
} from '../../types/process'
import type { DesignRule } from '../../types/rules'
import type { FormulaConfig } from '../formula'
import { normalizeDefaultSource, normalizeTextFormat } from '../fieldConfig'

export type FormFieldType =
  | 'input'
  | 'textarea'
  | 'radio'
  | 'checkbox'
  | 'imageRadio'
  | 'imageCheckbox'
  | 'select'
  | 'cascader'
  | 'number'
  | 'email'
  | 'phone'
  | 'telephone'
  | 'location'
  | 'region'
  | 'date'
  | 'time'
  | 'datetime'
  | 'datetimerange'
  | 'rate'
  | 'scan'
  | 'desc'
  | 'attachment'
  | 'stat'
  | 'calculate'
  | 'divider'
  | 'serial'
  | 'signature'
  | 'subform'
  | 'dataSource'
  | 'electronicSignature'
  | 'lookup'
  | 'department'
  | 'member'
  | 'switch'

export type FormFieldOption = {
  label: string
  value: string
  image?: string
  children?: FormFieldOption[]
}

export type FormPaletteItem = {
  type: FormFieldType
  label: string
  description: string
  icon: IconName
}

export type FormPaletteGroup = {
  title: string
  items: FormPaletteItem[]
}

export type FormFieldDescriptor = {
  field: string
  label: string
  type: string
  required: boolean
  options: FormFieldOption[]
  rule: ProcessFormRule
  parentField?: string
  parentFormField?: boolean
}

export const FORM_PALETTE: FormPaletteGroup[] = [
  {
    title: '普通字段',
    items: [
      { type: 'input', label: '单行文字', description: '姓名、标题等短文本', icon: 'edit' },
      { type: 'textarea', label: '多行文字', description: '说明、备注等长文本', icon: 'description' },
      { type: 'radio', label: '单项选择', description: '平铺单选', icon: 'check_circle' },
      { type: 'checkbox', label: '多项选择', description: '平铺多选', icon: 'task_alt' },
      { type: 'imageRadio', label: '图片单选', description: '带图片的单项选择', icon: 'visibility' },
      { type: 'imageCheckbox', label: '图片多选', description: '带图片的多项选择', icon: 'space_dashboard' },
      { type: 'select', label: '下拉框', description: '下拉选择一项', icon: 'arrow_drop_down' },
      { type: 'cascader', label: '两级下拉框', description: '逐级选择两级选项', icon: 'account_tree' },
      { type: 'number', label: '数字', description: '金额、数量等数值', icon: 'payments' },
      { type: 'email', label: '邮箱', description: '填写电子邮箱地址', icon: 'mail' },
      { type: 'phone', label: '手机', description: '填写手机号码', icon: 'chat' },
      { type: 'telephone', label: '电话', description: '填写联系电话', icon: 'notifications' },
      { type: 'location', label: '地理位置', description: '获取或选择地理位置', icon: 'home' },
      { type: 'region', label: '省市区', description: '选择行政区域', icon: 'groups' },
      { type: 'date', label: '日期', description: '年月日选择', icon: 'history' },
      { type: 'time', label: '时间', description: '选择时分秒', icon: 'history' },
      { type: 'datetime', label: '日期时间', description: '精确到时分秒', icon: 'history' },
      { type: 'datetimerange', label: '日期时间范围', description: '选择开始与结束日期时间', icon: 'history' },
      { type: 'rate', label: '评分', description: '按星级进行评分', icon: 'flag' },
      { type: 'scan', label: '微信扫码', description: '通过微信扫码录入内容', icon: 'search' },
      { type: 'desc', label: '说明项', description: '补充填写说明', icon: 'info' },
      { type: 'attachment', label: '附件', description: '上传图片或文件', icon: 'upload' },
      { type: 'stat', label: '统计', description: '展示汇总统计数值', icon: 'insert_chart' },
      { type: 'calculate', label: '计算式', description: '通过公式计算数值', icon: 'science' },
      { type: 'divider', label: '分节', description: '表单分组分隔', icon: 'drag_indicator' },
      { type: 'serial', label: '流水号', description: '按规则自动生成编号', icon: 'receipt_long' },
      { type: 'signature', label: '手写签名', description: '填写人手写签名', icon: 'edit' },
      { type: 'subform', label: '子表单', description: '在表单内填写明细行', icon: 'table_view' },
      { type: 'switch', label: '开关', description: '是 / 否布尔值', icon: 'settings' },
    ],
  },
  {
    title: '关联字段',
    items: [
      { type: 'dataSource', label: '数据源', description: '关联数据源中的记录', icon: 'folder_open' },
      { type: 'electronicSignature', label: '电子签署', description: '发起电子签章签署', icon: 'assignment' },
      { type: 'lookup', label: '表单关联', description: '关联其他表单或实体记录', icon: 'link' },
      { type: 'department', label: '部门', description: '选择组织部门', icon: 'groups' },
      { type: 'member', label: '通讯录成员', description: '选择系统成员', icon: 'person' },
    ],
  },
]

export const FORM_FIELD_META: Record<
  FormFieldType,
  { label: string; ruleType: string; hasOptions: boolean; dataField: boolean; defaultLabel: string }
> = {
  input: { label: '单行文字', ruleType: 'input', hasOptions: false, dataField: true, defaultLabel: '单行文字' },
  textarea: { label: '多行文字', ruleType: 'textarea', hasOptions: false, dataField: true, defaultLabel: '多行文字' },
  radio: { label: '单项选择', ruleType: 'radio', hasOptions: true, dataField: true, defaultLabel: '单项选择' },
  checkbox: { label: '多项选择', ruleType: 'checkbox', hasOptions: true, dataField: true, defaultLabel: '多项选择' },
  imageRadio: { label: '图片单选', ruleType: 'imageRadio', hasOptions: true, dataField: true, defaultLabel: '图片单选' },
  imageCheckbox: { label: '图片多选', ruleType: 'imageCheckbox', hasOptions: true, dataField: true, defaultLabel: '图片多选' },
  select: { label: '下拉框', ruleType: 'select', hasOptions: true, dataField: true, defaultLabel: '下拉选择' },
  cascader: { label: '两级下拉框', ruleType: 'cascader', hasOptions: true, dataField: true, defaultLabel: '两级下拉框' },
  number: { label: '数字', ruleType: 'number', hasOptions: false, dataField: true, defaultLabel: '数字' },
  email: { label: '邮箱', ruleType: 'input', hasOptions: false, dataField: true, defaultLabel: '邮箱' },
  phone: { label: '手机', ruleType: 'input', hasOptions: false, dataField: true, defaultLabel: '手机' },
  telephone: { label: '电话', ruleType: 'input', hasOptions: false, dataField: true, defaultLabel: '电话' },
  location: { label: '地理位置', ruleType: 'location', hasOptions: false, dataField: true, defaultLabel: '地理位置' },
  region: { label: '省市区', ruleType: 'region', hasOptions: false, dataField: true, defaultLabel: '省市区' },
  date: { label: '日期', ruleType: 'datePicker', hasOptions: false, dataField: true, defaultLabel: '日期' },
  time: { label: '时间', ruleType: 'timePicker', hasOptions: false, dataField: true, defaultLabel: '时间' },
  datetime: { label: '日期时间', ruleType: 'datePicker', hasOptions: false, dataField: true, defaultLabel: '日期时间' },
  datetimerange: { label: '日期时间范围', ruleType: 'datePicker', hasOptions: false, dataField: true, defaultLabel: '日期时间范围' },
  rate: { label: '评分', ruleType: 'rate', hasOptions: false, dataField: true, defaultLabel: '评分' },
  scan: { label: '微信扫码', ruleType: 'input', hasOptions: false, dataField: true, defaultLabel: '扫码内容' },
  desc: { label: '说明项', ruleType: 'desc', hasOptions: false, dataField: false, defaultLabel: '说明项' },
  attachment: { label: '附件', ruleType: 'attachment', hasOptions: false, dataField: true, defaultLabel: '附件' },
  stat: { label: '统计', ruleType: 'number', hasOptions: false, dataField: true, defaultLabel: '统计' },
  calculate: { label: '计算式', ruleType: 'number', hasOptions: false, dataField: true, defaultLabel: '计算结果' },
  divider: { label: '分节', ruleType: 'divider', hasOptions: false, dataField: false, defaultLabel: '分节标题' },
  serial: { label: '流水号', ruleType: 'serial', hasOptions: false, dataField: true, defaultLabel: '流水号' },
  signature: { label: '手写签名', ruleType: 'upload', hasOptions: false, dataField: true, defaultLabel: '手写签名' },
  subform: { label: '子表单', ruleType: 'subform', hasOptions: false, dataField: true, defaultLabel: '子表单' },
  dataSource: { label: '数据源', ruleType: 'select', hasOptions: false, dataField: true, defaultLabel: '数据源' },
  electronicSignature: { label: '电子签署', ruleType: 'upload', hasOptions: false, dataField: true, defaultLabel: '电子签署' },
  lookup: { label: '表单关联', ruleType: 'lookup', hasOptions: false, dataField: true, defaultLabel: '表单关联' },
  department: { label: '部门', ruleType: 'input', hasOptions: false, dataField: true, defaultLabel: '部门' },
  member: { label: '通讯录成员', ruleType: 'input', hasOptions: false, dataField: true, defaultLabel: '人员' },
  switch: { label: '开关', ruleType: 'switch', hasOptions: false, dataField: true, defaultLabel: '开关' },
}

const FIELD_TYPE_ALIASES: Record<string, FormFieldType> = {
  input: 'input',
  text: 'input',
  textarea: 'textarea',
  radio: 'radio',
  elRadioGroup: 'radio',
  checkbox: 'checkbox',
  elCheckboxGroup: 'checkbox',
  imageRadio: 'imageRadio',
  image_radio: 'imageRadio',
  imageCheckbox: 'imageCheckbox',
  image_checkbox: 'imageCheckbox',
  select: 'select',
  elSelect: 'select',
  cascader: 'cascader',
  cascade: 'cascader',
  number: 'number',
  inputNumber: 'number',
  input_number: 'number',
  email: 'email',
  phone: 'phone',
  mobile: 'phone',
  telephone: 'telephone',
  location: 'location',
  region: 'region',
  date: 'date',
  datePicker: 'date',
  elDatePicker: 'date',
  datetime: 'datetime',
  dateTimePicker: 'datetime',
  time: 'time',
  timePicker: 'time',
  datetimerange: 'datetimerange',
  rate: 'rate',
  scan: 'scan',
  desc: 'desc',
  upload: 'attachment',
  file: 'attachment',
  attachment: 'attachment',
  stat: 'stat',
  calculate: 'calculate',
  formula: 'calculate',
  divider: 'divider',
  serial: 'serial',
  signature: 'signature',
  subform: 'subform',
  masterDetail: 'subform',
  master_detail: 'subform',
  dataSource: 'dataSource',
  electronicSignature: 'electronicSignature',
  electronic_signature: 'electronicSignature',
  formLink: 'lookup',
  lookup: 'lookup',
  department: 'department',
  member: 'member',
  switch: 'switch',
  elSwitch: 'switch',
}

export const FORM_FIELD_TYPE_OPTIONS: Array<{ value: FormFieldType; label: string }> =
  FORM_PALETTE.flatMap((group) =>
    group.items.map((item) => ({ value: item.type, label: item.label })),
  )

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const PROCESS_SYSTEM_FIELD_KEYS = new Set([
  'title',
  'submitter',
  'submitter_dept',
  'submitter_post',
])

const SUBFORM_SCOPE_TYPES = new Set(['subform', 'masterdetail', 'formlink'])

/** 流程系统字段保留在形式元数据中，不进入父实体运行态字段列表。 */
export const isProcessSystemField = (field: string): boolean =>
  PROCESS_SYSTEM_FIELD_KEYS.has(field)

/** 从字段属性中按统一优先级读取说明展示控件的正文 */
export const getDescriptionContent = (props: unknown, fallback = ''): string => {
  const config = isRecord(props) ? props : {}
  return String(config.content ?? config.description ?? config.placeholder ?? fallback)
}

/** 字段改名时同步抄送条件配置中的字段列表和值映射 */
export const renameCopyerConditionFieldReference = (
  config: Record<string, unknown>,
  oldField: string,
  newField: string,
): Record<string, unknown> => {
  if (!oldField || !newField || oldField === newField) return config
  const next = { ...config }
  if (Array.isArray(config.fields)) {
    next.fields = config.fields.map((field) =>
      String(field) === oldField ? newField : field,
    )
  }
  if (isRecord(config.values)) {
    const values = { ...config.values }
    if (Object.prototype.hasOwnProperty.call(values, oldField)) {
      values[newField] = values[oldField]
      delete values[oldField]
    }
    next.values = values
  }
  return next
}

/** 删除字段时清理抄送条件配置中的字段列表和值映射 */
export const removeCopyerConditionFieldReference = (
  config: Record<string, unknown>,
  fieldId: string,
): Record<string, unknown> => {
  const next = { ...config }
  if (Array.isArray(config.fields)) {
    next.fields = config.fields.filter((field) => String(field) !== fieldId)
  }
  if (isRecord(config.values)) {
    const values = { ...config.values }
    delete values[fieldId]
    next.values = values
  }
  return next
}

export const parseMaybeJson = (value: unknown): unknown => {
  let parsed = value
  for (let index = 0; index < 2 && typeof parsed === 'string'; index += 1) {
    const text = parsed.trim()
    if (!text) return null
    try {
      parsed = JSON.parse(text)
    } catch {
      return parsed
    }
  }
  return parsed
}

const normalizeOptionList = (value: unknown): FormFieldOption[] => {
  const parsed = parseMaybeJson(value)
  if (!Array.isArray(parsed)) return []
  const seen = new Set<string>()
  const result: FormFieldOption[] = []
  parsed.forEach((item, index) => {
    if (item == null) return
    let label = ''
    let optionValue = ''
    if (isRecord(item)) {
      label = String(item.label ?? item.name ?? item.value ?? item.key ?? '')
      optionValue = String(item.value ?? item.key ?? item.id ?? label)
    } else {
      label = String(item)
      optionValue = String(item)
    }
    if (!optionValue) {
      optionValue = `option_${index + 1}`
    }
    if (!label) {
      label = optionValue
    }
    if (seen.has(optionValue)) return
    seen.add(optionValue)
    const children =
      isRecord(item) && Array.isArray(item.children)
        ? normalizeOptionList(item.children)
        : undefined
    result.push({
      label,
      value: optionValue,
      ...(isRecord(item) && typeof item.image === 'string' && item.image ? { image: item.image } : {}),
      ...(children?.length ? { children } : {}),
    })
  })
  return result
}

const defaultOptions = (): FormFieldOption[] => [
  { label: '选项一', value: 'option_1' },
  { label: '选项二', value: 'option_2' },
]

const defaultCascaderOptions = (): FormFieldOption[] => [
  {
    label: '一级选项一',
    value: 'group_1',
    children: [
      { label: '二级选项一', value: 'item_1_1' },
      { label: '二级选项二', value: 'item_1_2' },
    ],
  },
  {
    label: '一级选项二',
    value: 'group_2',
    children: [
      { label: '二级选项三', value: 'item_2_1' },
      { label: '二级选项四', value: 'item_2_2' },
    ],
  },
]

const defaultOptionsForType = (type: FormFieldType): FormFieldOption[] =>
  type === 'cascader' ? defaultCascaderOptions() : defaultOptions()

/** 解析规则的实际业务字段类型（优先 props.formFieldType） */
export const resolveRuleFieldType = (rule: ProcessFormRule | null | undefined): FormFieldType => {
  if (!rule) return 'input'
  const props = isRecord(rule.props) ? rule.props : {}
  const rawType = String(props.formFieldType ?? rule.type ?? 'input')
  if (rawType === 'datePicker' || rawType === 'elDatePicker') {
    const pickerType = String(props.type ?? '')
    if (pickerType === 'datetimerange') {
      return 'datetimerange'
    }
    if (pickerType === 'datetime') {
      return 'datetime'
    }
    return 'date'
  }
  if (rawType === 'datetime' && props.type === 'datetimerange') {
    return 'datetimerange'
  }
  return FIELD_TYPE_ALIASES[rawType] ?? 'input'
}

/** 读取规则要求的标签文本 */
export const getRuleTitle = (rule: ProcessFormRule): string =>
  String(rule.title ?? rule.label ?? rule.props?.label ?? rule.field ?? '未命名字段')

/** 读取规则字段标识 */
export const getRuleField = (rule: ProcessFormRule): string =>
  String(rule.field ?? rule.name ?? '').trim()

const isEmptyRuleValue = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0)

/** 读取表单规则的默认值来源编码。 */
export const getRuleDefaultValueSource = (rule: ProcessFormRule): string => {
  const props = isRecord(rule.props) ? rule.props : {}
  const explicitCandidates = [
    props.defaultValueSource,
    props.default_source,
    rule.defaultValueSource,
    rule.default_source,
  ]
  if (explicitCandidates.some((item) => item !== undefined && item !== null)) {
    for (const candidate of explicitCandidates) {
      if (candidate === undefined || candidate === null) continue
      const explicit = normalizeDefaultSource(candidate)
      if (explicit) return explicit
    }
    return ''
  }
  const legacyValues = [
    props.customDefaultValue,
    props.default_value,
    props.defaultValue,
    rule.value,
  ]
  return legacyValues.some((item) => !isEmptyRuleValue(item)) ? 'fixed' : ''
}

/** 读取表单规则配置的固定默认值。 */
export const getRuleFixedDefaultValue = (rule: ProcessFormRule): unknown => {
  const props = isRecord(rule.props) ? rule.props : {}
  const candidates = [
    props.customDefaultValue,
    props.default_value,
    props.defaultValue,
    rule.value,
  ]
  const meaningful = candidates.find((item) => !isEmptyRuleValue(item))
  if (meaningful !== undefined) return meaningful
  return candidates.find((item) => item !== undefined && item !== null) ?? ''
}

const isMultiValueField = (type: FormFieldType): boolean =>
  type === 'checkbox' ||
  type === 'imageCheckbox' ||
  type === 'cascader' ||
  type === 'datetimerange'

const emptyRuleValue = (rule: ProcessFormRule): unknown =>
  isMultiValueField(resolveRuleFieldType(rule)) ? [] : ''

/** 更新表单规则的默认值来源，并同步清理或初始化静态默认值。 */
export const setRuleDefaultValueSource = (
  rule: ProcessFormRule,
  rawSource: unknown,
): ProcessFormRule => {
  const source = normalizeDefaultSource(rawSource)
  const props = { ...(isRecord(rule.props) ? rule.props : {}) }
  const nextRule = { ...rule }
  delete nextRule.default_source
  delete nextRule.defaultValueSource
  delete props.default_source
  if (!source) {
    props.defaultValueSource = ''
    delete props.customDefaultValue
    delete props.default_value
    delete props.defaultValue
    delete nextRule.customDefaultValue
    delete nextRule.default_value
    delete nextRule.defaultValue
    return { ...nextRule, props, value: emptyRuleValue(rule) }
  }
  props.defaultValueSource = source
  if (source === 'fixed') {
    const currentValue = getRuleFixedDefaultValue(rule)
    props.customDefaultValue = currentValue
    props.default_value = currentValue
    return { ...nextRule, props, value: currentValue }
  }
  delete props.customDefaultValue
  delete props.default_value
  delete props.defaultValue
  delete nextRule.customDefaultValue
  delete nextRule.default_value
  delete nextRule.defaultValue
  return { ...nextRule, props, value: emptyRuleValue(rule) }
}

/** 更新表单规则的固定默认值，并写入后端可读取的多个兼容键。 */
export const setRuleFixedDefaultValue = (
  rule: ProcessFormRule,
  value: unknown,
): ProcessFormRule => {
  const props = { ...(isRecord(rule.props) ? rule.props : {}) }
  delete props.default_source
  delete props.defaultValue
  props.defaultValueSource = 'fixed'
  props.customDefaultValue = value
  props.default_value = value
  return { ...rule, props, value }
}

/** 读取表单校验数组中的指定规则键。 */
export const getRuleValidationValue = (
  rule: ProcessFormRule,
  keys: string[],
): unknown => {
  const validate = Array.isArray(rule.validate) ? rule.validate : []
  for (const item of validate) {
    if (!isRecord(item)) continue
    for (const key of keys) {
      if (item[key] !== undefined && item[key] !== null && item[key] !== '') {
        return item[key]
      }
    }
  }
  return undefined
}

/** 写入或清除表单校验数组中的指定规则键，并保留必填等其他校验。 */
export const setRuleValidationValue = (
  rule: ProcessFormRule,
  key: string,
  aliases: string[],
  value: unknown,
): ProcessFormRule => {
  const keys = [key, ...aliases]
  const normalized = value === undefined || value === null || value === '' ? undefined : value
  const validate = (Array.isArray(rule.validate) ? rule.validate : [])
    .filter(isRecord)
    .map((item) => ({ ...item }))
  let updated = false
  const nextValidate = validate
    .map((item) => {
      if (!keys.some((candidate) => Object.prototype.hasOwnProperty.call(item, candidate))) {
        return item
      }
      const copy = { ...item }
      keys.forEach((candidate) => delete copy[candidate])
      if (!updated && normalized !== undefined) {
        copy[key] = normalized
        updated = true
      }
      return copy
    })
    .map((item) => {
      if (Object.keys(item).every((itemKey) => itemKey === 'message' || itemKey === 'trigger')) {
        return null
      }
      return item
    })
    .filter((item): item is Record<string, unknown> => Boolean(item))
  if (!updated && normalized !== undefined) {
    nextValidate.push({ [key]: normalized })
  }
  return { ...rule, validate: nextValidate }
}

/** 读取文本字段格式（邮箱/手机号）。 */
export const getRuleTextFormat = (rule: ProcessFormRule): '' | 'email' | 'phone' =>
  normalizeTextFormat(getRuleValidationValue(rule, ['format']))

/** 更新文本字段格式。 */
export const setRuleTextFormat = (
  rule: ProcessFormRule,
  rawFormat: unknown,
): ProcessFormRule => {
  const format = normalizeTextFormat(rawFormat)
  return setRuleValidationValue(rule, 'format', [], format || undefined)
}

/** 读取规则是否必填 */
export const isRuleRequired = (rule: ProcessFormRule): boolean =>
  Array.isArray(rule.validate) && rule.validate.some((item) => Boolean(item?.required))

/** 读取规则可选项 */
export const getRuleOptions = (rule: ProcessFormRule): FormFieldOption[] => {
  const props = isRecord(rule.props) ? rule.props : {}
  const options = normalizeOptionList(props.options ?? rule.options)
  if (options.length) return options
  const fieldType = resolveRuleFieldType(rule)
  return FORM_FIELD_META[fieldType].hasOptions ? defaultOptionsForType(fieldType) : []
}

const normalizeFormRule = (raw: unknown, index: number, parent = ''): ProcessFormRule | null => {
  if (!isRecord(raw)) return null
  const rawProps = isRecord(raw.props) ? { ...raw.props } : {}
  const rawFieldType = String(rawProps.formFieldType ?? raw.type ?? '').trim().toLowerCase()
  const inferredFormat =
    rawFieldType === 'email'
      ? 'email'
      : rawFieldType === 'phone' || rawFieldType === 'telephone' || rawFieldType === 'mobile'
        ? 'phone'
        : ''
  const fieldType = resolveRuleFieldType(raw as ProcessFormRule)
  const meta = FORM_FIELD_META[fieldType]
  const field = String(raw.field ?? raw.name ?? '').trim() || `${parent ? `${parent}_` : ''}field_${index + 1}`
  const props: Record<string, unknown> = {
    ...rawProps,
    formFieldType: fieldType,
  }
  if (meta.hasOptions) {
    const options = getRuleOptions(raw as ProcessFormRule)
    props.options = options
  } else {
    delete props.options
  }
  if (fieldType === 'datetime') {
    props.type = 'datetime'
  } else if (fieldType === 'datetimerange') {
    props.type = 'datetimerange'
  } else if (rawProps.type === 'datetime' && fieldType !== 'date') {
    delete props.type
  }
  const validate = Array.isArray(raw.validate)
    ? raw.validate.filter(isRecord).map((item) => ({ ...item }))
    : []
  if (
    inferredFormat &&
    !validate.some((item) => normalizeTextFormat(item.format) !== '')
  ) {
    validate.push({ format: inferredFormat })
  }
  delete props.label
  const rule: ProcessFormRule = {
    ...raw,
    type: meta.ruleType,
    field,
    title: String(raw.title ?? raw.label ?? rawProps.label ?? meta.defaultLabel),
    props,
    validate,
  }
  if (meta.hasOptions) {
    rule.options = (props.options as FormFieldOption[]).map((item) => ({ ...item }))
  } else {
    delete rule.options
  }
  delete rule.label
  delete rule.name
  if (fieldType === 'lookup') {
    const formLinkConfig = isRecord(props.formLinkConfig) ? props.formLinkConfig : null
    if (props.related_entity_id === undefined && formLinkConfig) {
      const relatedForm = isRecord(formLinkConfig.relatedForm) ? formLinkConfig.relatedForm : null
      if (relatedForm && relatedForm.id !== undefined) {
        props.related_entity_id = relatedForm.id
      }
    }
  }
  if (Array.isArray(raw.children)) {
    rule.children = raw.children
      .map((child, childIndex) => normalizeFormRule(child, childIndex, field))
      .filter((child): child is ProcessFormRule => Boolean(child))
  }
  return rule
}

/** 归一化 form_json，兼容字符串、缺省值与旧字段命名 */
export const normalizeFormJson = (formJson: unknown): ProcessFormJson => {
  const parsed = parseMaybeJson(formJson)
  if (!isRecord(parsed)) {
    return { rule: [], options: {} }
  }
  const rawRules = Array.isArray(parsed.rule) ? parsed.rule : []
  const rule = rawRules
    .map((item, index) => normalizeFormRule(item, index))
    .filter((item): item is ProcessFormRule => Boolean(item))
  const options: ProcessFormOptions = isRecord(parsed.options) ? { ...parsed.options } : {}
  if (isRecord(options.form)) {
    options.form = {
      ...options.form,
      labelWidth: Number(options.form.labelWidth) || 120,
      labelPosition: String(options.form.labelPosition || 'left'),
    }
  } else {
    options.form = { labelWidth: 120, labelPosition: 'left' }
  }
  const designer = isRecord(parsed.designer) ? { ...parsed.designer } : undefined
  return {
    rule,
    options,
    ...(designer ? { designer } : {}),
  }
}

/** 生成唯一字段标识 */
export const createUniqueFieldKey = (type: FormFieldType, existingFields: string[]): string => {
  const baseMap: Record<FormFieldType, string> = {
    input: 'text',
    textarea: 'textarea',
    radio: 'radio',
    checkbox: 'checkbox',
    imageRadio: 'image_radio',
    imageCheckbox: 'image_checkbox',
    select: 'select',
    cascader: 'cascader',
    number: 'number',
    email: 'email',
    phone: 'phone',
    telephone: 'telephone',
    location: 'location',
    region: 'region',
    date: 'date',
    time: 'time',
    datetime: 'datetime',
    datetimerange: 'datetime_range',
    rate: 'rate',
    scan: 'scan',
    desc: 'description',
    attachment: 'attachment',
    stat: 'stat',
    calculate: 'calculate',
    divider: 'section',
    serial: 'serial',
    signature: 'signature',
    subform: 'subform',
    dataSource: 'data_source',
    electronicSignature: 'electronic_signature',
    lookup: 'relation',
    department: 'department',
    member: 'member',
    switch: 'switch',
  }
  const base = baseMap[type]
  const used = new Set(existingFields)
  if (!used.has(base)) return base
  let index = 2
  let candidate = `${base}_${index}`
  while (used.has(candidate) || candidate.length < 2) {
    index += 1
    candidate = `${base}_${index}`
  }
  return candidate
}

/** 根据字段类型生成默认表单规则 */
const newControlId = () => 'control_' + (globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36) + Math.random().toString(36).slice(2))

export const createFormRule = (
  type: FormFieldType,
  existingFields: string[],
): ProcessFormRule => {
  const meta = FORM_FIELD_META[type]
  const field = createUniqueFieldKey(type, existingFields)
  const props: Record<string, unknown> = {
    formFieldType: type,
    placeholder:
      type === 'divider' || type === 'desc'
        ? ''
        : `请输入${meta.defaultLabel}`,
    clearable: true,
    disabled: false,
    readonly: type === 'stat' || type === 'calculate',
  }
  if (type === 'datetime') {
    props.type = 'datetime'
  }
  if (type === 'datetimerange') {
    props.type = 'datetimerange'
  }
  if (meta.hasOptions) {
    props.options = defaultOptionsForType(type)
  }
  if (type === 'attachment') {
    props.accept = '*'
    props.multiple = true
  }
  if (type === 'member') {
    props.multiple = true
  }
  if (type === 'department') {
    props.multiple = true
  }
  if (type === 'lookup') {
    props.related_entity_id = null
    props.display_fields = []
  }
  if (type === 'rate') {
    props.max = 5
  }
  if (type === 'dataSource') {
    props.dataSource = ''
    props.dataSourceType = ''
  }
  if (type === 'subform') {
    props.layoutMode = 'table'
  }
  const rule: ProcessFormRule = {
    controlId: newControlId(),
    type: meta.ruleType,
    field,
    title: meta.defaultLabel,
    value: isMultiValueField(type) ? [] : '',
    props,
    validate: [],
  }
  if (type === 'subform') {
    rule.children = []
  }
  if (meta.hasOptions) {
    rule.options = (props.options as FormFieldOption[]).map((item) => ({ ...item }))
  }
  return rule
}

export const updateRuleFieldType = (rule: ProcessFormRule, nextType: FormFieldType): ProcessFormRule => {
  const meta = FORM_FIELD_META[nextType]
  const props: Record<string, unknown> = {
    ...(isRecord(rule.props) ? rule.props : {}),
    formFieldType: nextType,
  }
  if (meta.hasOptions) {
    const current = normalizeOptionList(props.options ?? rule.options)
    props.options = current.length ? current : defaultOptions()
  } else {
    delete props.options
  }
  if (nextType === 'datetime') {
    props.type = 'datetime'
  } else if (nextType === 'datetimerange') {
    props.type = 'datetimerange'
  } else {
    delete props.type
  }
  const next: ProcessFormRule = {
    ...rule,
    type: meta.ruleType,
    value: isMultiValueField(nextType) ? [] : '',
    props,
  }
  if (meta.hasOptions) {
    next.options = (props.options as FormFieldOption[]).map((item) => ({ ...item }))
  } else {
    delete next.options
  }
  return next
}

export const setRuleRequired = (rule: ProcessFormRule, required: boolean): ProcessFormRule => {
  const validate = Array.isArray(rule.validate) ? rule.validate.filter((item) => !item.required) : []
  if (required) {
    const fieldType = resolveRuleFieldType(rule)
    const trigger = FORM_FIELD_META[fieldType].hasOptions || fieldType === 'date' || fieldType === 'datetime'
      ? 'change'
      : 'blur'
    validate.unshift({
      required: true,
      message: `请填写${getRuleTitle(rule)}`,
      trigger,
    })
  }
  return { ...rule, validate }
}

/** 将规则树拍平为字段描述列表，供条件、权限和引用检查使用 */
export const getFormFieldDescriptors = (
  formJson: ProcessFormJson,
  options: { includeNonData?: boolean } = {},
): FormFieldDescriptor[] => {
  const result: FormFieldDescriptor[] = []
  const seen = new Set<string>()
  const walk = (
    rules: ProcessFormRule[],
    parentField?: string,
    parentFormScope = true,
  ) => {
    rules.forEach((rule) => {
      const field = getRuleField(rule)
      const fieldType = resolveRuleFieldType(rule)
      const meta = FORM_FIELD_META[fieldType]
      const parentFormField = parentFormScope && !isProcessSystemField(field)
      if (field && (options.includeNonData || meta.dataField) && !seen.has(field)) {
        seen.add(field)
        result.push({
          field,
          label: getRuleTitle(rule),
          type: fieldType,
          required: isRuleRequired(rule),
          options: getRuleOptions(rule),
          rule,
          ...(parentField ? { parentField } : {}),
          ...(parentFormField ? { parentFormField: true } : {}),
        })
      }
      if (Array.isArray(rule.children) && rule.children.length) {
        const props = isRecord(rule.props) ? rule.props : {}
        const designType = String(props.formFieldType ?? rule.type ?? '').trim().toLowerCase()
        walk(
          rule.children,
          field || parentField,
          parentFormField && !SUBFORM_SCOPE_TYPES.has(designType),
        )
      }
    })
  }
  walk(formJson.rule)
  return result
}

export const collectAllFieldKeys = (rules: ProcessFormRule[]): string[] => {
  const keys: string[] = []
  const walk = (list: ProcessFormRule[]) => {
    list.forEach((rule) => {
      const field = getRuleField(rule)
      if (field) keys.push(field)
      if (rule.children?.length) walk(rule.children)
    })
  }
  walk(rules)
  return keys
}

/** 收集目标字段及其递归后代的字段标识。 */
export const collectFieldSubtreeKeys = (
  rules: ProcessFormRule[],
  targetField: string,
): string[] => {
  const find = (list: ProcessFormRule[]): ProcessFormRule | null => {
    for (const rule of list) {
      if (getRuleField(rule) === targetField) return rule
      if (rule.children?.length) {
        const child = find(rule.children)
        if (child) return child
      }
    }
    return null
  }
  const target = find(rules)
  return target ? collectAllFieldKeys([target]) : []
}

export interface FormDesignValidationFinding {
  message: string
  field?: string
  path: string
}

/** 校验表单设计，并保留可定位的字段和结构路径。 */
export const inspectFormJson = (
  formJson: ProcessFormJson,
): FormDesignValidationFinding[] => {
  const findings: FormDesignValidationFinding[] = []
  const seen = new Set<string>()
  const walk = (
    rules: ProcessFormRule[],
    parentField?: string,
    parentPath = 'form_json.rule',
  ) => {
    rules.forEach((rule, index) => {
      const path = `${parentPath}[${index}]`
      const title = getRuleTitle(rule) || `字段 ${index + 1}`
      const field = getRuleField(rule)
      const push = (message: string) => {
        findings.push({ message, field: field || undefined, path })
      }
      const fieldType = resolveRuleFieldType(rule)
      if (!field) {
        push(`「${title}」字段标识不能为空`)
      } else if (!/^[a-z][a-z0-9_]{1,63}$/.test(field)) {
        push(`「${title}」字段标识不合法：需小写字母开头，仅允许小写字母、数字、下划线，2-64 位`)
      } else if (seen.has(field)) {
        push(`字段标识「${field}」重复`)
      } else {
        seen.add(field)
      }
      if (fieldType !== 'divider' && fieldType !== 'desc' && !String(rule.title ?? '').trim()) {
        push(`第 ${index + 1} 个字段的标题不能为空`)
      }
      if (FORM_FIELD_META[fieldType].hasOptions) {
        const options = getRuleOptions(rule)
        if (options.length < 2) {
          push(`「${title}」至少需要配置 2 个选项`)
        }
        const optionValues = options.map((item) => item.value)
        if (new Set(optionValues).size !== optionValues.length) {
          push(`「${title}」存在重复的选项值`)
        }
        if (options.some((item) => !item.label.trim())) {
          push(`「${title}」的选项名称不能为空`)
        }
      }
      if (rule.children?.length) {
        walk(rule.children, parentField || field, `${path}.children`)
      }
    })
  }
  walk(formJson.rule)
  return findings
}

/** 校验表单设计，返回错误文案列表 */
export const validateFormJson = (formJson: ProcessFormJson): string[] =>
  inspectFormJson(formJson).map((finding) => finding.message)

const isNonDataField = (type: string) => !FORM_FIELD_META[type as FormFieldType]?.dataField

const inlineBindings = [
  ['displayLogic', '显示逻辑'],
  ['formula', '内嵌公式'],
  ['dataLinkConfig', '数据联动'],
] as const
const inlineFieldKeys = new Set([
  'field', 'fieldId', 'field_id', 'sourceField', 'targetField', 'targetFieldId', 'sourceFieldId',
  'source_field', 'source_field_id', 'target_field', 'target_field_id',
])

/** 仅解析表达式与标识符属性，保留同名的标签、常量与操作符。 */
const scanDisplayLogicReferences = (
  value: unknown,
  targetField: string,
  key: string,
): boolean => {
  if (Array.isArray(value)) {
    return value.some((item) => scanDisplayLogicReferences(item, targetField, key))
  }
  if (typeof value === 'string') {
    if (inlineFieldKeys.has(key)) return value === targetField
    return (key === 'formula' || key === 'expression') && formulaReferencesField(value, targetField)
  }
  if (!isRecord(value)) return false
  return Object.entries(value).some(([childKey, child]) =>
    scanDisplayLogicReferences(child, targetField, childKey))
}

export type FieldReference = {
  type:
    | 'condition'
    | 'permission'
    | 'displayLogic'
    | 'legacyCondition'
    | 'designerRule'
    | 'designerFormula'
  nodeId?: string
  targetField?: string
  nodeName: string
  label: string
}

const CURRENT_FORM_REFERENCE_KEYS = new Set([
  'field',
  'fieldId',
  'field_id',
  'fieldKey',
  'right_field',
  'rightField',
  'left_field',
  'leftField',
  'target',
  'lookup_field',
  'lookupField',
])

const isFormulaIdentifierStart = (char: string) =>
  /[A-Za-z_\u4e00-\u9fa5]/.test(char)

const isFormulaIdentifierPart = (char: string) =>
  /[A-Za-z0-9_\u4e00-\u9fa5]/.test(char)

export const scanFormulaIdentifiers = (
  expression: string,
  visit: (word: string, start: number, end: number, isCall: boolean) => void,
) => {
  let index = 0
  while (index < expression.length) {
    const char = expression[index]
    if (char === '"' || char === "'") {
      const quote = char
      index += 1
      while (index < expression.length) {
        if (expression[index] === '\\') {
          index += 2
          continue
        }
        if (expression[index] === quote) {
          index += 1
          break
        }
        index += 1
      }
      continue
    }
    if (!isFormulaIdentifierStart(char)) {
      index += 1
      continue
    }
    const start = index
    index += 1
    while (index < expression.length && isFormulaIdentifierPart(expression[index])) {
      index += 1
    }
    const word = expression.slice(start, index)
    let lookahead = index
    while (lookahead < expression.length && /\s/.test(expression[lookahead])) {
      lookahead += 1
    }
    visit(word, start, index, expression[lookahead] === '(')
  }
}

const formulaReferencesField = (expression: unknown, targetField: string): boolean => {
  if (typeof expression !== 'string' || !expression || !targetField) return false
  let found = false
  scanFormulaIdentifiers(expression, (word, _start, _end, isCall) => {
    if (!isCall && word === targetField) found = true
  })
  return found
}

const replaceFormulaField = (
  expression: string,
  oldField: string,
  newField: string,
): string => {
  const replacements: Array<{ start: number; end: number; value: string }> = []
  scanFormulaIdentifiers(expression, (word, start, end, isCall) => {
    if (!isCall && word === oldField) {
      replacements.push({ start, end, value: newField })
    }
  })
  if (!replacements.length) return expression
  let result = ''
  let cursor = 0
  replacements.forEach((item) => {
    result += expression.slice(cursor, item.start) + item.value
    cursor = item.end
  })
  return result + expression.slice(cursor)
}

const referencesCurrentFormField = (value: unknown, targetField: string): boolean => {
  if (Array.isArray(value)) {
    return value.some((item) => referencesCurrentFormField(item, targetField))
  }
  if (!isRecord(value)) return false
  return Object.entries(value).some(([key, child]) =>
    (CURRENT_FORM_REFERENCE_KEYS.has(key) && String(child ?? '') === targetField) ||
    referencesCurrentFormField(child, targetField),
  )
}

const rewriteCurrentFormFieldReferences = (
  value: unknown,
  oldField: string,
  newField: string,
): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) =>
      rewriteCurrentFormFieldReferences(item, oldField, newField),
    )
  }
  if (!isRecord(value)) return value
  const next: Record<string, unknown> = {}
  Object.entries(value).forEach(([key, child]) => {
    if (
      CURRENT_FORM_REFERENCE_KEYS.has(key) &&
      String(child ?? '') === oldField
    ) {
      next[key] = newField
    } else {
      next[key] = rewriteCurrentFormFieldReferences(child, oldField, newField)
    }
  })
  return next
}

const designerRules = (formJson: ProcessFormJson): DesignRule[] =>
  Array.isArray(formJson.designer?.rules)
    ? (formJson.designer.rules as DesignRule[])
    : []

const designerFormulas = (formJson: ProcessFormJson): FormulaConfig[] =>
  Array.isArray(formJson.designer?.formulas)
    ? (formJson.designer.formulas as FormulaConfig[])
    : []

/** 查找流程定义与表单中某字段的全部引用 */
export const findFieldReferences = (
  formJson: ProcessFormJson,
  flowJson: ProcessFlowNode[],
  targetField: string,
): FieldReference[] => {
  const refs: FieldReference[] = []
  flowJson.forEach((node) => {
    const nodeName = String(node.nodeDisplayName ?? node.nodeName ?? node.nodeId)
    const prop = isRecord(node.nodeProperty) ? node.nodeProperty : {}
    const groups = Array.isArray(prop.groupConditions)
      ? (prop.groupConditions as FlowConditionGroup[])
      : []
    groups.forEach((group, groupIndex) => {
      const conditions = Array.isArray(group.conditionList) ? group.conditionList : []
      if (conditions.some((item) => String(item?.key ?? item?.field ?? '') === targetField)) {
        refs.push({
          type: 'condition',
          nodeId: node.nodeId,
          nodeName,
          label: `节点「${nodeName}」条件组「${group.groupName || `条件组${groupIndex + 1}`}」`,
        })
      }
    })
    const fieldPrems = Array.isArray(prop.fieldPrems)
      ? (prop.fieldPrems as FlowFieldPermission[])
      : []
    if (
      fieldPrems.some(
        (item) => String(item?.fieldId ?? item?.field_id ?? item?.field ?? '') === targetField,
      )
    ) {
      refs.push({
        type: 'permission',
        nodeId: node.nodeId,
        nodeName,
        label: `节点「${nodeName}」字段权限`,
      })
    }
    const formMemberFields = Array.isArray(prop.formMemberFieldIds)
      ? prop.formMemberFieldIds.map((item) => String(item))
      : []
    if (
      String(prop.formDeptFieldId ?? '') === targetField ||
      formMemberFields.includes(targetField)
    ) {
      refs.push({
        type: 'permission',
        nodeId: node.nodeId,
        nodeName,
        label: `节点「${nodeName}」审批人字段引用`,
      })
    }
    const copyerConfig = isRecord(prop.copyerConditionConfig)
      ? prop.copyerConditionConfig
      : null
    const copyerFields = copyerConfig && Array.isArray(copyerConfig.fields)
      ? copyerConfig.fields
      : []
    const hasCopyerField = copyerFields.some((field) => String(field) === targetField)
    const hasCopyerValue = Boolean(
      copyerConfig &&
      isRecord(copyerConfig.values) &&
      Object.prototype.hasOwnProperty.call(copyerConfig.values, targetField),
    )
    if (copyerConfig && (hasCopyerField || hasCopyerValue)) {
      refs.push({
        type: 'condition',
        nodeId: node.nodeId,
        nodeName,
        label: `抄送节点「${nodeName}」的字段条件`,
      })
    }
    const legacyCondition = isRecord(node.condition_json) ? node.condition_json : null
    if (legacyCondition && String(legacyCondition.field ?? '') === targetField) {
      refs.push({
        type: 'legacyCondition',
        nodeId: node.nodeId,
        nodeName,
        label: `节点「${nodeName}」判断条件`,
      })
    }
  })

  const walkRules = (rules: ProcessFormRule[]) => {
    rules.forEach((rule) => {
      const props = isRecord(rule.props) ? rule.props : {}
      for (const [key, label] of inlineBindings) {
        if (!scanDisplayLogicReferences(props[key], targetField, key)) continue
        refs.push({
          type: 'displayLogic',
          targetField: getRuleField(rule),
          nodeName: getRuleTitle(rule),
          label: `字段「${getRuleTitle(rule)}」的${label}`,
        })
      }
      if (rule.children?.length) walkRules(rule.children)
    })
  }
  walkRules(formJson.rule)
  designerRules(formJson).forEach((rule) => {
    if (!isRecord(rule)) return
    if (referencesCurrentFormField(rule.when, targetField) ||
      referencesCurrentFormField(rule.then, targetField) ||
      referencesCurrentFormField(rule.else, targetField)) {
      refs.push({
        type: 'designerRule',
        nodeName: String(rule.name || rule.id || '未命名规则'),
        label: `联动规则「${String(rule.name || rule.id || '未命名规则')}」`,
      })
    }
  })
  designerFormulas(formJson).forEach((config) => {
    if (String(config.target ?? '') === targetField ||
      formulaReferencesField(config.expression, targetField)) {
      refs.push({
        type: 'designerFormula',
        targetField: config.target,
        nodeName: String(config.name || config.target || '未命名公式'),
        label: `表单公式「${String(config.name || config.target || '未命名公式')}」`,
      })
    }
  })
  return refs
}

/** 字段改名时同步更新流程条件、权限及表单显示逻辑中的引用 */
export const renameFieldReferences = (
  formJson: ProcessFormJson,
  flowJson: ProcessFlowNode[],
  oldField: string,
  newField: string,
): { formJson: ProcessFormJson; flowJson: ProcessFlowNode[] } => {
  if (!oldField || !newField || oldField === newField) return { formJson, flowJson }
  const nextFlowJson = flowJson.map((node) => {
    const prop = isRecord(node.nodeProperty) ? { ...node.nodeProperty } : {}
    if (Array.isArray(prop.groupConditions)) {
      prop.groupConditions = (prop.groupConditions as FlowConditionGroup[]).map((group) => ({
        ...group,
        conditionList: (group.conditionList || []).map((condition) =>
          String(condition.key ?? condition.field ?? '') === oldField
            ? { ...condition, key: newField, field: newField }
            : condition,
        ),
      }))
    }
    if (Array.isArray(prop.fieldPrems)) {
      prop.fieldPrems = (prop.fieldPrems as FlowFieldPermission[]).map((perm) =>
        String(perm.fieldId ?? perm.field_id ?? perm.field ?? '') === oldField
          ? { ...perm, fieldId: newField }
          : perm,
      )
    }
    if (isRecord(prop.copyerConditionConfig)) {
      prop.copyerConditionConfig = renameCopyerConditionFieldReference(
        prop.copyerConditionConfig,
        oldField,
        newField,
      )
    }
    const legacy = isRecord(node.condition_json) ? { ...node.condition_json } : null
    if (legacy && String(legacy.field ?? '') === oldField) {
      legacy.field = newField
    }
    return {
      ...node,
      ...(legacy ? { condition_json: legacy } : {}),
      nodeProperty: prop,
    }
  })
  const rewriteLogic = (value: unknown, key: string): unknown => {
    if (Array.isArray(value)) return value.map((item) => rewriteLogic(item, key))
    if (typeof value === 'string') {
      if (key === 'formula' || key === 'expression') return replaceFormulaField(value, oldField, newField)
      return inlineFieldKeys.has(key) && value === oldField ? newField : value
    }
    if (!isRecord(value)) return value
    return Object.fromEntries(Object.entries(value).map(([childKey, child]) =>
      [childKey, rewriteLogic(child, childKey)]))
  }
  const rewriteRules = (rules: ProcessFormRule[]): ProcessFormRule[] =>
    rules.map((rule) => {
      const props = isRecord(rule.props) ? { ...rule.props } : {}
      for (const [key] of inlineBindings) {
        if (props[key] !== undefined) props[key] = rewriteLogic(props[key], key)
      }
      return {
        ...rule,
        props,
        ...(rule.children ? { children: rewriteRules(rule.children) } : {}),
      }
    })
  const nextDesignerRules = designerRules(formJson).map((rule) =>
    rewriteCurrentFormFieldReferences(
      rule,
      oldField,
      newField,
    ) as DesignRule,
  )
  const nextDesignerFormulas = designerFormulas(formJson).map((config) => ({
    ...config,
    target:
      String(config.target ?? '') === oldField ? newField : config.target,
    expression:
      typeof config.expression === 'string'
        ? replaceFormulaField(config.expression, oldField, newField)
        : config.expression,
  }))
  return {
    formJson: {
      ...formJson,
      rule: rewriteRules(formJson.rule),
      ...(formJson.designer
        ? {
            designer: {
              ...formJson.designer,
              ...(Array.isArray(formJson.designer.rules)
                ? { rules: nextDesignerRules }
                : {}),
              ...(Array.isArray(formJson.designer.formulas)
                ? { formulas: nextDesignerFormulas }
                : {}),
            },
          }
        : {}),
    },
    flowJson: nextFlowJson,
  }
}

/** 删除字段后移除其表单联动规则和公式，防止留下悬空引用。 */
export const removeFieldDesignerReferences = (
  formJson: ProcessFormJson,
  targetField: string,
): ProcessFormJson => {
  const cleanRuleProps = (rules: ProcessFormRule[]): ProcessFormRule[] =>
    rules.map((rule) => {
      const props = isRecord(rule.props) ? { ...rule.props } : {}
      let changed = false
      inlineBindings.forEach(([key]) => {
        if (scanDisplayLogicReferences(props[key], targetField, key)) {
          delete props[key]
          changed = true
        }
      })
      return {
        ...rule,
        ...(changed ? { props } : {}),
        ...(rule.children ? { children: cleanRuleProps(rule.children) } : {}),
      }
    })
  const cleanedRules = cleanRuleProps(formJson.rule)
  if (!formJson.designer) return { ...formJson, rule: cleanedRules }
  const designer = { ...formJson.designer }
  if (Array.isArray(formJson.designer.rules)) {
    designer.rules = designerRules(formJson).filter(
      (rule) => !referencesCurrentFormField(rule, targetField),
    )
  }
  if (Array.isArray(formJson.designer.formulas)) {
    designer.formulas = designerFormulas(formJson).filter(
      (config) =>
        String(config.target ?? '') !== targetField &&
        !formulaReferencesField(config.expression, targetField),
    )
  }
  return { ...formJson, rule: cleanedRules, designer }
}

/** 删除字段后清理流程条件、字段权限等引用 */
export const removeFieldReferences = (
  flowJson: ProcessFlowNode[],
  targetField: string,
): ProcessFlowNode[] =>
  flowJson.map((node) => {
    const prop = isRecord(node.nodeProperty) ? { ...node.nodeProperty } : {}
    if (Array.isArray(prop.groupConditions)) {
      prop.groupConditions = (prop.groupConditions as FlowConditionGroup[]).map((group) => ({
        ...group,
        conditionList: (group.conditionList || []).filter(
          (condition) => String(condition.key ?? condition.field ?? '') !== targetField,
        ),
      }))
    }
    if (Array.isArray(prop.fieldPrems)) {
      prop.fieldPrems = (prop.fieldPrems as FlowFieldPermission[]).filter(
        (perm) => String(perm.fieldId ?? perm.field_id ?? perm.field ?? '') !== targetField,
      )
    }
    if (isRecord(prop.copyerConditionConfig)) {
      prop.copyerConditionConfig = removeCopyerConditionFieldReference(
        prop.copyerConditionConfig,
        targetField,
      )
    }
    const legacy = isRecord(node.condition_json) ? { ...node.condition_json } : null
    if (legacy && String(legacy.field ?? '') === targetField) {
      legacy.field = ''
    }
    return {
      ...node,
      ...(legacy ? { condition_json: legacy } : {}),
      nodeProperty: prop,
    }
  })

/** 字段复制时返回新旧字段映射，供容器布局同步重映射。 */
export const duplicateFormRuleTree = (
  rule: ProcessFormRule,
  existingFields: string[],
): { rule: ProcessFormRule; fieldMap: Map<string, string> } => {
  const used = new Set(existingFields)
  const fieldMap = new Map<string, string>()
  const duplicate = (current: ProcessFormRule): ProcessFormRule => {
    const fieldType = resolveRuleFieldType(current)
    const nextField = createUniqueFieldKey(fieldType, Array.from(used))
    used.add(nextField)
    const oldField = getRuleField(current)
    if (oldField) fieldMap.set(oldField, nextField)
    const props = isRecord(current.props) ? { ...current.props } : {}
    if (Array.isArray(props.options)) {
      props.options = props.options.map((item) => (isRecord(item) ? { ...item } : item))
    }
    return {
      ...current,
      controlId: newControlId(),
      field: nextField,
      title: `${getRuleTitle(current)} 副本`,
      props,
      validate: Array.isArray(current.validate)
        ? current.validate.map((item) => ({ ...item }))
        : [],
      ...(current.children
        ? { children: current.children.map((child) => duplicate(child)) }
        : {}),
    }
  }
  let copied: ProcessFormJson = { rule: [duplicate(structuredClone(rule))], options: {} }
  for (const [oldField, newField] of fieldMap) {
    copied = renameFieldReferences(copied, [], oldField, newField).formJson
  }
  return { rule: copied.rule[0], fieldMap }
}

/** 字段复制时复制其显示逻辑但不复制业务关联，并确保字段标识唯一 */
export const duplicateFormRule = (
  rule: ProcessFormRule,
  existingFields: string[],
): ProcessFormRule => duplicateFormRuleTree(rule, existingFields).rule

export const getFieldSummary = (rule: ProcessFormRule): string => {
  const fieldType = resolveRuleFieldType(rule)
  if (fieldType === 'divider' || fieldType === 'desc') {
    return getDescriptionContent(rule.props)
  }
  if (FORM_FIELD_META[fieldType].hasOptions) {
    const options = getRuleOptions(rule)
    return options.map((item) => item.label).join(' / ') || '未配置选项'
  }
  if (fieldType === 'lookup') {
    return '关联其他实体记录'
  }
  if (fieldType === 'attachment') {
    return '支持上传附件材料'
  }
  if (fieldType === 'member') {
    return '从通讯录选择成员'
  }
  if (fieldType === 'department') {
    return '从组织架构选择部门'
  }
  return String(rule.props?.placeholder || FORM_FIELD_META[fieldType].label)
}

export const isDataField = (type: string): boolean => !isNonDataField(type)
