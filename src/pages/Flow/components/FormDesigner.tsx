import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Input,
  InputNumber,
  Modal,
  Radio,
  Segmented,
  Select,
  Switch,
  Tooltip,
} from 'antd'

import type { EntityFieldDTO, EntityListItem } from '../../../api/entity'
import { fetchAdminEntityDetail } from '../../../api/entity'
import { ENTITY_COMPONENTS } from '../../../components/fields/entityComponents'
import Icon from '../../../components/icons'
import SubtableConfigEditor from '../../../components/entity/SubtableConfigEditor'
import RuleDesigner from '../../../components/design/RuleDesigner'
import type { RuleFieldOption } from '../../../components/design/RuleDesigner'
import FormulaEditor, {
  type FormulaEditorField,
} from '../../../components/design/FormulaEditor'
import type { ProcessFormJson, ProcessFormRule } from '../../../types/process'
import type { DesignRule } from '../../../types/rules'
import type { FormulaConfig, FormulaResultType } from '../../../utils/formula'
import { formulaFieldType } from '../../../utils/formula'
import { decimalText } from '../../../utils/decimal'
import { errorMessage } from '../../../utils/error'
import { hasVisibleDesignOverlay } from '../../../utils/designOverlay'
import { subtableConfigIssues } from '../../../utils/subtableConfig'
import {
  DEFAULT_SOURCE_OPTIONS,
  TEXT_FORMAT_OPTIONS,
} from '../../../utils/fieldConfig'
import {
  FORM_FIELD_META,
  FORM_FIELD_TYPE_OPTIONS,
  FORM_PALETTE,
  collectAllFieldKeys,
  collectFieldSubtreeKeys,
  createFormRule,
  duplicateFormRuleTree,
  findFieldReferences,
  getDescriptionContent,
  getFormFieldDescriptors,
  getRuleDefaultValueSource,
  getRuleField,
  getRuleFixedDefaultValue,
  getRuleOptions,
  getRuleTextFormat,
  getRuleTitle,
  getRuleValidationValue,
  isRecord,
  isRuleRequired,
  normalizeFormJson,
  removeFieldDesignerReferences,
  renameFieldReferences,
  resolveRuleFieldType,
  setRuleDefaultValueSource,
  setRuleFixedDefaultValue,
  setRuleRequired,
  setRuleTextFormat,
  setRuleValidationValue,
  updateRuleFieldType,
  type FormFieldOption,
  type FormFieldType,
} from '../../../utils/process/formJson'
import type {
  FlowFieldReferenceProperty,
  FlowGraphNode,
} from '../../../utils/process/flowDesign'
import { getFlowFieldReferences, toProcessFlowJson } from '../../../utils/process/flowDesign'
import FormLayoutCanvas from './FormLayoutCanvas'
import {
  collectNodeIds,
  createFormLayoutFromFields,
  createLayoutContainerNode,
  createLayoutNodeId,
  duplicateLayoutFields,
  findLayoutNodeByField,
  findLayoutNode,
  getFormLayoutDeviceSettings,
  insertLayoutNode,
  parseFormLayout,
  removeLayoutField,
  renameLayoutField,
  updateLayoutNode,
  updateFormLayoutSettings,
  type FormLayout,
  type FormLayoutNodeType,
} from '../../../utils/process/formLayout'

interface FormDesignerProps {
  initialField?: string | null
  value: ProcessFormJson
  onChange: (next: ProcessFormJson) => void
  flowName: string
  disabled?: boolean
  entities: EntityListItem[]
  flowNodes: FlowGraphNode[]
  onLocateReference?: (
    nodeId: string,
    path: string,
    field: string,
    property?: FlowFieldReferenceProperty,
  ) => void
  onFieldRename?: (oldField: string, newField: string) => void
  onFieldRemove?: (field: string) => void
  onFieldTypeChange?: (field: string, nextType: FormFieldType) => void
}

const FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/

const FORMULA_FIELD_TYPES = new Set<FormFieldType>([
  'input',
  'textarea',
  'select',
  'radio',
  'serial',
  'dataSource',
  'region',
  'number',
  'calculate',
  'lookup',
  'member',
  'department',
  'switch',
  'date',
  'datetime',
])

const mapRuleTree = (
  rules: ProcessFormRule[],
  field: string,
  updater: (rule: ProcessFormRule) => ProcessFormRule,
): ProcessFormRule[] =>
  rules.map((rule) => {
    if (getRuleField(rule) === field) {
      return updater(rule)
    }
    if (rule.children?.length) {
      return { ...rule, children: mapRuleTree(rule.children, field, updater) }
    }
    return rule
  })

const removeRuleTree = (rules: ProcessFormRule[], field: string): ProcessFormRule[] =>
  rules
    .filter((rule) => getRuleField(rule) !== field)
    .map((rule) =>
      rule.children?.length ? { ...rule, children: removeRuleTree(rule.children, field) } : rule,
    )

const insertRuleAfter = (
  rules: ProcessFormRule[],
  field: string,
  nextRule: ProcessFormRule,
): { rules: ProcessFormRule[]; inserted: boolean } => {
  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index]
    if (getRuleField(rule) === field) {
      return {
        rules: [...rules.slice(0, index + 1), nextRule, ...rules.slice(index + 1)],
        inserted: true,
      }
    }
    if (rule.children?.length) {
      const childResult = insertRuleAfter(rule.children, field, nextRule)
      if (childResult.inserted) {
        const nextRules = rules.slice()
        nextRules[index] = { ...rule, children: childResult.rules }
        return { rules: nextRules, inserted: true }
      }
    }
  }
  return { rules, inserted: false }
}

const findRuleByField = (
  rules: ProcessFormRule[],
  field: string | null,
): ProcessFormRule | null => {
  if (!field) return null
  for (const rule of rules) {
    if (getRuleField(rule) === field) return rule
    if (rule.children?.length) {
      const child = findRuleByField(rule.children, field)
      if (child) return child
    }
  }
  return null
}

const createUniqueOptionValue = (options: FormFieldOption[]): string => {
  const used = new Set(options.map((item) => item.value))
  let index = options.length + 1
  while (used.has(`option_${index}`)) index += 1
  return `option_${index}`
}

const toValidationNumber = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : undefined
}

const getRelatedEntityId = (rule: ProcessFormRule): number | null => {
  const props = isRecord(rule.props) ? rule.props : {}
  const rawId = props.related_entity_id
  if (rawId !== undefined && rawId !== null && rawId !== '') {
    const numeric = Number(rawId)
    return Number.isFinite(numeric) && numeric > 0 ? numeric : null
  }
  const formLinkConfig = isRecord(props.formLinkConfig) ? props.formLinkConfig : null
  const relatedForm = formLinkConfig && isRecord(formLinkConfig.relatedForm) ? formLinkConfig.relatedForm : null
  const nestedId = relatedForm?.id
  const numeric = Number(nestedId)
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null
}

function LayoutTitleInput({
  value,
  disabled,
  ariaLabel,
  onCommit,
}: {
  value: string
  disabled: boolean
  ariaLabel: string
  onCommit: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)

  useEffect(() => {
    setDraft(value)
  }, [value])

  const commit = () => {
    const next = draft.trim()
    if (!next) {
      setDraft(value)
      return
    }
    if (next !== value) onCommit(next)
    setDraft(next)
  }

  return (
    <Input
      aria-label={ariaLabel}
      value={draft}
      disabled={disabled}
      maxLength={80}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onPressEnter={commit}
    />
  )
}

function LayoutWidthInput({
  value,
  disabled,
  onCommit,
}: {
  value: number
  disabled: boolean
  onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState<number | null>(value)

  useEffect(() => {
    setDraft(value)
  }, [value])

  const commit = () => {
    if (draft === null) {
      setDraft(value)
      return
    }
    const next = Math.max(80, Math.min(800, Math.round(draft)))
    setDraft(next)
    if (next !== value) onCommit(next)
  }

  return (
    <InputNumber
      aria-label="列宽"
      min={80}
      max={800}
      step={10}
      precision={0}
      value={draft}
      disabled={disabled}
      onChange={(next) => setDraft(typeof next === 'number' ? next : null)}
      onBlur={commit}
      onPressEnter={commit}
    />
  )
}

/** 表单设计器：左侧控件库、中间画布、右侧属性面板 */
export default function FormDesigner({
  initialField,
  value,
  onChange,
  flowName,
  disabled = false,
  entities,
  flowNodes,
  onLocateReference,
  onFieldRename,
  onFieldRemove,
  onFieldTypeChange,
}: FormDesignerProps) {
  const { modal } = App.useApp()
  const copiedField = useRef<ProcessFormRule | null>(null)
  const [selectedField, setSelectedField] = useState<string | null>(initialField || null)
  useEffect(() => {
    if (initialField) setSelectedField(initialField)
  }, [initialField])
  useEffect(() => {
    if (!initialField) return
    const frame = window.requestAnimationFrame(() => {
      const target = [...document.querySelectorAll<HTMLElement>('[data-form-field]')]
        .find((element) => element.dataset.formField === initialField)
      if (!target) return
      target.classList.add('is-focus-target')
      target.tabIndex = -1
      target.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      target.focus()
      window.setTimeout(() => target.classList.remove('is-focus-target'), 1600)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [initialField])
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [formNameDraft, setFormNameDraft] = useState('')
  const [formDescriptionDraft, setFormDescriptionDraft] = useState('')
  const [formNameEditing, setFormNameEditing] = useState(false)
  const [removalField, setRemovalField] = useState('')
  const [confirmedRemovals, setConfirmedRemovals] = useState<string[]>([])
  const [referencesOpen, setReferencesOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [formulasOpen, setFormulasOpen] = useState(false)
  const [formulaTarget, setFormulaTarget] = useState<string | null>(null)
  const [activeContainerId, setActiveContainerId] = useState<string | null>(null)
  const [layoutHierarchyOpen, setLayoutHierarchyOpen] = useState(false)
  const [designDevice, setDesignDevice] = useState<'desktop' | 'mobile'>('desktop')

  const allFieldKeys = useMemo(() => collectAllFieldKeys(value.rule), [value.rule])
  const recursiveRules = useMemo(() => {
    const result: ProcessFormRule[] = []
    const walk = (rules: ProcessFormRule[]) => {
      rules.forEach((rule) => {
        result.push(rule)
        if (rule.children?.length) walk(rule.children)
      })
    }
    walk(value.rule)
    return result
  }, [value.rule])
  const formLayout = useMemo(
    () => parseFormLayout(value.designer?.layout, allFieldKeys).layout,
    [allFieldKeys, value.designer?.layout],
  )
  const selectedContainer = useMemo(
    () => formLayout && activeContainerId ? findLayoutNode(formLayout, activeContainerId) : null,
    [activeContainerId, formLayout],
  )
  const selectedRule = useMemo(
    () => findRuleByField(value.rule, selectedField),
    [value.rule, selectedField],
  )
  const formTitle = String(value.options.formTitle ?? '').trim() || flowName || '未命名表单'
  const formDescription = String(value.options.description ?? '')
  const linkageRules = (value.designer?.rules || []) as DesignRule[]
  const formFormulas = useMemo(
    () =>
      Array.isArray(value.designer?.formulas)
        ? (value.designer.formulas as FormulaConfig[]).filter((item) =>
            item && typeof item === 'object' && typeof item.expression === 'string',
          )
        : [],
    [value.designer?.formulas],
  )
  const ruleFields = useMemo<RuleFieldOption[]>(
    () =>
      value.rule.flatMap((rule) => {
        const field = getRuleField(rule)
        if (!field) return []
        const fieldType = resolveRuleFieldType(rule)
        const meta = FORM_FIELD_META[fieldType]
        return [{
          value: field,
          label: `${getRuleTitle(rule)} (${field})`,
          type: meta.ruleType,
          lookupEntityId: fieldType === 'lookup' ? getRelatedEntityId(rule) : undefined,
          writable:
            meta.dataField &&
            !['calculate', 'stat', 'serial', 'subform'].includes(fieldType),
        }]
      }),
    [value.rule],
  )
  const formulaFields = useMemo<FormulaEditorField[]>(
    () =>
      value.rule.flatMap((rule) => {
        const field = getRuleField(rule)
        if (!field) return []
        const fieldType = resolveRuleFieldType(rule)
        if (!FORMULA_FIELD_TYPES.has(fieldType)) return []
        return [{
          field,
          label: getRuleTitle(rule),
          type: formulaFieldType(fieldType) as FormulaResultType,
        }]
      }),
    [value.rule],
  )

  useEffect(() => {
    if (selectedField && !allFieldKeys.includes(selectedField)) {
      setSelectedField(null)
    }
  }, [allFieldKeys, selectedField])

  useEffect(() => {
    if (activeContainerId && !collectNodeIds(formLayout).has(activeContainerId)) {
      setActiveContainerId(null)
    }
  }, [activeContainerId, formLayout])

  useEffect(() => {
    setFormNameDraft(String(value.options.formTitle ?? ''))
    setFormDescriptionDraft(String(value.options.description ?? ''))
  }, [value.options.formTitle, value.options.description])

  const referencesFor = (field: string) => {
    const nodes = getFlowFieldReferences(flowNodes, field)
    const others = findFieldReferences(value, toProcessFlowJson(flowNodes, value), field)
      .filter((ref) => !ref.nodeId || !nodes.some((item) => item.nodeId === ref.nodeId &&
        (ref.type === 'permission'
          ? ['permissions', 'approver'].includes(item.property)
          : item.property === 'condition')))
    return [...nodes, ...others]
  }
  const getReferenceLabels = (field: string) => referencesFor(field).map((item) => item.label)

  const updateFormOptions = (patch: Record<string, unknown>) => {
    if (disabled) return
    onChange({
      ...value,
      options: {
        ...value.options,
        ...patch,
      },
    })
  }

  const updateDesktopSettings = (patch: Record<string, unknown>) => {
    if (disabled) return
    onChange({
      ...value,
      options: {
        ...value.options,
        form: {
          ...(isRecord(value.options.form) ? value.options.form : {}),
          ...patch,
        },
      },
      ...(formLayout
        ? {
            designer: {
              ...(value.designer || {}),
              schemaVersion: 1,
              layout: updateFormLayoutSettings(formLayout, { desktop: patch }),
            },
          }
        : {}),
    })
  }

  const updateMobileSettings = (patch: Record<string, unknown>) => {
    if (disabled || !formLayout) return
    updateContainerLayout(updateFormLayoutSettings(formLayout, { mobile: patch }))
  }

  const updateContainerLayout = (nextLayout: FormLayout) => {
    if (disabled) return
    onChange({
      ...value,
      designer: {
        ...(value.designer || {}),
        schemaVersion: 1,
        layout: nextLayout,
      },
    })
  }

  const updateSelectedContainer = (
    updater: Parameters<typeof updateLayoutNode>[2],
  ) => {
    if (disabled || !formLayout || !activeContainerId) return
    updateContainerLayout(updateLayoutNode(formLayout, activeContainerId, updater))
  }

  const addContainerSection = () => {
    updateSelectedContainer((node) => {
      if ((node.type !== 'tabs' && node.type !== 'steps') || !formLayout) return node
      const id = createLayoutNodeId(formLayout, 'layout_section')
      return {
        ...node,
        sections: [
          ...node.sections,
          {
            id,
            title: node.type === 'tabs' ? `标签 ${node.sections.length + 1}` : `第 ${node.sections.length + 1} 步`,
            children: [],
          },
        ],
      }
    })
  }

  const removeContainerSection = (sectionId: string) => {
    updateSelectedContainer((node) => {
      if ((node.type !== 'tabs' && node.type !== 'steps') || node.sections.length <= 1) return node
      return { ...node, sections: node.sections.filter((section) => section.id !== sectionId) }
    })
  }

  const addTableColumn = () => {
    updateSelectedContainer((node) => {
      if (node.type !== 'table' || !formLayout) return node
      const id = createLayoutNodeId(formLayout, 'layout_column')
      return {
        ...node,
        columns: [
          ...node.columns,
          {
            id,
            title: `列 ${node.columns.length + 1}`,
            width: 240,
            children: [],
          },
        ],
      }
    })
  }

  const removeTableColumn = (columnId: string) => {
    updateSelectedContainer((node) => {
      if (node.type !== 'table' || node.columns.length <= 1) return node
      return { ...node, columns: node.columns.filter((column) => column.id !== columnId) }
    })
  }

  const enableContainerLayout = () => {
    if (disabled) return
    const fieldKeys = getFormFieldDescriptors(value, { includeNonData: true })
      .filter((descriptor) => descriptor.parentFormField)
      .map((descriptor) => descriptor.field)
    updateContainerLayout(createFormLayoutFromFields(fieldKeys))
    setActiveContainerId(null)
    setSelectedField(null)
  }

  const addContainer = (type: Exclude<FormLayoutNodeType, 'field'>) => {
    if (disabled || !formLayout) return
    const node = createLayoutContainerNode(type, formLayout)
    updateContainerLayout(insertLayoutNode(formLayout, node, activeContainerId))
  }

  const updateFormFormulas = (nextFormulas: FormulaConfig[]) => {
    if (disabled) return
    onChange({
      ...value,
      designer: {
        ...(value.designer || {}),
        schemaVersion: 1,
        formulas: nextFormulas,
      },
    })
  }

  const addField = (
    type: FormFieldType,
    atIndex?: number,
    containerId: string | null = activeContainerId,
  ) => {
    if (disabled) return
    const nextRule = createFormRule(type, collectAllFieldKeys(value.rule))
    const component = ENTITY_COMPONENTS.find(item => item.key === (type === 'phone' ? 'mobile' : type))
    if (component?.type && ['richtext', 'signature', 'region', 'date', 'time', 'datetime', 'datetimerange', 'member', 'department', 'attachment'].includes(type)) {
      nextRule.props = { ...nextRule.props, ...component.props, designer_component: component.key,
        ...(type === 'member' || type === 'department' ? { multiple: false } : {}) }
    }
    const nextField = getRuleField(nextRule)
    const nextRules = value.rule.slice()
    const index =
      atIndex === undefined || atIndex < 0 || atIndex > nextRules.length
        ? nextRules.length
        : atIndex
    nextRules.splice(index, 0, nextRule)
    if (formLayout && nextField) {
      const nextLayout = insertLayoutNode(
        formLayout,
        {
          id: createLayoutNodeId(formLayout, 'layout_field'),
          type: 'field',
          field: nextField,
        },
        containerId,
      )
      onChange({
        ...value,
        rule: nextRules,
        designer: {
          ...(value.designer || {}),
          schemaVersion: 1,
          layout: nextLayout,
        },
      })
    } else {
      onChange({ ...value, rule: nextRules })
    }
    setSelectedField(nextField)
  }

  const updateRule = (field: string, updater: (rule: ProcessFormRule) => ProcessFormRule) => {
    if (disabled) return
    onChange({
      ...value,
      rule: mapRuleTree(value.rule, field, updater),
    })
  }

  const applyRename = (oldField: string, rawNewField: string) => {
    if (disabled || oldField === rawNewField) return
    const nextForm = mapRuleTree(value.rule, oldField, (rule) => ({
      ...rule,
      field: rawNewField,
    }))
    const rewritten = renameFieldReferences(
      { ...value, rule: nextForm },
      [],
      oldField,
      rawNewField,
    ).formJson
    onFieldRename?.(oldField, rawNewField)
    const normalized = normalizeFormJson(rewritten)
    onChange(
      formLayout
        ? {
            ...normalized,
            designer: {
              ...(normalized.designer || {}),
              schemaVersion: 1,
              layout: renameLayoutField(formLayout, oldField, rawNewField),
            },
          }
        : normalized,
    )
    setSelectedField(rawNewField)
  }

  const applyDelete = (field: string) => {
    if (disabled) return
    const subtreeFields = collectFieldSubtreeKeys(value.rule, field)
    let nextLayout = formLayout
    subtreeFields.forEach((subtreeField) => {
      if (nextLayout) nextLayout = removeLayoutField(nextLayout, subtreeField)
    })
    let cleaned = value
    subtreeFields.forEach((subtreeField) => {
      cleaned = removeFieldDesignerReferences(cleaned, subtreeField)
    })
    onChange({
      ...cleaned,
      rule: removeRuleTree(cleaned.rule, field),
      ...(nextLayout
        ? {
            designer: {
              ...(cleaned.designer || {}),
              schemaVersion: 1,
              layout: nextLayout,
            },
          }
        : {}),
    })
    subtreeFields.forEach((subtreeField) => {
      onFieldRemove?.(subtreeField)
    })
    if (selectedField && subtreeFields.includes(selectedField)) {
      setSelectedField(null)
    }
  }

  const deletionImpacts = (field: string) =>
    collectFieldSubtreeKeys(value.rule, field).flatMap((key) =>
      referencesFor(key).map((ref, index) => ({
        id: JSON.stringify([key, index, ref]),
        field: key,
        ref,
        permission: 'property' in ref && ref.property === 'permissions',
        mapping: 'property' in ref && ref.property === 'mapping',
      })),
    )
  const impacts = removalField ? deletionImpacts(removalField) : []
  const permissions = impacts.filter((item) => item.permission)
  const mappings = impacts.filter((item) => item.mapping)
  const critical = impacts.filter((item) => !item.permission && !item.mapping)
  const canRemove = !disabled && !mappings.length &&
    critical.every(({ id }) => confirmedRemovals.includes(id))

  const handleDeleteField = (field: string) => {
    if (disabled) return
    if (!deletionImpacts(field).length) {
      applyDelete(field)
      return
    }
    setConfirmedRemovals([])
    setRemovalField(field)
  }

  const handleTypeChange = (field: string, nextType: FormFieldType) => {
    if (disabled) return
    const refs = getReferenceLabels(field)
    const apply = () => {
      updateRule(field, (rule) => updateRuleFieldType(rule, nextType))
      onFieldTypeChange?.(field, nextType)
    }
    if (!refs.length) {
      apply()
      return
    }
    modal.confirm({
      title: '修改控件类型',
      content: `该字段被以下位置引用：${refs.join('；')}。修改类型后会重置不兼容的条件运算符/值与审批人字段引用。`,
      okText: '修改并重置引用',
      cancelText: '取消',
      onOk: apply,
    })
  }

  const duplicateField = (rule: ProcessFormRule) => {
    if (disabled) return
    const field = getRuleField(rule)
    const duplicated = duplicateFormRuleTree(rule, collectAllFieldKeys(value.rule))
    const nextRule = duplicated.rule
    const inserted = insertRuleAfter(value.rule, field, nextRule)
    if (!inserted.inserted) return
    const nextRules = inserted.rules
    const nextField = duplicated.fieldMap.get(field) || getRuleField(nextRule)
    if (formLayout && nextField) {
      const usedIds = collectNodeIds(formLayout)
      let nextIdIndex = usedIds.size + 1
      const createDuplicateNodeId = () => {
        let id = `layout_field_${nextIdIndex}`
        while (usedIds.has(id)) {
          nextIdIndex += 1
          id = `layout_field_${nextIdIndex}`
        }
        usedIds.add(id)
        nextIdIndex += 1
        return id
      }
      onChange({
        ...value,
        rule: nextRules,
        designer: {
          ...(value.designer || {}),
          schemaVersion: 1,
          layout: duplicateLayoutFields(
            formLayout,
            duplicated.fieldMap,
            createDuplicateNodeId,
          ),
        },
      })
    } else {
      onChange({ ...value, rule: nextRules })
    }
    setSelectedField(nextField)
  }

  useEffect(() => {
    if (disabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey ||
        event.shiftKey || hasVisibleDesignOverlay()) return
      if (event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, select, [contenteditable="true"]')) return
      const key = event.key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        if (key === 'v' && copiedField.current) {
          event.preventDefault()
          if (!allFieldKeys.includes(getRuleField(copiedField.current))) {
            modal.info({ title: '原字段已删除或改名，请重新选择要复制的字段' })
            return
          }
          duplicateField(copiedField.current)
        } else if (selectedRule && key === 'c' && !window.getSelection()?.toString()) {
          event.preventDefault()
          copiedField.current = structuredClone(selectedRule)
        } else if (selectedRule && key === 'd') {
          event.preventDefault()
          duplicateField(selectedRule)
        }
      } else if (selectedField && (key === 'delete' || key === 'backspace')) {
        event.preventDefault()
        handleDeleteField(selectedField)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const moveField = (field: string, direction: -1 | 1) => {
    if (disabled || formLayout) return
    const index = value.rule.findIndex((item) => getRuleField(item) === field)
    const target = index + direction
    if (index < 0 || target < 0 || target >= value.rule.length) return
    const nextRules = value.rule.slice()
    const [moved] = nextRules.splice(index, 1)
    nextRules.splice(target, 0, moved)
    onChange({ ...value, rule: nextRules })
  }

  const reorderFieldTo = (sourceIndex: number, targetIndex: number) => {
    if (disabled || formLayout || sourceIndex === targetIndex) return
    const nextRules = value.rule.slice()
    const [moved] = nextRules.splice(sourceIndex, 1)
    const adjusted = sourceIndex < targetIndex ? targetIndex - 1 : targetIndex
    nextRules.splice(Math.max(0, Math.min(adjusted, nextRules.length)), 0, moved)
    onChange({ ...value, rule: nextRules })
  }

  const handleDropAt = (targetIndex: number, event: DragEvent<HTMLElement>) => {
    if (disabled) return
    event.preventDefault()
    const paletteType = event.dataTransfer.getData('application/x-form-field-type')
    if (paletteType) {
      const matching = FORM_PALETTE.flatMap((group) => group.items).find(
        (item) => item.type === paletteType,
      )
      if (matching) addField(matching.type, targetIndex)
      return
    }
    if (dragIndex !== null) {
      reorderFieldTo(dragIndex, targetIndex)
      setDragIndex(null)
    }
  }

  const commitFormName = () => {
    if (disabled) return
    const nextTitle = formNameDraft.trim()
    if (nextTitle === String(value.options.formTitle ?? '').trim()) {
      setFormNameEditing(false)
      return
    }
    updateFormOptions({ formTitle: nextTitle })
    setFormNameEditing(false)
  }

  const selectedRefs = selectedField ? referencesFor(selectedField) : []
  const refsForSelected = selectedRefs.map((item) => item.label)
  const labelWidth = Number(value.options.form?.labelWidth) || 120
  const labelPosition = String(value.options.form?.labelPosition || 'left')
  const desktopSettings = getFormLayoutDeviceSettings(formLayout, 'desktop', {
    gap: 12,
    labelWidth,
    labelPosition:
      labelPosition === 'right' || labelPosition === 'top' ? labelPosition : 'left',
  })
  const mobileSettings = getFormLayoutDeviceSettings(formLayout, 'mobile', desktopSettings)
  const selectedFieldLayoutNode = selectedField && formLayout
    ? findLayoutNodeByField(formLayout, selectedField)
    : null
  const selectedFormulaTarget =
    formulaTarget && formulaFields.some((field) => field.field === formulaTarget)
      ? formulaTarget
      : formFormulas.find((item) =>
          formulaFields.some((field) => field.field === item.target),
        )?.target || formulaFields[0]?.field || null
  const selectedFormulaField = formulaFields.find(
    (field) => field.field === selectedFormulaTarget,
  )
  const selectedFormula = formFormulas.find(
    (item) => item.target === selectedFormulaTarget,
  )
  const formulaValue: FormulaConfig = selectedFormula || {
    target: selectedFormulaTarget || undefined,
    expression: '',
    result_type: selectedFormulaField?.type as FormulaResultType | undefined,
    scale: selectedFormulaField?.type === 'number' ? 2 : undefined,
    null_policy: 'propagate',
    formula_version: 1,
  }

  return (
    <div className="fd-shell">
      {removalField && <Modal
        open
        title={`删除字段 · ${removalField}`}
        okText="删除并清理"
        cancelText="取消"
        okButtonProps={{ danger: true, disabled: !canRemove }}
        onCancel={() => setRemovalField('')}
        onOk={() => {
          if (!canRemove || !removalField) return
          applyDelete(removalField)
          setRemovalField('')
        }}
      >
        {permissions.length > 0 && <>
          <strong>以下权限将随字段一起清理</strong>
          <ul>
            {permissions.map(({ id, field, ref }) => (
              <li key={id}>{field} · {ref.label} {'detail' in ref && ref.detail}</li>
            ))}
          </ul>
        </>}
        {mappings.length > 0 && <>
          <Alert type="warning" showIcon message="请先在对应节点替换或移除字段映射，再删除字段" />
          {mappings.map(({ id, field, ref }) => (
            <div key={id}>
              {field} · {ref.label} {'detail' in ref && ref.detail}
              {onLocateReference && 'path' in ref && (
                <Button type="link" onClick={() => {
                  setRemovalField('')
                  onLocateReference(
                    ref.nodeId,
                    ref.path,
                    field,
                    'property' in ref ? ref.property : undefined,
                  )
                }}>定位配置</Button>
              )}
            </div>
          ))}
        </>}
        {critical.length > 0 && <>
          <p>请逐项确认要移除的配置。需要保留时，请取消并先替换引用字段。</p>
          {critical.map(({ id, field, ref }) => (
            <div key={id} style={{ marginBlock: 8 }}>
              <Checkbox
                checked={confirmedRemovals.includes(id)}
                onChange={({ target }) => setConfirmedRemovals((previous) =>
                  target.checked ? [...previous, id] : previous.filter((item) => item !== id))}
              >
                移除 {field} · {ref.label} {'detail' in ref && ref.detail}
              </Checkbox>
            </div>
          ))}
        </>}
      </Modal>}
      <aside className="fd-palette">
        <div className="fd-palette-title">表单控件</div>
        <div className="fd-palette-scroll">
          {FORM_PALETTE.map((group) => (
            <section key={group.title} className="fd-palette-group">
              <div className="fd-palette-group-title">{group.title}</div>
              <div className="fd-palette-grid">
                {group.items.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    className="fd-palette-item"
                    draggable={!disabled}
                    disabled={disabled}
                    title={item.description}
                    aria-label={`添加${item.label}`}
                    onClick={() => addField(item.type)}
                    onDragStart={(event) => {
                      if (disabled) return
                      event.dataTransfer.setData('application/x-form-field-type', item.type)
                      event.dataTransfer.effectAllowed = 'copy'
                    }}
                  >
                    <Icon name={item.icon} size={17} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </aside>

      <main className="fd-canvas-wrap">
        <div className="fd-canvas-toolbar">
          <span>点击或拖拽左侧控件添加到表单</span>
          <span className="fd-canvas-count">共 {value.rule.length} 个字段</span>
          <span className="fd-canvas-count">联动规则 {linkageRules.length} 条</span>
          <span className="fd-canvas-count">公式 {formFormulas.length} 条</span>
          {formLayout ? (
            <>
              <Segmented
                size="small"
                aria-label="设计终端预览"
                value={designDevice}
                options={[
                  { value: 'desktop', label: '桌面' },
                  { value: 'mobile', label: '手机' },
                ]}
                onChange={(next) => setDesignDevice(next as 'desktop' | 'mobile')}
              />
              <Select
                size="small"
                aria-label="添加布局容器"
                placeholder="添加容器"
                value={null}
                style={{ width: 130 }}
                disabled={disabled}
                options={[
                  { value: 'grid', label: '栅格（24 列）' },
                  { value: 'group', label: '分组' },
                  { value: 'collapse', label: '折叠面板' },
                  { value: 'tabs', label: '标签页' },
                  { value: 'steps', label: '分步骤' },
                  { value: 'table', label: '表格布局' },
                ]}
                onChange={(value) => {
                  if (value) addContainer(value as Exclude<FormLayoutNodeType, 'field'>)
                }}
              />
              <Button
                size="small"
                onClick={() => setLayoutHierarchyOpen((current) => !current)}
              >
                {layoutHierarchyOpen ? '隐藏层级树' : '层级树'}
              </Button>
            </>
          ) : (
            <Button size="small" disabled={disabled} onClick={enableContainerLayout}>
              启用容器布局
            </Button>
          )}
          <Button size="small" onClick={() => setRulesOpen(true)}>
            联动规则
          </Button>
          <Button size="small" onClick={() => setFormulasOpen(true)}>
            表单公式
          </Button>
        </div>
        <div className="fd-canvas-scroll">
          <div className="fd-paper" onClick={() => setSelectedField(null)}>
            <div className="fd-form-header">
              {formNameEditing && !disabled ? (
                <Input
                  className="fd-form-title-input"
                  autoFocus
                  value={formNameDraft}
                  placeholder="表单标题"
                  onChange={(event) => setFormNameDraft(event.target.value)}
                  onBlur={commitFormName}
                  onPressEnter={commitFormName}
                  onClick={(event) => event.stopPropagation()}
                />
              ) : (
                <h2
                  className="fd-form-title"
                  onClick={(event) => {
                    event.stopPropagation()
                    if (!disabled) setFormNameEditing(true)
                  }}
                >
                  {formTitle}
                </h2>
              )}
              <p className="fd-form-desc">{formDescription || '在右侧表单设置中填写表单说明'}</p>
            </div>

            {formLayout ? (
              <FormLayoutCanvas
                layout={formLayout}
                rules={recursiveRules}
                disabled={disabled}
                device={designDevice}
                selectedField={selectedField}
                activeContainerId={activeContainerId}
                showHierarchy={layoutHierarchyOpen}
                onChange={updateContainerLayout}
                onSelectField={setSelectedField}
                onSelectContainer={setActiveContainerId}
                onDeleteField={(rule) => {
                  const field = getRuleField(rule)
                  if (field) handleDeleteField(field)
                }}
                onDuplicateField={duplicateField}
                onAddField={(fieldType, containerId) => {
                  const item = FORM_PALETTE
                    .flatMap((group) => group.items)
                    .find((candidate) => candidate.type === fieldType)
                  if (item) addField(item.type, undefined, containerId)
                }}
                renderPreview={(rule) => <FieldPreview rule={rule} entities={entities} />}
              />
            ) : (
            <div
              className={`fd-field-list${value.rule.length === 0 ? ' is-empty' : ''}`}
              onDragOver={(event) => {
                if (!disabled) event.preventDefault()
              }}
              onDrop={(event) => handleDropAt(value.rule.length, event)}
            >
              {value.rule.length === 0 && (
                <div className="fd-empty">
                  <Icon name="description" size={28} />
                  <span>暂无字段，点击左侧控件开始设计表单</span>
                </div>
              )}
              {value.rule.map((rule, index) => {
                const field = getRuleField(rule)
                const fieldType = resolveRuleFieldType(rule)
                const meta = FORM_FIELD_META[fieldType]
                const selected = selectedField === field
                return (
                  <div
                    key={`${field}-${index}`}
                    data-form-field={field}
                    className={`fd-field-row${selected ? ' is-active' : ''}${disabled ? ' is-readonly' : ''}`}
                    draggable={!disabled}
                    onClick={(event) => {
                      event.stopPropagation()
                      setSelectedField(field)
                    }}
                    onDragStart={(event) => {
                      if (disabled) return
                      event.stopPropagation()
                      setDragIndex(index)
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData('text/plain', String(index))
                    }}
                    onDragEnd={() => setDragIndex(null)}
                    onDragOver={(event) => {
                      if (!disabled) event.preventDefault()
                    }}
                    onDrop={(event) => {
                      event.stopPropagation()
                      handleDropAt(index, event)
                    }}
                  >
                    <div className="fd-field-tools">
                      <Tooltip title="上移">
                        <Button
                          type="text"
                          size="small"
                          disabled={disabled || index === 0}
                          icon={<Icon name="arrow_drop_up" size={15} />}
                          aria-label={`上移${getRuleTitle(rule)}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            moveField(field, -1)
                          }}
                        />
                      </Tooltip>
                      <Tooltip title="下移">
                        <Button
                          type="text"
                          size="small"
                          disabled={disabled || index === value.rule.length - 1}
                          icon={<Icon name="arrow_drop_down" size={15} />}
                          aria-label={`下移${getRuleTitle(rule)}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            moveField(field, 1)
                          }}
                        />
                      </Tooltip>
                      <Tooltip title="复制">
                        <Button
                          type="text"
                          size="small"
                          disabled={disabled}
                          icon={<Icon name="link" size={14} />}
                          aria-label={`复制${getRuleTitle(rule)}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            duplicateField(rule)
                          }}
                        />
                      </Tooltip>
                      <Tooltip title="删除">
                        <Button
                          type="text"
                          size="small"
                          danger
                          disabled={disabled}
                          icon={<Icon name="delete" size={14} />}
                          aria-label={`删除${getRuleTitle(rule)}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            handleDeleteField(field)
                          }}
                        />
                      </Tooltip>
                    </div>
                    {fieldType === 'divider' ? (
                      <div className="fd-divider-preview">
                        <span>{getRuleTitle(rule)}</span>
                      </div>
                    ) : fieldType === 'desc' ? (
                      <div className="fd-desc-preview">
                        <div className="fd-desc-preview-title">{getRuleTitle(rule)}</div>
                        <div className="fd-desc-preview-body">
                          {getDescriptionContent(rule.props, '请填写说明文字')}
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="fd-field-label-row">
                          <span className="fd-field-label">
                            {isRuleRequired(rule) && <span className="fd-required">*</span>}
                            {getRuleTitle(rule)}
                          </span>
                          <span className="fd-field-key">{field}</span>
                        </div>
                        <div className="fd-field-control" onClick={(event) => event.stopPropagation()}>
                          <FieldPreview rule={rule} entities={entities} />
                        </div>
                        {!meta.dataField && <div className="fd-field-hint">展示类控件，不生成实体字段</div>}
                      </>
                    )}
                  </div>
                )
              })}
              {value.rule.length > 0 && !disabled && (
                <div
                  className="fd-drop-tail"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => handleDropAt(value.rule.length, event)}
                >
                  拖拽控件到此处追加
                </div>
              )}
            </div>
            )}
          </div>
        </div>
      </main>

      <aside className="fd-props">
        <div className="fd-props-head">
          {selectedRule ? '字段属性' : selectedContainer ? '容器属性' : '表单设置'}
          {selectedRule && (
            <span className="fd-props-type">
              {FORM_FIELD_META[resolveRuleFieldType(selectedRule)].label}
            </span>
          )}
          {selectedContainer && !selectedRule && (
            <span className="fd-props-type">{selectedContainer.type}</span>
          )}
        </div>
        <div className="fd-props-body">
          {!selectedRule && selectedContainer && (
            <div className="fd-form-settings">
              {formLayout && (
                <div className="fd-prop-item">
                  <label className="fd-prop-label">手机列宽</label>
                  <InputNumber
                    min={1}
                    max={mobileSettings.columns}
                    precision={0}
                    style={{ width: '100%' }}
                    disabled={disabled}
                    value={selectedContainer.mobileSpan ?? mobileSettings.columns}
                    onChange={(next) => {
                      if (next === null) return
                      const mobileSpan = Math.max(
                        1,
                        Math.min(mobileSettings.columns, Math.round(Number(next))),
                      )
                      updateSelectedContainer((node) => ({ ...node, mobileSpan }))
                    }}
                  />
                  <div className="fd-prop-hint">
                    当前手机布局为 {mobileSettings.columns} 列
                  </div>
                </div>
              )}
              {(selectedContainer.type === 'group' || selectedContainer.type === 'collapse') && (
                <div className="fd-prop-item">
                  <label className="fd-prop-label">容器标题</label>
                  <LayoutTitleInput
                    ariaLabel="容器标题"
                    value={selectedContainer.title}
                    disabled={disabled}
                    onCommit={(title) => {
                      updateSelectedContainer((node) =>
                        node.type === 'group' || node.type === 'collapse'
                          ? { ...node, title }
                          : node,
                      )
                    }}
                  />
                </div>
              )}
              {selectedContainer.type === 'collapse' && (
                <div className="fd-prop-item">
                  <label className="fd-prop-label">默认展开</label>
                  <Switch
                    disabled={disabled}
                    checked={selectedContainer.defaultOpen}
                    onChange={(defaultOpen) => {
                      updateSelectedContainer((node) =>
                        node.type === 'collapse' ? { ...node, defaultOpen } : node,
                      )
                    }}
                  />
                </div>
              )}
              {(selectedContainer.type === 'tabs' || selectedContainer.type === 'steps') && (
                <div className="fd-prop-item">
                  <label className="fd-prop-label">
                    {selectedContainer.type === 'tabs' ? '标签分区' : '步骤分区'}
                  </label>
                  <div className="fd-container-config-list">
                    {selectedContainer.sections.map((section) => (
                      <div className="fd-container-config-row" key={section.id}>
                        <LayoutTitleInput
                          ariaLabel={`${selectedContainer.type === 'tabs' ? '标签' : '步骤'}标题`}
                          value={section.title}
                          disabled={disabled}
                          onCommit={(title) => {
                            updateSelectedContainer((node) => {
                              if (node.type !== 'tabs' && node.type !== 'steps') return node
                              return {
                                ...node,
                                sections: node.sections.map((item) =>
                                  item.id === section.id ? { ...item, title } : item,
                                ),
                              }
                            })
                          }}
                        />
                        <Button
                          danger
                          disabled={disabled || selectedContainer.sections.length <= 1}
                          onClick={() => removeContainerSection(section.id)}
                        >
                          删除
                        </Button>
                      </div>
                    ))}
                  </div>
                  <Button
                    block
                    disabled={disabled}
                    onClick={addContainerSection}
                  >
                    添加{selectedContainer.type === 'tabs' ? '标签' : '步骤'}
                  </Button>
                </div>
              )}
              {selectedContainer.type === 'table' && (
                <div className="fd-prop-item">
                  <label className="fd-prop-label">表格列</label>
                  <div className="fd-container-config-list">
                    {selectedContainer.columns.map((column) => (
                      <div className="fd-container-config-row is-table" key={column.id}>
                        <LayoutTitleInput
                          ariaLabel="列标题"
                          value={column.title}
                          disabled={disabled}
                          onCommit={(title) => {
                            updateSelectedContainer((node) => {
                              if (node.type !== 'table') return node
                              return {
                                ...node,
                                columns: node.columns.map((item) =>
                                  item.id === column.id ? { ...item, title } : item,
                                ),
                              }
                            })
                          }}
                        />
                        <LayoutWidthInput
                          value={column.width}
                          disabled={disabled}
                          onCommit={(width) => {
                            updateSelectedContainer((node) => {
                              if (node.type !== 'table') return node
                              return {
                                ...node,
                                columns: node.columns.map((item) =>
                                  item.id === column.id
                                    ? { ...item, width }
                                    : item,
                                ),
                              }
                            })
                          }}
                        />
                        <Button
                          danger
                          disabled={disabled || selectedContainer.columns.length <= 1}
                          onClick={() => removeTableColumn(column.id)}
                        >
                          删除
                        </Button>
                      </div>
                    ))}
                  </div>
                  <Button block disabled={disabled} onClick={addTableColumn}>
                    添加列
                  </Button>
                </div>
              )}
              {selectedContainer.type === 'grid' && (
                <Alert
                  type="info"
                  showIcon
                  message="栅格容器"
                  description="将字段或其他容器拖入后，可在画布中拖动节点边缘调整 1 到 24 列的栅格宽度。"
                />
              )}
            </div>
          )}
          {!selectedRule && !selectedContainer && (
            <div className="fd-form-settings">
              <div className="fd-prop-item">
                <label className="fd-prop-label">表单标题</label>
                <Input
                  value={formNameDraft}
                  disabled={disabled}
                  placeholder={`默认使用流程名称：${flowName || '未命名流程'}`}
                  maxLength={80}
                  onChange={(event) => setFormNameDraft(event.target.value)}
                  onBlur={commitFormName}
                  onPressEnter={commitFormName}
                />
                <div className="fd-prop-hint">留空时显示流程名称</div>
              </div>
              <div className="fd-prop-item">
                <label className="fd-prop-label">表单说明</label>
                <Input.TextArea
                  rows={4}
                  value={formDescriptionDraft}
                  disabled={disabled}
                  placeholder="说明表单用途、填写要求等"
                  onChange={(event) => setFormDescriptionDraft(event.target.value)}
                  onBlur={() => updateFormOptions({ description: formDescriptionDraft })}
                />
              </div>
              <div className="fd-prop-grid">
                <div className="fd-prop-item">
                  <label className="fd-prop-label">标签宽度</label>
                  <InputNumber
                    min={60}
                    max={240}
                    step={10}
                    style={{ width: '100%' }}
                    disabled={disabled}
                    value={formLayout ? desktopSettings.labelWidth : labelWidth}
                    onChange={(next) => {
                      if (next !== null) updateDesktopSettings({ labelWidth: Number(next) })
                    }}
                  />
                </div>
                <div className="fd-prop-item">
                  <label className="fd-prop-label">标签位置</label>
                  <Select
                    style={{ width: '100%' }}
                    disabled={disabled}
                    value={formLayout ? desktopSettings.labelPosition : labelPosition}
                    options={[
                      { value: 'left', label: '左对齐' },
                      { value: 'right', label: '右对齐' },
                      { value: 'top', label: '顶部对齐' },
                    ]}
                    onChange={(next) => updateDesktopSettings({ labelPosition: next })}
                  />
                </div>
              </div>
              {formLayout && (
                <>
                  <div className="fd-prop-grid">
                    <div className="fd-prop-item">
                      <label className="fd-prop-label">桌面间距</label>
                      <InputNumber
                        min={0}
                        max={48}
                        precision={0}
                        style={{ width: '100%' }}
                        disabled={disabled}
                        value={desktopSettings.gap}
                        onChange={(next) => {
                          if (next !== null) updateDesktopSettings({ gap: Number(next) })
                        }}
                      />
                    </div>
                  </div>
                  <div
                    className="fd-prop-label"
                    style={{ marginTop: 14 }}
                  >
                    手机布局
                  </div>
                  <div className="fd-prop-grid">
                    <div className="fd-prop-item">
                      <label className="fd-prop-label">手机列数</label>
                      <InputNumber
                        min={1}
                        max={4}
                        precision={0}
                        style={{ width: '100%' }}
                        disabled={disabled}
                        value={mobileSettings.columns}
                        onChange={(next) => {
                          if (next !== null) {
                            updateMobileSettings({
                              columns: Math.max(1, Math.min(4, Math.round(Number(next)))),
                            })
                          }
                        }}
                      />
                    </div>
                    <div className="fd-prop-item">
                      <label className="fd-prop-label">手机间距</label>
                      <InputNumber
                        min={0}
                        max={48}
                        precision={0}
                        style={{ width: '100%' }}
                        disabled={disabled}
                        value={mobileSettings.gap}
                        onChange={(next) => {
                          if (next !== null) {
                            updateMobileSettings({
                              gap: Math.max(0, Math.min(48, Math.round(Number(next)))),
                            })
                          }
                        }}
                      />
                    </div>
                    <div className="fd-prop-item">
                      <label className="fd-prop-label">手机标题宽度</label>
                      <InputNumber
                        min={60}
                        max={240}
                        step={10}
                        style={{ width: '100%' }}
                        disabled={disabled}
                        value={mobileSettings.labelWidth}
                        onChange={(next) => {
                          if (next !== null) {
                            updateMobileSettings({
                              labelWidth: Math.max(60, Math.min(240, Math.round(Number(next)))),
                            })
                          }
                        }}
                      />
                    </div>
                    <div className="fd-prop-item">
                      <label className="fd-prop-label">手机标题位置</label>
                      <Select
                        style={{ width: '100%' }}
                        disabled={disabled}
                        value={mobileSettings.labelPosition}
                        options={[
                          { value: 'left', label: '左对齐' },
                          { value: 'right', label: '右对齐' },
                          { value: 'top', label: '顶部对齐' },
                        ]}
                        onChange={(next) => updateMobileSettings({ labelPosition: next })}
                      />
                    </div>
                  </div>
                </>
              )}
              <Alert
                type="info"
                showIcon
                message="字段引用自动联动"
                description="改名会同步更新引用。删除前可检查受影响的权限，并逐项确认移除条件、审批人来源和公式等配置。"
              />
            </div>
          )}
          {selectedRule && selectedField && (
            <>
              {formLayout && selectedFieldLayoutNode && (
                <div className="fd-form-settings">
                  <div className="fd-prop-item">
                    <label className="fd-prop-label">手机列宽</label>
                    <InputNumber
                      min={1}
                      max={mobileSettings.columns}
                      precision={0}
                      style={{ width: '100%' }}
                      disabled={disabled}
                      value={selectedFieldLayoutNode.mobileSpan ?? mobileSettings.columns}
                      onChange={(next) => {
                        if (next === null) return
                        const mobileSpan = Math.max(
                          1,
                          Math.min(mobileSettings.columns, Math.round(Number(next))),
                        )
                        updateContainerLayout(updateLayoutNode(
                          formLayout,
                          selectedFieldLayoutNode.id,
                          (node) => ({ ...node, mobileSpan }),
                        ))
                      }}
                    />
                    <div className="fd-prop-hint">
                      当前手机布局为 {mobileSettings.columns} 列
                    </div>
                  </div>
                </div>
              )}
              {selectedRefs.length > 0 && (
                <Button block onClick={() => setReferencesOpen(true)}>查看字段引用</Button>
              )}
              <FieldProperties
                key={selectedField}
                rule={selectedRule}
                allRules={value.rule}
                entities={entities}
                disabled={disabled}
                references={refsForSelected}
                onUpdate={(nextRule) => updateRule(selectedField, () => nextRule)}
                onRename={(nextField) => applyRename(selectedField, nextField)}
                onDelete={() => handleDeleteField(selectedField)}
                onTypeChange={(nextType) => handleTypeChange(selectedField, nextType)}
              />
            </>
          )}
        </div>
      </aside>
      <Drawer
        title={`字段引用 · ${selectedField || ''}（${selectedRefs.length}）`}
        open={referencesOpen && Boolean(selectedField)}
        onClose={() => setReferencesOpen(false)}
      >
        {selectedRefs.map((ref, index) => (
          <div key={index} style={{ paddingBlock: 12, borderBottom: '1px solid #eee', overflowWrap: 'anywhere' }}>
            <strong>{ref.label}</strong>
            {'path' in ref && <><div>{ref.detail}</div><code>{ref.path}</code></>}
            <div>
              <Button type="link" aria-label={`定位${ref.label}`}
                disabled={Boolean(ref.nodeId && !onLocateReference)}
                onClick={() => {
                  setReferencesOpen(false)
                  if (ref.nodeId) {
                    onLocateReference?.(
                      ref.nodeId,
                      'path' in ref ? ref.path : '',
                      selectedField || '',
                      'property' in ref ? ref.property : undefined,
                    )
                  } else if ('type' in ref) {
                    if (ref.type === 'designerRule') setRulesOpen(true)
                    if (ref.type === 'designerFormula') {
                      setFormulaTarget(ref.targetField || null)
                      setFormulasOpen(true)
                    }
                    if (ref.type === 'displayLogic' && ref.targetField) setSelectedField(ref.targetField)
                  }
                }}
              >定位配置</Button>
            </div>
          </div>
        ))}
      </Drawer>
      <Drawer
        open={rulesOpen}
        width={980}
        title="表单动态联动规则"
        onClose={() => setRulesOpen(false)}
      >
        <Alert
          type="info"
          showIcon
          message="规则随 form_json.designer 保存并进入实例快照"
          description="字段变更时按连接、必填、只读、提示、赋值、清空和选项限制求值；服务端在试填、提交和审批更新时重新复算，不能通过切换条件解除实体强制约束。"
          style={{ marginBottom: 12 }}
        />
        <RuleDesigner
          mode="form"
          fields={ruleFields}
          rules={linkageRules}
          onChange={(nextRules) => {
            if (disabled) return
            onChange({
              ...value,
              designer: {
                ...(value.designer || {}),
                schemaVersion: 1,
                rules: nextRules,
              },
            })
          }}
        />
      </Drawer>
      <Drawer
        open={formulasOpen}
        width={1040}
        title="表单计算公式"
        onClose={() => setFormulasOpen(false)}
      >
        <Alert
          type="info"
          showIcon
          message="表单公式仅作用于当前流程表单"
          description="公式随 form_json.designer 保存并进入实例快照。目标字段在相应节点只读；已由实体公式计算的字段不能重复配置表单公式。"
          style={{ marginBottom: 12 }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <span>目标字段</span>
          <Select
            style={{ width: 320 }}
            value={selectedFormulaTarget}
            disabled={disabled || formulaFields.length === 0}
            placeholder="请选择可计算公式的字段"
            options={formulaFields.map((field) => ({
              value: field.field,
              label: `${field.label} (${field.field})`,
            }))}
            onChange={(next) => setFormulaTarget(next)}
          />
          {selectedFormula && !disabled && (
            <Button
              danger
              onClick={() =>
                updateFormFormulas(
                  formFormulas.filter((item) => item.target !== selectedFormulaTarget),
                )
              }
            >
              移除公式
            </Button>
          )}
        </div>
        {selectedFormulaField ? (
          <FormulaEditor
            value={formulaValue}
            fields={formulaFields}
            targetField={selectedFormulaField.field}
            readOnly={disabled}
            onChange={(next) => {
              const normalized = {
                ...next,
                target: selectedFormulaField.field,
                result_type: selectedFormulaField.type as FormulaResultType,
                formula_version: 1,
              }
              const remaining = formFormulas.filter(
                (item) => item.target !== selectedFormulaField.field,
              )
              updateFormFormulas(
                normalized.expression.trim()
                  ? [...remaining, normalized]
                  : remaining,
              )
            }}
          />
        ) : (
          <Alert
            type="warning"
            showIcon
            message="当前表单没有支持公式的字段"
          />
        )}
      </Drawer>
    </div>
  )
}

function FieldPreview({ rule, entities }: { rule: ProcessFormRule; entities: EntityListItem[] }) {
  const fieldType = resolveRuleFieldType(rule)
  const props = isRecord(rule.props) ? rule.props : {}
  const placeholder = String(props.placeholder || `请输入${getRuleTitle(rule)}`)
  const options = getRuleOptions(rule)

  if (fieldType === 'divider') {
    return (
      <div className="fd-divider-preview">
        <span>{getRuleTitle(rule)}</span>
      </div>
    )
  }
  if (fieldType === 'desc') {
    return (
      <div className="fd-desc-preview">
        <div className="fd-desc-preview-title">{getRuleTitle(rule)}</div>
        <div className="fd-desc-preview-body">
          {getDescriptionContent(props, '请填写说明文字')}
        </div>
      </div>
    )
  }
  if (
    fieldType === 'input' ||
    fieldType === 'email' ||
    fieldType === 'phone' ||
    fieldType === 'telephone' ||
    fieldType === 'scan' ||
    fieldType === 'serial'
  ) {
    const icon =
      fieldType === 'email'
        ? 'mail'
        : fieldType === 'phone' || fieldType === 'telephone'
          ? 'chat'
          : fieldType === 'scan'
            ? 'search'
            : fieldType === 'serial'
              ? 'receipt_long'
              : 'edit'
    return (
      <div className="fd-fake-input">
        <span>{placeholder}</span>
        <Icon name={icon} size={15} />
      </div>
    )
  }
  if (fieldType === 'textarea') {
    return <Input.TextArea disabled rows={2} placeholder={placeholder} />
  }
  if (fieldType === 'number' || fieldType === 'stat' || fieldType === 'calculate') {
    return (
      <InputNumber
        disabled
        style={{ width: '100%' }}
        placeholder={fieldType === 'calculate' ? '由公式计算' : fieldType === 'stat' ? '统计结果' : placeholder}
      />
    )
  }
  if (
    fieldType === 'date' ||
    fieldType === 'time' ||
    fieldType === 'datetime' ||
    fieldType === 'datetimerange'
  ) {
    return (
      <div className="fd-fake-input">
        <span>{placeholder}</span>
        <Icon name="history" size={15} />
      </div>
    )
  }
  if (fieldType === 'select') {
    return <Select disabled style={{ width: '100%' }} placeholder={placeholder} options={options} />
  }
  if (fieldType === 'radio') {
    return (
      <Radio.Group disabled>
        {options.map((option) => (
          <Radio key={option.value} value={option.value}>
            {option.label}
          </Radio>
        ))}
      </Radio.Group>
    )
  }
  if (fieldType === 'checkbox') {
    return <Checkbox.Group disabled options={options} />
  }
  if (fieldType === 'imageRadio' || fieldType === 'imageCheckbox') {
    return (
      <div className="fd-image-option-preview" role="presentation">
        {options.slice(0, 4).map((option) => (
          <div key={option.value} className="fd-image-option-card">
            {option.image ? <img src={option.image} alt="" /> : <Icon name="visibility" size={18} />}
            <span>{option.label}</span>
          </div>
        ))}
      </div>
    )
  }
  if (fieldType === 'cascader') {
    return (
      <div className="fd-fake-input">
        <span>{placeholder}</span>
        <Icon name="account_tree" size={15} />
      </div>
    )
  }
  if (fieldType === 'location') {
    return (
      <div className="fd-fake-input">
        <span>{props.readonly ? '定位信息' : '点击获取地理位置'}</span>
        <Icon name="home" size={15} />
      </div>
    )
  }
  if (fieldType === 'region') {
    return (
      <div className="fd-fake-input">
        <span>{placeholder}</span>
        <Icon name="groups" size={15} />
      </div>
    )
  }
  if (fieldType === 'rate') {
    return (
      <div className="fd-rate-preview" role="img" aria-label="评分控件预览">
        {Array.from({ length: Math.max(1, Number(props.max) || 5) }).map((_, index) => (
          <span key={index}>☆</span>
        ))}
      </div>
    )
  }
  if (fieldType === 'dataSource') {
    return (
      <div className="fd-fake-input">
        <span>{props.dataSource ? '已配置数据源' : '请选择数据源'}</span>
        <Icon name="folder_open" size={15} />
      </div>
    )
  }
  if (fieldType === 'switch') {
    return <Switch disabled />
  }
  if (fieldType === 'member') {
    return (
      <div className="fd-fake-input">
        <span>{props.multiple === false ? '请选择成员' : '请选择成员（可多选）'}</span>
        <Icon name="person" size={15} />
      </div>
    )
  }
  if (fieldType === 'department') {
    return (
      <div className="fd-fake-input">
        <span>{props.multiple === false ? '请选择部门' : '请选择部门（可多选）'}</span>
        <Icon name="groups" size={15} />
      </div>
    )
  }
  if (
    fieldType === 'attachment' ||
    fieldType === 'signature' ||
    fieldType === 'electronicSignature'
  ) {
    return (
      <div className="fd-upload-preview">
        <Icon
          name={fieldType === 'attachment' ? 'upload' : fieldType === 'signature' ? 'edit' : 'assignment'}
          size={16}
        />
        <span>
          {fieldType === 'attachment'
            ? '点击或拖拽上传附件'
            : fieldType === 'signature'
              ? '填写人手写签名'
              : '发起电子签署'}
        </span>
      </div>
    )
  }
  if (fieldType === 'subform') {
    const children = Array.isArray(rule.children) ? rule.children : []
    return (
      <div className="fd-subform-preview">
        <Icon name="table_view" size={18} />
        <span>子表单明细 · {children.length} 个字段</span>
      </div>
    )
  }
  if (fieldType === 'lookup') {
    const relatedEntityId = getRelatedEntityId(rule)
    const entity = entities.find((item) => item.id === relatedEntityId)
    const displayFields = Array.isArray(props.display_fields) ? props.display_fields : []
    return (
      <div className="fd-lookup-preview">
        <div className="fd-fake-input">
          <span>{entity ? `关联：${entity.name}` : '请选择关联实体'}</span>
          <Icon name="link" size={15} />
        </div>
        {entity && (
          <div className="fd-field-hint">
            展示字段：{displayFields.length ? displayFields.join('、') : '未配置'}
          </div>
        )}
      </div>
    )
  }
  return <Input disabled placeholder={placeholder} />
}

interface FieldPropertiesProps {
  rule: ProcessFormRule
  allRules: ProcessFormRule[]
  entities: EntityListItem[]
  disabled: boolean
  references: string[]
  onUpdate: (rule: ProcessFormRule) => void
  onRename: (nextField: string) => void
  onDelete: () => void
  onTypeChange: (nextType: FormFieldType) => void
}

function FieldProperties({
  rule,
  allRules,
  entities,
  disabled,
  references,
  onUpdate,
  onRename,
  onDelete,
  onTypeChange,
}: FieldPropertiesProps) {
  const { message, modal } = App.useApp()
  const field = getRuleField(rule)
  const fieldType = resolveRuleFieldType(rule)
  const meta = FORM_FIELD_META[fieldType]
  const props = isRecord(rule.props) ? rule.props : {}
  const [fieldDraft, setFieldDraft] = useState(field)
  const [fieldError, setFieldError] = useState('')
  const [relatedFields, setRelatedFields] = useState<EntityFieldDTO[]>([])
  const [relatedLoading, setRelatedLoading] = useState(false)
  const relatedEntityId = getRelatedEntityId(rule)
  const isRelationField = fieldType === 'lookup' || fieldType === 'subform'

  useEffect(() => {
    setFieldDraft(field)
    setFieldError('')
  }, [field])

  useEffect(() => {
    if (!isRelationField || !relatedEntityId) {
      setRelatedFields([])
      return
    }
    let cancelled = false
    setRelatedLoading(true)
    fetchAdminEntityDetail(relatedEntityId)
      .then((result) => {
        if (cancelled) return
        setRelatedFields(result.fields.filter((item) => item.status === 1))
      })
      .catch((error) => {
        if (!cancelled) {
          setRelatedFields([])
          message.error(errorMessage(error, '加载关联实体字段失败'))
        }
      })
      .finally(() => {
        if (!cancelled) setRelatedLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isRelationField, relatedEntityId, message])

  if (disabled) {
    return (
      <div className="fd-field-props">
        <Alert type="info" showIcon message="流程已发布，字段配置只读" />
        <div className="fd-prop-item">
          <label className="fd-prop-label">字段标题</label>
          <Input value={getRuleTitle(rule)} disabled />
        </div>
        <div className="fd-prop-item">
          <label className="fd-prop-label">字段标识</label>
          <Input value={field} disabled />
        </div>
        <div className="fd-prop-item">
          <label className="fd-prop-label">控件类型</label>
          <Input value={meta.label} disabled />
        </div>
      </div>
    )
  }

  const updateProps = (patch: Record<string, unknown>) => {
    onUpdate({ ...rule, props: { ...props, ...patch } })
  }

  const updateTitle = (title: string) => {
    onUpdate({ ...rule, title })
  }

  const commitFieldKey = () => {
    const next = fieldDraft.trim()
    if (next === field) {
      setFieldError('')
      return
    }
    if (!FIELD_KEY_PATTERN.test(next)) {
      setFieldError('需小写字母开头，仅含小写字母、数字、下划线，2-64 位')
      return
    }
    const siblings = collectAllFieldKeys(allRules).filter((key) => key !== field)
    if (siblings.includes(next)) {
      setFieldError(`字段标识「${next}」已存在`)
      return
    }
    setFieldError('')
    if (!references.length) {
      onRename(next)
      return
    }
    modal.confirm({
      title: '修改字段标识',
      content: `该字段共有 ${references.length} 处引用：${references.join('；')}。修改后将同步更新这些引用。`,
      okText: '修改并同步',
      cancelText: '取消',
      onOk: () => onRename(next),
    })
  }

  const handleTypeChange = (nextType: FormFieldType) => {
    if (nextType === fieldType) return
    const apply = () => onTypeChange(nextType)
    if (!references.length) {
      apply()
      return
    }
    modal.confirm({
      title: '修改控件类型',
      content: `该字段共有 ${references.length} 处引用：${references.join('；')}。修改类型后会重置不兼容的条件运算符/值与审批人字段引用。`,
      okText: '修改并重置引用',
      cancelText: '取消',
      onOk: apply,
    })
  }

  const options = getRuleOptions(rule)
  const updateOptions = (nextOptions: FormFieldOption[]) => {
    onUpdate({
      ...rule,
      options: nextOptions.map((item) => ({ ...item })),
      props: { ...props, options: nextOptions.map((item) => ({ ...item })) },
    })
  }

  const relatedDisplayFields = Array.isArray(props.display_fields)
    ? props.display_fields.map((item) => String(item))
    : []
  const hasDefaultValueConfig =
    fieldType !== 'divider' &&
    fieldType !== 'desc' &&
    fieldType !== 'attachment' &&
    fieldType !== 'electronicSignature' &&
    fieldType !== 'signature' &&
    fieldType !== 'subform' &&
    fieldType !== 'lookup'
  const isTextFormatField =
    fieldType === 'input' ||
    fieldType === 'textarea' ||
    fieldType === 'email' ||
    fieldType === 'phone' ||
    fieldType === 'telephone'
  const isNumberField =
    fieldType === 'number' ||
    fieldType === 'rate' ||
    fieldType === 'stat' ||
    fieldType === 'calculate'
  const defaultSource = getRuleDefaultValueSource(rule)
  const fixedDefaultValue = getRuleFixedDefaultValue(rule)
  const textFormat = getRuleTextFormat(rule)
  const minLength = toValidationNumber(getRuleValidationValue(rule, ['min_length', 'min']))
  const maxLength = toValidationNumber(getRuleValidationValue(rule, ['max_length', 'max']))
  const minValue = decimalText(getRuleValidationValue(rule, ['min_value', 'min']))
  const maxValue = decimalText(getRuleValidationValue(rule, ['max_value', 'max']))
  const pattern = String(getRuleValidationValue(rule, ['pattern']) ?? '')

  return (
    <div className="fd-field-props">
      {references.length > 0 && (
        <Alert
          type="warning"
          showIcon
          message={`已被 ${references.length} 处引用`}
          description={references.join('；')}
        />
      )}
      <div className="fd-prop-item">
        <label className="fd-prop-label">
          字段标题 <span className="fd-required">*</span>
        </label>
        <Input
          value={getRuleTitle(rule)}
          maxLength={80}
          placeholder="请输入字段标题"
          onChange={(event) => updateTitle(event.target.value)}
        />
      </div>
      <div className="fd-prop-item">
        <label className="fd-prop-label">字段标识</label>
        <Input
          value={fieldDraft}
          status={fieldError ? 'error' : undefined}
          placeholder="如：expense_amount"
          onChange={(event) => {
            setFieldDraft(event.target.value)
            setFieldError('')
          }}
          onBlur={commitFieldKey}
          onPressEnter={commitFieldKey}
        />
        {fieldError ? (
          <div className="fd-prop-error">{fieldError}</div>
        ) : (
          <div className="fd-prop-hint">保存后写入实体字段名，修改时自动同步流程引用</div>
        )}
      </div>
      <div className="fd-prop-item">
        <label className="fd-prop-label">控件类型</label>
        <Select<FormFieldType>
          style={{ width: '100%' }}
          value={fieldType}
          options={FORM_FIELD_TYPE_OPTIONS}
          onChange={handleTypeChange}
        />
      </div>
      {fieldType !== 'divider' && fieldType !== 'desc' && (
        <>
          <div className="fd-prop-switch-row">
            <span>必填</span>
            <Switch
              size="small"
              checked={isRuleRequired(rule)}
              onChange={(checked) => onUpdate(setRuleRequired(rule, checked))}
            />
          </div>
          <div className="fd-prop-switch-row">
            <span>只读</span>
            <Switch
              size="small"
              checked={Boolean(props.readonly || props.disabled)}
              onChange={(checked) => updateProps({ readonly: checked, disabled: checked })}
            />
          </div>
        </>
      )}
      {fieldType !== 'divider' &&
        fieldType !== 'desc' &&
        fieldType !== 'switch' &&
        fieldType !== 'attachment' &&
        fieldType !== 'electronicSignature' &&
        fieldType !== 'signature' &&
        fieldType !== 'subform' &&
        fieldType !== 'lookup' && (
          <div className="fd-prop-item">
            <label className="fd-prop-label">占位提示</label>
            <Input
              value={String(props.placeholder ?? '')}
              placeholder={`请输入${meta.defaultLabel}`}
              onChange={(event) => updateProps({ placeholder: event.target.value })}
            />
          </div>
        )}
      {hasDefaultValueConfig && (
        <>
          <div className="fd-prop-item">
            <label className="fd-prop-label">默认值来源</label>
            <Select
              allowClear
              style={{ width: '100%' }}
              aria-label="默认值来源"
              placeholder="无"
              value={defaultSource || undefined}
              options={[...DEFAULT_SOURCE_OPTIONS]}
              onChange={(next) => onUpdate(setRuleDefaultValueSource(rule, next ?? ''))}
            />
            <div className="fd-prop-hint">应用端新建记录时按此来源自动填入默认值</div>
          </div>
          {defaultSource === 'fixed' && (
            <div className="fd-prop-item">
              <label className="fd-prop-label">固定值</label>
              {fieldType === 'switch' ? (
                <Switch
                  aria-label="固定默认值"
                  checked={Boolean(fixedDefaultValue)}
                  onChange={(checked) => onUpdate(setRuleFixedDefaultValue(rule, checked))}
                />
              ) : fieldType === 'checkbox' ||
                fieldType === 'imageCheckbox' ||
                fieldType === 'cascader' ? (
                <Select
                  mode="multiple"
                  style={{ width: '100%' }}
                  aria-label="固定默认值"
                  value={Array.isArray(fixedDefaultValue) ? fixedDefaultValue.map(String) : []}
                  options={options}
                  onChange={(next) => onUpdate(setRuleFixedDefaultValue(rule, next))}
                />
              ) : meta.hasOptions ? (
                <Select
                  allowClear
                  style={{ width: '100%' }}
                  aria-label="固定默认值"
                  value={
                    fixedDefaultValue !== '' && fixedDefaultValue !== undefined
                      ? String(fixedDefaultValue)
                      : undefined
                  }
                  options={options}
                  onChange={(next) => onUpdate(setRuleFixedDefaultValue(rule, next ?? ''))}
                />
              ) : isNumberField ? (
                <InputNumber<string>
                  stringMode
                  style={{ width: '100%' }}
                  aria-label="固定默认值"
                  value={decimalText(fixedDefaultValue) ?? null}
                  onChange={(next) => onUpdate(setRuleFixedDefaultValue(rule, next ?? ''))}
                />
              ) : (
                <Input
                  aria-label="固定默认值"
                  value={
                    fixedDefaultValue === undefined || fixedDefaultValue === null
                      ? ''
                      : String(fixedDefaultValue)
                  }
                  placeholder={
                    fieldType === 'date'
                      ? 'YYYY-MM-DD'
                      : fieldType === 'datetime'
                        ? 'YYYY-MM-DD HH:mm:ss'
                        : '请输入固定默认值'
                  }
                  onChange={(event) =>
                    onUpdate(setRuleFixedDefaultValue(rule, event.target.value))
                  }
                />
              )}
            </div>
          )}
        </>
      )}
      {isTextFormatField && (
        <>
          <div className="fd-prop-item">
            <label className="fd-prop-label">文本格式</label>
            <Select
              style={{ width: '100%' }}
              aria-label="文本格式"
              value={textFormat || 'plain'}
              options={TEXT_FORMAT_OPTIONS.map((item) => ({ ...item }))}
              onChange={(next) =>
                onUpdate(setRuleTextFormat(rule, next === 'plain' ? '' : next))
              }
            />
          </div>
          <div className="fd-prop-grid">
            <div className="fd-prop-item">
              <label className="fd-prop-label">最小长度</label>
              <InputNumber
                min={0}
                precision={0}
                style={{ width: '100%' }}
                aria-label="最小长度"
                placeholder="不限"
                value={minLength}
                onChange={(next) =>
                  onUpdate(setRuleValidationValue(rule, 'min_length', ['min'], next ?? undefined))
                }
              />
            </div>
            <div className="fd-prop-item">
              <label className="fd-prop-label">最大长度</label>
              <InputNumber
                min={0}
                precision={0}
                style={{ width: '100%' }}
                aria-label="最大长度"
                placeholder="不限"
                value={maxLength}
                onChange={(next) =>
                  onUpdate(setRuleValidationValue(rule, 'max_length', ['max'], next ?? undefined))
                }
              />
            </div>
          </div>
          <div className="fd-prop-item">
            <label className="fd-prop-label">格式正则</label>
            <Input
              aria-label="格式正则"
              value={pattern}
              placeholder="如：^[A-Z]{2}\\d+$"
              onChange={(event) =>
                onUpdate(
                  setRuleValidationValue(
                    rule,
                    'pattern',
                    [],
                    event.target.value.trim() || undefined,
                  ),
                )
              }
            />
          </div>
        </>
      )}
      {isNumberField && (
        <div className="fd-prop-grid">
          <div className="fd-prop-item">
            <label className="fd-prop-label">最小值</label>
            <InputNumber<string>
              stringMode
              style={{ width: '100%' }}
              aria-label="最小值"
              placeholder="不限"
              value={minValue ?? null}
              onChange={(next) =>
                onUpdate(setRuleValidationValue(rule, 'min_value', ['min'], next ?? undefined))
              }
            />
          </div>
          <div className="fd-prop-item">
            <label className="fd-prop-label">最大值</label>
            <InputNumber<string>
              stringMode
              style={{ width: '100%' }}
              aria-label="最大值"
              placeholder="不限"
              value={maxValue ?? null}
              onChange={(next) =>
                onUpdate(setRuleValidationValue(rule, 'max_value', ['max'], next ?? undefined))
              }
            />
          </div>
        </div>
      )}
      {meta.hasOptions && (
        <div className="fd-prop-item">
          <div className="fd-prop-item-head">
            <label className="fd-prop-label">选项配置</label>
            <Button
              size="small"
              type="link"
              onClick={() =>
                updateOptions([
                  ...options,
                  {
                    label: `选项${options.length + 1}`,
                    value: createUniqueOptionValue(options),
                  },
                ])
              }
            >
              + 添加选项
            </Button>
          </div>
          <div className="fd-option-list">
            {options.map((option, index) => (
              <div key={`${option.value}-${index}`} className="fd-option-row">
                <Input
                  value={option.label}
                  placeholder="选项名称"
                  onChange={(event) => {
                    const next = options.slice()
                    next[index] = { ...next[index], label: event.target.value }
                    updateOptions(next)
                  }}
                />
                <Input
                  value={option.value}
                  placeholder="选项值"
                  onChange={(event) => {
                    const next = options.slice()
                    next[index] = { ...next[index], value: event.target.value }
                    updateOptions(next)
                  }}
                />
                <Button
                  type="text"
                  danger
                  size="small"
                  disabled={options.length <= 2}
                  icon={<Icon name="delete" size={14} />}
                  aria-label={`删除选项${index + 1}`}
                  onClick={() => updateOptions(options.filter((_, itemIndex) => itemIndex !== index))}
                />
              </div>
            ))}
          </div>
          <div className="fd-prop-hint">至少保留 2 个选项，选项值不可重复</div>
        </div>
      )}
      {fieldType === 'member' && (
        <div className="fd-prop-switch-row">
          <span>允许多选</span>
          <Switch
            size="small"
            checked={props.multiple !== false}
            onChange={(checked) => updateProps({ multiple: checked })}
          />
        </div>
      )}
      {fieldType === 'attachment' && (
        <>
          <div className="fd-prop-item">
            <label className="fd-prop-label">允许的文件类型</label>
            <Input
              value={String(props.accept ?? '*')}
              placeholder="* 表示不限，如 .pdf,.jpg"
              onChange={(event) => updateProps({ accept: event.target.value })}
            />
          </div>
          <div className="fd-prop-switch-row">
            <span>允许多个附件</span>
            <Switch
              size="small"
              checked={props.multiple !== false}
              onChange={(checked) => updateProps({ multiple: checked })}
            />
          </div>
        </>
      )}
      {fieldType === 'department' && (
        <div className="fd-prop-switch-row">
          <span>允许多选</span>
          <Switch
            size="small"
            checked={props.multiple !== false}
            onChange={(checked) => updateProps({ multiple: checked })}
          />
        </div>
      )}
      {isRelationField && (
        <>
          <div className="fd-prop-item">
            <label className="fd-prop-label">{fieldType === 'subform' ? '子表实体' : '关联实体'}</label>
            <Select
              style={{ width: '100%' }}
              allowClear
              showSearch
              optionFilterProp="label"
              loading={relatedLoading}
              value={relatedEntityId ?? undefined}
              placeholder={fieldType === 'subform' ? '请选择子表实体' : '请选择要关联的实体'}
              options={entities.map((entity) => ({
                value: entity.id,
                label: entity.name,
              }))}
              onChange={(nextId) => {
                const numericId = nextId ? Number(nextId) : null
                const entity = entities.find((item) => item.id === numericId)
                updateProps({
                  related_entity_id: numericId,
                  display_fields: [],
                  ...(fieldType === 'subform' ? { subtable_config: {} } : {}),
                  formLinkConfig: numericId
                    ? {
                        relatedForm: { id: numericId, name: entity?.name || '' },
                        displayFields: [],
                      }
                    : null,
                })
              }}
            />
          </div>
          <div className="fd-prop-item">
            <label className="fd-prop-label">关联展示字段</label>
            <Select
              mode="multiple"
              style={{ width: '100%' }}
              allowClear
              disabled={!relatedEntityId}
              loading={relatedLoading}
              placeholder="选择在表单中展示的关联字段"
              value={relatedDisplayFields}
              options={relatedFields.map((item) => ({
                value: item.field,
                label: `${item.label}（${item.field}）`,
              }))}
              onChange={(fields) => {
                const displayFields = fields.map((fieldName) => {
                  const matched = relatedFields.find((item) => item.field === fieldName)
                  return { field: fieldName, title: matched?.label || fieldName }
                })
                updateProps({
                  display_fields: fields,
                  formLinkConfig: {
                    ...(isRecord(props.formLinkConfig) ? props.formLinkConfig : {}),
                    relatedForm: { id: relatedEntityId, name: entities.find((item) => item.id === relatedEntityId)?.name || '' },
                    displayFields,
                  },
                })
              }}
            />
          </div>
          {fieldType === 'subform' && (
            <div className="fd-prop-item">
              <label className="fd-prop-label">子表运行配置</label>
              <SubtableConfigEditor
                value={props.subtable_config}
                fields={relatedFields}
                disabled={disabled}
                onChange={(next) => updateProps({ subtable_config: next })}
              />
              {subtableConfigIssues(props.subtable_config, relatedFields).map((issue) => (
                <Alert
                  key={issue}
                  type="error"
                  showIcon
                  message={issue}
                  style={{ marginTop: 8 }}
                />
              ))}
            </div>
          )}
        </>
      )}
      {fieldType === 'signature' && (
        <Alert
          type="info"
          showIcon
          message="手写签名"
          description="运行时会采集填写人手写签名，并按附件记录保存。"
        />
      )}
      {fieldType === 'electronicSignature' && (
        <Alert
          type="info"
          showIcon
          message="电子签署"
          description="运行时会按流程签署配置保存电子签章结果。"
        />
      )}
      {fieldType === 'rate' && (
        <div className="fd-prop-item">
          <label className="fd-prop-label">最高分</label>
          <InputNumber
            min={1}
            max={10}
            precision={0}
            style={{ width: '100%' }}
            value={Number(props.max) || 5}
            onChange={(next) => updateProps({ max: next ?? 5 })}
          />
        </div>
      )}
      {fieldType === 'serial' && (
        <div className="fd-prop-item">
          <label className="fd-prop-label">生成规则</label>
          <Input
            value={String(props.serialRule ?? '')}
            placeholder="如：PREFIX-{YYYYMMDD}-{0001}"
            onChange={(event) => updateProps({ serialRule: event.target.value })}
          />
        </div>
      )}
      {fieldType === 'desc' && (
        <div className="fd-prop-item">
          <label className="fd-prop-label">说明内容</label>
          <Input.TextArea
            rows={4}
            value={getDescriptionContent(props)}
            placeholder="请输入说明文字"
            onChange={(event) => updateProps({ content: event.target.value })}
          />
        </div>
      )}
      <div className="fd-prop-actions">
        <Button danger disabled={disabled} onClick={onDelete}>
          删除字段
        </Button>
      </div>
    </div>
  )
}
