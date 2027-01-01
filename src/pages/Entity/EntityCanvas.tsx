import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Alert, App, Button, Checkbox, Collapse, Divider, Drawer, Empty, Form, Input, InputNumber, Modal, Segmented, Select, Space, Spin, Table, Tabs, Tag, Tooltip } from 'antd'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { EntityFieldDTO, EntityListItem, EntityRelationDTO, LayoutFieldDTO } from '../../api/entity'
import { fetchAdminEntityDetail, fetchEntities, fetchEntityReferences } from '../../api/entity'
import { type DraftDesign, type DesignPlan, type EntityDraft, type OwnedSubtableDraft, discardEntityRevision, openEntityDraft, previewEntityDraft, publishEntityDraft, restoreEntityVersion, saveEntityDraft } from '../../api/entityDraft'
import { ApiError } from '../../api/http'
import { fetchRoles, fetchDepts, fetchUserList, type DeptOption, type UserDTO, type RoleDTO } from '../../api/system'
import FieldInput from '../../components/fields/FieldInput'
import { ENTITY_COMPONENTS, entityComponentOf, type EntityComponent } from '../../components/fields/entityComponents'
import { FieldEditorModal } from './EntityFieldsPanel'
import { isComputedField } from '../../components/fields/types'
import LookupProjectionDialog, { lookupScalar, type LookupProjection } from './LookupProjectionDialog'
import LookupConfigEditor from './LookupConfigEditor'
import EntityHistory from './EntityHistory'
import EntityCanvasPreview from './EntityCanvasPreview'
import RuleDesigner from '../../components/design/RuleDesigner'
import FormulaEditor from '../../components/design/FormulaEditor'
import { useUndoRedo } from '../../hooks/useUndoRedo'
import { canvasLayout, editSiblings, removeCanvasField, equalizeCanvasRow, entityLayout, fieldNode, placeBeside, updateCanvasLayout } from '../../utils/entityCanvasLayout'
import { collectLayoutFields, createLayoutContainerNode, dissolveLayoutNode, findLayoutNode, findLayoutNodeByField, insertLayoutNode, renameLayoutField, removeLayoutField, updateLayoutNode, type FormLayout, type FormLayoutNode } from '../../utils/process/formLayout'
import { serialPreview } from '../../utils/serialPreview'
import { shiftDecimalText } from '../../utils/decimal'
import { suggestEntityName } from '../../utils/entityNames'
import { translatedLabel, uniqueTranslationCode } from '../../utils/designTranslation'
import { useDesignTranslation } from '../../hooks/useDesignTranslation'
import { errorMessage } from '../../utils/error'
import { DEFAULT_SOURCE_OPTIONS } from '../../utils/fieldConfig'
import { saveBlob } from '../../utils/download'
import './entityCanvas.css'

type Device = 'desktop' | 'mobile'
type DragItem = { component: string } | { field: number } | { node: string }
type DropPosition = 'before' | 'after' | 'left' | 'right'
const widthOptions = [
  { value: 6, label: '1/4' }, { value: 8, label: '1/3' }, { value: 12, label: '1/2' },
  { value: 16, label: '2/3' }, { value: 18, label: '3/4' }, { value: 24, label: '整行' },
]
const permissionActions = { can_view: '查看', can_create: '新增', can_edit: '编辑', can_delete: '删除' }
const serialize = (value: unknown) => JSON.stringify(value)

function normalizeDraft(draft: EntityDraft): EntityDraft {
  const design = draft.design_json
  return { ...draft, design_json: {
    ...design, fields: design.fields || [], layouts: design.layouts || [], relations: design.relations || [],
    acls: design.acls || [], field_acls: design.field_acls || [], unique_rules: design.unique_rules || [],
  } }
}

function nextName(design: DraftDesign, proposed: string, except?: number) {
  const used = design.fields.filter(field => field.id !== except).map(field => field.field)
  return uniqueTranslationCode(proposed, [...used, 'id', 'title', 'owner', 'owner_dept', 'status', 'is_deleted', 'master_id', 'sort_no', 'create_uid', 'update_uid', 'create_time', 'update_time'], 63)
}

function newField(design: DraftDesign, component: EntityComponent): EntityFieldDTO {
  const id = Math.min(0, ...design.fields.map(field => field.id)) - 1
  const field = nextName(design, suggestEntityName(component.label) || component.key.toLowerCase())
  return {
    id, entity_id: design.entity.id, field, type: component.type || 'input', label: component.label,
    status: 1, is_system: false, sort: Math.max(0, ...design.fields.map(item => item.sort)) + 1,
    default_source: '', props_json: { ...component.props, designer_component: component.key },
    validate_json: { ...component.validation },
    options_json: ['radio', 'checkbox', 'select'].includes(component.key) ? [
      { value: 'option_1', label: '选项 1' }, { value: 'option_2', label: '选项 2' },
    ] : [],
  }
}

function hasLocalReferences(design: DraftDesign, field: EntityFieldDTO): boolean {
  const metadata = serialize({
    rules: design.rules, unique: design.unique_rules,
    formulas: design.fields.filter(item => item.id !== field.id).map(item => [item.formula_json, item.props_json?.aggregate]),
    writeback: design.relations.map(item => item.writeback_json),
  })
  return new RegExp('(?:^|[^a-z0-9_])' + field.field.replace(/[^a-z0-9_]/g, '') + '(?:$|[^a-z0-9_])', 'i').test(metadata)
}

export default function EntityCanvas() {
  const { id } = useParams()
  const [query] = useSearchParams()
  const navigate = useNavigate()
  const { message, modal } = App.useApp()
  const [draft, setDraft] = useState<EntityDraft>()
  const [baseline, setBaseline] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [offline, setOffline] = useState(false)
  const [conflict, setConflict] = useState<EntityDraft>()
  const [plan, setPlan] = useState<DesignPlan>()
  const [tab, setTab] = useState('form')
  const [library, setLibrary] = useState<'components' | 'fields'>('components')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string>()
  const [selectedChild, setSelectedChild] = useState<{ parentFieldId: number; fieldId: number }>()
  const [device, setDevice] = useState<Device>('desktop')
  const [expanded, setExpanded] = useState(false)
  const [mobilePanel, setMobilePanel] = useState<'library' | 'properties'>()
  const [preview, setPreview] = useState(false)
  const [settings, setSettings] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [advanced, setAdvanced] = useState<EntityFieldDTO>()
  const [optionPaste, setOptionPaste] = useState(false)
  const [optionText, setOptionText] = useState('')
  const [roles, setRoles] = useState<RoleDTO[]>([])
  const [roleID, setRoleID] = useState<number>()
  const [targets, setTargets] = useState<EntityListItem[]>([])
  const [organizationDepts, setOrganizationDepts] = useState<DeptOption[]>([])
  const [organizationUsers, setOrganizationUsers] = useState<UserDTO[]>([])
  const [lookupFields, setLookupFields] = useState<EntityFieldDTO[]>([])
  const [projectionOpen, setProjectionOpen] = useState(false)
  const [aggregateFields, setAggregateFields] = useState<EntityFieldDTO[]>([])
  const [activeSections, setActiveSections] = useState<Record<string, string>>({})
  const translation = useDesignTranslation()
  const manualNames = useRef(new Set<number>())
  const knownNewFields = useRef(new Set<number>())
  const newOptionValues = useRef(new Set<string>())
  const design = draft?.design_json
  const tree = design && canvasLayout(design)
  const selectedNode = tree && selected ? findLayoutNode(tree, selected) : null
  const parentSelectedField = design?.fields.find(field => selectedNode?.type === 'field' ? field.field === selectedNode.field : selected === 'field_' + field.id)
  const childSelection = design?.owned_subtables?.find(item => item.field_id === selectedChild?.parentFieldId)
  const selectedField = selectedChild ? childSelection?.design.fields.find(field => field.id === selectedChild.fieldId) : parentSelectedField
  const activeDesign = selectedChild && childSelection ? childSelection.design : design
  const dirty = !!design && serialize(design) !== baseline
  const canWrite = !!design && !offline && !busy && !conflict
  const selectedLookupTarget = selectedField?.type === 'lookup' ? activeDesign?.relations.find(item => item.field_id === selectedField.id)?.target_entity_id : undefined
  useEffect(() => {
    let active = true
    setLookupFields([])
    if (selectedLookupTarget) void fetchAdminEntityDetail(selectedLookupTarget).then(result => {
      if (active) setLookupFields(result.fields.filter(lookupScalar))
    }, error => { if (active) message.error(errorMessage(error, '关联字段加载失败')) })
    return () => { active = false }
  }, [selectedLookupTarget, message])
  const statConfig = selectedField?.props_json?.aggregate
  const statParentField = design?.fields.find(field => field.field === statConfig?.relation_field)
  const statOwner = design?.owned_subtables?.find(item => item.field_id === statParentField?.id)
  const statTarget = design?.relations.find(item => item.field_id === statParentField?.id)?.target_entity_id
  useEffect(() => {
    let active = true
    setAggregateFields([])
    if (!statOwner && statTarget) void fetchAdminEntityDetail(statTarget).then(result => {
      if (active) setAggregateFields(result.fields)
    }, error => { if (active) message.error(errorMessage(error, '统计列加载失败')) })
    return () => { active = false }
  }, [statTarget, statOwner, message])


  const change = useCallback((next: DraftDesign) => {
    setDraft(current => current && ({ ...current, design_json: next }))
    setPlan(undefined)
  }, [])
  const history = useUndoRedo(design ?? null, next => { if (next) change(next) }, { resetKey: draft ? draft.entity_id + ':' + draft.revision : '' })

  const adopt = (response: EntityDraft) => {
    const next = normalizeDraft(response)
    newOptionValues.current.clear()
    setDraft(next)
    setBaseline(serialize(next.design_json))
    setConflict(undefined)
    setPlan(undefined)
  }

  useEffect(() => {
    let active = true
    translation.cancel()
    manualNames.current.clear()
    knownNewFields.current.clear()
    newOptionValues.current.clear()
    setLoading(true)
    setLoadError('')
    setOffline(false)
    setDraft(undefined)
    setSelected(undefined)
    void (async () => {
      try {
        const detail = await fetchAdminEntityDetail(Number(id))
        if (!active) return
        if (detail.entity.status === 2) {
          setOffline(true)
          adopt({ entity_id: detail.entity.id, base_version_id: detail.entity.published_version_id || 0,
            revision: 0, design_json: { ...detail, field_acls: [], unique_rules: [] },
            update_uid: detail.entity.update_uid, update_time: detail.entity.update_time, source: 'online' })
        } else {
          const opened = await openEntityDraft(Number(id))
          if (!active) return
          adopt(opened)
          const location = query.get('field')
          if (location) setSelected(findLayoutNodeByField(canvasLayout(opened.design_json), location)?.id)
        }
        const results = await Promise.allSettled([fetchRoles(), fetchEntities({ status: 1, limit: 100 })])
        if (!active) return
        if (results[0].status === 'fulfilled') {
          setRoles(results[0].value.list)
          setRoleID(results[0].value.list[0]?.id)
        }
        if (results[1].status === 'fulfilled') setTargets(results[1].value.list)
        if (results.some(result => result.status === 'rejected')) message.warning('部分配置选项加载失败，请刷新后重试')
      } catch (error) {
        if (active) setLoadError(errorMessage(error, '设计加载失败'))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  // New entity IDs get a fresh design and history.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const goBack = () => {
    const route = '/admin/entities' + (query.toString() ? '?' + query.toString() : '')
    if (dirty) modal.confirm({ title: '还有未保存的设计，离开页面？', onOk: () => navigate(route) })
    else navigate(route)
  }

  const handleError = (error: unknown) => {
    if (error instanceof ApiError && error.code === 409 && error.data && typeof error.data === 'object' && 'design_json' in error.data) {
      setConflict(normalizeDraft(error.data as EntityDraft))
    } else message.error(errorMessage(error, '操作失败'))
  }

  const save = async (publish = false) => {
    if (!draft || !canWrite || translation.pending) return
    setBusy(true)
    try {
      const next = dirty ? await saveEntityDraft(draft) : draft
      if (dirty) adopt(next)
      if (publish) setPlan(await previewEntityDraft(next))
      else message.success('草稿已保存')
    } catch (error) { handleError(error) }
    finally { setBusy(false) }
  }

  const publish = async () => {
    if (!draft || !plan?.allowed) return
    setBusy(true)
    try {
      adopt(await publishEntityDraft(draft, plan))
      message.success('发布成功')
    } catch (error) { setPlan(undefined); handleError(error) }
    finally { setBusy(false) }
  }

  if (loading) return <div className="ec-loading"><Spin /></div>
  if (!design || !draft || !tree || !activeDesign) return <div className="ec-loading"><Alert type="error" message={loadError || '未找到实体'} /><Button onClick={goBack}>返回实体管理</Button></div>

  // Layout changes and field metadata share one undo history.
  const changeTree = (next: FormLayout, nextDesign = design) => change(updateCanvasLayout(nextDesign, next))
  const placed = new Set(collectLayoutFields(tree))
  const pick = (nodeID: string) => { setSelected(nodeID); setSelectedChild(undefined); if (window.matchMedia?.('(max-width: 949px)').matches) setMobilePanel('properties') }

  const createSubtable = (parent: EntityFieldDTO): OwnedSubtableDraft => ({
    field_id: parent.id, entity_id: 0, revision: 0,
    design: {
      entity: { ...design.entity, id: 0, name: parent.label, api_name: '', title_field: 'title', owner_entity_id: design.entity.id, owner_field_code: parent.field,
        published_version_id: undefined, status: 0, version: 0, field_acl_enabled: false },
      fields: [], relations: [], layouts: [], acls: [], field_acls: [], unique_rules: [], enabled_count: 0,
    },
  })
  const changeSubtable = (next: OwnedSubtableDraft) => change({
    ...design, owned_subtables: (design.owned_subtables || []).map(item => item.field_id === next.field_id ? next : item),
  })
  const selectColumn = (parentField: EntityFieldDTO, childField: EntityFieldDTO) => {
    const node = findLayoutNodeByField(tree, parentField.field)
    setSelected(node?.id)
    setSelectedChild({ parentFieldId: parentField.id, fieldId: childField.id })
    if (window.matchMedia?.('(max-width: 949px)').matches) setMobilePanel('properties')
  }
  const addColumn = (owner: OwnedSubtableDraft, component: EntityComponent) => {
    if (!canWrite || !component.type || component.unavailable || ['richtext', 'stat', 'masterDetail', 'signature'].includes(component.key)) {
      message.warning('子表不支持此组件')
      return
    }
    const field = newField(owner.design, component)
    knownNewFields.current.add(field.id)
    changeSubtable({ ...owner, design: { ...owner.design, fields: [...owner.design.fields, field] } })
    const parent = design.fields.find(item => item.id === owner.field_id)
    if (parent) selectColumn(parent, field)
  }
  const insert = (drag: DragItem, target?: string, position?: DropPosition, container?: string) => {
    if (!canWrite) return
    let next = tree
    let nextDesign = design
    let node: FormLayoutNode
    if ('component' in drag) {
      const component = ENTITY_COMPONENTS.find(item => item.key === drag.component)
      if (!component || component.unavailable) return
      if (!component.type) {
        if (container) {
          const parent = findLayoutNode(next, container)
          if (component.key === 'tabs' || parent?.type === 'group' && component.key !== 'description') { message.warning('该布局组件不能放入当前容器'); return }
        }
        node = createLayoutContainerNode(component.key === 'tabs' ? 'tabs' : 'group', next)
        if (node.type === 'group' && component.key === 'description') node = { ...node, title: '说明文字', description: '请输入说明文字' }
      } else {
        const field = newField(nextDesign, component)
        knownNewFields.current.add(field.id)
        nextDesign = { ...nextDesign, fields: [...nextDesign.fields, field] }
        if (component.key === 'masterDetail') {
          nextDesign = { ...nextDesign, owned_subtables: [...(nextDesign.owned_subtables || []), createSubtable(field)],
            relations: [...nextDesign.relations, {
              id: field.id, entity_id: design.entity.id, field_id: field.id, target_entity_id: 0,
              type: 'master_detail', relation_name: field.label, inverse_relation_name: design.entity.name, cascade_delete: true, title_field: 'title',
            }],
          }
        }
        if (nextDesign.entity.title_field === 'title' && field.type === 'input' && component.key === 'input' && nextDesign.entity.status === 0) {
          nextDesign = { ...nextDesign, entity: { ...nextDesign.entity, title_field: field.field } }
        }
        node = fieldNode(field)
      }
    } else {
      const field = 'field' in drag ? design.fields.find(item => item.id === drag.field) : undefined
      const existing = 'node' in drag ? findLayoutNode(next, drag.node) : field ? findLayoutNodeByField(next, field.field) : null
      if ('field' in drag && existing) { pick(existing.id); return }
      if (existing) {
        if (existing.id === target || existing.type !== 'field') return
        node = existing
        next = removeCanvasField(next, existing.field)
      } else if (field && field.status === 1) node = fieldNode(field)
      else return
    }
    if (target) {
      const targetNode = findLayoutNode(next, target)
      const fullRow = (item: FormLayoutNode | null | undefined) => item?.type === 'field' && nextDesign.fields.some(field => field.field === item.field && ['richtext', 'masterDetail'].includes(field.type))
      if (fullRow(node) || fullRow(targetNode)) position = 'after'
      if (position === 'left' || position === 'right') next = placeBeside(next, target, node, position === 'right')
      else next = editSiblings(next, target, (nodes, index) => {
        const at = index + (position === 'before' ? 0 : 1)
        return [...nodes.slice(0, at), { ...node, span: 24 }, ...nodes.slice(at)]
      })
    } else next = insertLayoutNode(next, node, container)
    changeTree(next, nextDesign)
    pick(node.id)
  }

  const clickComponent = (component: EntityComponent) => {
    const owner = design.owned_subtables?.find(item => item.field_id === parentSelectedField?.id)
    if (owner && component.type && !['stat', 'masterDetail', 'richtext', 'signature'].includes(component.key)) {
      addColumn(owner, component)
      return
    }
    if (selectedChild) {
      message.warning('请先返回主表再添加布局或统计')
      return
    }
    const section = selectedNode?.type === 'tabs' ? (activeSections[selectedNode.id] || selectedNode.sections[0]?.id) : undefined
    const container = section || (selectedNode?.type === 'group' && selectedNode.description === undefined ? selectedNode.id : undefined)
    insert({ component: component.key }, container ? undefined : selectedNode?.id, 'after', container)
  }

  const setDrag = (event: DragEvent, payload: DragItem) => {
    event.stopPropagation()
    event.dataTransfer.setData('application/modelorg-layout', serialize(payload))
    event.dataTransfer.effectAllowed = 'copyMove'
  }
  const drop = (event: DragEvent, target?: string, container?: string) => {
    event.preventDefault(); event.stopPropagation()
    const raw = event.dataTransfer.getData('application/modelorg-layout')
    if (!raw) return
    const item = JSON.parse(raw) as DragItem
    let position: DropPosition = 'after'
    if (target) {
      const box = event.currentTarget.getBoundingClientRect()
      const horizontal = (event.clientX - box.left) / box.width
      const vertical = (event.clientY - box.top) / box.height
      position = vertical < 0.22 ? 'before' : vertical > 0.78 ? 'after' : horizontal < 0.5 ? 'left' : 'right'
    }
    insert(item, target, position, container)
  }

  const updateField = (field: EntityFieldDTO, relation?: EntityRelationDTO, replaceRelation = false) => {
    if (selectedChild && childSelection) {
      const detail = childSelection.design
      const previous = detail.fields.find(item => item.id === field.id)
      if (!previous) return
      if (previous.field !== field.field && (previous.id > 0 || hasLocalReferences(detail, previous) ||
          detail.fields.some(item => item.id !== previous.id && item.field === field.field))) {
        message.warning('该列编码已有引用或重复'); return
      }
      let parentFields = design.fields
      if (previous.field !== field.field) parentFields = design.fields.map(item => {
        const aggregate = item.props_json?.aggregate
        if (aggregate?.relation_field === parentSelectedField?.field && aggregate?.source_field === previous.field) {
          return { ...item, props_json: { ...item.props_json, aggregate: { ...aggregate, source_field: field.field } } }
        }
        return item
      })
      const child = { ...childSelection, design: { ...detail, fields: detail.fields.map(item => item.id === field.id ? field : item),
        relations: replaceRelation ? [...detail.relations.filter(item => item.field_id !== field.id), ...(relation ? [relation] : [])] : detail.relations } }
      change({ ...design, fields: parentFields, owned_subtables: design.owned_subtables?.map(item => item.field_id === child.field_id ? child : item) })
      return
    }
    const old = design.fields.find(item => item.id === field.id)
    if (!old) return
    let next = tree
    let nextDesign = { ...design, fields: design.fields.map(item => item.id === field.id ? field : item) }
    if (old.field !== field.field) {
      if (old.id > 0 || hasLocalReferences(design, old) || design.fields.some(item => item.id !== old.id && item.field === field.field)) {
        message.warning('该字段编码已有引用或重复，请保留当前编码'); return
      }
      next = renameLayoutField(next, old.field, field.field)
      nextDesign = { ...nextDesign, entity: { ...nextDesign.entity, title_field: design.entity.title_field === old.field ? field.field : design.entity.title_field },
        layouts: nextDesign.layouts.map(item => ({ ...item, schema_json: item.schema_json && { ...item.schema_json,
          fields: Array.isArray(item.schema_json.fields) ? item.schema_json.fields.map((entry: LayoutFieldDTO) => entry.field === old.field ? { ...entry, field: field.field } : entry) : item.schema_json.fields,
        } })) }
    }
    if (replaceRelation) nextDesign.relations = [...design.relations.filter(item => item.field_id !== field.id), ...(relation ? [relation] : [])]
    if (old.field === field.field) change(nextDesign)
    else changeTree(next, nextDesign)
  }
  const addLookupProjections = (items: LookupProjection[]) => {
    if (!selectedField || selectedField.type !== 'lookup') return
    const relation = activeDesign.relations.find(item => item.field_id === selectedField.id)
    if (!relation) return
    let next = { ...activeDesign, fields: [...activeDesign.fields] }
    let nextTree = tree
    const writeback = { ...relation.writeback_json }
    const referenceFields = new Set<string>(selectedField.props_json?.reference_fields || [])
    const nodes: FormLayoutNode[] = []
    for (const item of items) {
      const source = lookupFields.find(field => field.field === item.source)
      if (!source) continue
      if (item.mode === 'reference') {
        if (selectedChild || referenceFields.has(source.field)) continue
        referenceFields.add(source.field)
        nodes.push({ id: 'reference_' + crypto.randomUUID(), type: 'group', title: source.label,
          children: [], description: '', span: 12, reference: { lookup_field: selectedField.field, source_field: source.field } })
        continue
      }
      let target = item.target
      if (!target) {
        const component = entityComponentOf(source) || ENTITY_COMPONENTS.find(item => item.type === source.type)
        const base = component && component.type !== 'serial' && !['calculate', 'stat'].includes(component.key) ? component : ENTITY_COMPONENTS.find(item => item.key === (source.type === 'number' ? 'number' : 'input'))!
        const created = { ...newField(next, base), label: source.label, field: nextName(next, source.field),
          options_json: source.options_json, validate_json: {}, props_json: { ...base.props, designer_component: base.key,
            ...(source.type === 'number' ? { scale: source.props_json?.scale ?? 2, precision: source.props_json?.precision ?? 18 } : {}) } }
        next.fields.push(created)
        knownNewFields.current.add(created.id)
        target = created.field
        if (!selectedChild) nodes.push(fieldNode(created))
      }
      writeback[target] = { source: source.field, operator: 'replace', overwrite: false, protect_manual: true }
    }
    next = { ...next, fields: next.fields.map(field => field.id === selectedField.id ? { ...field,
      props_json: { ...field.props_json, reference_fields: [...referenceFields] } } : field),
      relations: next.relations.map(item => item.id === relation.id ? { ...item, writeback_json: writeback } : item) }
    if (selectedChild && childSelection) change({ ...design, owned_subtables: design.owned_subtables?.map(child =>
      child.field_id === childSelection.field_id ? { ...child, design: next } : child) })
    else {
      if (selectedNode && nodes.length) nextTree = editSiblings(nextTree, selectedNode.id, (siblings, index) =>
        [...siblings.slice(0, index + 1), ...nodes, ...siblings.slice(index + 1)])
      changeTree(nextTree, next)
    }
    setProjectionOpen(false)
  }

  const copyField = (field: EntityFieldDTO) => {
    if (field.is_system) return
    const id = Math.min(0, ...design.fields.map(item => item.id)) - 1
    const copy = { ...field, id, field: nextName(design, field.field + '_copy'), label: field.label + ' 副本',
      validate_json: { ...field.validate_json, unique: false }, create_time: undefined, update_time: undefined }
    const relation = design.relations.find(item => item.field_id === field.id)
    let nextDesign = { ...design, fields: [...design.fields, copy],
      relations: relation ? [...design.relations, { ...relation, id, field_id: id }] : design.relations }
    const owned = design.owned_subtables?.find(item => item.field_id === field.id)
    if (owned) {
      const child = createSubtable(copy)
      const ids = new Map(owned.design.fields.map((item, index) => [item.id, -index - 1]))
      child.design.fields = owned.design.fields.filter(item => item.status === 1).map(item => ({ ...item, id: ids.get(item.id)!, entity_id: 0, create_time: undefined, update_time: undefined }))
      child.design.relations = owned.design.relations.filter(item => ids.has(item.field_id)).map(item => ({ ...item, id: ids.get(item.field_id)!, field_id: ids.get(item.field_id)!, entity_id: 0 }))
      nextDesign = { ...nextDesign, owned_subtables: [...(design.owned_subtables || []), child],
        relations: nextDesign.relations.map(item => item.field_id === id ? { ...item, target_entity_id: 0 } : item) }
    }
    const node = fieldNode(copy)
    const target = findLayoutNodeByField(tree, field.field)
    const next = target ? editSiblings(tree, target.id, (nodes, index) => [...nodes.slice(0, index + 1), node, ...nodes.slice(index + 1)]) : insertLayoutNode(tree, node)
    changeTree(next, nextDesign)
    pick(node.id)
  }

  const removeField = async (field: EntityFieldDTO) => {
    if (selectedChild && childSelection) {
      const used = design.fields.some(item => item.status === 1 && item.props_json?.aggregate?.relation_field === parentSelectedField?.field &&
        item.props_json?.aggregate?.source_field === field.field)
      if (used || hasLocalReferences(childSelection.design, field)) { message.warning('列已有统计或公式引用，请先修改相关配置'); return }
      const detail = childSelection.design
      changeSubtable({ ...childSelection, design: { ...detail,
        fields: field.id < 0 ? detail.fields.filter(item => item.id !== field.id) : detail.fields.map(item => item.id === field.id ? { ...item, status: 0 } : item),
        relations: field.id < 0 ? detail.relations.filter(item => item.field_id !== field.id) : detail.relations,
      } })
      setSelectedChild(undefined)
      return
    }
    if (field.is_system || hasLocalReferences(design, field)) { message.warning('字段存在设计引用，请先修复相关规则或公式'); return }
    if (field.id > 0) {
      try {
        const result = await fetchEntityReferences(design.entity.id, field.field)
        if (result.references.some(reference => reference.blocking && reference.source !== 'layout' && reference.source !== 'title')) {
          message.warning('活跃引用阻止停用，请先维护引用'); return
        }
      } catch (error) { message.error(errorMessage(error, '引用检查失败')); return }
    }
    const next = {
      ...design,
      fields: field.id < 0 ? design.fields.filter(item => item.id !== field.id) : design.fields.map(item => item.id === field.id ? { ...item, status: 0 } : item),
      relations: field.id < 0 ? design.relations.filter(item => item.field_id !== field.id) : design.relations,
      owned_subtables: field.id < 0 ? design.owned_subtables?.filter(item => item.field_id !== field.id) : design.owned_subtables,
      field_acls: design.field_acls.filter(item => item.field_id !== field.id),
      entity: { ...design.entity, title_field: design.entity.title_field === field.field ? 'title' : design.entity.title_field },
      layouts: design.layouts.map(layout => ({ ...layout, schema_json: layout.schema_json && {
        ...layout.schema_json,
        fields: Array.isArray(layout.schema_json.fields) ? layout.schema_json.fields.filter((item: LayoutFieldDTO) => item.field !== field.field) : layout.schema_json.fields,
      } })),
    }
    changeTree(removeLayoutField(tree, field.field), next)
    setSelected(undefined)
  }

  const move = (id: string, delta: number) => changeTree(editSiblings(tree, id, (nodes, index) => {
    const at = index + delta
    if (at < 0 || at >= nodes.length) return nodes
    const next = nodes.slice()
    ;[next[index], next[at]] = [next[at], next[index]]
    return next
  }))

  const renderSubtable = (field: EntityFieldDTO) => {
    const owner = design.owned_subtables?.find(item => item.field_id === field.id)
    if (!owner) return <div className="ec-subtable">子表 · {design.relations.find(item => item.field_id === field.id && item.target_entity_id)?.relation_name || '选择明细来源'}</div>
    const columns = owner.design.fields.filter(item => item.status === 1).slice().sort((a, b) => a.sort - b.sort)
    const reorder = (source: number, target: number) => {
      const sourceIndex = columns.findIndex(item => item.id === source)
      const targetIndex = columns.findIndex(item => item.id === target)
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return
      const sorted = [...columns]
      const [moved] = sorted.splice(sourceIndex, 1)
      sorted.splice(targetIndex, 0, moved)
      const order = new Map(sorted.map((item, index) => [item.id, index + 1]))
      changeSubtable({ ...owner, design: { ...owner.design, fields: owner.design.fields.map(item => ({ ...item, sort: order.get(item.id) || item.sort })) } })
    }
    return <div className="ec-subtable-designer" onDragOver={event => { event.preventDefault(); event.stopPropagation() }} onDrop={event => {
      event.preventDefault(); event.stopPropagation()
      const raw = event.dataTransfer.getData('application/modelorg-layout')
      if (!raw) return
      const item = JSON.parse(raw) as DragItem
      if ('component' in item) {
        const component = ENTITY_COMPONENTS.find(entry => entry.key === item.component)
        if (component) addColumn(owner, component)
      }
    }}>
      <div className="ec-subtable-columns">
        {columns.map(column => <div className={'ec-subtable-column' + (selectedChild?.parentFieldId === field.id && selectedChild.fieldId === column.id ? ' selected' : '')}
          style={{ width: Number(column.props_json?.column_width || 148) }} key={column.id} tabIndex={0} role="button"
          aria-label={column.label + ' 列'} draggable={canWrite} onClick={event => { event.stopPropagation(); selectColumn(field, column) }}
          onKeyDown={event => { if (event.key === 'Enter') selectColumn(field, column) }}
          onDragStart={event => { event.stopPropagation(); event.dataTransfer.setData('application/modelorg-detail-column', String(column.id)) }}
          onDrop={event => {
            const source = event.dataTransfer.getData('application/modelorg-detail-column')
            if (source) { event.preventDefault(); event.stopPropagation(); reorder(Number(source), column.id) }
          }}>
          <strong>{column.label}{column.validate_json?.required && ' *'}</strong>
          <div style={{ pointerEvents: 'none', padding: '8px 4px' }}><FieldInput field={column} disabled options={column.options_json || []} /></div>
          {canWrite && <span className="ec-column-resize" role="separator" aria-label="调整列宽" onPointerDown={event => {
            event.preventDefault(); event.stopPropagation()
            const start = event.clientX
            const original = Number(column.props_json?.column_width || 148)
            window.addEventListener('pointerup', end => {
              const columnWidth = Math.min(800, Math.max(80, original + end.clientX - start))
              changeSubtable({ ...owner, design: { ...owner.design, fields: owner.design.fields.map(item =>
                item.id === column.id ? { ...item, props_json: { ...item.props_json, column_width: columnWidth } } : item) } })
            }, { once: true })
          }} />}
        </div>)}
        <Button size="small" disabled={!canWrite} aria-label="添加子表列" onClick={event => {
          event.stopPropagation()
          const component = ENTITY_COMPONENTS.find(item => item.key === 'input')
          if (component) addColumn(owner, component)
        }}>＋</Button>
      </div>
      {!columns.length && <div className="ec-drop-empty">从组件库拖入明细列</div>}
      <Button type="link" disabled>＋ 添加一行</Button>
    </div>
  }

  const renderNodes = (nodes: FormLayoutNode[], container?: string): ReactNode => <div className="ec-grid" data-device={device}
    onDragOver={event => event.preventDefault()} onDrop={event => drop(event, undefined, container)}>
    {nodes.map(node => {
      const field = node.type === 'field' ? design.fields.find(item => item.field === node.field) : undefined
      const active = selected === node.id
      if (node.type === 'field') return <div key={node.id} className={'ec-field' + (active ? ' selected' : '')} style={{ gridColumn: 'span ' + (node.span || 24) }}
        role="button" tabIndex={0} aria-pressed={active} onClick={event => { event.stopPropagation(); pick(node.id) }}
        onKeyDown={event => { if (event.key === 'Enter') pick(node.id) }} draggable={canWrite && !!field}
        onDragStart={event => setDrag(event, { node: node.id })}
        onDragOver={event => { event.preventDefault(); event.stopPropagation(); event.currentTarget.classList.add('drop-target') }}
        onDragLeave={event => event.currentTarget.classList.remove('drop-target')}
        onDrop={event => { event.currentTarget.classList.remove('drop-target'); drop(event, node.id) }}>
        <div className="ec-label">{field?.label || '标题'} {field?.validate_json?.required && <span className="required">*</span>} {design.entity.title_field === node.field && <span className="ec-star">☆</span>}
          {active && canWrite && <Space size={0} className="ec-field-actions">
            <Button size="small" type="text" aria-label="上移" onClick={event => { event.stopPropagation(); move(node.id, -1) }}>↑</Button>
            <Button size="small" type="text" aria-label="下移" onClick={event => { event.stopPropagation(); move(node.id, 1) }}>↓</Button>
            {field && !field.is_system && <Button size="small" type="text" aria-label="复制字段" onClick={event => { event.stopPropagation(); copyField(field) }}>复制</Button>}
            <Button size="small" type="text" aria-label="从画布移除" onClick={event => { event.stopPropagation(); changeTree(removeCanvasField(tree, node.field)); setSelected(undefined) }}>移除</Button>
          </Space>}
        </div>
        <div className={"ec-field-control" + (field?.type === "masterDetail" ? " subtable-control" : "")}>
          {field ? field.type === 'masterDetail' ? renderSubtable(field)
            : <FieldInput field={field} disabled options={field.options_json || []} placeholder={field.props_json?.placeholder || '请输入' + field.label} />
            : <Input disabled placeholder="请输入标题" />}
        </div>
        {active && canWrite && device === 'desktop' && <span className="ec-resize-handle" role="separator" aria-label="调整字段宽度" aria-orientation="vertical"
          onPointerDown={event => {
            event.stopPropagation(); event.preventDefault()
            const start = event.clientX
            const parent = event.currentTarget.closest('.ec-grid')?.getBoundingClientRect()
            if (!parent) return
            const initial = node.span || 24
            const finish = (end: PointerEvent) => {
              const desired = initial + 24 * (end.clientX - start) / parent.width
              const snapped = widthOptions.reduce((a, b) => Math.abs(a.value - desired) < Math.abs(b.value - desired) ? a : b).value
              changeTree(updateLayoutNode(tree, node.id, current => ({ ...current, span: snapped })))
            }
            window.addEventListener('pointerup', finish, { once: true })
          }} />}
      </div>
      return <section key={node.id} className={'ec-container' + (active ? ' selected' : '')} style={{ gridColumn: '1 / -1' }} onClick={event => { event.stopPropagation(); pick(node.id) }}>
        {node.type === 'tabs' || node.type === 'steps' ? <Tabs activeKey={activeSections[node.id] || node.sections[0]?.id}
          onChange={key => { setActiveSections(state => ({ ...state, [node.id]: key })); pick(node.id) }}
          items={node.sections.map(section => ({
            key: section.id, label: <span onDragEnter={() => setActiveSections(state => ({ ...state, [node.id]: section.id }))}>{section.title}</span>, children: renderNodes(section.children, section.id),
          }))} /> : node.type === 'table' ? <Alert message="旧版表格布局" />
            : <>
              {node.type === 'group' && node.reference ? <div><span>{node.title}</span><Tag>实时引用</Tag><Input disabled placeholder="随关联记录实时展示" /></div> : node.type === 'group' && node.description !== undefined ? <div style={{ whiteSpace: 'pre-wrap' }}>{node.description}</div> : <>
                <h4>{node.type === 'grid' ? '分栏' : node.title}</h4>
                {renderNodes(node.children, node.id)}
              </>}
            </>}
      </section>
    })}
    {!nodes.length && <div className="ec-drop-empty" style={{ gridColumn: '1 / -1' }} onDragOver={event => event.preventDefault()} onDrop={event => drop(event, undefined, container)}>拖入组件</div>}
  </div>

  const fieldProps = (patch: Record<string, unknown>) => selectedField && updateField({ ...selectedField, props_json: { ...selectedField.props_json, ...patch } })
  const fieldValidation = (patch: Record<string, unknown>) => selectedField && updateField({ ...selectedField, validate_json: { ...selectedField.validate_json, ...patch } })
  const selectedRelation = selectedField && activeDesign.relations.find(item => item.field_id === selectedField.id)
  const selectedComponent = selectedField && entityComponentOf(selectedField)
  const uniqueRule = activeDesign.unique_rules.find(rule => rule.enabled === true &&
    Array.isArray(rule.fields_json) && rule.fields_json.length === 1 && rule.fields_json[0] === selectedField?.field)
  const canUnique = selectedField && ['input', 'mobile', 'telephone', 'email', 'url', 'number'].includes(selectedComponent?.key || '')
  const toggleUnique = (checked: boolean) => {
    if (!selectedField) return
    const next = activeDesign.unique_rules.filter(rule => rule !== uniqueRule)
    if (checked) {
      const id = Math.min(0, ...next.map(item => Number(item.id) || 0)) - 1
      const base = 'uq_' + selectedField.field.slice(0, 24)
      let ruleKey = base
      let suffix = 2
      while (next.some(item => item.rule_key === ruleKey)) ruleKey = base + '_' + suffix++
      next.push({ id, entity_id: activeDesign.entity.id, rule_key: ruleKey, name: selectedField.label + '唯一',
        fields_json: [selectedField.field], ignore_empty: true, ignore_case: false, include_deleted: false, enabled: true, index_name: '' })
    }
    if (selectedChild && childSelection) changeSubtable({ ...childSelection, design: { ...activeDesign, unique_rules: next } })
    else change({ ...design, unique_rules: next })
  }
  const selectedOptions = selectedField?.options_json || []
  const multiChoice = selectedField?.type === 'checkbox'
  const defaultChoices = selectedField?.default_source === 'fixed'
    ? Array.isArray(selectedField.props_json?.default_value) ? selectedField.props_json.default_value.map(String) : [String(selectedField.props_json?.default_value || '')]
    : []
  const toggleDefaultChoice = (value: string) => {
    if (!selectedField) return
    const next = defaultChoices.includes(value) ? defaultChoices.filter(item => item !== value) : multiChoice ? [...defaultChoices, value] : [value]
    updateField({ ...selectedField, default_source: next.length ? 'fixed' : '',
      props_json: { ...selectedField.props_json, default_value: multiChoice ? next : next[0] || '' } })
  }
  const moveOption = (index: number, delta: number) => {
    if (!selectedField) return
    const next = selectedOptions.slice()
    const at = index + delta
    if (at < 0 || at >= next.length) return
    ;[next[index], next[at]] = [next[at], next[index]]
    updateField({ ...selectedField, options_json: next })
  }
  const pasteOptions = () => {
    if (!selectedField) return
    const labels = optionText.split(/\r?\n/).map(value => value.trim()).filter(Boolean)
    const combined = [...selectedOptions.map(item => item.label.trim()), ...labels]
    if (new Set(combined).size !== combined.length) {
      message.warning('选项名称重复，请修正后再添加')
      return
    }
    if (labels.length) {
      const options = labels.map(label => ({ value: 'opt_' + crypto.randomUUID().replace(/-/g, ''), label }))
      options.forEach(option => newOptionValues.current.add(option.value))
      updateField({ ...selectedField, options_json: [...selectedOptions, ...options] })
      options.forEach(option => translateField(selectedField, option.label, 'option', option.value))
    }
    setOptionPaste(false)
  }
  // Apply asynchronous suggestions to the current revision and original field, even if selection changed.
  const translateField = (field: EntityFieldDTO, source: string, key: string, optionValue?: string, owner = selectedChild?.parentFieldId) => {
    const revision = draft.revision
    const entityId = draft.entity_id
    const requestKey = [owner, field.id, key, optionValue].join(':')
    void translation.run(requestKey, source, result => {
      setPlan(undefined)
      setDraft(current => {
        if (!current || current.entity_id !== entityId || current.revision !== revision) return current
        const root = current.design_json
        const child = root.owned_subtables?.find(item => item.field_id === owner)
        if (owner !== undefined && !child) return current
        let target = child?.design || root
        const old = target.fields.find(item => item.id === field.id)
        if (!old || old.is_system || old.status === 0) return current
        let next = old
        if (optionValue !== undefined) {
          const option = old.options_json?.find(item => item.value === optionValue)
          if (!option || option.label !== source || option.label_en) return current
          // Existing option IDs are business values. Generate an English ID only for unreferenced new options.
          const canRename = (old.id < 0 || newOptionValues.current.has(option.value)) && /^(option_\d+|opt_[a-f0-9]+)$/.test(option.value) &&
            !hasLocalReferences(target, old) && !JSON.stringify(old.props_json?.default_value ?? '').includes(JSON.stringify(option.value))
          const value = canRename && result.code ? uniqueTranslationCode(result.code, (old.options_json || []).filter(item => item !== option).map(item => item.value)) : option.value
          next = { ...old, options_json: old.options_json?.map(item => item === option ? { ...item, label_en: result.text, value } : item) }
        } else if (key === 'en') {
          if (old.label !== source || translatedLabel(old.labels_json)) return current
          const canRename = old.id < 0 && knownNewFields.current.has(old.id) && !manualNames.current.has(old.id) &&
            old.field === field.field && !hasLocalReferences(target, old)
          next = { ...old, labels_json: { ...old.labels_json, en: result.text },
            field: canRename && result.code ? nextName(target, result.code, old.id) : old.field }
        } else {
          if (old.props_json?.[key] !== source || translatedLabel(old.labels_json, key + '_en')) return current
          next = { ...old, labels_json: { ...old.labels_json, [key + '_en']: result.text } }
        }
        const previousTree = next.field !== old.field && !child ? canvasLayout(target) : undefined
        target = { ...target, fields: target.fields.map(item => item.id === old.id ? next : item) }
        if (previousTree) {
          target = { ...target, entity: { ...target.entity, title_field: target.entity.title_field === old.field ? next.field : target.entity.title_field },
            layouts: target.layouts.map(item => ({ ...item, schema_json: item.schema_json && { ...item.schema_json,
              fields: Array.isArray(item.schema_json.fields) ? item.schema_json.fields.map((entry: LayoutFieldDTO) => entry.field === old.field ? { ...entry, field: next.field } : entry) : item.schema_json.fields,
            } })) }
          target = updateCanvasLayout(target, renameLayoutField(previousTree, old.field, next.field))
        }
        if (child) {
          const parent = root.fields.find(item => item.id === child.field_id)
          const fields = next.field === old.field ? root.fields : root.fields.map(item => {
            const aggregate = item.props_json?.aggregate
            return aggregate?.relation_field === parent?.field && aggregate?.source_field === old.field
              ? { ...item, props_json: { ...item.props_json, aggregate: { ...aggregate, source_field: next.field } } } : item
          })
          target = { ...root, fields, owned_subtables: root.owned_subtables?.map(item => item.field_id === child.field_id ? { ...child, design: target } : item) }
        }
        return { ...current, design_json: target }
      })
    })
  }

  const translateEntity = (source: string, key: 'en' | 'remark_en') => {
    const entityId = draft.entity_id
    const revision = draft.revision
    void translation.run('entity:' + key, source, result => {
      setPlan(undefined)
      setDraft(current => {
        if (!current || current.entity_id !== entityId || current.revision !== revision) return current
        const entity = current.design_json.entity
        if ((key === 'en' ? entity.name : entity.remark) !== source || translatedLabel(entity.labels_json, key)) return current
        return { ...current, design_json: { ...current.design_json, entity: { ...entity, labels_json: { ...entity.labels_json, [key]: result.text } } } }
      })
    })
  }

  const titleEligible = !selectedChild && (selectedComponent?.key === 'input' || selectedField?.type === 'serial')

  const fieldProperties = selectedField && <Form layout="vertical" size="small" disabled={!canWrite || selectedField.is_system || selectedField.status === 0}>
    <Form.Item label="组件类型"><Tag>{selectedComponent?.label || '旧版配置 · ' + selectedField.type}</Tag></Form.Item>
    <Form.Item label="字段名称" required><Input value={selectedField.label} onChange={event => {
      const label = event.target.value
      const suggestion = knownNewFields.current.has(selectedField.id) && !manualNames.current.has(selectedField.id) && !hasLocalReferences(activeDesign, selectedField) ? suggestEntityName(label) : ''
      updateField({ ...selectedField, label, field: suggestion ? nextName(activeDesign, suggestion, selectedField.id) : selectedField.field })
    }} onBlur={event => {
      if (!translatedLabel(selectedField.labels_json)) translateField(selectedField, event.target.value, 'en')
    }} /></Form.Item>
    <Form.Item label="英文名称"><Input value={translatedLabel(selectedField.labels_json)} placeholder="自动翻译，可修改"
      onChange={event => updateField({ ...selectedField, labels_json: { ...selectedField.labels_json, en: event.target.value } })} /></Form.Item>
    <Form.Item label="API Name" required><Input key={selectedField.id + ':' + selectedField.field} defaultValue={selectedField.field} disabled={selectedField.id > 0 || hasLocalReferences(activeDesign, selectedField)} onChange={() => manualNames.current.add(selectedField.id)} onBlur={event => {
      const value = event.target.value.trim()
      if (!/^[a-z][a-z0-9_]{1,62}$/.test(value)) { message.warning('请输入有效的 API Name'); event.target.value = selectedField.field; return }
      updateField({ ...selectedField, field: value })
    }} /></Form.Item>
    {selectedField.type === 'masterDetail' && !selectedChild && <Form.Item label="数据来源">
      <Segmented block options={[{ value: 'owned', label: '新建子表' }, { value: 'shared', label: '已有实体' }]}
        value={design.owned_subtables?.some(item => item.field_id === selectedField.id) ? 'owned' : 'shared'} disabled={selectedField.id > 0}
        onChange={value => {
          const children = (design.owned_subtables || []).filter(item => item.field_id !== selectedField.id)
          if (value === 'owned') children.push(createSubtable(selectedField))
          change({ ...design, owned_subtables: children,
            relations: design.relations.map(item => item.field_id === selectedField.id ? { ...item, target_entity_id: 0 } : item) })
        }} />
    </Form.Item>}
    {(['lookup', 'masterDetail'].includes(selectedField.type) && !design.owned_subtables?.some(item => !selectedChild && item.field_id === selectedField.id)) && <Form.Item label={selectedField.type === 'lookup' ? '关联实体' : '使用已有实体'}>
      <Select showSearch optionFilterProp="label" disabled={selectedField.id > 0} value={selectedRelation?.target_entity_id}
        options={targets.filter(item => item.id !== design.entity.id).map(item => ({ value: item.id, label: item.name }))}
        onChange={value => {
          const target = targets.find(item => item.id === value)
          updateField(selectedField, { ...selectedRelation, id: selectedRelation?.id ?? selectedField.id, entity_id: activeDesign.entity.id,
            type: selectedField.type === 'lookup' ? 'lookup' : 'master_detail', field_id: selectedField.id, target_entity_id: value,
            relation_name: selectedField.label, inverse_relation_name: activeDesign.entity.name, cascade_delete: false, title_field: target?.title_field || 'title',
          }, true)
        }} />
    </Form.Item>}
    {selectedField.type === 'lookup' && selectedRelation && selectedLookupTarget && <>
      <Collapse size="small" ghost items={[{ key: 'selection', label: '选择设置', children: <>
        <Form.Item label="辅助展示字段"><Select mode="multiple" maxCount={3} value={selectedRelation.display_fields_json || []}
          options={lookupFields.map(field => ({ value: field.field, label: field.label }))}
          onChange={display_fields_json => updateField(selectedField, { ...selectedRelation, display_fields_json }, true)} /></Form.Item>
        <Form.Item label="候选过滤"><LookupConfigEditor sources={lookupFields} value={selectedRelation.field_filters_json || {}}
          onChange={field_filters_json => updateField(selectedField, { ...selectedRelation, field_filters_json }, true)} /></Form.Item>
      </> }]} />
      <Form.Item label="字段带出">
        <Space direction="vertical">
          {Object.entries(selectedRelation.writeback_json || {}).map(([target, mapping]) =>
            <Space key={target} wrap><Tag>{activeDesign.fields.find(field => field.field === target)?.label || target} ← {lookupFields.find(field => field.field === (typeof mapping === 'string' ? mapping : mapping.source))?.label || '来源字段'}</Tag>
              <Button size="small" type="link" danger onClick={() => {
                const writeback_json = { ...selectedRelation.writeback_json }
                delete writeback_json[target]
                updateField(selectedField, { ...selectedRelation, writeback_json }, true)
              }}>移除</Button></Space>)}
          <Button onClick={() => setProjectionOpen(true)}>添加带出字段</Button>
        </Space>
      </Form.Item>
    </>}
    {selectedComponent?.key === 'calculate' && <Collapse ghost size="small" defaultActiveKey={['formula']} items={[{
      key: 'formula', label: '计算来源',
      children: <FormulaEditor value={selectedField.formula_json || { expression: '', result_type: 'number', scale: 2 }}
        fields={activeDesign.fields.filter(item => item.status === 1 && item.id !== selectedField.id).map(item => ({ field: item.field, label: item.label, type: item.type }))}
        targetField={selectedField.field} compact readOnly={!canWrite} onChange={formula_json => updateField({ ...selectedField, formula_json })} />,
    }]} />}
    {selectedComponent?.key === 'stat' && <>
      <Form.Item label="来源子表"><Select value={statConfig?.relation_field} options={design.fields.filter(field => field.type === 'masterDetail' && field.status === 1).map(field => ({ value: field.field, label: field.label }))}
        onChange={relation_field => fieldProps({ aggregate: { ...statConfig, relation_field, function: statConfig?.function || 'sum', source_field: '' } })} /></Form.Item>
      <Form.Item label="统计方式"><Select value={statConfig?.function || 'sum'} options={[{ value: 'sum', label: '求和' }, { value: 'avg', label: '平均值' }, { value: 'max', label: '最大值' }, { value: 'min', label: '最小值' }, { value: 'count', label: '计数' }]}
        onChange={fn => fieldProps({ aggregate: { ...statConfig, function: fn, source_field: fn === 'count' ? '' : statConfig?.source_field || '' } })} /></Form.Item>
      {statConfig?.function !== 'count' && <Form.Item label="统计列"><Select value={statConfig?.source_field || undefined}
        options={(statOwner?.design.fields || aggregateFields).filter(field => field.status === 1 && field.type === 'number').map(field => ({ value: field.field, label: field.label }))}
        onChange={source_field => fieldProps({ aggregate: { ...statConfig, source_field } })} /></Form.Item>}
    </>}
    {selectedField.type === 'number' && <Form.Item label="小数位">
      <InputNumber min={0} max={8} disabled={selectedField.id > 0 && selectedComponent?.key !== 'percent'} value={Number(selectedField.props_json?.[selectedComponent?.key === 'percent' ? 'display_scale' : 'scale'] ?? 2)}
        onChange={value => fieldProps({ [selectedComponent?.key === 'percent' ? 'display_scale' : 'scale']: value ?? 2 })} />
    </Form.Item>}
    {['number', 'currency', 'percent'].includes(selectedComponent?.key || '') && <>
      {selectedComponent?.key === 'number' && <Form.Item label="单位"><Input value={selectedField.props_json?.unit || ''} onChange={event => fieldProps({ unit: event.target.value })} /></Form.Item>}
      {selectedComponent?.key !== 'percent' && <Checkbox checked={!!selectedField.props_json?.thousands} onChange={event => fieldProps({ thousands: event.target.checked })}>千分位</Checkbox>}
      <Space wrap>{(['min_value', 'max_value'] as const).map(key => <Form.Item key={key} label={key === 'min_value' ? '最小值' : '最大值'}>
        <InputNumber stringMode value={selectedComponent?.key === 'percent' ? shiftDecimalText(selectedField.validate_json?.[key], 2) : selectedField.validate_json?.[key]} onChange={value => fieldValidation({ [key]: selectedComponent?.key === 'percent' ? shiftDecimalText(value, -2) : value ?? undefined })} style={{ width: 110 }} />
      </Form.Item>)}</Space>
    </>}
    {selectedComponent?.key === 'serial' && <>
      <Form.Item label="前缀"><Input maxLength={20} value={selectedField.props_json?.prefix || ''} onChange={event => fieldProps({ prefix: event.target.value, template: undefined })} /></Form.Item>
      <Form.Item label="日期段"><Select value={selectedField.props_json?.date_format ?? 'Ymd'} options={[{ value: '', label: '无日期' }, { value: 'Ymd', label: '年月日' }, { value: 'Ym', label: '年月' }, { value: 'Y', label: '年' }]}
        onChange={date_format => fieldProps({ date_format, template: undefined })} /></Form.Item>
      <Space wrap><Form.Item label="序号位数"><InputNumber min={1} max={14} value={selectedField.props_json?.digits || 4} onChange={digits => fieldProps({ digits: digits || 4 })} /></Form.Item>
        <Form.Item label="分隔符"><Select value={selectedField.props_json?.separator || ''} options={[{ value: '', label: '无' }, { value: '-', label: '-' }, { value: '_', label: '_' }]} onChange={separator => fieldProps({ separator, template: undefined })} /></Form.Item></Space>
      <Form.Item label="编号示例"><Tag>{serialPreview(selectedField.props_json)}</Tag></Form.Item>
    </>}
    {selectedField.type === 'switch' && <>
      <Form.Item label="开启文字"><Input value={selectedField.props_json?.checked_text || '是'} onChange={event => fieldProps({ checked_text: event.target.value })} /></Form.Item>
      <Form.Item label="关闭文字"><Input value={selectedField.props_json?.unchecked_text || '否'} onChange={event => fieldProps({ unchecked_text: event.target.value })} /></Form.Item>
    </>}
    {selectedField.type === 'radio' && <Form.Item label="选项排列"><Segmented value={selectedField.props_json?.option_direction || 'horizontal'}
      options={[{ value: 'horizontal', label: '横向' }, { value: 'vertical', label: '纵向' }]} onChange={option_direction => fieldProps({ option_direction })} /></Form.Item>}
    {selectedComponent?.key === 'currency' && <Form.Item label="币种"><Select value={selectedField.props_json?.currency || 'CNY'}
      options={['CNY', 'USD', 'EUR', 'JPY', 'HKD', 'GBP'].map(value => ({ value }))} onChange={currency => fieldProps({ currency })} /></Form.Item>}
    {selectedComponent?.key === 'currency' && (selectedField.props_json?.currency || 'CNY') === 'CNY' && <Checkbox checked={!!selectedField.props_json?.chinese_uppercase}
      onChange={event => fieldProps({ chinese_uppercase: event.target.checked })}>显示人民币大写</Checkbox>}
    {['input', 'textarea', 'number', 'currency', 'percent'].includes(selectedComponent?.key || '') && <Form.Item label="固定默认值">
      <Input value={selectedField.default_source === 'fixed' ? String(selectedComponent?.key === 'percent' ? shiftDecimalText(selectedField.props_json?.default_value, 2) ?? '' : selectedField.props_json?.default_value ?? '') : ''} onChange={event =>
        updateField({ ...selectedField, default_source: event.target.value === '' ? '' : 'fixed', props_json: { ...selectedField.props_json, default_value: selectedComponent?.key === 'percent' ? shiftDecimalText(event.target.value, -2) : event.target.value } })} />
    </Form.Item>}
    {selectedComponent?.key === 'select' && <Form.Item label="选择模式"><Segmented
      disabled={selectedField.id > 0 || hasLocalReferences(activeDesign, selectedField)} value={multiChoice ? 'multiple' : 'single'}
      options={[{ value: 'single', label: '单选' }, { value: 'multiple', label: '多选' }]}
      onChange={value => updateField({ ...selectedField, type: value === 'multiple' ? 'checkbox' : 'select', default_source: '',
        props_json: { ...selectedField.props_json, formFieldType: 'select', multiple: value === 'multiple', default_value: undefined },
      })} /></Form.Item>}
    {['radio', 'checkbox', 'select'].includes(selectedField.type) && <Form.Item label="选项与默认值">
      <Space direction="vertical" style={{ width: '100%' }}>
        {selectedOptions.map((option, index) => <div key={option.value} style={{ width: '100%' }}>
          <div style={{ display: 'flex', gap: 2, alignItems: 'center' }}>
          <Checkbox checked={defaultChoices.includes(option.value)} disabled={option.disabled} aria-label={'默认 ' + option.label} onChange={() => toggleDefaultChoice(option.value)} />
          <Input value={option.label} status={option.label.trim() ? undefined : 'error'} style={{ minWidth: 0 }} onChange={event =>
            updateField({ ...selectedField, options_json: selectedOptions.map((item, i) => i === index ? { ...item, label: event.target.value } : item) })}
            onBlur={event => { if (!option.label_en) translateField(selectedField, event.target.value, 'option', option.value) }} />
          <Button size="small" aria-label={'上移选项 ' + option.label} disabled={index === 0} onClick={() => moveOption(index, -1)}>↑</Button>
          <Button size="small" aria-label={'下移选项 ' + option.label} disabled={index === selectedOptions.length - 1} onClick={() => moveOption(index, 1)}>↓</Button>
          <Button size="small" danger aria-label={option.disabled ? '启用选项' : selectedField.id > 0 ? '停用选项' : '删除选项'}
            onClick={() => {
              const options_json = selectedField.id < 0 ? selectedOptions.filter((_, i) => i !== index)
                : selectedOptions.map((item, i) => i === index ? { ...item, disabled: !item.disabled } : item)
              const remainingDefaults = defaultChoices.filter(value => value !== option.value)
              updateField({ ...selectedField, options_json,
                default_source: remainingDefaults.length ? 'fixed' : '',
                props_json: { ...selectedField.props_json, default_value: multiChoice ? remainingDefaults : remainingDefaults[0] || '' },
              })
            }}>{option.disabled ? '+' : '×'}</Button>
          </div>
          <Input size="small" aria-label={'英文选项名 ' + option.label} value={option.label_en || ''} placeholder="英文选项名"
            onChange={event => updateField({ ...selectedField, options_json: selectedOptions.map((item, i) => i === index ? { ...item, label_en: event.target.value } : item) })} />
          <span style={{ fontSize: 11, color: '#64748b' }}>{option.value}</span>
        </div>)}
        <Button block onClick={() => {
          const value = 'opt_' + crypto.randomUUID().replace(/-/g, '')
          newOptionValues.current.add(value)
          updateField({ ...selectedField, options_json: [...selectedOptions, { value, label: '新选项' }] })
        }}>添加选项</Button>
        <Button block onClick={() => { setOptionText(''); setOptionPaste(true) }}>批量粘贴</Button>
      </Space>
    </Form.Item>}
    {multiChoice && <Space wrap>
      <Form.Item label="最少选择"><InputNumber min={0} max={selectedOptions.filter(option => !option.disabled).length}
        value={Number(selectedField.validate_json?.min_items || 0)} onChange={value => fieldValidation({ min_items: value ?? 0, required: (value || 0) > 0 || !!selectedField.validate_json?.required })} /></Form.Item>
      <Form.Item label="最多选择"><InputNumber min={0} max={selectedOptions.filter(option => !option.disabled).length} value={selectedField.validate_json?.max_items} onChange={value => fieldValidation({ max_items: value ?? 0 })} /></Form.Item>
    </Space>}
    {selectedField.type === 'date' && <Form.Item label="日期显示"><Select disabled={selectedField.id > 0 && !!selectedField.props_json?.date_precision && selectedField.props_json.date_precision !== 'day'}
      value={selectedField.props_json?.date_precision === 'month' ? 'month' : selectedField.props_json?.date_precision === 'year' ? 'year' : selectedField.props_json?.date_format || 'dash'}
      options={[{ value: 'dash', label: '2026-12-30' }, { value: 'slash', label: '2026/12/30' }, { value: 'chinese', label: '2026年12月30日' }, ...(!selectedField.id || selectedField.id < 0 ? [{ value: 'month', label: '2026-12' }, { value: 'year', label: '2026' }] : [])]}
      onChange={format => fieldProps({ date_precision: format === 'month' || format === 'year' ? format : selectedField.id > 0 ? selectedField.props_json?.date_precision : 'day', date_format: format })} /></Form.Item>}
    {['time', 'datetime', 'datetimerange'].includes(selectedField.type) && <Checkbox checked={selectedField.props_json?.show_seconds === true}
      onChange={event => fieldProps({ show_seconds: event.target.checked })}>显示秒</Checkbox>}
    {selectedField.type === 'datetimerange' && <>
      <Form.Item label="范围类型"><Segmented disabled={selectedField.id > 0} value={selectedField.props_json?.range_mode || 'datetime'}
        options={[{ value: 'date', label: '纯日期' }, { value: 'datetime', label: '日期时间' }]} onChange={range_mode => fieldProps({ range_mode })} /></Form.Item>
      <Checkbox checked={selectedField.props_json?.show_duration === true} onChange={event => fieldProps({ show_duration: event.target.checked })}>显示时长</Checkbox>
      {selectedField.props_json?.show_duration && selectedField.props_json?.range_mode !== 'date' && <Select value={selectedField.props_json?.duration_unit || 'hour'}
        options={[{ value: 'hour', label: '小时' }, { value: 'minute', label: '分钟' }]} onChange={duration_unit => fieldProps({ duration_unit })} />}
    </>}
    {['date', 'time', 'datetime', 'datetimerange'].includes(selectedField.type) && <Collapse ghost size="small" items={[{ key: 'bounds', label: '日期时间范围限制', children: <>
      {(['temporal_min', 'temporal_max'] as const).map(bound => {
        const config = selectedField.validate_json?.[bound]
        const kind = selectedField.type === 'datetimerange' ? selectedField.props_json?.range_mode === 'date' ? 'date' : 'datetime' : selectedField.type
        return <Form.Item key={bound} label={bound === 'temporal_min' ? '最早' : '最晚'}>
          <Select allowClear value={config?.kind || undefined} options={[{ value: 'current', label: '当前日期 / 时间' }, { value: 'fixed', label: '固定值' }, { value: 'field', label: '来自本记录字段' }]}
            onChange={kind => fieldValidation({ [bound]: kind ? { kind, value: '' } : undefined })} />
          {config?.kind === 'fixed' && <Input type={kind === 'datetime' ? 'datetime-local' : kind} value={config.value || ''} onChange={event => fieldValidation({ [bound]: { ...config, value: event.target.value } })} />}
          {config?.kind === 'field' && <Select value={config.value || undefined} options={activeDesign.fields.filter(field => field.id !== selectedField.id && field.type === kind && field.status === 1).map(field => ({ value: field.field, label: field.label }))}
            onChange={value => fieldValidation({ [bound]: { ...config, value } })} />}
        </Form.Item>
      })}
    </> }]} />}
    {['member', 'department'].includes(selectedField.type) && <>
      <Form.Item label="选择方式"><Segmented disabled={selectedField.id > 0} value={selectedField.props_json?.multiple ? 'multiple' : 'single'}
        options={[{ value: 'single', label: '单选' }, { value: 'multiple', label: '多选' }]} onChange={mode => fieldProps({ multiple: mode === 'multiple' })} /></Form.Item>
      <Form.Item label="候选范围"><Select value={selectedField.props_json?.org_scope || 'all'}
        options={[{ value: 'all', label: '全部可见' }, { value: 'own_department', label: '本部门' }, { value: 'department_tree', label: '本部门及下级' },
          { value: 'specified_departments', label: '指定部门' }, ...(selectedField.type === 'member' ? [{ value: 'specified_members', label: '指定人员' }] : [])]}
        onChange={org_scope => fieldProps({ org_scope })} /></Form.Item>
      {selectedField.props_json?.org_scope === 'specified_departments' && <>
        <Form.Item label="指定部门"><Select mode="multiple" showSearch optionFilterProp="label" value={selectedField.props_json?.org_department_ids || []}
          onOpenChange={open => { if (open && !organizationDepts.length) void fetchDepts().then(setOrganizationDepts, error => message.error(errorMessage(error, '部门加载失败'))) }}
          options={organizationDepts.map(dept => ({ value: dept.id, label: dept.name }))} onChange={org_department_ids => fieldProps({ org_department_ids })} /></Form.Item>
        <Checkbox checked={selectedField.props_json?.org_include_children === true} onChange={event => fieldProps({ org_include_children: event.target.checked })}>包含下级部门</Checkbox>
      </>}
      {selectedField.props_json?.org_scope === 'specified_members' && <Form.Item label="指定人员"><Select mode="multiple" showSearch optionFilterProp="label"
        value={selectedField.props_json?.org_member_ids || []}
        onOpenChange={open => { if (open && !organizationUsers.length) void fetchUserList({ status: 1, limit: 500 }).then(result => setOrganizationUsers(result.list), error => message.error(errorMessage(error, '人员加载失败'))) }}
        options={organizationUsers.map(user => ({ value: user.id, label: user.nickname + '（' + user.username + '）' }))}
        onChange={org_member_ids => fieldProps({ org_member_ids })} /></Form.Item>}
    </>}
    {selectedComponent?.key === 'region' && <Form.Item label="选择精度"><Segmented value={selectedField.props_json?.region_level || 3}
      disabled={selectedField.id > 0} options={[{ value: 1, label: '省' }, { value: 2, label: '省市' }, { value: 3, label: '省市区县' }]} onChange={region_level => fieldProps({ region_level })} /></Form.Item>}
    {selectedComponent?.key === 'richtext' && <Form.Item label="编辑区高度"><Segmented value={selectedField.props_json?.editor_height || 160}
      options={[{ value: 100, label: '小' }, { value: 160, label: '中' }, { value: 240, label: '大' }]} onChange={editor_height => fieldProps({ editor_height })} /></Form.Item>}
    {selectedComponent?.key === 'textarea' && <Form.Item label="显示行数"><Segmented value={selectedField.props_json?.rows || 3} options={[3, 5, 8]}
      onChange={rows => fieldProps({ rows })} /></Form.Item>}
    {selectedField.type === 'attachment' && <Space wrap>
      <Form.Item label="最多文件数"><InputNumber min={1} max={100} value={Number(selectedField.props_json?.max_count || (selectedComponent?.key === 'image' ? 9 : 10))}
        onChange={value => fieldProps({ max_count: value || 1 })} /></Form.Item>
      <Form.Item label="单个文件上限 (MB)"><InputNumber min={1} max={50} value={Number(selectedField.props_json?.max_size_mb || (selectedComponent?.key === 'image' ? 10 : 20))}
        onChange={value => fieldProps({ max_size_mb: value || 1 })} /></Form.Item>
    </Space>}
    {selectedField.type === 'attachment' && selectedComponent?.key !== 'image' && <Form.Item label="允许文件类型">
      <Select mode="multiple" allowClear placeholder="不限类型" value={String(selectedField.props_json?.accept || '').split(',').filter(Boolean)}
        onChange={types => fieldProps({ accept: types.join(',') })} options={[
          { label: 'Word 文档', value: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
          { label: '旧版 Word', value: 'application/msword' },
          { label: '文本', value: 'text/plain' },
          { label: 'Excel 表格', value: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
          { label: '旧版 Excel', value: 'application/vnd.ms-excel' },
          { label: 'CSV 表格', value: 'text/csv' },
          { label: 'PowerPoint 演示', value: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
          { label: '旧版 PowerPoint', value: 'application/vnd.ms-powerpoint' },
          { label: 'PDF', value: 'application/pdf' },
          { label: 'JPG 图片', value: 'image/jpeg' }, { label: 'PNG 图片', value: 'image/png' }, { label: 'WebP 图片', value: 'image/webp' },
          { label: 'ZIP 压缩包', value: 'application/zip' }, { label: 'RAR 压缩包', value: 'application/x-rar-compressed' }, { label: '7Z 压缩包', value: 'application/x-7z-compressed' },
        ]} />
    </Form.Item>}
    {selectedField.type === 'signature' && <Checkbox checked={selectedField.props_json?.allow_stored_signature === true}
      onChange={event => fieldProps({ allow_stored_signature: event.target.checked })}>允许选用本人存档签名</Checkbox>}
    {canUnique && <Checkbox checked={!!uniqueRule} disabled={activeDesign.entity.status === 1 && selectedField.id > 0}
      onChange={event => toggleUnique(event.target.checked)}>不允许重复</Checkbox>}
    {['date', 'time', 'datetime', 'member', 'department'].includes(selectedField.type) && <Form.Item label="默认值">
      <Select allowClear value={selectedField.default_source || undefined} options={DEFAULT_SOURCE_OPTIONS.filter(option =>
        selectedField.type === 'date' ? ['date', 'date_prev', 'date_next', 'fixed'].includes(option.value)
          : selectedField.type === 'time' || selectedField.type === 'datetime' ? [selectedField.type, 'fixed'].includes(option.value)
            : selectedField.type === 'member' ? ['user', 'fixed'].includes(option.value) : ['dept', 'fixed'].includes(option.value))}
        onChange={value => updateField({ ...selectedField, default_source: value || '' })} />
      {selectedField.default_source === 'fixed' && <Input value={String(selectedField.props_json?.default_value || '')} onChange={event => fieldProps({ default_value: event.target.value })} />}
    </Form.Item>}
    {selectedField.type !== 'switch' && !isComputedField(selectedField) && <Checkbox checked={!!selectedField.validate_json?.required}
      onChange={event => {
        const required = event.target.checked
        if (selectedField.type === 'masterDetail' && selectedRelation) {
          const base = selectedRelation.subtable_json || { min_rows: 0, max_rows: 0, allow_add: true, allow_delete: true, allow_copy: true, allow_sort: true, columns: [], summary_position: 'bottom' as const }
          updateField({ ...selectedField, validate_json: { ...selectedField.validate_json, required } },
            { ...selectedRelation, subtable_json: { ...base, min_rows: required ? Math.max(1, base.min_rows) : 0 } }, true)
        } else fieldValidation({ required })
      }}>必填</Checkbox>}
    {titleEligible && <Checkbox checked={design.entity.title_field === selectedField.field} onChange={event => change({ ...design, entity: { ...design.entity, title_field: event.target.checked ? selectedField.field : 'title' } })}>设为标题字段</Checkbox>}
    {selectedChild && selectedField.type === 'number' && <Form.Item label="表尾汇总"><Select value={selectedField.props_json?.column_summary || 'none'}
      options={[{ value: 'none', label: '无' }, { value: 'sum', label: '合计' }, { value: 'avg', label: '平均' }, { value: 'max', label: '最大' }, { value: 'min', label: '最小' }, { value: 'count', label: '计数' }]}
      onChange={column_summary => fieldProps({ column_summary })} /></Form.Item>}
    {selectedChild && <Form.Item label="列宽"><InputNumber min={80} max={800} value={Number(selectedField.props_json?.column_width || 148)} onChange={value => fieldProps({ column_width: value || 148 })} /></Form.Item>}
    {!selectedChild && selectedNode?.type === 'field' && <Form.Item label="宽度" style={{ marginTop: 12 }}>
      <Select value={selectedNode.span || 24} options={widthOptions}
        onChange={span => changeTree(updateLayoutNode(tree, selectedNode.id, node => ({ ...node, span })))} />
      <Button size="small" onClick={() => changeTree(equalizeCanvasRow(tree, selectedNode.id))}>等分本行</Button>
    </Form.Item>}
    <Collapse ghost size="small" items={[
      { key: 'hint', label: '提示与说明', children: <>
        <Form.Item label="占位提示"><Input value={selectedField.props_json?.placeholder ?? ''} onChange={event => fieldProps({ placeholder: event.target.value })} onBlur={event => { if (!translatedLabel(selectedField.labels_json, 'placeholder_en')) translateField(selectedField, event.target.value, 'placeholder') }} /></Form.Item>
        <Form.Item label="英文占位提示"><Input value={translatedLabel(selectedField.labels_json, 'placeholder_en')} onChange={event => updateField({ ...selectedField, labels_json: { ...selectedField.labels_json, placeholder_en: event.target.value } })} /></Form.Item>
        <Form.Item label="帮助说明"><Input.TextArea value={selectedField.props_json?.help ?? ''} onChange={event => fieldProps({ help: event.target.value })} onBlur={event => { if (!translatedLabel(selectedField.labels_json, 'help_en')) translateField(selectedField, event.target.value, 'help') }} /></Form.Item>
        <Form.Item label="英文帮助说明"><Input.TextArea value={translatedLabel(selectedField.labels_json, 'help_en')} onChange={event => updateField({ ...selectedField, labels_json: { ...selectedField.labels_json, help_en: event.target.value } })} /></Form.Item>
      </> },
      ...(selectedField.type === 'input' || selectedField.type === 'textarea' ? [{ key: 'length', label: '字符长度限制', children: <Form.Item label="最多字符">
        <InputNumber min={1} max={selectedField.type === 'input' ? 255 : 10000} value={selectedField.validate_json?.max_length} onChange={value => fieldValidation({ max_length: value })} />
      </Form.Item> }] : []),
    ]} />
    <Button block onClick={() => setAdvanced(selectedField)}>更多字段配置</Button>
    <Divider />
    <Button danger type="link" onClick={() => modal.confirm({ title: (selectedField.id < 0 ? '删除新字段 ' : '停用字段 ') + selectedField.label + '？', onOk: () => removeField(selectedField) })}>{selectedField.id < 0 ? '删除新字段' : '停用字段'}</Button>
  </Form>

  const containerProperties = selectedNode && selectedNode.type !== 'field' && <Form layout="vertical" disabled={!canWrite}>
    {(selectedNode.type === 'group' || selectedNode.type === 'collapse') && <Form.Item label={selectedNode.type === 'group' && selectedNode.description !== undefined ? '说明文字' : '分组名称'}>
      <Input.TextArea value={selectedNode.type === 'group' && selectedNode.description !== undefined ? selectedNode.description : selectedNode.title}
        onChange={event => changeTree(updateLayoutNode(tree, selectedNode.id, node => node.type === 'group' && node.description !== undefined
          ? { ...node, description: event.target.value } : node.type === 'group' || node.type === 'collapse' ? { ...node, title: event.target.value } : node))} />
    </Form.Item>}
    {selectedNode.type === 'group' && selectedNode.description !== undefined && !selectedNode.reference && <Form.Item label="说明样式"><Segmented options={[{ value: 'plain', label: '普通' }, { value: 'info', label: '信息' }, { value: 'warning', label: '警告' }]} value={selectedNode.noticeStyle || 'plain'}
      onChange={noticeStyle => changeTree(updateLayoutNode(tree, selectedNode.id, node => node.type === 'group' ? { ...node, noticeStyle: noticeStyle as 'plain' | 'info' | 'warning' } : node))} /></Form.Item>}
    {(selectedNode.type === 'group' && selectedNode.description === undefined || selectedNode.type === 'collapse') && <>
      {selectedNode.type === 'group' && <Form.Item label="分组样式"><Segmented options={[{ value: 'card', label: '卡片' }, { value: 'divider', label: '分割线' }]} value={selectedNode.groupStyle || 'card'}
        onChange={groupStyle => changeTree(updateLayoutNode(tree, selectedNode.id, node => node.type === 'group' ? { ...node, groupStyle: groupStyle as 'card' | 'divider' } : node))} /></Form.Item>}
      <Checkbox checked={selectedNode.type === 'collapse'} onChange={event => changeTree(updateLayoutNode(tree, selectedNode.id, node => {
        if (node.type === 'group' && event.target.checked) return { id: node.id, span: node.span, type: 'collapse', title: node.title, children: node.children, defaultOpen: true }
        if (node.type === 'collapse' && !event.target.checked) return { id: node.id, span: node.span, type: 'group', title: node.title, children: node.children }
        return node
      }))}>允许折叠</Checkbox>
      {selectedNode.type === 'collapse' && <Checkbox checked={!selectedNode.defaultOpen} onChange={event => changeTree(updateLayoutNode(tree, selectedNode.id, node =>
        node.type === 'collapse' ? { ...node, defaultOpen: !event.target.checked } : node))}>默认收起</Checkbox>}
    </>}
    {selectedNode.type === 'tabs' && <>
      {selectedNode.sections.map((section, sectionIndex) => <Form.Item key={section.id} label="标签名称"><Input value={section.title} onChange={event =>
        changeTree(updateLayoutNode(tree, selectedNode.id, node => node.type === 'tabs' ? { ...node, sections: node.sections.map(item => item.id === section.id ? { ...item, title: event.target.value } : item) } : node))} />
        <Space size={2}>
          {[-1, 1].map(delta => <Button key={delta} size="small" disabled={sectionIndex + delta < 0 || sectionIndex + delta >= selectedNode.sections.length}
            onClick={() => changeTree(updateLayoutNode(tree, selectedNode.id, node => {
              if (node.type !== 'tabs') return node
              const sections = node.sections.slice(), [moved] = sections.splice(sectionIndex, 1)
              sections.splice(sectionIndex + delta, 0, moved); return { ...node, sections }
            }))}>{delta < 0 ? '前移' : '后移'}</Button>)}
          <Button danger size="small" disabled={selectedNode.sections.length === 1} onClick={() => {
            const remove = (toOuter: boolean) => {
              let next = updateLayoutNode(tree, selectedNode.id, node => {
                if (node.type !== 'tabs') return node
                const sections = node.sections.filter(item => item.id !== section.id)
                if (!toOuter && sections.length) sections[0] = { ...sections[0], children: [...sections[0].children, ...section.children] }
                return { ...node, sections }
              })
              if (toOuter) next = editSiblings(next, selectedNode.id, (nodes, index) => [...nodes.slice(0, index + 1), ...section.children, ...nodes.slice(index + 1)])
              changeTree(next)
              setActiveSections(state => ({ ...state, [selectedNode.id]: selectedNode.sections.find(item => item.id !== section.id)?.id || '' }))
            }
            if (!section.children.length) remove(false)
            else { const dialog = modal.confirm({ title: '移除标签并保留其字段', content: '请选择将标签内容移至其他标签或表单外层。',
              okText: '移至另一标签', onOk: () => remove(false), cancelText: '取消',
              footer: (_, { OkBtn, CancelBtn }) => <><CancelBtn /><Button onClick={() => { dialog.destroy(); remove(true) }}>移至外层</Button><OkBtn /></> }) }
          }}>移除</Button>
        </Space>
      </Form.Item>)}
      <Button block onClick={() => changeTree(updateLayoutNode(tree, selectedNode.id, node => node.type === 'tabs' ? {
        ...node, sections: [...node.sections, { id: crypto.randomUUID(), title: '新标签', children: [] }],
      } : node))}>添加标签</Button>
    </>}
    <Divider />
    <Button danger onClick={() => {
      const reference = selectedNode.type === 'group' ? selectedNode.reference : undefined
      const next = reference ? { ...design, fields: design.fields.map(field => field.field === reference.lookup_field ? { ...field,
        props_json: { ...field.props_json, reference_fields: (field.props_json?.reference_fields || []).filter((code: string) => code !== reference.source_field) } } : field) } : design
      changeTree(dissolveLayoutNode(tree, selectedNode.id), next); setSelected(undefined)
    }}>{selectedNode.type === 'group' && selectedNode.reference ? '移除实时引用' : '移除布局容器'}</Button>
  </Form>

  const propertyPanel = <><div className="ec-panel-title">{selectedChild ? parentSelectedField?.label + " / " + selectedField?.label : selectedField ? "字段属性" : "布局属性"}</div>
    {selectedChild && <Button type="link" onClick={() => setSelectedChild(undefined)}>返回子表配置</Button>}
    {fieldProperties || containerProperties || <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择画布中的组件后编辑属性" />}</>

  const groups = [...new Set(ENTITY_COMPONENTS.map(component => component.group))]
  const libraryPanel = <>
    <Segmented block value={library} options={[{ value: 'components', label: '组件' }, { value: 'fields', label: '字段' }]}
      onChange={value => { setLibrary(value === 'fields' ? 'fields' : 'components'); setSearch('') }} />
    <Input.Search allowClear value={search} placeholder={library === 'components' ? '搜索组件' : '搜索字段'} onChange={event => setSearch(event.target.value)} style={{ margin: '12px 0' }} />
    {library === 'components' ? <Collapse ghost size="small" defaultActiveKey={groups.slice(0, 4)} key={search ? "search" : "normal"} activeKey={search ? groups : undefined} items={groups.filter(group => !search || ENTITY_COMPONENTS.some(component => component.group === group && (component.label + component.key).toLowerCase().includes(search.toLowerCase()))).map(group => ({
      key: group, label: group, children: <div className="ec-components">{ENTITY_COMPONENTS.filter(component => component.group === group && (!search || (component.label + component.key).toLowerCase().includes(search.toLowerCase()))).map(component =>
        <Tooltip key={component.key} title={component.unavailable ? '签署存档服务待接入' : '拖入画布或点击添加'}>
          <button type="button" disabled={!canWrite || component.unavailable} draggable={canWrite && !component.unavailable}
            onDragStart={event => setDrag(event, { component: component.key })} onClick={() => clickComponent(component)}>{component.label}</button>
        </Tooltip>)}</div>,
    }))} /> : <Collapse ghost defaultActiveKey={['custom']} items={[
      { key: 'custom', label: '自定义字段', children: design.fields.filter(field => !field.is_system && field.status === 1 && (field.label + field.field).toLowerCase().includes(search.toLowerCase())).map(field =>
        <button className="ec-field-list" type="button" key={field.id} draggable={canWrite} onDragStart={event => setDrag(event, { field: field.id })}
          onClick={() => insert({ field: field.id })}>{field.label} <span>{placed.has(field.field) ? '✓' : '+'}</span></button>) },
      { key: 'system', label: '系统字段', children: design.fields.filter(field => field.is_system).map(field => <div key={field.id}>{field.label}</div>) },
      { key: 'disabled', label: '已停用', children: design.fields.filter(field => field.status === 0).map(field => <Button type="link" key={field.id} onClick={() => pick('field_' + field.id)}>{field.label}</Button>) },
    ]} />}
  </>

  const listLayout = entityLayout(design, 'list')
  const activeFields = design.fields.filter(field => field.status === 1)
  const listFields: LayoutFieldDTO[] = listLayout?.schema_json?.fields || activeFields.map(field => ({ field: field.field, visible: true, width: 'full' as const }))
  const changeList = (fields: LayoutFieldDTO[], settings: Record<string, unknown> = {}) => {
    const layout = { id: 0, entity_id: design.entity.id, layout_type: 'list', name: '默认列表布局', is_default: true, ...listLayout,
      schema_json: { ...listLayout?.schema_json, ...settings, fields } }
    change({ ...design, layouts: listLayout ? design.layouts.map(item => item.layout_type === 'list' && item.id === listLayout.id ? layout : item) : [...design.layouts, layout] })
  }
  const roleAcl = design.acls.find(item => item.role_id === roleID)
  const listPanel = <div className="ec-content-card"><h3>列表字段</h3>
    <Select mode="multiple" value={listFields.filter(item => item.visible !== false).map(item => item.field)} style={{ width: '100%' }}
      disabled={!canWrite} options={[{ value: 'title', label: '系统标题' }, ...activeFields.map(field => ({ value: field.field, label: field.label }))]}
      onChange={keys => changeList(keys.map(field => ({ ...listFields.find(item => item.field === field), field, width: listFields.find(item => item.field === field)?.width || 'full', visible: true })))} />
    <Form layout="vertical" style={{ marginTop: 12 }}>
      <Form.Item label="关键字搜索字段"><Select mode="multiple" value={(listLayout?.schema_json?.search_fields as string[] | undefined) || ['title']} disabled={!canWrite}
        options={[{ value: 'title', label: '标题' }, ...activeFields.filter(field => ['input', 'textarea', 'richtext', 'serial', 'select', 'radio'].includes(field.type)).map(field => ({ value: field.field, label: field.label }))]}
        onChange={search_fields => changeList(listFields, { search_fields })} /></Form.Item>
    </Form>
    <Table size="small" style={{ marginTop: 20 }} rowKey="field" pagination={false} dataSource={listFields.filter(item => item.visible !== false)} columns={[
      { title: '列', render: (_, item) => activeFields.find(field => field.field === item.field)?.label || item.field },
      { title: '宽度', render: (_, item) => <InputNumber min={80} max={800} value={item.columnWidth} disabled={!canWrite}
        onChange={columnWidth => changeList(listFields.map(old => old.field === item.field ? { ...old, columnWidth: columnWidth ?? undefined } : old))} /> },
      { title: '顺序', render: (_, item) => <Space size={2}>{[-1, 1].map(delta => <Button key={delta} size="small" disabled={!canWrite || listFields.indexOf(item) + delta < 0 || listFields.indexOf(item) + delta >= listFields.length}
        onClick={() => { const rows = listFields.slice(), index = rows.findIndex(field => field.field === item.field), [moved] = rows.splice(index, 1); rows.splice(index + delta, 0, moved); changeList(rows) }}>{delta < 0 ? '↑' : '↓'}</Button>)}</Space> },
      { title: '固定列', render: (_, item) => <Select allowClear value={item.fixed} disabled={!canWrite} options={[{ value: 'left', label: '左' }, { value: 'right', label: '右' }]}
        style={{ width: 80 }} onChange={fixed => changeList(listFields.map(old => old.field === item.field ? { ...old, fixed } : old))} /> },
      { title: '默认排序', render: (_, item) => <Select allowClear value={item.defaultSort} disabled={!canWrite} options={[{ value: 'asc', label: '升序' }, { value: 'desc', label: '降序' }]}
        style={{ width: 100 }} onChange={defaultSort => changeList(listFields.map(old => old.field === item.field ? { ...old, defaultSort } : old))} /> },
    ]} />
  </div>
  const permissionPanel = <div className="ec-content-card"><Form layout="vertical" disabled={!canWrite}>
    <Form.Item label="记录范围"><Select value={design.entity.acl_mode} options={[{ value: 'all', label: '全部可见' }, { value: 'dept', label: '本部门可见' }, { value: 'private', label: '仅本人可见' }]}
      onChange={acl_mode => change({ ...design, entity: { ...design.entity, acl_mode } })} /></Form.Item>
    <Form.Item label="角色"><Select value={roleID} options={roles.map(role => ({ value: role.id, label: role.name }))} onChange={setRoleID} /></Form.Item>
    {roleID !== undefined && <Form.Item label="使用权限">
      {Object.entries(permissionActions).map(([action, label]) => <Checkbox key={action} checked={Boolean(roleAcl?.[action])} onChange={event => change({
        ...design, acls: [...design.acls.filter(item => item.role_id !== roleID), { ...roleAcl, entity_id: design.entity.id, role_id: roleID, [action]: event.target.checked }],
      })}>{label}</Checkbox>)}
    </Form.Item>}
    <Checkbox checked={design.entity.field_acl_enabled} onChange={event => change({ ...design, entity: { ...design.entity, field_acl_enabled: event.target.checked } })}>启用字段授权</Checkbox>
    <Alert style={{ margin: '12px 0' }} type="info" message="未配置角色时默认允许角色访问；启用字段授权后未授权字段隐藏。" />
    {design.entity.field_acl_enabled && roleID !== undefined && activeFields.map(field => <Form.Item key={field.id} label={field.label}>
      <Select value={design.field_acls.find(item => item.field_id === field.id && item.role_id === roleID)?.access || 'hidden'}
        options={[{ value: 'hidden', label: '隐藏' }, { value: 'read', label: '只读' }, { value: 'edit', label: '编辑' }]}
        onChange={access => change({ ...design, field_acls: [...design.field_acls.filter(item => item.field_id !== field.id || item.role_id !== roleID),
          { entity_id: design.entity.id, field_id: field.id, role_id: roleID, access }] })} />
    </Form.Item>)}
  </Form></div>

  const oldMobile = entityLayout(design, 'mobile')?.schema_json?.fields
  return <div className="ec-page">
    {projectionOpen && selectedField && <LookupProjectionDialog sources={lookupFields} targets={activeDesign.fields}
      existingTargets={Object.keys(selectedRelation?.writeback_json || {})} child={!!selectedChild} onClose={() => setProjectionOpen(false)} onAdd={addLookupProjections} />}
    <header className="ec-header">
      <div className="ec-identity"><Button type="text" onClick={goBack}>‹</Button><strong>{design.entity.name}</strong>
        <Tag color={offline ? 'default' : design.entity.status === 1 ? 'green' : 'blue'}>{offline ? '禁用' : design.entity.status === 1 ? '启用' : '草稿'}</Tag>
        <Button type="text" aria-label="实体设置" onClick={() => setSettings(true)}>⚙</Button>
      </div>
      <Segmented value={tab} options={[{ value: 'form', label: '表单设计' }, { value: 'list', label: '列表设计' }, { value: 'permissions', label: '使用权限' }]} onChange={setTab} />
      <Space><Button onClick={() => setPreview(true)}>预览</Button><Button loading={busy} disabled={!dirty || !canWrite || translation.pending > 0} onClick={() => void save()}>保存</Button>
        <Button type="primary" disabled={!canWrite || translation.pending > 0 || (!dirty && draft.base_version_id > 0 && draft.source === 'online')} loading={busy} onClick={() => void save(true)}>发布</Button></Space>
    </header>
    {offline && <Alert showIcon type="warning" message="该实体已禁用。请在实体管理列表恢复线上版本后编辑。" />}
    {conflict && <Alert showIcon type="warning" message={'草稿已更新至修订 ' + conflict.revision + '，本次修改尚未覆盖服务端。'} action={<Space>
      <Button onClick={() => {
        const url = URL.createObjectURL(new Blob([serialize(draft)], { type: 'application/json' }))
        const link = document.createElement('a'); link.href = url; link.download = design.entity.api_name + '-draft.json'; link.click(); URL.revokeObjectURL(url)
      }}>导出本地修改</Button>
      <Button onClick={() => modal.confirm({ title: '加载最新草稿并放弃当前未保存修改？', onOk: () => adopt(conflict) })}>加载最新草稿</Button>
    </Space>} />}
    {tab === 'form' ? <main className={'ec-workspace' + (expanded ? ' expanded' : '')}>
      <aside className="ec-library">{libraryPanel}</aside>
      <section className="ec-center">
        <div className="ec-toolbar">
          <Space size={4}><Button size="small" disabled={!history.canUndo || !canWrite} onClick={history.undo}>撤销</Button>
            <Button size="small" disabled={!history.canRedo || !canWrite} onClick={history.redo}>重做</Button>
            <Button className="ec-mobile-toggle" size="small" onClick={() => setMobilePanel('library')}>组件</Button>
          </Space>
          <Segmented size="small" value={device} options={[{ value: 'desktop', label: '电脑' }, { value: 'mobile', label: '手机' }]} onChange={setDevice} />
          <Space size={4}><Button className="ec-mobile-toggle" size="small" onClick={() => setMobilePanel('properties')}>属性</Button>
            <Button size="small" onClick={() => setExpanded(value => !value)}>{expanded ? '恢复面板' : '放大画布'}</Button></Space>
        </div>
        <div className="ec-paper-scroll">
          {oldMobile && oldMobile.length > 0 && <Alert type="info" message="此实体拥有旧版手机布局。现有业务布局仍保留，可在兼容维护中查看。" style={{ marginBottom: 12 }} />}
          <div className={'ec-paper' + (device === 'mobile' ? ' mobile' : '')}>
            <h2 onClick={() => { setSelected(undefined); setSelectedChild(undefined) }}>{design.entity.name}</h2>
            {renderNodes(tree.nodes)}
          </div>
        </div>
      </section>
      <aside className="ec-properties">{propertyPanel}</aside>
    </main> : tab === 'list' ? listPanel : permissionPanel}
    <footer className="ec-footer">
      <span>{translation.pending ? '正在翻译…' : dirty ? '有未保存修改' : '已保存'} · 修订 {draft.revision}</span>
      <Space><Button type="link" onClick={() => setRulesOpen(true)}>联动规则</Button>
        {draft.base_version_id > 0 && (draft.source !== 'online' || dirty) && <Button type="link" danger disabled={!canWrite} onClick={() => modal.confirm({
          title: '放弃当前修订？', content: '本次设计修改将恢复为线上版本，已发布业务数据保留。',
          onOk: async () => {
            setBusy(true)
            try { adopt(await discardEntityRevision(draft)) } catch (error) { handleError(error) }
            finally { setBusy(false) }
          },
        })}>放弃修订</Button>}
        {draft.base_version_id > 0 && !offline && <EntityHistory draft={draft} disabled={dirty || !canWrite} restore={async version => {
          try { adopt(await restoreEntityVersion(draft, version)) } catch (error) { handleError(error) }
        }} />}
        <Button type="link" onClick={() => { const route = '/admin/entities/' + id + '?legacy=1'; if (dirty) modal.confirm({ title: '当前修改尚未保存，进入兼容维护？', onOk: () => navigate(route) }); else navigate(route) }}>兼容维护</Button>
      </Space>
    </footer>
    <Drawer className="ec-mobile-panel" open={mobilePanel === 'library'} width={260} placement="left" title="组件与字段" onClose={() => setMobilePanel(undefined)}>{libraryPanel}</Drawer>
    <Drawer className="ec-mobile-panel" open={mobilePanel === 'properties'} width={300} title="属性" onClose={() => setMobilePanel(undefined)}>{propertyPanel}</Drawer>
    <Modal open={optionPaste} title="批量添加选项" okText="添加" onCancel={() => setOptionPaste(false)} onOk={pasteOptions}>
      <Input.TextArea rows={7} placeholder="一行一个选项" value={optionText} onChange={event => setOptionText(event.target.value)} />
    </Modal>
    <Modal open={settings} title="实体设置" onCancel={() => setSettings(false)} footer={<Button onClick={() => setSettings(false)}>完成</Button>}>
      <Form layout="vertical" disabled={!canWrite}>
        <Form.Item label="实体名称"><Input value={design.entity.name} onChange={event => change({ ...design, entity: { ...design.entity, name: event.target.value } })} onBlur={event => { if (!translatedLabel(design.entity.labels_json)) translateEntity(event.target.value, 'en') }} /></Form.Item>
        <Form.Item label="英文名称"><Input value={translatedLabel(design.entity.labels_json)} onChange={event => change({ ...design, entity: { ...design.entity, labels_json: { ...design.entity.labels_json, en: event.target.value } } })} /></Form.Item>
        <Form.Item label="API Name"><Input value={design.entity.api_name} disabled={draft.base_version_id > 0} onChange={event => change({ ...design, entity: { ...design.entity, api_name: event.target.value } })} /></Form.Item>
        <Form.Item label="描述"><Input.TextArea value={design.entity.remark} maxLength={255} onChange={event => change({ ...design, entity: { ...design.entity, remark: event.target.value } })} onBlur={event => { if (!translatedLabel(design.entity.labels_json, 'remark_en')) translateEntity(event.target.value, 'remark_en') }} /></Form.Item>
        <Form.Item label="英文描述"><Input.TextArea value={translatedLabel(design.entity.labels_json, 'remark_en')} onChange={event => change({ ...design, entity: { ...design.entity, labels_json: { ...design.entity.labels_json, remark_en: event.target.value } } })} /></Form.Item>
      </Form>
    </Modal>
    <Modal open={preview} title="表单预览" width={device === 'desktop' ? 960 : 450} footer={null} destroyOnHidden onCancel={() => setPreview(false)}>
      <Segmented value={device} options={[{ value: 'desktop', label: '电脑' }, { value: 'mobile', label: '手机' }]} onChange={setDevice} style={{ marginBottom: 18 }} />
      {preview && <EntityCanvasPreview draft={draft} saved={!dirty && !offline} device={device} />}
    </Modal>
    <Drawer open={rulesOpen} width={720} title="联动规则" onClose={() => setRulesOpen(false)}><RuleDesigner mode="entity" rules={design.rules || []}
      fields={activeFields.map(field => ({ value: field.field, label: field.label, type: field.type, writable: !field.is_system && !isComputedField(field) }))}
      onChange={rules => { if (canWrite) change({ ...design, rules }) }} /></Drawer>
    {advanced && <FieldEditorModal detail={activeDesign} editing={advanced} onClose={() => setAdvanced(undefined)} onSaved={() => setAdvanced(undefined)}
      onDraft={(field, relation) => { updateField(field, relation, true); setAdvanced(undefined) }} />}
    <Modal open={!!plan} title={'发布检查 · 修订 ' + plan?.revision} width={740} onCancel={() => setPlan(undefined)} onOk={() => void publish()}
      okText="确认发布" cancelText="返回设计" okButtonProps={{ disabled: !plan?.allowed || !plan.changes.length }} confirmLoading={busy}>
      {plan && <>
        <Alert showIcon type={plan.allowed ? 'success' : 'warning'} message={plan.allowed ? '检查通过' : '发布暂不可用'}
          description={!plan.allowed && (plan.ddl?.length > 0 ? '结构迁移待执行，请下载 SQL 交由授权 DBA 执行，完成后重新检查。以下其他校验问题也需处理。' : '请处理以下校验或结构问题后重新检查。')}
          action={<Button size="small" loading={busy} onClick={() => void save(true)}>重新检查</Button>} />
        {plan.validation.issues.map((issue, index) => <Alert key={index} type={issue.severity === 'error' ? 'error' : 'warning'} message={issue.message}
          action={issue.field && <Button size="small" onClick={() => { setPlan(undefined); setTab('form'); setSelected(findLayoutNodeByField(tree, issue.field || '')?.id) }}>定位</Button>} />)}
        {plan.changes.map((item, index) => <p key={index}><Tag color={item.blocked ? 'red' : 'blue'}>{item.kind === 'structure' ? '结构准备' : item.blocked ? '校验阻断' : '变更'}</Tag>{item.field} {item.message}</p>)}
        {plan.owned_subtables?.map(child => <details key={child.entity_id}><summary>专属子表 · {child.name}</summary>{child.plan.changes.map((item, index) => <p key={index}><Tag color={item.blocked ? 'red' : 'blue'}>{item.kind === 'structure' ? '结构准备' : item.blocked ? '校验阻断' : '变更'}</Tag>{item.field} {item.message}</p>)}</details>)}
        {plan.ddl?.length > 0 && <details open><summary>所需结构迁移 SQL</summary>
          <Space style={{ marginTop: 8 }}>
            <Button size="small" onClick={async () => {
              try { await navigator.clipboard.writeText(plan.ddl.map(sql => sql.replace(/;?\s*$/, ';')).join('\n')); message.success('SQL 已复制') }
              catch (error) { message.error(errorMessage(error, '复制失败，请下载 SQL')) }
            }}>复制 SQL</Button>
            <Button size="small" onClick={() => saveBlob(new Blob([plan.ddl.map(sql => sql.replace(/;?\s*$/, ';')).join('\n')], { type: 'text/plain' }), design.entity.api_name + '-migration.sql')}>下载 SQL</Button>
          </Space>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{plan.ddl.join('\n')}</pre>
        </details>}
      </>}
    </Modal>
  </div>
}
