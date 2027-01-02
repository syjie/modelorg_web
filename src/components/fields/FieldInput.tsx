import type { ReactNode } from 'react'
import type { LookupChangeHandler } from '../../hooks/useLookupProtection'
import {
  Cascader,
  Checkbox,
  Button,
  DatePicker,
  Input,
  InputNumber,
  Radio,
  Rate,
  Select,
  Space,
  Switch,
  Tag,
  TimePicker,
} from 'antd'
import dayjs, { type Dayjs } from 'dayjs'

import type { EntityFieldDTO } from '../../api/entity'
import { getDescriptionContent } from '../../utils/process/formJson'
import LookupField from './LookupField'
import OrganizationField from './OrganizationField'
import RegionField from './RegionField'
import RichTextField from './RichTextField'
import SignatureFieldInput from './SignatureFieldInput'
import AttachmentInput from './AttachmentInput'
import type { FieldOption } from './types'
import { runtimeFieldType } from './types'
import { useFieldOptionsState } from './useOptions'
import { serialPreview } from '../../utils/serialPreview'
import { managedTemporal, temporalDate, temporalDisplayFormat, temporalBound, temporalDuration } from '../../utils/temporalComponent'
import { shiftDecimalText, formatChineseCurrency, compareDecimalText } from '../../utils/decimal'

export interface FieldInputProps {
  field: EntityFieldDTO
  value?: unknown
  onChange?: (value: unknown) => void
  disabled?: boolean
  previewOnly?: boolean
  instanceId?: number
  placeholder?: string
  options?: FieldOption[]
  allowedOptions?: string[]
  loading?: boolean
  onLookupSearch?: (keyword: string) => void
  onLookupMore?: () => void
  lookupHasMore?: boolean
  onLookupSelect?: (record: Record<string, unknown>) => void
  onLookupChange?: LookupChangeHandler
}

// FieldInput 运行时字段渲染器（设计器/新增表单/行内编辑共用，禁止复制组件）。
export default function FieldInput({
  field,
  value,
  onChange,
  disabled,
  previewOnly,
  instanceId,
  placeholder,
  options: outerOptions,
  allowedOptions,
  loading,
  onLookupSearch,
  onLookupMore,
  lookupHasMore,
  onLookupSelect,
  onLookupChange,
}: FieldInputProps) {
  const optionState = useFieldOptionsState(outerOptions ? undefined : field)
  const candidates = outerOptions ?? optionState.options
  const options = allowedOptions
    ? candidates.filter(option => allowedOptions.includes(String(option.value)))
    : candidates
  const fieldType = runtimeFieldType(field)
  const props = field.props_json || {}
  const multi = !!props.multiple
  if (!outerOptions && optionState.error) {
    return (
      <Space size={6}>
        <Tag color="error">{optionState.error}</Tag>
        <Button size="small" onClick={optionState.retry}>
          重试
        </Button>
      </Space>
    )
  }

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
  const toDecimalText = (raw: unknown): string | undefined =>
    raw === undefined || raw === null || raw === '' ? undefined : String(raw)
  const percentage = props.numeric_format === 'percent'
  const valueText = percentage ? shiftDecimalText(value, 2) : toDecimalText(value)
  const rawScale = Number(percentage ? props.display_scale ?? 2 : props.scale)
  const inferPrecision = valueText?.match(/\.(\d+)$/)?.[1].length
  // 未指定 scale 的可编辑数字不能根据当前输入值锁定精度，
  // 否则输入小数时可能丢失后续位数；明确配置的 scale 仍生效。
  const flexiblePrecision = !(Number.isInteger(rawScale) && rawScale >= 0) &&
    fieldType === 'number' && !disabled
  const decimalPrecision = Number.isInteger(rawScale) && rawScale >= 0
    ? rawScale
    : flexiblePrecision ? undefined : inferPrecision

  if (field.type === 'signature') return <SignatureFieldInput value={value} onChange={onChange} disabled={disabled}
    allowStored={props.allow_stored_signature !== false} previewOnly={previewOnly} instanceId={instanceId} />

  const temporal = managedTemporal(field)
  const disableTemporalDate = (date: Dayjs) => {
    const min = temporalBound(field, 'temporal_min')
    const max = temporalBound(field, 'temporal_max')
    return !!min && date.isBefore(min, 'day') || !!max && date.isAfter(max, 'day')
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
    case 'url':
      return (
        <Input
          type="url"
          inputMode="url"
          onBlur={event => {
            const text = event.target.value.trim()
            if (field.props_json?.designer_component === 'url' && text && !text.includes(':')) onChange?.('https://' + text)
          }}
          value={value == null ? '' : String(value)}
          onChange={(event) => onChange?.(event.target.value)}
          disabled={disabled}
          placeholder={placeholder || props.placeholder || 'https://example.com'}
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
          showCount={props.designer_component === "textarea"}
          maxLength={props.designer_component === "textarea" ? field.validate_json?.max_length : undefined}
          placeholder={placeholder}
        />
      )
    case 'richtext':
      if (props.richtext_format === 'html_v1') return <RichTextField value={value} onChange={onChange} disabled={disabled} entityId={field.entity_id}
        height={Number(props.editor_height) || 160} previewOnly={previewOnly} instanceId={instanceId} />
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
        <div><InputNumber<string>
          stringMode
          precision={decimalPrecision}
          value={valueText}
          onChange={(next) => onChange?.(percentage ? shiftDecimalText(next, -2) : next ?? undefined)}
          prefix={props.numeric_format === 'currency' ? String(props.currency || 'CNY') : undefined}
          suffix={percentage ? '%' : typeof props.unit === 'string' ? props.unit : undefined}
          formatter={props.thousands || flexiblePrecision ? (raw, info) => {
            // 未设置精度时只保留等值回显中的末尾零，不限制用户新输入的小数位。
            const displayed = flexiblePrecision && !info.userTyping && valueText !== undefined &&
              compareDecimalText(raw, valueText) === 0 ? valueText : String(raw ?? '')
            return props.thousands ? displayed.replace(/\B(?=(\d{3})+(?!\d))(?=[^.]*($|\.))/g, ',') : displayed
          } : undefined}
          parser={props.thousands ? (raw) => (raw || '').replace(/,/g, '') : undefined}
          disabled={disabled || fieldType === 'stat' || fieldType === 'calculate'}
          style={{ width: '100%' }}
          placeholder={placeholder}
        />{props.numeric_format === 'currency' && props.currency === 'CNY' && props.chinese_uppercase && <div style={{ color: "#64748b" }}>{formatChineseCurrency(value)}</div>}</div>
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
          picker={temporal && props.date_precision === 'year' ? 'year' : temporal && props.date_precision === 'month' ? 'month' : 'date'}
          format={temporal ? temporalDisplayFormat(field) : undefined}
          disabledDate={temporal ? disableTemporalDate : undefined}
          value={temporal ? temporalDate(value, 'date') : toDayjs(value)}
          onChange={(date) => onChange?.(fromDayjs(date, temporal && props.date_precision === 'year' ? 'YYYY-01-01' : temporal && props.date_precision === 'month' ? 'YYYY-MM-01' : 'YYYY-MM-DD'))}
          disabled={disabled}
          style={{ width: '100%' }}
        />
      )
    case 'datetime':
      return (
        <DatePicker
          showTime={temporal ? { format: props.show_seconds ? 'HH:mm:ss' : 'HH:mm' } : true}
          format={temporal ? temporalDisplayFormat(field) : undefined}
          disabledDate={temporal ? disableTemporalDate : undefined}
          value={temporal ? temporalDate(value, 'datetime') : toDayjs(value)}
          onChange={(date) => onChange?.(fromDayjs(date, 'YYYY-MM-DDTHH:mm:ss'))}
          disabled={disabled}
          style={{ width: '100%' }}
        />
      )
    case 'datetimerange': {
      const rawRange = Array.isArray(value) ? value : []
      const dateOnly = temporal && props.range_mode === 'date'
      const start = temporal ? temporalDate(rawRange[0], dateOnly ? 'date' : 'datetime') : toDayjs(rawRange[0])
      const end = temporal ? temporalDate(rawRange[1], dateOnly ? 'date' : 'datetime') : toDayjs(rawRange[1])
      const rangeValue: [Dayjs, Dayjs] | null = start && end ? [start, end] : null
      return (
        <div><DatePicker.RangePicker
          showTime={!dateOnly && (temporal ? { format: props.show_seconds ? 'HH:mm:ss' : 'HH:mm' } : true)}
          format={temporal ? temporalDisplayFormat(field) : undefined}
          disabledDate={temporal ? disableTemporalDate : undefined}
          value={rangeValue}
          onChange={(dates) => {
            if (!dates?.[0] || !dates[1]) {
              onChange?.([])
              return
            }
            onChange?.([
              dates[0].format(dateOnly ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm:ss'),
              dates[1].format(dateOnly ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm:ss'),
            ])
          }}
          disabled={disabled}
          style={{ width: '100%' }}
        />{temporal && props.show_duration && <div style={{ color: '#64748b', marginTop: 4 }}>{temporalDuration(field, value)}</div>}</div>
      )
    }
    case 'time':
      return (
        <TimePicker
          format={temporal ? temporalDisplayFormat(field) : undefined}
          value={temporal ? temporalDate(value, 'time') : typeof value === 'string' && value ? dayjs(`2000-01-01 ${value}`) : null}
          onChange={(date) => onChange?.(date?.format('HH:mm:ss'))}
          disabled={disabled}
          style={{ width: '100%' }}
        />
      )
    case 'select':
      return (
        <Select
          mode={multi ? 'multiple' : undefined}
          value={multi ? normalizeArray(value) : value === '' || value == null ? undefined : String(value)}
          options={options}
          onChange={(next) => onChange?.(next)}
          showSearch
          optionFilterProp="label"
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
          <Space direction={props.option_direction === 'vertical' ? 'vertical' : 'horizontal'} wrap>{options.map((option) => (
            <Radio key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </Radio>
          ))}</Space>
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
            <Radio key={option.value} value={option.value} disabled={option.disabled}>
              {imageOptionLabel(option)}
            </Radio>
          ))}
        </Radio.Group>
      )
    case 'switch':
      return <Switch checkedChildren={props.checked_text || "是"} unCheckedChildren={props.unchecked_text || "否"} checked={Boolean(value)} onChange={(checked) => onChange?.(checked)} disabled={disabled} />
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
      if (props.designer_component === field.type) {
        return <OrganizationField options={options} member={field.type === 'member'} multiple={multi} value={value}
          disabled={disabled} loading={loading} placeholder={placeholder} onChange={onChange} />
      }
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
          onChange={(next) => {
            const selected = options.find((option) => String(option.value) === String(next))
            const id = next ? Number(next) : undefined
            const commit = () => {
              onChange?.(id)
              if (selected?.record) onLookupSelect?.(selected.record)
            }
            if (onLookupChange) onLookupChange(id, selected?.record, commit)
            else commit()
          }}
          disabled={disabled}
          allowClear
          showSearch
          optionFilterProp="label"
          style={{ width: '100%' }}
          placeholder={placeholder}
        />
      )
    case 'region':
      if (props.designer_component === 'region') return <RegionField level={Number(props.region_level || 3)} value={value} onChange={onChange} disabled={disabled} />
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
      return <Input value={value == null ? '' : String(value)} disabled placeholder={props.designer_component === "serial" ? serialPreview(props) + "（示例）" : "发布后由系统自动生成"} />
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
          previewOnly={previewOnly}
          instanceId={instanceId}
          accept={typeof props.accept === 'string' ? props.accept : undefined}
          image={props.designer_component === 'image'}
          maxCount={props.designer_component === 'image' ? Number(props.max_count || 9) : props.designer_component === 'attachment' ? Number(props.max_count || 10) : undefined}
          maxSizeMB={props.designer_component === 'image' ? Number(props.max_size_mb || 10) : props.designer_component === 'attachment' ? Number(props.max_size_mb || 20) : undefined}
        />
      )
    case 'lookup':
      return <LookupField value={value} options={options} disabled={disabled} loading={loading} placeholder={placeholder}
        onSearch={onLookupSearch} onMore={onLookupMore} hasMore={lookupHasMore}
        onSelect={next => {
          const selected = options.find(option => String(option.value) === String(next))
          const id = next ? Number(next) : undefined
          const commit = () => { onChange?.(id); if (selected?.record) onLookupSelect?.(selected.record) }
          if (onLookupChange) onLookupChange(id, selected?.record, commit)
          else commit()
        }} />
    case 'masterDetail':
    case 'subform':
      return <Tag color="blue">子表</Tag>
    case 'divider':
      return <Tag>{field.label}</Tag>
    case 'desc':
      return <span>{getDescriptionContent(props, placeholder ?? '')}</span>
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
