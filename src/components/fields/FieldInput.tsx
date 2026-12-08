import { Checkbox, DatePicker, Input, InputNumber, Radio, Select, Switch, Tag, TimePicker } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'

import type { EntityFieldDTO } from '../../api/entity'
import { useFieldOptions } from './useOptions'

export interface FieldInputProps {
  field: EntityFieldDTO
  value?: any
  onChange?: (v: any) => void
  disabled?: boolean
  placeholder?: string
  options?: Array<{ label: string; value: string }>
}

// FieldInput 运行时字段渲染器（设计器/新增表单/行内编辑共用，禁止复制组件）。
export default function FieldInput({ field, value, onChange, disabled, placeholder, options: outerOptions }: FieldInputProps) {
  const options = outerOptions ?? useFieldOptions(field)
  const multi = !!field.props_json?.multiple

  const toDayjs = (v: any): Dayjs | null => (v ? dayjs(v) : null)
  const fromDayjs = (d: Dayjs | null) => (d ? d.format(field.type === 'datetime' ? 'YYYY-MM-DDTHH:mm:ss' : 'YYYY-MM-DD') : undefined)

  switch (field.type) {
    case 'input':
      return (
        <Input
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          disabled={disabled}
          placeholder={placeholder || field.props_json?.placeholder}
        />
      )
    case 'textarea':
      return (
        <Input.TextArea
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          disabled={disabled}
          rows={field.props_json?.rows || 3}
          placeholder={placeholder}
        />
      )
    case 'richtext':
      return (
        <Input.TextArea
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          disabled={disabled}
          rows={6}
          placeholder={placeholder || '富文本（一期按纯文本输入）'}
        />
      )
    case 'number':
      return (
        <InputNumber
          value={value == null || value === '' ? undefined : Number(value)}
          onChange={(n) => onChange?.(n ?? undefined)}
          disabled={disabled}
          style={{ width: '100%' }}
          placeholder={placeholder}
        />
      )
    case 'date':
      return <DatePicker value={toDayjs(value)} onChange={(d) => onChange?.(fromDayjs(d))} disabled={disabled} style={{ width: '100%' }} />
    case 'datetime':
      return (
        <DatePicker
          showTime
          value={toDayjs(value)}
          onChange={(d) => onChange?.(fromDayjs(d))}
          disabled={disabled}
          style={{ width: '100%' }}
        />
      )
    case 'time':
      return <TimePicker value={value ? dayjs(`2000-01-01 ${value}`) : null} onChange={(d) => onChange?.(d?.format('HH:mm:ss'))} disabled={disabled} style={{ width: '100%' }} />
    case 'select':
      return (
        <Select
          value={value || undefined}
          options={options}
          onChange={(v) => onChange?.(v)}
          disabled={disabled}
          allowClear
          style={{ width: '100%' }}
          placeholder={placeholder}
        />
      )
    case 'radio':
      return (
        <Radio.Group value={value} onChange={(e) => onChange?.(e.target.value)} disabled={disabled}>
          {options.map((o) => (
            <Radio key={o.value} value={o.value}>
              {o.label}
            </Radio>
          ))}
        </Radio.Group>
      )
    case 'switch':
      return <Switch checked={!!value} onChange={(v) => onChange?.(v)} disabled={disabled} />
    case 'checkbox':
      return (
        <Checkbox.Group
          value={Array.isArray(value) ? value : []}
          onChange={(v) => onChange?.(v as string[])}
          disabled={disabled}
          options={options}
        />
      )
    case 'member':
    case 'department':
      if (multi) {
        return (
          <Select
            mode="multiple"
            value={normalizeArray(value)}
            options={options}
            onChange={(v) => onChange?.(v)}
            disabled={disabled}
            style={{ width: '100%' }}
            placeholder={placeholder}
          />
        )
      }
      return (
        <Select
          value={value ? String(value) : undefined}
          options={options}
          onChange={(v) => onChange?.(v ? Number(v) : undefined)}
          disabled={disabled}
          allowClear
          showSearch
          optionFilterProp="label"
          style={{ width: '100%' }}
          placeholder={placeholder}
        />
      )
    case 'region':
      return <Input value={value} onChange={(e) => onChange?.(e.target.value)} disabled={disabled} placeholder={placeholder || '区域代码（区域字典二期接入）'} />
    case 'location': {
      const loc = typeof value === 'object' && value ? (value as { lng?: number; lat?: number }) : { lng: 0, lat: 0 }
      return (
        <span style={{ display: 'inline-flex', gap: 8, width: '100%' }}>
          <InputNumber
            value={Number(loc.lng) || undefined}
            placeholder="经度 lng"
            onChange={(lng) => onChange?.({ lng: lng ?? 0, lat: Number(loc.lat) || 0 })}
            disabled={disabled}
            style={{ width: '50%' }}
            addonBefore="经度"
          />
          <InputNumber
            value={Number(loc.lat) || undefined}
            placeholder="纬度 lat"
            onChange={(lat) => onChange?.({ lng: Number(loc.lng) || 0, lat: lat ?? 0 })}
            disabled={disabled}
            style={{ width: '50%' }}
            addonBefore="纬度"
          />
        </span>
      )
    }
    case 'serial':
      return <Input value={value} disabled placeholder="发布后由系统自动生成" />
    case 'attachment':
      return (
        <span>
          <Tag>{Array.isArray(value) ? `${value.length} 个附件` : '无附件'}</Tag>
          <span style={{ color: '#999' }}>（附件上传二期接入）</span>
        </span>
      )
    case 'lookup':
      return (
        <Select
          value={value != null ? String(value) : undefined}
          options={options}
          onChange={(v) => onChange?.(v ? Number(v) : undefined)}
          disabled={disabled}
          allowClear
          showSearch
          optionFilterProp="label"
          style={{ width: '100%' }}
          placeholder={placeholder}
        />
      )
    case 'masterDetail':
      return <Tag color="blue">子表（二期接入子表编辑）</Tag>
    default:
      return <Input value={value} onChange={(e) => onChange?.(e.target.value)} disabled={disabled} />
  }
}

function normalizeArray(v: any): string[] {
  if (Array.isArray(v)) {
    return v.map(String)
  }
  if (v == null || v === '') {
    return []
  }
  return [String(v)]
}
