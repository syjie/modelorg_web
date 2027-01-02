import { Button, Input, InputNumber, Select, Space, Switch, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { fetchAdminEntityDetail } from '../../api/entity'
import { errorMessage } from '../../utils/error'

import type {
  DesignRule,
  RuleAction,
  RuleActionName,
  RuleCondition,
  RuleOperand,
  RuleOperator,
} from '../../types/rules'
import {
  operatorsForFieldType,
  safeJumpTarget,
  SYSTEM_VARIABLES,
} from '../../utils/rules/evaluate'

export interface RuleFieldOption {
  lookupEntityId?: number | null
  value: string
  label: string
  type: string
  writable?: boolean
}

interface RuleDesignerProps {
  mode: 'entity' | 'form'
  fields: RuleFieldOption[]
  rules: DesignRule[]
  onChange: (rules: DesignRule[]) => void
}

const OPERATOR_OPTIONS = [
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'gt', label: '大于' },
  { value: 'gte', label: '大于等于' },
  { value: 'lt', label: '小于' },
  { value: 'lte', label: '小于等于' },
  { value: 'in', label: '属于集合' },
  { value: 'not_in', label: '不属于集合' },
  { value: 'contains', label: '包含' },
  { value: 'between', label: '位于区间' },
  { value: 'empty', label: '为空' },
  { value: 'not_empty', label: '非空' },
]

const FORM_ACTION_OPTIONS: Array<{ value: RuleActionName; label: string }> = [
  { value: 'visible', label: '显隐' },
  { value: 'required', label: '必填' },
  { value: 'readonly', label: '只读' },
  { value: 'hint', label: '提示' },
  { value: 'jump', label: '跳转' },
  { value: 'set', label: '设置值' },
  { value: 'clear', label: '清空' },
  { value: 'filter_options', label: '限制选项' },
  { value: 'fill_lookup', label: '关联带出' },
]

const ENTITY_ACTION_OPTIONS = FORM_ACTION_OPTIONS.filter((item) =>
  ['required', 'hint', 'jump', 'set', 'clear'].includes(item.value),
)

let ruleSequence = 0

function nextRuleId() {
  ruleSequence += 1
  return `rule_${Date.now().toString(36)}_${ruleSequence}`
}

function conditionReferences(condition?: RuleCondition): string[] {
  if (!condition) return []
  const values = new Set<string>()
  if (condition.field) values.add(condition.field)
  if (condition.right_field) values.add(condition.right_field)
  if (condition.left?.kind === 'field' && condition.left.field) values.add(condition.left.field)
  if (condition.right?.kind === 'field' && condition.right.field) values.add(condition.right.field)
  for (const child of [...(condition.all || []), ...(condition.any || [])]) {
    conditionReferences(child).forEach((item) => values.add(item))
  }
  return [...values]
}

function actionReferences(action: RuleAction): string[] {
  return [action.target, action.lookup_field, action.source_field]
    .filter((item): item is string => Boolean(item))
}

function ruleReferences(rule: DesignRule): string[] {
  const values = new Set<string>([rule.name, rule.id])
  conditionReferences(rule.when).forEach((item) => values.add(item))
  for (const action of [...(rule.then || []), ...(rule.else || [])]) {
    actionReferences(action).forEach((item) => values.add(item))
  }
  return [...values]
}

/** 通用规则编辑器：实体规则与表单联动共用条件树、动作和优先级编辑。 */
export default function RuleDesigner({
  mode,
  fields,
  rules,
  onChange,
}: RuleDesignerProps) {
  const [search, setSearch] = useState('')
  const updateRule = (index: number, patch: Partial<DesignRule>) => {
    onChange(rules.map((rule, itemIndex) => (itemIndex === index ? { ...rule, ...patch } : rule)))
  }
  const addRule = () => {
    onChange([
      ...rules,
      {
        id: nextRuleId(),
        name: '新规则',
        enabled: true,
        priority: (rules.length + 1) * 10,
        trigger: mode === 'form' ? 'field_change' : 'submit',
        when: { all: [emptyCondition(fields[0]?.value)] },
        then: [],
        else: [],
      },
    ])
  }
  const moveRule = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= rules.length) return
    const next = [...rules]
    const current = next[index]
    const neighbor = next[target]
    next[target] = { ...current, priority: neighbor.priority }
    next[index] = { ...neighbor, priority: current.priority }
    onChange(next)
  }
  const query = search.trim().toLowerCase()
  const visibleRules = rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => {
      if (!query) return true
      const references = ruleReferences(rule)
      const labels = references.flatMap((reference) => {
        const field = fields.find((item) => item.value === reference)
        return field ? [field.label] : []
      })
      return [...references, ...labels].some((item) => item.toLowerCase().includes(query))
    })
  return (
    <div className="rule-designer">
      <div className="v-panel-head">
        <span>规则列表（{rules.length}）</span>
        <Space wrap>
          <Input.Search
            allowClear
            size="small"
            aria-label="搜索规则"
            placeholder="搜索名称、标识或引用字段"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            style={{ width: 240 }}
          />
          <Button
            size="small"
            onClick={() => onChange([...rules].sort((left, right) =>
              left.priority - right.priority || left.id.localeCompare(right.id)))}
          >
            按优先级排序
          </Button>
          <Button size="small" type="primary" onClick={addRule}>
            新增规则
          </Button>
        </Space>
      </div>
      {rules.length === 0 && (
        <div className="v-meta">
          {mode === 'form'
            ? '尚未配置联动规则；字段沿用基础显隐、必填和只读状态。'
            : '尚未配置实体规则；新增和修改只执行字段持久约束。'}
        </div>
      )}
      {rules.length > 0 && visibleRules.length === 0 && (
        <div className="v-meta">没有匹配当前搜索的规则。</div>
      )}
      {visibleRules.map(({ rule, index }) => (
        <section key={rule.id || index} className="v-panel" style={{ marginTop: 12 }}>
          <Space wrap style={{ width: '100%', marginBottom: 10 }}>
            <Tag color={rule.enabled ? 'green' : 'default'}>
              {rule.enabled ? '启用' : '停用'}
            </Tag>
            <Switch
              size="small"
              aria-label={`规则${index + 1}启停`}
              checked={rule.enabled}
              onChange={(enabled) => updateRule(index, { enabled })}
            />
            <Input
              aria-label={`规则${index + 1}名称`}
              style={{ width: 190 }}
              value={rule.name}
              placeholder="规则名称"
              onChange={(event) => updateRule(index, { name: event.target.value })}
            />
            <Input
              aria-label={`规则${index + 1}标识`}
              style={{ width: 150 }}
              value={rule.id}
              placeholder="稳定标识"
              onChange={(event) => updateRule(index, { id: event.target.value })}
            />
            <InputNumber
              aria-label={`规则${index + 1}优先级`}
              min={0}
              value={rule.priority}
              addonBefore="优先级"
              onChange={(priority) => updateRule(index, { priority: Number(priority || 0) })}
            />
            <Select
              aria-label={`规则${index + 1}入口`}
              style={{ width: 138 }}
              value={rule.trigger || (mode === 'form' ? 'field_change' : 'submit')}
              options={[
                { value: 'page_load', label: '页面加载' },
                { value: 'field_change', label: '字段变更' },
                { value: 'submit', label: '提交校验' },
                { value: 'button_click', label: '按钮点击' },
              ]}
              onChange={(trigger) => updateRule(index, { trigger })}
            />
            <Button
              size="small"
              disabled={index === 0}
              onClick={() => moveRule(index, -1)}
            >
              上移
            </Button>
            <Button
              size="small"
              disabled={index === rules.length - 1}
              onClick={() => moveRule(index, 1)}
            >
              下移
            </Button>
            <Button
              size="small"
              onClick={() =>
                onChange([
                  ...rules,
                  { ...structuredClone(rule), id: nextRuleId(), name: `${rule.name}（复制）` },
                ])
              }
            >
              复制
            </Button>
            <Button
              size="small"
              danger
              onClick={() => onChange(rules.filter((_, itemIndex) => itemIndex !== index))}
            >
              删除
            </Button>
          </Space>
          <div className="rule-block-title">命中条件</div>
          <ConditionEditor
            root
            fields={fields}
            value={rule.when}
            onChange={(when) => updateRule(index, { when })}
          />
          <div className="rule-block-title">满足时</div>
          <ActionEditor
            mode={mode}
            fields={fields}
            value={rule.then || []}
            onChange={(then) => updateRule(index, { then })}
          />
          <div className="rule-block-title">不满足时</div>
          <ActionEditor
            mode={mode}
            fields={fields}
            value={rule.else || []}
            onChange={(elseActions) => updateRule(index, { else: elseActions })}
          />
        </section>
      ))}
    </div>
  )
}

function emptyCondition(field = ''): RuleCondition {
  return { field, op: 'eq', value: '' }
}

function ConditionEditor({
  value,
  fields,
  onChange,
  root = false,
  depth = 0,
}: {
  value: RuleCondition
  fields: RuleFieldOption[]
  onChange: (value: RuleCondition) => void
  root?: boolean
  depth?: number
}) {
  const groupKey = Array.isArray(value.all) ? 'all' : Array.isArray(value.any) ? 'any' : ''
  if (groupKey) {
    const children = value[groupKey] || []
    const updateChildren = (next: RuleCondition[]) => onChange({ [groupKey]: next })
    return (
      <div className="rule-condition-group" style={{ marginLeft: depth * 14 }}>
        <Space wrap style={{ marginBottom: 8 }}>
          <Select
            size="small"
            style={{ width: 110 }}
            value={groupKey}
            options={[
              { value: 'all', label: '全部满足' },
              { value: 'any', label: '任一满足' },
            ]}
            onChange={(nextKey) => onChange({ [nextKey]: children })}
          />
          <Button size="small" onClick={() => updateChildren([...children, emptyCondition(fields[0]?.value)])}>
            添加条件
          </Button>
          {depth < 6 && (
            <Button size="small" onClick={() => updateChildren([...children, { all: [emptyCondition(fields[0]?.value)] }])}>
              添加条件组
            </Button>
          )}
          {!root && (
            <Button size="small" danger onClick={() => onChange(emptyCondition(fields[0]?.value))}>
              改为单条件
            </Button>
          )}
        </Space>
        {children.map((child, index) => (
          <div key={index} style={{ marginBottom: 8 }}>
            <ConditionEditor
              fields={fields}
              value={child}
              depth={depth + 1}
              onChange={(next) =>
                updateChildren(children.map((item, itemIndex) => (itemIndex === index ? next : item)))
              }
            />
            <Button
              size="small"
              type="text"
              onClick={() => updateChildren(children.filter((_, itemIndex) => itemIndex !== index))}
            >
              移除
            </Button>
          </div>
        ))}
      </div>
    )
  }
  const left = value.left || (value.field
    ? { kind: 'field' as const, field: value.field }
    : { kind: 'constant' as const, value: '' })
  const right = value.right || (value.right_field
    ? { kind: 'field' as const, field: value.right_field }
    : { kind: 'constant' as const, value: value.value })
  const operator = String(value.op || 'eq')
  const noValue = operator === 'empty' || operator === 'not_empty'
  const fieldType = left.kind === 'field'
    ? fields.find((field) => field.value === left.field)?.type
    : left.kind === 'variable'
      ? SYSTEM_VARIABLES.find((item) => item.value === left.variable)?.type
      : undefined
  const operators = operatorsForFieldType(fieldType)
  const updateOperands = (nextLeft: RuleOperand, nextRight: RuleOperand) => onChange({
    ...value,
    left: nextLeft,
    right: nextRight,
    field: nextLeft.kind === 'field' ? nextLeft.field : undefined,
    right_field: nextRight.kind === 'field' ? nextRight.field : undefined,
    value: nextRight.kind === 'constant' ? nextRight.value : undefined,
  })
  return (
    <Space wrap>
      <OperandEditor
        operand={left}
        fields={fields}
        operator={operator}
        onChange={(next) => updateOperands(next, right)}
      />
      <Select
        size="small"
        style={{ width: 130 }}
        value={operator}
        options={OPERATOR_OPTIONS.filter(
          (item) => operators.includes(item.value as RuleOperator) || item.value === operator,
        )}
        onChange={(op) => onChange({ ...value, op: op as RuleOperator })}
      />
      {!noValue && (
        <OperandEditor
          operand={right}
          fields={fields}
          operator={operator}
          fieldType={fieldType}
          onChange={(next) => updateOperands(left, next)}
        />
      )}
    </Space>
  )
}

function OperandEditor({
  operand,
  fields,
  operator,
  fieldType,
  onChange,
}: {
  operand: RuleOperand
  fields: RuleFieldOption[]
  operator: string
  fieldType?: string
  onChange: (operand: RuleOperand) => void
}) {
  const changeKind = (kind: RuleOperand['kind']) => {
    if (kind === 'field') {
      onChange({ kind, field: fields[0]?.value || '' })
    } else if (kind === 'variable') {
      onChange({ kind, variable: SYSTEM_VARIABLES[0].value })
    } else {
      onChange({ kind, value: '' })
    }
  }
  return (
    <>
      <Select
        size="small"
        aria-label="操作数类型"
        style={{ width: 100 }}
        value={operand.kind}
        options={[
          { value: 'field', label: '字段' },
          { value: 'constant', label: '常量' },
          { value: 'variable', label: '系统变量' },
        ]}
        onChange={changeKind}
      />
      {operand.kind === 'field' && (
        <Select
          size="small"
          aria-label="字段操作数"
          style={{ width: 170 }}
          value={operand.field}
          options={fields.map((field) => ({ value: field.value, label: field.label }))}
          onChange={(field) => onChange({ kind: 'field', field })}
        />
      )}
      {operand.kind === 'variable' && (
        <Select
          size="small"
          aria-label="系统变量"
          style={{ width: 150 }}
          value={operand.variable}
          options={SYSTEM_VARIABLES.map((item) => ({ value: item.value, label: item.label }))}
          onChange={(variable) => onChange({ kind: 'variable', variable })}
        />
      )}
      {operand.kind === 'constant' && (
        <Input
          size="small"
          aria-label="常量值"
          style={{ width: 170 }}
          value={serializeLiteral(operand.value)}
          placeholder={operator === 'between' ? '下限,上限' : operator.includes('in') ? '用逗号分隔' : '比较值'}
          onChange={(event) => onChange({
            kind: 'constant',
            value: parseLiteral(event.target.value, operator, fieldType),
          })}
        />
      )}
    </>
  )
}

function ActionEditor({
  mode,
  fields,
  value,
  onChange,
}: {
  mode: 'entity' | 'form'
  fields: RuleFieldOption[]
  value: RuleAction[]
  onChange: (actions: RuleAction[]) => void
}) {
  const options = mode === 'form' ? FORM_ACTION_OPTIONS : ENTITY_ACTION_OPTIONS
  const allowsTarget = (action: string, field: RuleFieldOption) =>
    !['set', 'clear', 'fill_lookup'].includes(action) || field.writable !== false
  return (
    <div>
      {value.map((action, index) => (
        <Space wrap key={index} style={{ marginBottom: 8 }}>
          {action.action !== 'jump' && (
            <Select
              size="small"
              style={{ width: 180 }}
              value={action.target || undefined}
              placeholder="目标字段"
              options={fields
                .filter((field) => allowsTarget(action.action, field))
                .map((field) => ({ value: field.value, label: field.label }))}
              onChange={(target) =>
                onChange(value.map((item, itemIndex) => (itemIndex === index ? { ...item, target } : item)))
              }
            />
          )}
          <Select
            size="small"
            style={{ width: 130 }}
            aria-label={`动作${index + 1}类型`}
            value={action.action}
            options={options}
            onChange={(nextAction) =>
              onChange(
                value.map((item, itemIndex) =>
                  itemIndex === index
                    ? {
                        ...item,
                        action: nextAction,
                        target: nextAction === 'jump'
                          ? ''
                          : fields.some((field) => field.value === item.target && allowsTarget(nextAction, field))
                          ? item.target : '',
                        value: defaultValueForAction(nextAction),
                      }
                    : item,
                ),
              )
            }
          />
          <ActionValueEditor
            action={action}
            fields={fields}
            onChange={(next) =>
              onChange(value.map((item, itemIndex) => (itemIndex === index ? next : item)))
            }
          />
          <Button
            size="small"
            type="text"
            danger
            onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}
          >
            移除
          </Button>
        </Space>
      ))}
      <Button
        size="small"
        onClick={() => {
          const action = options[0]?.value || 'required'
          onChange([
            ...value,
            { target: fields[0]?.value || '', action, value: defaultValueForAction(action) },
          ])
        }}
      >
        添加动作
      </Button>
    </div>
  )
}

function LookupSource({ entityId, value, onChange }: {
  entityId?: number | null
  value?: string
  onChange: (value: string) => void
}) {
  const [options, setOptions] = useState<Array<{ label: string; value: string }>>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (!entityId) return
    let active = true
    setOptions(undefined)
    setError('')
    fetchAdminEntityDetail(entityId).then(detail => {
      if (!active) return
      setOptions(detail.fields.filter(field => field.status === 1 && !field.is_system &&
        !field.props_json?.multiple && ['input', 'textarea', 'richtext', 'number', 'date', 'datetime', 'time',
          'select', 'radio', 'switch', 'serial', 'region', 'member', 'department', 'dataSource'].includes(field.type))
        .map(field => ({ label: `${field.label}（${field.field} · ${field.type}）`, value: field.field })))
    }).catch(reason => { if (active) setError(errorMessage(reason, '来源加载失败')) })
    return () => { active = false }
  }, [entityId])
  if (!entityId) return <Input size="small" style={{ width: 145 }} value={value || ''}
    placeholder="目标实体来源字段" onChange={event => onChange(event.target.value)} />
  if (error) return <Tag color="error">{error}</Tag>
  return <Select size="small" style={{ width: 205 }} showSearch optionFilterProp="label"
    aria-label="目标实体来源字段" placeholder="目标实体来源字段" loading={!options} options={options}
    value={value || undefined} onChange={onChange} />
}

function ActionValueEditor({
  action,
  fields,
  onChange,
}: {
  action: RuleAction
  fields: RuleFieldOption[]
  onChange: (action: RuleAction) => void
}) {
  if (action.action === 'clear') return null
  if (['visible', 'required', 'readonly'].includes(action.action)) {
    return (
      <Select
        size="small"
        style={{ width: 105 }}
        value={action.value == null ? undefined : action.value === false ? 'false' : 'true'}
        placeholder="请选择"
        options={[
          { value: 'true', label: '是' },
          { value: 'false', label: '否' },
        ]}
        onChange={(value) => onChange({ ...action, value: value === 'true' })}
      />
    )
  }
  if (action.action === 'fill_lookup') {
    return (
      <>
        <Select
          size="small"
          style={{ width: 155 }}
          value={action.lookup_field || undefined}
          placeholder="关联字段"
          options={fields
            .filter((field) => field.type === 'lookup')
            .map((field) => ({ value: field.value, label: field.label }))}
          onChange={(lookup_field) => onChange({ ...action, lookup_field, source_field: undefined })}
        />
        <LookupSource entityId={fields.find(field => field.value === action.lookup_field)?.lookupEntityId}
          value={action.source_field} onChange={source_field => onChange({ ...action, source_field })} />
        <Select
          size="small"
          style={{ width: 95 }}
          value={action.overwrite ? 'overwrite' : 'empty'}
          options={[
            { value: 'empty', label: '仅空填充' },
            { value: 'overwrite', label: '总是覆盖' },
          ]}
          onChange={(value) => onChange({ ...action, overwrite: value === 'overwrite' })}
        />
      </>
    )
  }
  if (action.action === 'jump') {
    const value = action.value == null ? '' : String(action.value)
    const valid = Boolean(safeJumpTarget(value))
    return (
      <>
        <Input
          size="small"
          style={{ width: 220 }}
          aria-label="跳转地址"
          value={value}
          status={valid ? undefined : 'error'}
          aria-invalid={!valid}
          placeholder="站内地址，如 /app/tasks"
          onChange={(event) => onChange({ ...action, value: event.target.value })}
        />
        {!valid && (
          <span className="rule-action-error" role="alert">
            请输入以 / 开头的站内路径
          </span>
        )}
      </>
    )
  }
  return (
    <>
      <Input
        size="small"
        style={{ width: 180 }}
        value={action.action === 'filter_options' ? serializeFilterOptions(action.value) : serializeLiteral(action.value)}
        placeholder={action.action === 'filter_options' ? '用逗号分隔选项值' : '动作值'}
        onChange={(event) => onChange({
          ...action,
          value: action.action === 'filter_options' ? event.target.value : parseLiteral(event.target.value),
        })}
      />
    </>
  )
}

function defaultValueForAction(action: RuleActionName) {
  if (['visible', 'required', 'readonly'].includes(action)) return true
  if (action === 'clear') return undefined
  return ''
}

function serializeLiteral(value: unknown) {
  if (value == null) return ''
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function serializeFilterOptions(value: unknown) {
  if (Array.isArray(value)) return value.map(String).join(',')
  return serializeLiteral(value)
}

function parseLiteral(
  raw: string,
  operator = 'eq',
  fieldType?: string,
): unknown {
  const text = raw.trim()
  if (operator === 'in' || operator === 'not_in' || operator === 'between') {
    return text
      .split(',')
      .map((item) => parseScalar(item.trim(), fieldType))
  }
  return parseScalar(text, fieldType)
}

function parseScalar(text: string, _fieldType?: string): unknown {
  if (text === 'true') return true
  if (text === 'false') return false
  return text
}
