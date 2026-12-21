import { Form } from 'antd'
import type { Rule } from 'antd/es/form'

import type { EntityFieldDTO } from '../../api/entity'
import FieldInput from './FieldInput'
import type { OptionItem } from './useOptions'
import { runtimeFieldType } from './types'

export interface FieldFormItemProps {
  field: EntityFieldDTO
  options?: OptionItem[]
  disabled?: boolean
  label?: string
}

// FieldFormItem 将运行时 FieldInput 接入 antd Form（处理 switch 的 checked 契约）。
export default function FieldFormItem({ field, options, disabled, label }: FieldFormItemProps) {
  const required = !!field.validate_json?.required
  const fieldType = runtimeFieldType(field)
  return (
    <Form.Item
      name={field.field}
      label={label ?? field.label}
      required={required}
      rules={buildFieldRules(field)}
      valuePropName={fieldType === 'switch' ? 'checked' : 'value'}
    >
      <FieldInputBridge field={field} options={options} disabled={disabled} />
    </Form.Item>
  )
}

function FieldInputBridge({
  field,
  value,
  checked,
  onChange,
  options,
  disabled,
}: {
  field: EntityFieldDTO
  value?: unknown
  checked?: boolean
  onChange?: (value: unknown) => void
  options?: OptionItem[]
  disabled?: boolean
}) {
  return (
    <FieldInput
      field={field}
      value={runtimeFieldType(field) === 'switch' ? checked : value}
      onChange={(next) => onChange?.(next)}
      options={options}
      disabled={disabled}
    />
  )
}

function buildFieldRules(field: EntityFieldDTO): Rule[] {
  const rules: Rule[] = []
  const validate = field.validate_json || {}
  const type = runtimeFieldType(field)

  if (validate.required) {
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
  } else if (type === 'phone' || (type === 'input' && validate.format === 'phone')) {
    rules.push({ pattern: /^1[3-9]\d{9}$/, message: '请输入正确的手机号' })
  } else if (type === 'telephone') {
    rules.push({
      pattern: /^[0-9+\-() ]{6,20}$/,
      message: '请输入正确的联系电话',
    })
  }

  if (typeof validate.pattern === 'string' && validate.pattern.trim()) {
    const pattern = compilePattern(validate.pattern)
    if (pattern) {
      rules.push({ pattern, message: `${field.label}格式不正确` })
    }
  }

  const minValue = toFiniteNumber(validate.min_value)
  if (minValue !== undefined) {
    rules.push({ type: 'number', min: minValue, message: `${field.label}不能小于 ${minValue}` })
  }
  const maxValue = toFiniteNumber(validate.max_value)
  if (maxValue !== undefined) {
    rules.push({ type: 'number', max: maxValue, message: `${field.label}不能大于 ${maxValue}` })
  }

  return rules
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
