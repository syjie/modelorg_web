import { Button, Input, Select, Space, Switch, Tag } from 'antd'
import type { EntityFieldDTO } from '../../api/entity'
import { isComputedField } from '../../components/fields/types'

interface LookupConfigEditorProps {
  sources: EntityFieldDTO[]
  targets?: EntityFieldDTO[]
  value?: Record<string, unknown>
  onChange?: (value: Record<string, unknown>) => void
}

const scalar = (field: EntityFieldDTO) => field.status === 1 && !field.props_json?.multiple &&
  ['input', 'textarea', 'richtext', 'number', 'date', 'datetime', 'time', 'switch', 'radio',
    'select', 'serial', 'member', 'department', 'region', 'dataSource'].includes(field.type)

const options = (fields: EntityFieldDTO[]) => fields.map(field => ({
  label: `${field.label}（${field.field} · ${field.type}）`, value: field.field,
}))

const sourceCode = (raw: unknown) => {
  if (typeof raw === 'string') return raw
  if (!raw || typeof raw !== 'object') return ''
  const item = raw as Record<string, unknown>
  return String(item.source || item.source_field || item.field || '')
}

type LookupWritebackOperator = 'replace' | 'increase' | 'decrease'

const writebackRecord = (raw: unknown) => (
  raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
)

const writebackOperator = (raw: Record<string, unknown>): LookupWritebackOperator => {
  const operator = String(raw.operator || '').toLowerCase()
  return operator === 'increase' || operator === 'decrease' ? operator : 'replace'
}

/** 配置查找候选等值条件或选择时复制，保留旧版多值过滤配置。 */
export default function LookupConfigEditor({ sources, targets, value = {}, onChange }: LookupConfigEditorProps) {
  const selectable = sources.filter(scalar)
  const compatible = (target: EntityFieldDTO) => selectable.filter(source =>
    !source.is_system && (
      source.type === target.type ||
      (['input', 'textarea'].includes(target.type) &&
        ['input', 'textarea', 'serial'].includes(source.type))
    )
  )
  const available = targets ? targets.filter(target => scalar(target) && !target.is_system &&
    !isComputedField(target) && target.type !== 'serial' && compatible(target).length > 0) : selectable
  const update = (key: string, next: unknown) => onChange?.({ ...value, [key]: next })
  return (
    <Space direction="vertical">
      {Object.entries(value).map(([key, raw]) => {
        const field = (targets || sources).find(item => item.field === key)
        const mapping = writebackRecord(raw)
        const overwrite = mapping.overwrite === true
        const operator = writebackOperator(mapping)
        const updateMapping = (patch: Record<string, unknown>) => {
          update(key, { ...mapping, ...patch })
        }
        const name = field?.label || key
        return (
          <Space key={key} wrap>
            <Tag>{name}（{key}）</Tag>
            {targets ? <>
              <span>取自</span>
              <Select aria-label={name + ' 来源'} style={{ width: 200 }} showSearch optionFilterProp="label"
                value={sourceCode(raw)} options={options(field ? compatible(field) : [])}
                onChange={source => updateMapping({ source, overwrite })} />
              <Switch aria-label={name + ' 覆盖已有值'} checked={overwrite} checkedChildren="覆盖已有值"
                unCheckedChildren="仅空值填充"
                onChange={checked => updateMapping({ source: sourceCode(raw), overwrite: checked })} />
              {field?.type === 'number' && (
                <Select aria-label={name + ' 写入方式'} style={{ width: 160 }} value={operator}
                  options={[
                    { value: 'replace', label: '替换（replace）' },
                    { value: 'increase', label: '累加（increase）' },
                    { value: 'decrease', label: '扣减（decrease）' },
                  ]}
                  onChange={next => updateMapping({ operator: next })} />
              )}
            </> : raw !== null && typeof raw === 'object'
              ? <span>既有条件 {JSON.stringify(raw)}</span>
              : field?.type === 'switch'
                ? <Switch aria-label={name + ' 等于'} checked={raw === true} onChange={checked => update(key, checked)} />
                : field?.options_json?.length
                  ? <Select aria-label={name + ' 等于'} style={{ width: 170 }} options={field.options_json}
                      value={String(raw ?? '')} onChange={next => update(key, next)} />
                  : <Input aria-label={name + ' 等于'} style={{ width: 170 }} value={String(raw ?? '')}
                      onChange={event => update(key, event.target.value)} />}
            <Button type="link" danger onClick={() => {
              const next = { ...value }
              delete next[key]
              onChange?.(next)
            }}>移除</Button>
          </Space>
        )
      })}
      <Select showSearch optionFilterProp="label" value={null} style={{ width: 260 }}
        placeholder={targets ? '添加本实体写入字段' : '添加必须满足的条件'}
        options={options(available.filter(field => !(field.field in value)))}
        onChange={(key: string) => {
          const field = available.find(item => item.field === key)
          if (field) update(key, targets ? {
            source: compatible(field)[0].field,
            overwrite: false,
            ...(field.type === 'number' ? { operator: 'replace' } : {}),
          }
            : field.type === 'switch' ? true : field.options_json?.[0]?.value ?? '')
        }} />
    </Space>
  )
}
