import { Form } from 'antd'
import type { LookupChangeHandler } from '../../hooks/useLookupProtection'
import type { Rule } from 'antd/es/form'

import type { EntityFieldDTO } from '../../api/entity'
import { managedTemporal, temporalDate, temporalBound } from '../../utils/temporalComponent'
import { compareDecimalText, decimalText } from '../../utils/decimal'
import FieldInput from './FieldInput'
import type { OptionItem } from './useOptions'
import { runtimeFieldType } from './types'

export interface FieldFormItemProps {
  field: EntityFieldDTO
  options?: OptionItem[]
  allowedOptions?: string[]
  disabled?: boolean
  previewOnly?: boolean
  instanceId?: number
  label?: string
  required?: boolean
  hint?: string
  loading?: boolean
  onLookupSearch?: (keyword: string) => void
  onLookupMore?: () => void
  lookupHasMore?: boolean
  onLookupSelect?: (record: Record<string, unknown>) => void
  onLookupChange?: LookupChangeHandler
}

// FieldFormItem 将运行时 FieldInput 接入 antd Form（处理 switch 的 checked 契约）。
export default function FieldFormItem({
  field,
  options,
  allowedOptions,
  disabled,
  previewOnly,
  instanceId,
  label,
  required,
  hint,
  loading,
  onLookupSearch,
  onLookupMore,
  lookupHasMore,
  onLookupSelect,
  onLookupChange,
}: FieldFormItemProps) {
  const effectiveRequired = required ?? !!field.validate_json?.required
  const fieldType = runtimeFieldType(field)
  return (
    <>
      <Form.Item
        name={field.field}
        label={label ?? field.label}
        tooltip={typeof field.props_json?.help === 'string' ? field.props_json.help || undefined : undefined}
        required={effectiveRequired}
        rules={buildFieldRules(field, effectiveRequired, allowedOptions)}
        valuePropName={fieldType === 'switch' ? 'checked' : 'value'}
      >
        <FieldInputBridge
          field={field}
          options={options}
          allowedOptions={allowedOptions}
          disabled={disabled}
          previewOnly={previewOnly}
          instanceId={instanceId}
          loading={loading}
          onLookupSearch={onLookupSearch}
          onLookupMore={onLookupMore}
          lookupHasMore={lookupHasMore}
          onLookupSelect={onLookupSelect}
          onLookupChange={onLookupChange}
        />
      </Form.Item>
      {hint && (
        <div className="field-rule-hint" role="status">
          {hint}
        </div>
      )}
    </>
  )
}

function FieldInputBridge({
  field,
  value,
  checked,
  onChange,
  options,
  allowedOptions,
  disabled,
  previewOnly,
  instanceId,
  loading,
  onLookupSearch,
  onLookupMore,
  lookupHasMore,
  onLookupSelect,
  onLookupChange,
}: {
  field: EntityFieldDTO
  value?: unknown
  checked?: boolean
  onChange?: (value: unknown) => void
  options?: OptionItem[]
  allowedOptions?: string[]
  disabled?: boolean
  previewOnly?: boolean
  instanceId?: number
  loading?: boolean
  onLookupSearch?: (keyword: string) => void
  onLookupMore?: () => void
  lookupHasMore?: boolean
  onLookupSelect?: (record: Record<string, unknown>) => void
  onLookupChange?: LookupChangeHandler
}) {
  return (
    <FieldInput
      field={field}
      placeholder={typeof field.props_json?.placeholder === 'string' ? field.props_json.placeholder : field.props_json?.designer_component ? '请输入' + field.label : undefined}
      value={runtimeFieldType(field) === 'switch' ? checked : value}
      onChange={(next) => onChange?.(next)}
      options={options}
      allowedOptions={allowedOptions}
      disabled={disabled}
      previewOnly={previewOnly}
      instanceId={instanceId}
      loading={loading}
      onLookupSearch={onLookupSearch}
      onLookupMore={onLookupMore}
      lookupHasMore={lookupHasMore}
      onLookupSelect={onLookupSelect}
      onLookupChange={onLookupChange}
    />
  )
}

function buildFieldRules(field: EntityFieldDTO, required: boolean, allowedOptions?: string[]): Rule[] {
  const rules: Rule[] = []
  if (managedTemporal(field) && (field.validate_json?.temporal_min || field.validate_json?.temporal_max)) {
    rules.push(({ getFieldsValue }) => ({
      validator: async (_, value: unknown) => {
        if (value == null || value === '') return
        const values = getFieldsValue(true)
        const min = temporalBound(field, 'temporal_min', values)
        const max = temporalBound(field, 'temporal_max', values)
        const kind = field.type === 'datetimerange' ? field.props_json?.range_mode === 'date' ? 'date' : 'datetime' : field.type
        for (const item of Array.isArray(value) ? value : [value]) {
          const parsed = temporalDate(item, kind)
          if (parsed && (min && parsed.isBefore(min) || max && parsed.isAfter(max))) throw new Error('超出允许的日期时间范围')
        }
      },
    }))
  }
  const validate = field.validate_json || {}
  const type = runtimeFieldType(field)

  if (allowedOptions) {
    rules.push({
      validator: async (_, value: unknown) => {
        const selected = Array.isArray(value) ? value : [value]
        if (selected.some(item => item != null && item !== '' && !allowedOptions.includes(String(item)))) {
          throw new Error(`${field.label}的选项已失效，请重新选择`)
        }
      },
    })
  }

  if (required) {
    rules.push({ required: true, message: `${field.label}必填` })
  }

  const minLength = toFiniteNumber(validate.min_length)
  if (minLength !== undefined && minLength >= 0) {
    rules.push({ min: minLength, message: `${field.label}至少输入 ${minLength} 个字符` })
  }
  const maxLength = toFiniteNumber(validate.max_length)
  if (maxLength !== undefined && maxLength >= 0) {
    rules.push({ max: maxLength, message: `${field.label}最多输入 ${maxLength} 个字符` })
  }

  if (type === 'email' || validate.format === 'email') {
    rules.push({ type: 'email', message: '请输入正确的邮箱地址' })
  } else if (type === 'url' || validate.format === 'url') {
    rules.push({ validator: async (_, value: unknown) => {
      if (value == null || value === '') return
      const text = String(value).trim()
      const raw = field.props_json?.designer_component === 'url' && !text.includes(':') ? 'https://' + text : text
      try {
        const parsed = new URL(raw)
        if (!['https:', 'http:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) throw new Error()
      } catch { throw new Error('请输入正确的网址') }
    } })
  } else if (type === 'phone' || (type === 'input' && validate.format === 'phone')) {
    rules.push({ pattern: /^1[3-9]\d{9}$/, message: '请输入正确的手机号' })
  } else if (type === 'telephone') {
    rules.push({
      validator: async (_, value: unknown) => {
        if (value && (!/^[0-9+\-() ]{6,20}$/.test(String(value)) || (String(value).match(/[0-9]/g)?.length || 0) < 6)) throw new Error('请输入正确的联系电话')
      },
      message: '请输入正确的联系电话',
    })
  }

  if (typeof validate.pattern === 'string' && validate.pattern.trim()) {
    const pattern = compilePattern(validate.pattern)
    if (pattern) {
      rules.push({ pattern, message: `${field.label}格式不正确` })
    }
  }

  const minItems = toFiniteNumber(validate.min_items)
  const maxItems = toFiniteNumber(validate.max_items)
  if (minItems !== undefined || maxItems !== undefined) {
    rules.push({ validator: async (_, value: unknown) => {
      const count = Array.isArray(value) ? value.length : 0
      if (minItems !== undefined && count < minItems) throw new Error(`至少选择 ${minItems} 项`)
      if (maxItems !== undefined && maxItems > 0 && count > maxItems) throw new Error(`最多选择 ${maxItems} 项`)
    } })
  }
  const minValue = decimalText(validate.min_value)
  if (minValue !== undefined) {
    rules.push({
      validator: (_, value) => validateDecimalRange(
        value,
        minValue,
        'min',
        `${field.label}不能小于 ${minValue}`,
      ),
    })
  }
  const maxValue = decimalText(validate.max_value)
  if (maxValue !== undefined) {
    rules.push({
      validator: (_, value) => validateDecimalRange(
        value,
        maxValue,
        'max',
        `${field.label}不能大于 ${maxValue}`,
      ),
    })
  }

  return rules
}

function validateDecimalRange(
  value: unknown,
  bound: string,
  kind: 'min' | 'max',
  message: string,
): Promise<void> {
  if (value === undefined || value === null || value === '') return Promise.resolve()
  const comparison = compareDecimalText(value, bound)
  if (comparison === null) return Promise.reject(new Error('必须是数字'))
  if ((kind === 'min' && comparison < 0) || (kind === 'max' && comparison > 0)) {
    return Promise.reject(new Error(message))
  }
  return Promise.resolve()
}

function toFiniteNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function compilePattern(value: string): RegExp | null {
  try {
    return new RegExp(value)
  } catch {
    return null
  }
}
