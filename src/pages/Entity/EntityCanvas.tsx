import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Alert, App, Button, Checkbox, Collapse, ConfigProvider, Divider, Drawer, Empty, Form, Input, InputNumber, Modal, Segmented, Select, Space, Spin, Table, Tabs, Tag, Tooltip, type ThemeConfig } from 'antd'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { EntityFieldDTO, EntityListItem, EntityRelationDTO, LayoutFieldDTO } from '../../api/entity'
import { fetchAdminEntityDetail, fetchEntities, fetchEntityReferences } from '../../api/entity'
import { type DraftDesign, type DesignPlan, type EntityDraft, type OwnedSubtableDraft, discardEntityRevision, openEntityDraft, previewEntityDraft, publishEntityDraft, restoreEntityVersion, saveEntityDraft } from '../../api/entityDraft'
import { ApiError } from '../../api/http'
import { fetchRoles, fetchDepts, fetchUserList, type DeptOption, type UserDTO, type RoleDTO } from '../../api/system'
import FieldInput from '../../components/fields/FieldInput'
import Icon from '../../components/icons'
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
import { canvasLayout, canvasParentOf, canvasRowBounds, canPlaceCanvasNode, editSiblings, removeCanvasField, equalizeCanvasRow, entityLayout, fieldNode, insertCanvasNode, moveCanvasNode, placeCanvasRow, updateCanvasLayout, type CanvasDropPosition } from '../../utils/entityCanvasLayout'
import { collectLayoutFields, createLayoutContainerNode, dissolveLayoutNode, findLayoutNode, findLayoutNodeByField, insertLayoutNode, renameLayoutField, removeLayoutField, updateLayoutNode, type FormLayout, type FormLayoutNode } from '../../utils/process/formLayout'
import { serialPreview } from '../../utils/serialPreview'
import { shiftDecimalText } from '../../utils/decimal'
import { suggestEntityName } from '../../utils/entityNames'
import { uniqueTranslationCode } from '../../utils/designTranslation'
import { useDesignTranslation } from '../../hooks/useDesignTranslation'
import { errorMessage } from '../../utils/error'
import { DEFAULT_SOURCE_OPTIONS } from '../../utils/fieldConfig'
import { saveBlob } from '../../utils/download'
import { RECORD_SYSTEM_FIELDS, recordSystemField, listLayoutFields } from '../../utils/recordSystemFields'
import './entityCanvas.css'

type Device = 'desktop' | 'mobile'
type DragItem = { component: string } | { field: number } | { node: string } | { systemField: string }
const LAYOUT_DRAG_TYPE = 'application/modelorg-layout'
const dropLabels: Record<CanvasDropPosition, string> = {
  before: '在上方插入新行', after: '在下方插入新行', left: '左侧并排插入', right: '右侧并排插入',
}
interface DropHint {
  container?: string
  target?: string
  position: CanvasDropPosition
  marker?: { left: number; top: number; width: number; height: number }
}
const isFullRowField = (type?: string) => type === 'richtext' || type === 'masterDetail'
const widthOptions = [
  { value: 6, label: '1/4' }, { value: 8, label: '1/3' }, { value: 12, label: '1/2' },
  { value: 16, label: '2/3' }, { value: 18, label: '3/4' }, { value: 24, label: '整行' },
]
const propertyPanelTheme: ThemeConfig = {
  token: {
    fontSize: 13,
    controlHeight: 30,
    controlHeightSM: 24,
  },
  components: {
    Form: { labelFontSize: 12, verticalLabelPadding: '0 0 3px', itemMarginBottom: 10 },
    Input: { inputFontSizeSM: 12, paddingInlineSM: 7 },
    InputNumber: { inputFontSizeSM: 12, paddingInlineSM: 7 },
    Button: { contentFontSizeSM: 12, paddingInlineSM: 7 },
    Collapse: { paddingXS: 5, paddingSM: 8, headerPadding: '5px 8px', contentPadding: '5px 8px', borderlessContentPadding: '5px 8px' },
    Divider: { marginLG: 10 },
  },
}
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
  const dragItem = useRef<DragItem>()
  const [dragging, setDragging] = useState(false)
  const [dropHint, setDropHint] = useState<DropHint>()
  const [subtableDrop, setSubtableDrop] = useState<number>()
  const [resizePreview, setResizePreview] = useState<{ id: string; span: number }>()
  const translation = useDesignTranslation()
  const manualNames = useRef(new Set<number>())
  const knownNewFields = useRef(new Set<number>())
  const newOptionValues = useRef(new Set<string>())
  const design = draft?.design_json
  const tree = useMemo(() => design && canvasLayout(design), [design])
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
  const draggedNode = (item: DragItem) => {
    if ('node' in item) return findLayoutNode(tree, item.node)
    if ('systemField' in item) return findLayoutNodeByField(tree, item.systemField)
    if ('field' in item) {
      const field = design.fields.find(entry => entry.id === item.field)
      return field && findLayoutNodeByField(tree, field.field)
    }
  }

  const dragNodeType = (item: DragItem): FormLayoutNode['type'] | undefined => {
    const existing = draggedNode(item)
    if (existing) return existing.type
    if ('systemField' in item) return recordSystemField(item.systemField) ? 'field' : undefined
    if ('field' in item) return design.fields.some(field => field.id === item.field && field.status === 1) ? 'field' : undefined
    if ('component' in item) {
      const component = ENTITY_COMPONENTS.find(entry => entry.key === item.component)
      if (component && !component.unavailable) return component.type ? 'field' : component.key === 'tabs' ? 'tabs' : 'group'
    }
  }

  const acceptsDrag = (item: DragItem, container?: string) => {
    const type = dragNodeType(item)
    return !!type && canPlaceCanvasNode(tree, type, container, draggedNode(item)?.id)
  }

  const insert = (drag: DragItem, target?: string, position: CanvasDropPosition = 'after', container?: string, fromDrag = false) => {
    if (!canWrite) return
    const existing = draggedNode(drag)
    if (('field' in drag || 'systemField' in drag) && existing && !fromDrag) { pick(existing.id); return }
    const destination = target ? canvasParentOf(tree, target) : container
    if (!acceptsDrag(drag, destination)) { message.warning('该组件不能放入当前容器'); return }
    const placement = { target, position, container: destination, mobile: device === 'mobile' }
    if (existing) {
      const next = moveCanvasNode(tree, existing.id, placement)
      if (next !== tree) { changeTree(next); pick(existing.id) }
      return
    }

    let nextDesign = design
    let node: FormLayoutNode
    if ('component' in drag) {
      const component = ENTITY_COMPONENTS.find(item => item.key === drag.component)
      if (!component || component.unavailable) return
      if (!component.type) {
        node = createLayoutContainerNode(component.key === 'tabs' ? 'tabs' : 'group', tree)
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
    } else if ('systemField' in drag) {
      const field = recordSystemField(drag.systemField)
      if (!field) return
      node = fieldNode(field)
    } else if ('field' in drag) {
      const field = design.fields.find(item => item.id === drag.field && item.status === 1)
      if (!field) return
      node = fieldNode(field)
    } else return
    const next = insertCanvasNode(tree, node, placement)
    if (next !== tree) { changeTree(next, nextDesign); pick(node.id) }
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

  const clearDrag = () => {
    dragItem.current = undefined
    setDragging(false)
    setDropHint(undefined)
    setSubtableDrop(undefined)
  }

  const setDrag = (event: DragEvent, payload: DragItem) => {
    event.stopPropagation()
    if (!canWrite || resizePreview) { event.preventDefault(); return }
    dragItem.current = payload
    setDragging(true)
    event.dataTransfer.setData(LAYOUT_DRAG_TYPE, serialize(payload))
    event.dataTransfer.effectAllowed = draggedNode(payload) ? 'move' : 'copy'
  }

  const getDropHint = (event: DragEvent<HTMLElement>, nodes: FormLayoutNode[], container?: string): DropHint | undefined => {
    const source = dragItem.current
    if (!canWrite || !source || !acceptsDrag(source, container)) return
    const grid = event.currentTarget
    const gridBox = grid.getBoundingClientRect()
    const tail = grid.querySelector<HTMLElement>(':scope > .ec-drop-tail')
    const tailBox = tail?.getBoundingClientRect()
    if (tailBox && (!nodes.length || event.clientY >= tailBox.top)) {
      return { container, position: 'after' }
    }

    // Use the entire grid as a drop surface, including the gaps and unused space in a row.
    const targets = Array.from(grid.children).filter((child): child is HTMLElement =>
      child instanceof HTMLElement && !!child.dataset.layoutNode)
    const distance = (box: DOMRect) => {
      const dx = Math.max(box.left - event.clientX, event.clientX - box.right, 0)
      const dy = Math.max(box.top - event.clientY, event.clientY - box.bottom, 0)
      return dx * dx + dy * dy
    }
    const nearest = targets.map(element => ({ id: element.dataset.layoutNode, box: element.getBoundingClientRect() }))
      .reduce<{ id?: string; box: DOMRect } | undefined>((best, target) =>
        !best || distance(target.box) < distance(best.box) ? target : best, undefined)
    const sourceNode = draggedNode(source)
    if (!nearest?.id || nearest.id === sourceNode?.id) return
    const index = nodes.findIndex(node => node.id === nearest.id)
    if (index < 0) return
    const target = nodes[index]
    const sourceField = 'systemField' in source ? recordSystemField(source.systemField)
      : 'field' in source ? design.fields.find(field => field.id === source.field)
      : sourceNode?.type === 'field' ? design.fields.find(field => field.field === sourceNode.field) || recordSystemField(sourceNode.field) : undefined
    const sourceComponent = 'component' in source ? ENTITY_COMPONENTS.find(item => item.key === source.component) : undefined
    const sourceType = sourceField?.type || sourceComponent?.type
    const { start, end } = canvasRowBounds(nodes, index)
    const row = nodes.slice(start, end)
    const remaining = row.filter(node => node.id !== sourceNode?.id)
    const canShare = device === 'desktop' && target.type === 'field' && !!sourceType && !isFullRowField(sourceType)
      && remaining.length < 4 && remaining.every(node =>
        node.type === 'field' && !isFullRowField(design.fields.find(field => field.field === node.field)?.type))
    const box = nearest.box
    const vertical = event.clientY - box.top
    const edge = Math.min(24, box.height * 0.24)
    let position: CanvasDropPosition
    if (!canShare) position = vertical < box.height / 2 ? 'before' : 'after'
    else if (vertical < edge) position = 'before'
    else if (vertical > box.height - edge) position = 'after'
    else position = event.clientX < box.left + box.width / 2 ? 'left' : 'right'
    const side = position === 'left' || position === 'right'
    return {
      container, target: target.id, position,
      marker: {
        left: side ? (position === 'left' ? box.left : box.right) - gridBox.left : 0,
        top: (position === 'after' ? box.bottom : box.top) - gridBox.top,
        width: side ? 0 : gridBox.width,
        height: side ? box.height : 0,
      },
    }
  }

  const overGrid = (event: DragEvent<HTMLElement>, nodes: FormLayoutNode[], container?: string) => {
    if (!canWrite || !dragItem.current || !acceptsDrag(dragItem.current, container)) return
    event.preventDefault()
    event.stopPropagation()
    const hint = getDropHint(event, nodes, container)
    event.dataTransfer.dropEffect = hint ? (draggedNode(dragItem.current) ? 'move' : 'copy') : 'none'
    setSubtableDrop(undefined)
    setDropHint(current => serialize(current) === serialize(hint) ? current : hint)
  }

  const dropOnGrid = (event: DragEvent<HTMLElement>, nodes: FormLayoutNode[], container?: string) => {
    if (!canWrite || !dragItem.current || !acceptsDrag(dragItem.current, container)) return
    event.preventDefault()
    event.stopPropagation()
    const hint = getDropHint(event, nodes, container)
    const item = dragItem.current
    clearDrag()
    if (hint) insert(item, hint.target, hint.position, container, true)
  }

  const overContainer = (event: DragEvent<HTMLElement>, container: string, tabsId?: string) => {
    const item = dragItem.current
    if (!canWrite || !item || !acceptsDrag(item, container)) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = draggedNode(item) ? 'move' : 'copy'
    if (tabsId) setActiveSections(state => state[tabsId] === container ? state : { ...state, [tabsId]: container })
    setSubtableDrop(undefined)
    setDropHint(current => current?.container === container && !current.target ? current : { container, position: 'after' })
  }

  const dropIntoContainer = (event: DragEvent<HTMLElement>, container: string, tabsId?: string) => {
    const item = dragItem.current
    if (!canWrite || !item || !acceptsDrag(item, container)) return
    event.preventDefault()
    event.stopPropagation()
    if (tabsId) setActiveSections(state => ({ ...state, [tabsId]: container }))
    clearDrag()
    insert(item, undefined, 'after', container, true)
  }

  const leaveContainer = (event: DragEvent<HTMLElement>, container?: string) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
    setDropHint(current => current?.container === container ? undefined : current)
  }

  const isContainerTarget = (container: string | undefined) =>
    !!dropHint && dropHint.container === container && !dropHint.target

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
    const next = target ? placeCanvasRow(tree, target.id, node, true) : insertLayoutNode(tree, node)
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
    return <div className={'ec-subtable-designer' + (subtableDrop === field.id ? ' is-drop-target' : '')} onDragOver={event => {
      const item = dragItem.current
      if (item && 'component' in item && ENTITY_COMPONENTS.some(component => component.key === item.component
        && component.type && !['richtext', 'stat', 'masterDetail', 'signature'].includes(component.key))) {
        event.preventDefault(); event.stopPropagation()
        event.dataTransfer.dropEffect = 'copy'
        setDropHint(undefined)
        setSubtableDrop(field.id)
      } else if (Array.from(event.dataTransfer.types).includes('application/modelorg-detail-column')) {
        event.preventDefault(); event.stopPropagation()
      }
    }} onDragLeave={event => {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
      setSubtableDrop(current => current === field.id ? undefined : current)
    }} onDrop={event => {
      const item = dragItem.current
      if (!item || !('component' in item)) return
      const component = ENTITY_COMPONENTS.find(entry => entry.key === item.component)
      if (!component?.type || ['richtext', 'stat', 'masterDetail', 'signature'].includes(component.key)) return
      event.preventDefault(); event.stopPropagation()
      clearDrag()
      addColumn(owner, component)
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
      {subtableDrop === field.id && <span className="ec-detail-drop-hint">添加明细列</span>}
      <Button type="link" disabled>＋ 添加一行</Button>
    </div>
  }

  const draggingNodeId = dragging && dragItem.current ? draggedNode(dragItem.current)?.id : undefined

  const renderNodes = (nodes: FormLayoutNode[], container?: string): ReactNode => <div className="ec-grid" data-device={device}
    onDragOver={event => overGrid(event, nodes, container)} onDrop={event => dropOnGrid(event, nodes, container)}
    onDragLeave={event => leaveContainer(event, container)}>
    {nodes.map(node => {
      const field = node.type === 'field' ? design.fields.find(item => item.field === node.field) || recordSystemField(node.field) : undefined
      const active = selected === node.id
      const source = draggingNodeId === node.id
      const span = resizePreview?.id === node.id ? resizePreview.span : node.span || 24
      if (node.type === 'field') return <div key={node.id} data-layout-node={node.id}
        className={'ec-field' + (active ? ' selected' : '') + (source ? ' is-dragging' : '')}
        style={{ gridColumn: 'span ' + span }}
        role="button" tabIndex={0} aria-pressed={active} onClick={event => { event.stopPropagation(); pick(node.id) }}
        onKeyDown={event => { if (event.key === 'Enter') pick(node.id) }} draggable={canWrite && !!field}
        onDragStart={event => setDrag(event, { node: node.id })}>
        <div className="ec-label">{field?.label || '标题'} {node.type === 'field' && recordSystemField(node.field) && <Tag>只读</Tag>} {field?.validate_json?.required && <span className="required">*</span>} {design.entity.title_field === node.field && <span className="ec-star">☆</span>}
          {active && canWrite && <Space size={0} className="ec-field-actions">
            <Button size="small" type="text" aria-label="上移" onClick={event => { event.stopPropagation(); move(node.id, -1) }}>↑</Button>
            <Button size="small" type="text" aria-label="下移" onClick={event => { event.stopPropagation(); move(node.id, 1) }}>↓</Button>
            {field && !field.is_system && <Button size="small" type="text" aria-label="复制字段" onClick={event => { event.stopPropagation(); copyField(field) }}>复制</Button>}
            <Button size="small" type="text" aria-label="从画布移除" onClick={event => { event.stopPropagation(); changeTree(removeCanvasField(tree, node.field)); setSelected(undefined) }}>移除</Button>
          </Space>}
        </div>
        <div className={"ec-field-control" + (field?.type === "masterDetail" ? " subtable-control" : "")}>
          {node.type === 'field' && recordSystemField(node.field) ? <Input disabled placeholder="保存后自动生成" /> : field ? field.type === 'masterDetail' ? renderSubtable(field)
            : <FieldInput field={field} disabled options={field.options_json || []} placeholder={field.props_json?.placeholder || '请输入' + field.label} />
            : <Input disabled placeholder="请输入标题" />}
        </div>
        {active && canWrite && device === 'desktop' && <span className="ec-resize-handle" role="separator" aria-label="调整字段宽度" aria-orientation="vertical"
          title="拖动调整宽度" onPointerDown={event => {
            event.stopPropagation(); event.preventDefault()
            const start = event.clientX
            const handle = event.currentTarget
            const parent = handle.closest('.ec-grid')?.getBoundingClientRect()
            if (!parent?.width) return
            const initial = node.span || 24
            const nextSpan = (clientX: number) => {
              const desired = initial + 24 * (clientX - start) / parent.width
              return Math.max(1, Math.min(24, Math.round(desired)))
            }
            setResizePreview({ id: node.id, span: initial })
            handle.setPointerCapture(event.pointerId)
            const move = (moveEvent: PointerEvent) => setResizePreview({ id: node.id, span: nextSpan(moveEvent.clientX) })
            const cleanup = () => {
              handle.removeEventListener('pointermove', move)
              handle.removeEventListener('pointerup', finish)
              handle.removeEventListener('pointercancel', cleanup)
              handle.removeEventListener('lostpointercapture', cleanup)
              setResizePreview(undefined)
            }
            const finish = (end: PointerEvent) => {
              const width = nextSpan(end.clientX)
              cleanup()
              if (width !== initial) changeTree(updateLayoutNode(tree, node.id, current => ({ ...current, span: width })))
            }
            handle.addEventListener('pointermove', move)
            handle.addEventListener('pointerup', finish)
            handle.addEventListener('pointercancel', cleanup)
            handle.addEventListener('lostpointercapture', cleanup)
          }}><span className="ec-resize-value">{span}/24</span></span>}
      </div>
      const isTabs = node.type === 'tabs' || node.type === 'steps'
      const groupTitle = isTabs ? (node.type === 'tabs' ? '标签页' : '分步骤')
        : node.type === 'grid' ? '分栏' : node.type === 'table' ? '表格布局' : node.title
      const hasChildren = node.type === 'collapse' || node.type === 'grid'
        || node.type === 'group' && node.description === undefined && !node.reference
      return <section key={node.id} data-layout-node={node.id}
        className={'ec-container' + (active ? ' selected' : '') + (source ? ' is-dragging' : '')}
        style={{ gridColumn: '1 / -1' }} onClick={event => { event.stopPropagation(); pick(node.id) }}>
        <div className={'ec-container-head' + (isContainerTarget(node.id) ? ' is-drop-target' : '')}
          draggable={canWrite} onDragStart={event => setDrag(event, { node: node.id })}
          title={canWrite ? '拖动整个' + groupTitle : undefined}
          onDragOver={hasChildren ? event => overContainer(event, node.id) : undefined}
          onDragLeave={hasChildren ? event => leaveContainer(event, node.id) : undefined}
          onDrop={hasChildren ? event => dropIntoContainer(event, node.id) : undefined}>
          {canWrite && <span className="ec-container-grip" aria-hidden="true"><Icon name="drag_indicator" size={18} /></span>}
          <h4>{groupTitle}</h4>
          {node.type === 'group' && node.reference && <Tag>实时引用</Tag>}
          {isContainerTarget(node.id) && <span className="ec-container-target-label">放入当前分组</span>}
        </div>
        {isTabs ? <Tabs activeKey={activeSections[node.id] || node.sections[0]?.id}
          onChange={key => { setActiveSections(state => ({ ...state, [node.id]: key })); pick(node.id) }}
          items={node.sections.map(section => ({
            key: section.id,
            label: <span className={'ec-tab-drop-label' + (isContainerTarget(section.id) ? ' is-drop-target' : '')}
              title={canWrite ? '拖入此标签页' : undefined}
              onDragEnter={event => overContainer(event, section.id, node.id)}
              onDragOver={event => overContainer(event, section.id, node.id)}
              onDragLeave={event => leaveContainer(event, section.id)}
              onDrop={event => dropIntoContainer(event, section.id, node.id)}>{section.title}</span>,
            children: renderNodes(section.children, section.id),
          }))} /> : node.type === 'table' ? <Alert message="旧版表格布局" />
            : node.type === 'group' && node.reference ? <Input disabled placeholder="随关联记录实时展示" />
              : node.type === 'group' && node.description !== undefined ? <div style={{ whiteSpace: 'pre-wrap' }}>{node.description}</div>
                : renderNodes(node.children, node.id)}
      </section>
    })}
    {canWrite && <div className={'ec-drop-tail' + (!nodes.length ? ' ec-drop-empty' : '') + (isContainerTarget(container) ? ' is-drop-target' : '')}>
      {container ? '拖入组件或现有字段' : nodes.length ? '拖到表单外层另起一行' : '从组件库拖入组件'}
    </div>}
    {dropHint && dropHint.container === container && dropHint.target && dropHint.marker && <div
      className={'ec-drop-indicator ' + dropHint.position} style={dropHint.marker}>
      <span>{dropLabels[dropHint.position]}</span>
    </div>}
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
      options.forEach(option => translateField(selectedField, option.label, option.value))
    }
    setOptionPaste(false)
  }
  // Apply asynchronous suggestions to the current revision and original field, even if selection changed.
  const translateField = (field: EntityFieldDTO, source: string, optionValue?: string, owner = selectedChild?.parentFieldId) => {
    if (hasLocalReferences(activeDesign, field)) return
    if (optionValue === undefined) {
      if (field.id > 0 || !knownNewFields.current.has(field.id) || manualNames.current.has(field.id)) return
    } else if (!((field.id < 0 || newOptionValues.current.has(optionValue)) && /^(option_\d+|opt_[a-f0-9]+)$/.test(optionValue))) {
      return
    }
    const revision = draft.revision
    const entityId = draft.entity_id
    const requestKey = [owner, field.id, optionValue ?? 'field'].join(':')
    void translation.run(requestKey, source, result => {
      if (!result.code) return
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
          if (!option || option.label !== source || hasLocalReferences(target, old)) return current
          // Only uncommitted placeholder IDs can be translated. Published values remain stable.
          const canRename = (old.id < 0 || newOptionValues.current.has(option.value)) && /^(option_\d+|opt_[a-f0-9]+)$/.test(option.value)
          if (!canRename) return current
          const value = uniqueTranslationCode(result.code, (old.options_json || []).filter(item => item !== option).map(item => item.value))
          const defaultValue: unknown = old.props_json?.default_value
          const nextDefault = Array.isArray(defaultValue) ? defaultValue.map(item => item === option.value ? value : item)
            : defaultValue === option.value ? value : defaultValue
          next = { ...old, options_json: old.options_json?.map(item => item === option ? { ...item, value } : item),
            props_json: nextDefault === defaultValue ? old.props_json : { ...old.props_json, default_value: nextDefault } }
        } else {
          if (old.label !== source || old.id > 0 || !knownNewFields.current.has(old.id) || manualNames.current.has(old.id) ||
            old.field !== field.field || hasLocalReferences(target, old)) return current
          next = { ...old, field: nextName(target, result.code, old.id) }
        }
        if (next.field === old.field && next.options_json === old.options_json) return current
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

  const titleEligible = !selectedChild && (selectedComponent?.key === 'input' || selectedField?.type === 'serial')

  const fieldProperties = selectedField && <Form layout="vertical" size="small" disabled={!canWrite || selectedField.is_system || selectedField.status === 0}>
    <Form.Item label="组件类型"><Tag>{selectedComponent?.label || '旧版配置 · ' + selectedField.type}</Tag></Form.Item>
    <Form.Item label="字段名称" required><Input value={selectedField.label} onChange={event => {
      const label = event.target.value
      const suggestion = knownNewFields.current.has(selectedField.id) && !manualNames.current.has(selectedField.id) && !hasLocalReferences(activeDesign, selectedField) ? suggestEntityName(label) : ''
      updateField({ ...selectedField, label, field: suggestion ? nextName(activeDesign, suggestion, selectedField.id) : selectedField.field })
    }} onBlur={event => {
      if (!suggestEntityName(event.target.value)) translateField(selectedField, event.target.value)
    }} /></Form.Item>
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
            onBlur={event => translateField(selectedField, event.target.value, option.value)} />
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
    {!selectedChild && selectedNode?.type === 'field' && <Form.Item label="宽度" style={{ marginTop: 8 }}>
      <Select value={selectedNode.span || 24} options={widthOptions.some(option => option.value === (selectedNode.span || 24)) ? widthOptions : [...widthOptions, { value: selectedNode.span || 24, label: (selectedNode.span || 24) + '/24' }]}
        onChange={span => changeTree(updateLayoutNode(tree, selectedNode.id, node => ({ ...node, span })))} />
      <Button size="small" onClick={() => changeTree(equalizeCanvasRow(tree, selectedNode.id))}>等分本行</Button>
    </Form.Item>}
    <Collapse ghost size="small" items={[
      { key: 'hint', label: '提示与说明', children: <>
        <Form.Item label="占位提示"><Input value={selectedField.props_json?.placeholder ?? ''} onChange={event => fieldProps({ placeholder: event.target.value })} /></Form.Item>
        <Form.Item label="帮助说明"><Input.TextArea value={selectedField.props_json?.help ?? ''} onChange={event => fieldProps({ help: event.target.value })} /></Form.Item>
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

  const selectedSystemField = selectedNode?.type === 'field' ? recordSystemField(selectedNode.field) : undefined
  const systemProperties = selectedSystemField && selectedNode && <div>
    <Tag>系统字段 · 只读</Tag>
    <h4>{selectedSystemField.label}</h4>
    <p className="v-meta">由系统自动生成或更新，仅可调整展示位置，不能编辑、停用或删除系统字段。</p>
    <Button disabled={!canWrite} onClick={() => { changeTree(removeCanvasField(tree, selectedSystemField.field)); setSelected(undefined) }}>从画布移除</Button>
  </div>
  const propertyPanel = <ConfigProvider componentSize="small" theme={propertyPanelTheme} space={{ size: 6 }}>
    <div className="ec-property-panel">
      <div className="ec-panel-title">{selectedChild ? parentSelectedField?.label + " / " + selectedField?.label : selectedField ? "字段属性" : "布局属性"}</div>
      {selectedChild && <Button type="link" onClick={() => setSelectedChild(undefined)}>返回子表配置</Button>}
      {systemProperties || fieldProperties || containerProperties || <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择画布中的组件后编辑属性" />}
    </div>
  </ConfigProvider>

  const groups = [...new Set(ENTITY_COMPONENTS.map(component => component.group))]
  const libraryPanel = <>
    <Segmented block size="small" value={library} options={[{ value: 'components', label: '组件' }, { value: 'fields', label: '字段' }]}
      onChange={value => { setLibrary(value === 'fields' ? 'fields' : 'components'); setSearch('') }} />
    <Input.Search size="small" allowClear value={search} placeholder={library === 'components' ? '搜索组件' : '搜索字段'} onChange={event => setSearch(event.target.value)} style={{ margin: '8px 0' }} />
    {library === 'components' ? <div className="ec-component-groups">
      {groups.map(group => {
        const components = ENTITY_COMPONENTS.filter(component => component.group === group && (!search || (component.label + component.key).toLowerCase().includes(search.toLowerCase())))
        if (!components.length) return null
        return <section key={group} className="ec-component-group">
          <h3>{group}</h3>
          <div className="ec-components">{components.map(component =>
            <Tooltip key={component.key} title={component.unavailable ? '签署存档服务待接入' : '拖入画布或点击添加'}>
              <button type="button" disabled={!canWrite || component.unavailable} draggable={canWrite && !component.unavailable}
                onDragStart={event => setDrag(event, { component: component.key })} onClick={() => clickComponent(component)}>{component.label}</button>
            </Tooltip>)}</div>
        </section>
      })}
    </div> : <Collapse ghost defaultActiveKey={['custom']} items={[
      { key: 'custom', label: '自定义字段', children: design.fields.filter(field => !field.is_system && field.status === 1 && (field.label + field.field).toLowerCase().includes(search.toLowerCase())).map(field =>
        <button className="ec-field-list" type="button" key={field.id} draggable={canWrite} onDragStart={event => setDrag(event, { field: field.id })}
          onClick={() => insert({ field: field.id })}>{field.label} <span>{placed.has(field.field) ? '✓' : '+'}</span></button>) },
      { key: 'system', label: '系统字段', children: [...RECORD_SYSTEM_FIELDS, ...design.fields.filter(field => field.is_system && !recordSystemField(field.field))]
        .filter(field => (field.label + field.field).toLowerCase().includes(search.toLowerCase())).map(field => recordSystemField(field.field)
          ? <button className="ec-field-list" type="button" key={field.id} draggable={canWrite} disabled={!canWrite}
            onDragStart={event => setDrag(event, { systemField: field.field })}
            onClick={() => insert({ systemField: field.field })}>{field.label} <span>{placed.has(field.field) ? '✓' : '只读 +'}</span></button>
          : <div key={field.id}>{field.label}</div>) },
      { key: 'disabled', label: '已停用', children: design.fields.filter(field => field.status === 0).map(field => <Button type="link" key={field.id} onClick={() => pick('field_' + field.id)}>{field.label}</Button>) },
    ]} />}
  </>

  const listLayout = entityLayout(design, 'list')
  const activeFields = design.fields.filter(field => field.status === 1)
  const listFields = listLayoutFields(listLayout, activeFields)
  const listFieldOptions = [...activeFields.filter(field => field.field !== 'title' && !recordSystemField(field.field)), ...RECORD_SYSTEM_FIELDS]

  const changeList = (fields: LayoutFieldDTO[], settings: Record<string, unknown> = {}) => {
    const layout = { id: 0, entity_id: design.entity.id, layout_type: 'list', name: '默认列表布局', is_default: true, ...listLayout,
      schema_json: { ...listLayout?.schema_json, ...settings, fields, system_fields_configured: true } }
    change({ ...design, layouts: listLayout ? design.layouts.map(item => item.layout_type === 'list' && item.id === listLayout.id ? layout : item) : [...design.layouts, layout] })
  }
  const roleAcl = design.acls.find(item => item.role_id === roleID)
  const listPanel = <div className="ec-content-card"><h3>列表字段</h3>
    <Select mode="multiple" value={listFields.filter(item => item.visible !== false).map(item => item.field)} style={{ width: '100%' }}
      disabled={!canWrite} options={[{ value: 'title', label: '系统标题' }, ...listFieldOptions.map(field => ({ value: field.field, label: field.label }))]}
      onChange={keys => changeList(keys.map(field => ({ ...listFields.find(item => item.field === field), field, width: listFields.find(item => item.field === field)?.width || 'full', visible: true })))} />
    <Form layout="vertical" style={{ marginTop: 12 }}>
      <Form.Item label="关键字搜索字段"><Select mode="multiple" value={(listLayout?.schema_json?.search_fields as string[] | undefined) || ['title']} disabled={!canWrite}
        options={[{ value: 'title', label: '标题' }, ...activeFields.filter(field => ['input', 'textarea', 'richtext', 'serial', 'select', 'radio'].includes(field.type)).map(field => ({ value: field.field, label: field.label }))]}
        onChange={search_fields => changeList(listFields, { search_fields })} /></Form.Item>
    </Form>
    <p className="v-meta" style={{ margin: '12px 0 4px' }}>仅勾选「点击打开详情」的字段可以点击进入记录详情，其他字段可直接选择、复制；不勾选任何字段也可使用列表的「详情」按钮。</p>
    <Table size="small" style={{ marginTop: 12 }} rowKey="field" pagination={false} dataSource={listFields.filter(item => item.visible !== false)} columns={[
      { title: '列', render: (_, item) => listFieldOptions.find(field => field.field === item.field)?.label || (item.field === 'title' ? '系统标题' : item.field) },
      { title: '点击打开详情', render: (_, item) => <Checkbox
        aria-label={`${listFieldOptions.find(field => field.field === item.field)?.label || (item.field === 'title' ? '系统标题' : item.field)}点击打开详情`}
        checked={item.openDetail === true} disabled={!canWrite}
        onChange={event => changeList(listFields.map(old => old.field === item.field ? { ...old, openDetail: event.target.checked } : old))} /> },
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
  return <div className="ec-page" onDragEnd={clearDrag}>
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
          <div className={'ec-paper' + (device === 'mobile' ? ' mobile' : '') + (dragging ? ' is-dragging' : '')}>
            <h2 onClick={() => { setSelected(undefined); setSelectedChild(undefined) }}>{design.entity.name}</h2>
            {canWrite && <div className="ec-layout-hint">{device === 'desktop' ? '左右并排，上下换行；拖动容器标题调整位置，字段可拖入其他容器' : '拖动字段或容器标题调整位置'}</div>}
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
    <Drawer className="ec-mobile-panel" open={mobilePanel === 'properties'} width={300} title="属性" styles={{ body: { padding: '12px 10px' } }} onClose={() => setMobilePanel(undefined)}>{propertyPanel}</Drawer>
    <Modal open={optionPaste} title="批量添加选项" okText="添加" onCancel={() => setOptionPaste(false)} onOk={pasteOptions}>
      <Input.TextArea rows={7} placeholder="一行一个选项" value={optionText} onChange={event => setOptionText(event.target.value)} />
    </Modal>
    <Modal open={settings} title="实体设置" onCancel={() => setSettings(false)} footer={<Button onClick={() => setSettings(false)}>完成</Button>}>
      <Form layout="vertical" disabled={!canWrite}>
        <Form.Item label="实体名称"><Input value={design.entity.name} onChange={event => change({ ...design, entity: { ...design.entity, name: event.target.value } })} /></Form.Item>
        <Form.Item label="API Name"><Input value={design.entity.api_name} disabled={draft.base_version_id > 0} onChange={event => change({ ...design, entity: { ...design.entity, api_name: event.target.value } })} /></Form.Item>
        <Form.Item label="描述"><Input.TextArea value={design.entity.remark} maxLength={255} onChange={event => change({ ...design, entity: { ...design.entity, remark: event.target.value } })} /></Form.Item>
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
