import { useEffect, useMemo, useState, type DragEvent } from 'react'
import {
  Alert,
  App,
  Button,
  Checkbox,
  Input,
  InputNumber,
  Radio,
  Select,
  Switch,
  Tooltip,
} from 'antd'

import type { EntityFieldDTO, EntityListItem } from '../../../api/entity'
import { fetchAdminEntityDetail } from '../../../api/entity'
import Icon from '../../../components/icons'
import type { ProcessFormJson, ProcessFormRule } from '../../../types/process'
import { errorMessage } from '../../../utils/error'
import {
  DEFAULT_SOURCE_OPTIONS,
  TEXT_FORMAT_OPTIONS,
} from '../../../utils/fieldConfig'
import {
  FORM_FIELD_META,
  FORM_FIELD_TYPE_OPTIONS,
  FORM_PALETTE,
  collectAllFieldKeys,
  createFormRule,
  duplicateFormRule,
  findFieldReferences,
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
import type { FlowGraphNode } from '../../../utils/process/flowDesign'
import { toProcessFlowJson } from '../../../utils/process/flowDesign'

interface FormDesignerProps {
  value: ProcessFormJson
  onChange: (next: ProcessFormJson) => void
  flowName: string
  disabled?: boolean
  entities: EntityListItem[]
  flowNodes: FlowGraphNode[]
  onFieldRename?: (oldField: string, newField: string) => void
  onFieldRemove?: (field: string) => void
  onFieldTypeChange?: (field: string, nextType: FormFieldType) => void
}

const FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/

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

/** 表单设计器：左侧控件库、中间画布、右侧属性面板 */
export default function FormDesigner({
  value,
  onChange,
  flowName,
  disabled = false,
  entities,
  flowNodes,
  onFieldRename,
  onFieldRemove,
  onFieldTypeChange,
}: FormDesignerProps) {
  const { modal } = App.useApp()
  const [selectedField, setSelectedField] = useState<string | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [formNameDraft, setFormNameDraft] = useState('')
  const [formDescriptionDraft, setFormDescriptionDraft] = useState('')
  const [formNameEditing, setFormNameEditing] = useState(false)

  const allFieldKeys = useMemo(() => collectAllFieldKeys(value.rule), [value.rule])
  const selectedRule = useMemo(
    () => findRuleByField(value.rule, selectedField),
    [value.rule, selectedField],
  )
  const formTitle = String(value.options.formTitle ?? '').trim() || flowName || '未命名表单'
  const formDescription = String(value.options.description ?? '')

  useEffect(() => {
    if (selectedField && !allFieldKeys.includes(selectedField)) {
      setSelectedField(null)
    }
  }, [allFieldKeys, selectedField])

  useEffect(() => {
    setFormNameDraft(String(value.options.formTitle ?? ''))
    setFormDescriptionDraft(String(value.options.description ?? ''))
  }, [value.options.formTitle, value.options.description])

  const getReferenceLabels = (field: string): string[] => {
    const flowJson = toProcessFlowJson(flowNodes, value)
    const refs = findFieldReferences(value, flowJson, field)
    return Array.from(new Set(refs.map((item) => item.label)))
  }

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

  const updateFormLayout = (patch: Record<string, unknown>) => {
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
    })
  }

  const addField = (type: FormFieldType, atIndex?: number) => {
    if (disabled) return
    const nextRule = createFormRule(type, collectAllFieldKeys(value.rule))
    const nextRules = value.rule.slice()
    const index =
      atIndex === undefined || atIndex < 0 || atIndex > nextRules.length
        ? nextRules.length
        : atIndex
    nextRules.splice(index, 0, nextRule)
    onChange({ ...value, rule: nextRules })
    setSelectedField(getRuleField(nextRule))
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
    onChange(normalizeFormJson(rewritten))
    setSelectedField(rawNewField)
  }

  const applyDelete = (field: string) => {
    if (disabled) return
    onChange({ ...value, rule: removeRuleTree(value.rule, field) })
    onFieldRemove?.(field)
    if (selectedField === field) {
      setSelectedField(null)
    }
  }

  const handleDeleteField = (field: string) => {
    if (disabled) return
    const refs = getReferenceLabels(field)
    if (!refs.length) {
      applyDelete(field)
      return
    }
    modal.confirm({
      title: '删除字段',
      content: `该字段被以下位置引用：${refs.join('；')}。删除后将同步清理这些引用。`,
      okText: '删除并清理',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: () => applyDelete(field),
    })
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
    const index = value.rule.findIndex((item) => getRuleField(item) === field)
    if (index < 0) return
    const nextRule = duplicateFormRule(rule, collectAllFieldKeys(value.rule))
    const nextRules = value.rule.slice()
    nextRules.splice(index + 1, 0, nextRule)
    onChange({ ...value, rule: nextRules })
    setSelectedField(getRuleField(nextRule))
  }

  const moveField = (field: string, direction: -1 | 1) => {
    if (disabled) return
    const index = value.rule.findIndex((item) => getRuleField(item) === field)
    const target = index + direction
    if (index < 0 || target < 0 || target >= value.rule.length) return
    const nextRules = value.rule.slice()
    const [moved] = nextRules.splice(index, 1)
    nextRules.splice(target, 0, moved)
    onChange({ ...value, rule: nextRules })
  }

  const reorderFieldTo = (sourceIndex: number, targetIndex: number) => {
    if (disabled || sourceIndex === targetIndex) return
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

  const refsForSelected = selectedField ? getReferenceLabels(selectedField) : []
  const labelWidth = Number(value.options.form?.labelWidth) || 120
  const labelPosition = String(value.options.form?.labelPosition || 'left')

  return (
    <div className="fd-shell">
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
                          {String(rule.props?.content ?? '请填写说明文字')}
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
          </div>
        </div>
      </main>

      <aside className="fd-props">
        <div className="fd-props-head">
          {selectedRule ? '字段属性' : '表单设置'}
          {selectedRule && (
            <span className="fd-props-type">
              {FORM_FIELD_META[resolveRuleFieldType(selectedRule)].label}
            </span>
          )}
        </div>
        <div className="fd-props-body">
          {!selectedRule && (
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
                    value={labelWidth}
                    onChange={(next) => {
                      if (next !== null) updateFormLayout({ labelWidth: Number(next) })
                    }}
                  />
                </div>
                <div className="fd-prop-item">
                  <label className="fd-prop-label">标签位置</label>
                  <Select
                    style={{ width: '100%' }}
                    disabled={disabled}
                    value={labelPosition}
                    options={[
                      { value: 'left', label: '左对齐' },
                      { value: 'right', label: '右对齐' },
                      { value: 'top', label: '顶部对齐' },
                    ]}
                    onChange={(next) => updateFormLayout({ labelPosition: next })}
                  />
                </div>
              </div>
              <Alert
                type="info"
                showIcon
                message="字段引用自动联动"
                description="修改字段标识或删除字段时，系统会同步更新流程条件、字段权限和审批人字段引用。"
              />
            </div>
          )}
          {selectedRule && selectedField && (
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
          )}
        </div>
      </aside>
    </div>
  )
}

function FieldPreview({ rule, entities }: { rule: ProcessFormRule; entities: EntityListItem[] }) {
  const fieldType = resolveRuleFieldType(rule)
  const props = isRecord(rule.props) ? rule.props : {}
  const placeholder = String(props.placeholder || `请输入${getRuleTitle(rule)}`)
  const options = getRuleOptions(rule)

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
      content: `该字段被以下位置引用：${references.join('；')}。修改后将同步更新这些引用。`,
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
      content: `该字段被以下位置引用：${references.join('；')}。修改类型后会重置不兼容的条件运算符/值与审批人字段引用。`,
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
  const minValue = toValidationNumber(getRuleValidationValue(rule, ['min_value', 'min']))
  const maxValue = toValidationNumber(getRuleValidationValue(rule, ['max_value', 'max']))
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
                <InputNumber
                  style={{ width: '100%' }}
                  aria-label="固定默认值"
                  value={
                    typeof fixedDefaultValue === 'number'
                      ? fixedDefaultValue
                      : fixedDefaultValue !== '' && Number.isFinite(Number(fixedDefaultValue))
                        ? Number(fixedDefaultValue)
                        : null
                  }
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
            <InputNumber
              style={{ width: '100%' }}
              aria-label="最小值"
              placeholder="不限"
              value={minValue}
              onChange={(next) =>
                onUpdate(setRuleValidationValue(rule, 'min_value', ['min'], next ?? undefined))
              }
            />
          </div>
          <div className="fd-prop-item">
            <label className="fd-prop-label">最大值</label>
            <InputNumber
              style={{ width: '100%' }}
              aria-label="最大值"
              placeholder="不限"
              value={maxValue}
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
                    relatedForm: { id: relatedEntityId, name: entities.find((item) => item.id === relatedEntityId)?.name || '' },
                    displayFields,
                  },
                })
              }}
            />
          </div>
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
            value={String(props.content ?? '')}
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
