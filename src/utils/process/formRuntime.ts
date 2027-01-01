import { isFormVisibleField, runtimeFieldType } from '../../components/fields/types'
import type { EntityFieldDTO } from '../../api/entity'
import type { ProcessFormJson, ProcessFormRule } from '../../types/process'
import {
  getFormLayoutDeviceSettings,
  parseFormLayout,
  type FormLayout,
  type FormLayoutDeviceSettings,
} from './formLayout'
import {
  getFormFieldDescriptors,
  getRuleOptions,
  getRuleTitle,
  isRecord,
  isProcessSystemField,
  isRuleRequired,
  resolveRuleFieldType,
} from './formJson'

const runtimeFieldFromRule = (
  rule: ProcessFormRule,
  index: number,
  entityId: number,
): EntityFieldDTO => {
  const field = String(rule.field ?? '')
  const type = resolveRuleFieldType(rule)
  return {
    id: -(index + 1),
    entity_id: entityId,
    field,
    type: type === 'signature' && rule.props?.signature_mode !== 'handwritten' ? 'attachment' : type,
    label: getRuleTitle(rule),
    validate_json: { required: isRuleRequired(rule) },
    options_json: getRuleOptions(rule),
    props_json: {
      ...(rule.props || {}),
      formFieldType: type,
    },
    formula_json: null,
    default_source: '',
    sort: 10000 + index,
    status: 1,
    is_system: false,
  }
}

/** 合并实体字段与递归表单规则元数据，补齐未生成实体列的布局字段。 */
export const mergeFormRuntimeFields = (
  fields: EntityFieldDTO[],
  formJson?: ProcessFormJson,
): EntityFieldDTO[] => {
  if (!formJson) return fields
  const existing = new Map(fields.map((field) => [field.field, field]))
  const entityId = fields[0]?.entity_id || 0
  const allDescriptors = getFormFieldDescriptors(formJson, { includeNonData: true })
  const descriptors = allDescriptors.filter((descriptor) => descriptor.parentFormField)
  const scopedOutFields = new Set(
    allDescriptors
      .filter((descriptor) => !descriptor.parentFormField)
      .map((descriptor) => descriptor.field),
  )
  const result: EntityFieldDTO[] = []
  const seen = new Set<string>()
  descriptors.forEach((descriptor, index) => {
    const field = existing.get(descriptor.field) ||
      runtimeFieldFromRule(descriptor.rule, index, entityId)
    result.push(field)
    seen.add(descriptor.field)
  })
  fields.forEach((field) => {
    if (
      !seen.has(field.field) &&
      !scopedOutFields.has(field.field) &&
      !isProcessSystemField(field.field)
    ) {
      result.push(field)
    }
  })
  return result
}

/** 按完整递归字段集合解析容器布局；非法布局返回 null 以回退扁平表单。 */
export const resolveFormRuntimeLayout = (
  formJson?: ProcessFormJson,
): FormLayout | null => {
  if (!formJson) return null
  const fields = getFormFieldDescriptors(formJson, { includeNonData: true })
    .map((descriptor) => descriptor.field)
  const layout = parseFormLayout(formJson.designer?.layout, fields).layout
  if (!layout) return null
  const formOptions = isRecord(formJson.options.form) ? formJson.options.form : {}
  const rawPosition = String(formOptions.labelPosition || '')
  const fallback: Partial<FormLayoutDeviceSettings> = {
    gap: 12,
    labelWidth: typeof formOptions.labelWidth === 'number' &&
      Number.isFinite(formOptions.labelWidth)
      ? Math.max(60, Math.min(240, formOptions.labelWidth))
      : 120,
    labelPosition: rawPosition === 'right'
      ? 'right'
      : rawPosition === 'top'
        ? 'top'
        : 'left',
  }
  const desktop = getFormLayoutDeviceSettings(layout, 'desktop', fallback)
  return {
    ...layout,
    desktop: {
      gap: desktop.gap,
      labelPosition: desktop.labelPosition,
      labelWidth: desktop.labelWidth,
    },
  }
}

/** 流程计算式控件有表单公式时展示结果，但仍由运行时规则标记为只读。 */
export function isFlowFormVisibleField(field: EntityFieldDTO, formJson?: ProcessFormJson): boolean {
  if (isFormVisibleField(field)) return true
  if (runtimeFieldType(field) !== 'calculate') return false
  const formulas = formJson?.designer?.formulas
  return Array.isArray(formulas) && formulas.some((config) =>
    isRecord(config) && config.target === field.field,
  )
}
