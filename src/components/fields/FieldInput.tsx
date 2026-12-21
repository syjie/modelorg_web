import type { ReactNode } from 'react'
import {
  Cascader,
  Checkbox,
  DatePicker,
  Input,
  InputNumber,
  Radio,
  Rate,
  Select,
  Switch,
  Tag,
  TimePicker,
} from 'antd'
import dayjs, { type Dayjs } from 'dayjs'

import type { EntityFieldDTO } from '../../api/entity'
import AttachmentInput from './AttachmentInput'
import type { FieldOption } from './types'
import { runtimeFieldType } from './types'
import { useFieldOptions } from './useOptions'

export interface FieldInputProps {
  field: EntityFieldDTO
  value?: unknown
  onChange?: (value: unknown) => void
  disabled?: boolean
  placeholder?: string
  options?: FieldOption[]
}

// FieldInput 运行时字段渲染器（设计器/新增表单/行内编辑共用，禁止复制组件）。
export default function FieldInput({
  field,
  value,
  onChange,
  disabled,
  placeholder,
  options: outerOptions,
}: FieldInputProps) {
  const loadedOptions = useFieldOptions(field)
  const options = outerOptions ?? loadedOptions
  const fieldType = runtimeFieldType(field)
  const props = field.props_json || {}
  const multi = !!props.multiple

  const toDayjs = (raw: unknown): Dayjs | null => {
    if (raw === undefined || raw === null || raw === '') return null
    const parsed = dayjs(raw as string | number | Date)
    return parsed.isValid() ? parsed : null
  }
  const fromDayjs = (date: Dayjs | null, format = 'YYYY-MM-DD') =>
    date ? date.format(format) : undefined
  const toNumber = (raw: unknown): number | undefined => {
    if (raw === undefined || raw === null || raw === '') return undefined
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? parsed : undefined
  }

  switch (fieldType) {
    case 'input':
      return (
        <Input
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
          placeholder={placeholder || props.placeholder}
        />
      )
    case 'email':
      return (
        <Input
          type="email"
          inputMode="email"
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
          placeholder={placeholder || props.placeholder || 'name@example.com'}
        />
      )
    case 'phone':
      return (
        <Input
          type="tel"
          inputMode="numeric"
          maxLength={11}
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
          placeholder={placeholder || props.placeholder || '请输入手机号'}
        />
      )
    case 'telephone':
      return (
        <Input
          type="tel"
          inputMode="tel"
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
          placeholder={placeholder || props.placeholder || '请输入联系电话'}
        />
      )
    case 'scan':
      return (
        <Input
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
          placeholder={placeholder || props.placeholder || '扫码内容'}
        />
      )
    case 'textarea':
      return (
        <Input.TextArea
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
          rows={Number(props.rows) || 3}
          placeholder={placeholder}
        />
      )
    case 'richtext':
      return (
        <Input.TextArea
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
          rows={6}
          placeholder={placeholder || '富文本（一期按纯文本输入）'}
        />
      )
    case 'number':
    case 'stat':
    case 'calculate':
      return (
        <InputNumber
          value={toNumber(value)}
          onChange={(next) => onChange?.(next ?? undefined)}
          disabled={disabled || fieldType === 'stat' || fieldType === 'calculate'}
          style={{ width: '100%' }}
          placeholder={placeholder}
        />
      )
    case 'rate': {
      const max = Number(props.max) || 5
      return (
        <Rate
          value={toNumber(value) || 0}
          count={max}
          onChange={(next) => onChange?.(next)}
          disabled={disabled}
        />
      )
    }
    case 'date':
      return (
        <DatePicker
          value={toDayjs(value)}
          onChange={(date) => onChange?.(fromDayjs(date))}
          disabled={disabled}
          style={{ width: '100%' }}
        />
      )
    case 'datetime':
      return (
        <DatePicker
          showTime
          value={toDayjs(value)}
          onChange={(date) => onChange?.(fromDayjs(date, 'YYYY-MM-DDTHH:mm:ss'))}
          disabled={disabled}
          style={{ width: '100%' }}
        />
      )
    case 'datetimerange': {
      const rawRange = Array.isArray(value) ? value : []
      const start = toDayjs(rawRange[0])
      const end = toDayjs(rawRange[1])
      const rangeValue: [Dayjs, Dayjs] | null = start && end ? [start, end] : null
      return (
        <DatePicker.RangePicker
          showTime
          value={rangeValue}
          onChange={(dates) => {
            if (!dates?.[0] || !dates[1]) {
              onChange?.([])
              return
            }
            onChange?.([
              dates[0].format('YYYY-MM-DDTHH:mm:ss'),
              dates[1].format('YYYY-MM-DDTHH:mm:ss'),
            ])
          }}
          disabled={disabled}
          style={{ width: '100%' }}
        />
      )
    }
    case 'time':
      return (
        <TimePicker
          value={typeof value === 'string' && value ? dayjs(`2000-01-01 ${value}`) : null}
          onChange={(date) => onChange?.(date?.format('HH:mm:ss'))}
          disabled={disabled}
          style={{ width: '100%' }}
        />
      )
    case 'select':
      return (
        <Select
          value={value === '' || value == null ? undefined : String(value)}
          options={options}
          onChange={(next) => onChange?.(next)}
          disabled={disabled}
          allowClear
          style={{ width: '100%' }}
          placeholder={placeholder}
        />
      )
    case 'radio':
      return (
        <Radio.Group
          value={value === '' || value == null ? undefined : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
        >
          {options.map((option) => (
            <Radio key={option.value} value={option.value}>
              {option.label}
            </Radio>
          ))}
        </Radio.Group>
      )
    case 'imageRadio':
      return (
        <Radio.Group
          value={value === '' || value == null ? undefined : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
        >
          {options.map((option) => (
            <Radio key={option.value} value={option.value}>
              {imageOptionLabel(option)}
            </Radio>
          ))}
        </Radio.Group>
      )
    case 'switch':
      return <Switch checked={Boolean(value)} onChange={(checked) => onChange?.(checked)} disabled={disabled} />
    case 'checkbox':
      return (
        <Checkbox.Group
          value={normalizeArray(value)}
          onChange={(next) => onChange?.(next.map(String))}
          disabled={disabled}
          options={options}
        />
      )
    case 'imageCheckbox':
      return (
        <Checkbox.Group
          value={normalizeArray(value)}
          onChange={(next) => onChange?.(next.map(String))}
          disabled={disabled}
          options={options.map((option) => ({
            value: option.value,
            label: imageOptionLabel(option),
          }))}
        />
      )
    case 'cascader':
      return (
        <Cascader
          value={Array.isArray(value) ? value.map(String) : undefined}
          options={options}
          onChange={(next) => onChange?.(Array.isArray(next) ? next.map(String) : [])}
          disabled={disabled}
          allowClear
          showSearch
          style={{ width: '100%' }}
          placeholder={placeholder}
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
            onChange={(next) => onChange?.(next)}
            disabled={disabled}
            style={{ width: '100%' }}
            placeholder={placeholder}
          />
        )
      }
      return (
        <Select
          value={value === '' || value == null ? undefined : String(value)}
          options={options}
          onChange={(next) => onChange?.(next ? Number(next) : undefined)}
          disabled={disabled}
          allowClear
          showSearch
          optionFilterProp="label"
          style={{ width: '100%' }}
          placeholder={placeholder}
        />
      )
    case 'region':
      return (
        <Input
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
          placeholder={placeholder || '区域代码'}
        />
      )
    case 'location': {
      const loc =
        typeof value === 'object' && value
          ? (value as { lng?: number; lat?: number })
          : { lng: 0, lat: 0 }
      return (
        <span style={{ display: 'inline-flex', gap: 8, width: '100%' }}>
          <InputNumber
            value={toNumber(loc.lng)}
            placeholder="经度 lng"
            onChange={(lng) => onChange?.({ lng: lng ?? 0, lat: Number(loc.lat) || 0 })}
            disabled={disabled}
            style={{ width: '50%' }}
            addonBefore="经度"
          />
          <InputNumber
            value={toNumber(loc.lat)}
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
      return <Input value={value == null ? '' : String(value)} disabled placeholder="发布后由系统自动生成" />
    case 'dataSource':
      if (multi) {
        return (
          <Select
            mode="multiple"
            value={normalizeArray(value)}
            options={options}
            onChange={(next) => onChange?.(next)}
            disabled={disabled}
            style={{ width: '100%' }}
            placeholder={placeholder || '请选择数据源记录'}
          />
        )
      }
      if (options.length > 0) {
        return (
          <Select
            value={value === '' || value == null ? undefined : String(value)}
            options={options}
            onChange={(next) => onChange?.(next)}
            disabled={disabled}
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ width: '100%' }}
            placeholder={placeholder || '请选择数据源记录'}
          />
        )
      }
      return (
        <Input
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
          placeholder={placeholder || '请输入数据源记录值'}
        />
      )
    case 'attachment':
    case 'signature':
    case 'electronicSignature':
      return (
        <AttachmentInput
          value={value}
          onChange={onChange}
          disabled={disabled}
          entityId={field.entity_id > 0 ? field.entity_id : undefined}
        />
      )
    case 'lookup':
      return (
        <Select
          value={value === '' || value == null ? undefined : String(value)}
          options={options}
          onChange={(next) => onChange?.(next ? Number(next) : undefined)}
          disabled={disabled}
          allowClear
          showSearch
          optionFilterProp="label"
          style={{ width: '100%' }}
          placeholder={placeholder}
        />
      )
    case 'masterDetail':
    case 'subform':
      return <Tag color="blue">子表单（子表编辑器待接入）</Tag>
    case 'divider':
      return <Tag>{field.label}</Tag>
    case 'desc':
      return <span>{String(props.content ?? props.description ?? placeholder ?? '')}</span>
    default:
      return (
        <Input
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
        />
      )
  }
}

function normalizeArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String)
  }
  if (value == null || value === '') {
    return []
  }
  return [String(value)]
}

function imageOptionLabel(option: FieldOption): ReactNode {
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      {option.image && (
        <img
          src={option.image}
          alt={option.label}
          style={{ width: 72, height: 48, objectFit: 'cover', borderRadius: 4 }}
        />
      )}
      <span>{option.label}</span>
    </span>
  )
}
