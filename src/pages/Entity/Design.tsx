import { useDesignTranslation } from '../../hooks/useDesignTranslation'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  App,
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
} from 'antd'

import type {
  EntityDetailDTO,
  EntityFieldDTO,
  EntityLayoutDTO,
  EntityLayoutType,
  EntityPublishResult,
  EntityViewCatalogDTO,
  LayoutFieldDTO,
} from '../../api/entity'
import {
  fetchAdminEntityDetail,
  fetchAdminEntityLayout,
  fetchAdminEntityViews,
  offlineEntity,
  publishEntity,
  saveEntityLayout,
  validateEntityDesign,
  updateEntity,
} from '../../api/entity'
import type { DesignIssue } from '../../api/design'
import { TITLE_FIELD } from '../../components/entity/recordField'
import DesignIssuePanel from '../../components/design/DesignIssuePanel'
import LegacyPageEventMappingList from '../../components/design/LegacyPageEventMappingList'
import EntityViewManager from '../../components/entity/EntityViewManager'
import { FIELD_TYPE_LABEL } from '../../components/fields/types'
import Icon, { isIconName, type IconName } from '../../components/icons'
import { useUndoRedo } from '../../hooks/useUndoRedo'
import { useAuthStore } from '../../store/auth'
import { hasVisibleDesignOverlay } from '../../utils/designOverlay'
import { errorMessage } from '../../utils/error'
import {
  configuredLayoutFields,
  isEntityLayoutConfigured,
} from '../../utils/entityLayout'
import { collectEntityLocalIssues } from '../../utils/entityDesignCheck'
import {
  initialDesignIssueFilters,
  markDesignIssuesStale,
  mergeDesignIssueResults,
} from '../../utils/designIssues'
import {
  downloadDesignBackup,
  serializeDesignBackup,
} from '../../utils/process/designBackup'
import PermissionPanel, {
  type EntityPermissionDraft,
} from './PermissionPanel'
import EntityLayoutPreview from './EntityLayoutPreview'
import RelationGraphPanel from './RelationGraphPanel'
import EntityRulePanel from './EntityRulePanel'
import EntityAutomationPanel from './EntityAutomationPanel'
import EntityDraftEditor from './EntityDraftEditor'
import EntityMaintenancePanel from './EntityMaintenancePanel'
import EntitySimulationPanel from './EntitySimulationPanel'
import { asRecord } from './entityMetadata'
import { EntityFieldsPanel, FieldEditorModal } from './EntityFieldsPanel'

type EntityDesignerTab =
  | 'base'
  | 'fields'
  | 'relations'
  | 'layout'
  | 'rules'
  | 'permissions'
  | 'simulation'

interface BaseInfoActions {
  save: () => Promise<boolean>
}

interface EntityLayoutDraftSnapshot {
  name: string
  fields: LayoutFieldDTO[]
  components: PageComponentConfig[]
  events: PageEventConfig[]
}

interface LayoutCopyResult {
  skipped: string[]
}

interface EntityLayoutBackup {
  savedAt: string
  baseline: string
  design: EntityLayoutDraftSnapshot
}

function collectEntityLayoutCandidates(
  detail: EntityDetailDTO,
  currentType: EntityLayoutType,
  current: EntityLayoutDraftSnapshot,
  cache: Partial<Record<EntityLayoutType, EntityLayoutDraftSnapshot>>,
  currentReady = true,
): EntityLayoutDTO[] {
  const persisted = detail.layouts as unknown as EntityLayoutDTO[]
  const hasCurrent = persisted.some((item) => item.layout_type === currentType)
  const effectiveCurrent = currentReady ? current : cache[currentType]
  const layouts = persisted.map((item) => {
    const draft = item.layout_type === currentType
      ? effectiveCurrent
      : cache[item.layout_type]
    if (!draft) return item
    const originalSchema = item.schema_json || {}
    const schema: NonNullable<EntityLayoutDTO['schema_json']> = {
      ...originalSchema,
      components: draft.components,
      events: draft.events,
    }
    if (
      Array.isArray(originalSchema.fields) ||
      draft.fields.length > 0
    ) {
      schema.fields = draft.fields
    } else {
      delete schema.fields
    }
    return {
      ...item,
      name: draft.name || item.name,
      schema_json: schema,
    }
  })
  if (!hasCurrent && effectiveCurrent) {
    layouts.push({
      id: 0,
      entity_id: detail.entity.id,
      layout_type: currentType,
      name: effectiveCurrent.name,
      schema_json: {
        ...(effectiveCurrent.fields.length > 0
          ? { fields: effectiveCurrent.fields }
          : {}),
        components: effectiveCurrent.components,
        events: effectiveCurrent.events,
      },
    })
  }
  return layouts
}

const entityLayoutBackupKey = (
  uid: number,
  entityId: number,
  layoutType: EntityLayoutType,
) =>
  `modelorg:entity-layout:${uid}:${entityId}:${layoutType}`

const removeEntityLayoutBackup = (key: string) => {
  if (!key) return
  try {
    window.localStorage.removeItem(key)
  } catch (error) {
    console.warn('清理本地布局副本失败', error)
  }
}

type PageTabKey = 'detail' | 'business' | 'approval'
type PageCoreKey = 'titleButtons' | 'summary' | 'detailTabs' | 'businessFlow' | 'approvalFlow'

interface PageComponentConfig {
  id: string
  type: string
  label: string
  tab: PageTabKey
  props?: Record<string, unknown>
}

interface PageEventConfig {
  id: string
  category: string
  trigger: string
  action: string
}

interface PagePaletteItem {
  type: string
  label: string
  description: string
  builtIn?: boolean
  tab?: PageTabKey
}

interface PagePaletteGroup {
  key: string
  title: string
  items: PagePaletteItem[]
}

const PAGE_TAB_OPTIONS: Array<{ value: PageTabKey; label: string }> = [
  { value: 'detail', label: '详细信息' },
  { value: 'business', label: '业务流程' },
  { value: 'approval', label: '审批流程' },
]

const PAGE_EVENT_CATEGORY_OPTIONS = [
  { value: 'page_load', label: '页面加载事件' },
  { value: 'field_change', label: '字段变更事件' },
  { value: 'validation', label: '校验事件' },
  { value: 'button_click', label: '按钮点击事件' },
]

const PAGE_EVENT_TRIGGER_OPTIONS: Record<string, Array<{ value: string; label: string }>> = {
  page_load: [{ value: 'page_load', label: '页面加载时' }],
  field_change: [{ value: 'field_change', label: '字段值变更时' }],
  validation: [
    { value: 'before_save', label: '保存前校验' },
    { value: 'before_submit', label: '提交前校验' },
  ],
  button_click: [
    { value: 'button_click', label: '按钮点击时' },
    { value: 'custom_action', label: '自定义操作' },
  ],
}

const PAGE_PALETTE_GROUPS: PagePaletteGroup[] = [
  {
    key: 'general',
    title: '通用组件',
    items: [
      { type: 'titleButtons', label: '标题和按钮', description: '页面标题与操作按钮', builtIn: true },
      { type: 'summary', label: '摘要信息', description: '展示关键字段摘要', builtIn: true },
      { type: 'relatedTeam', label: '相关团队', description: '展示与维护相关团队', tab: 'detail' },
      { type: 'activity', label: '动态', description: '记录操作动态时间线', tab: 'detail' },
      { type: 'detailTabs', label: '详细信息', description: '展示实体字段信息', builtIn: true },
      { type: 'changeLog', label: '修改记录', description: '查看字段修改历史', tab: 'detail' },
      { type: 'businessFlow', label: '业务流程', description: '展示业务流程页签', builtIn: true },
      { type: 'approvalFlow', label: '审批流程', description: '展示审批流程页签', builtIn: true },
      { type: 'embedPage', label: '嵌入页面', description: '嵌入外部页面或地址', tab: 'detail' },
      { type: 'chart', label: '图表', description: '展示统计图表', tab: 'detail' },
      { type: 'eSign', label: '电子签', description: '电子签署组件', tab: 'detail' },
      { type: 'genericRelation', label: '通用关联组件', description: '展示关联记录列表', tab: 'detail' },
      { type: 'table', label: '表格组件', description: '展示明细表格', tab: 'detail' },
      { type: 'textbox', label: '文本框', description: '展示说明文字', tab: 'detail' },
      { type: 'keyInfo', label: '关键信息', description: '突出展示关键字段', tab: 'detail' },
      { type: 'dashboard', label: '驾驶舱', description: '展示业务指标概览', tab: 'detail' },
      { type: 'businessFlowWidget', label: '业务流组件', description: '业务流程处理组件', tab: 'business' },
      { type: 'stageProgress', label: '阶段推进器组件', description: '推进业务阶段', tab: 'business' },
      { type: 'approvalWidget', label: '审批流组件', description: '审批流处理组件', tab: 'approval' },
      { type: 'carousel', label: '轮播图', description: '展示图片轮播', tab: 'detail' },
      { type: 'richText', label: '富文本', description: '展示图文内容', tab: 'detail' },
    ],
  },
  {
    key: 'ai',
    title: 'AI 组件',
    items: [
      { type: 'aiChat', label: 'AI Chat', description: 'AI 对话助手', tab: 'detail' },
      { type: 'aiInsight', label: 'AI 洞察', description: '智能分析数据洞察', tab: 'detail' },
      { type: 'aiProduct', label: 'AI 产物', description: '展示 AI 生成结果', tab: 'detail' },
      { type: 'aiCollab', label: '人机协作任务', description: '人机协同处理任务', tab: 'business' },
    ],
  },
  {
    key: 'container',
    title: '容器',
    items: [
      { type: 'tabContainer', label: '页签容器', description: '用页签承载多个分区', tab: 'detail' },
      { type: 'gridContainer', label: '栅格容器', description: '按栅格组织组件', tab: 'detail' },
    ],
  },
]

function readPageComponents(raw: unknown): PageComponentConfig[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item, index) => {
    const record = asRecord(item)
    if (!record) return []
    const type = typeof record.type === 'string' ? record.type.trim() : ''
    const label = typeof record.label === 'string' ? record.label.trim() : ''
    if (!type || !label) return []
    const tab: PageTabKey =
      record.tab === 'business' || record.tab === 'approval' ? record.tab : 'detail'
    const id = typeof record.id === 'string' && record.id ? record.id : `page-component-${index + 1}`
    return [{ id, type, label, tab, props: asRecord(record.props) || undefined }]
  })
}

function readPageEvents(raw: unknown): PageEventConfig[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item, index) => {
    const record = asRecord(item)
    if (!record) return []
    const category = typeof record.category === 'string' ? record.category : 'page_load'
    const trigger = typeof record.trigger === 'string' ? record.trigger : ''
    const action = typeof record.action === 'string' ? record.action : ''
    const id = typeof record.id === 'string' && record.id ? record.id : `page-event-${index + 1}`
    return [{ id, category, trigger, action }]
  })
}

function nextLocalId(prefix: string, ids: string[]): string {
  const used = new Set(ids)
  let index = ids.length + 1
  while (used.has(`${prefix}-${index}`)) index += 1
  return `${prefix}-${index}`
}

export default function EntityDesign() {
  const [maintenance, setMaintenance] = useState(false)
  const [automationOpen, setAutomationOpen] = useState(false)
  const { id } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const entityId = Number(id)
  const navigate = useNavigate()
  const { message, modal } = App.useApp()
  const currentUserId = useAuthStore((state) => state.user?.uid || 0)
  const [detail, setDetail] = useState<EntityDetailDTO | null>(null)
  const [loadError, setLoadError] = useState('')
  const listQuery = new URLSearchParams()
  searchParams.forEach((value, key) => {
    if (['status', 'keyword', 'page', 'limit'].includes(key)) listQuery.set(key, value)
  })
  const listURL = listQuery.size ? `/admin/entities?${listQuery}` : '/admin/entities'
  const activeTabParam = searchParams.get('tab') || (
    ['field', 'field_id', 'fieldId'].some((key) => searchParams.has(key)) ? 'fields' : 'base'
  )
  const activeTab: EntityDesignerTab =
    activeTabParam === 'simulation'
      ? 'simulation'
      : activeTabParam === 'permissions'
      ? 'permissions'
      : activeTabParam === 'rules'
        ? 'rules'
        : activeTabParam === 'relations'
          ? 'relations'
      : activeTabParam === 'layout'
      ? 'layout'
      : activeTabParam === 'fields'
        ? 'fields'
        : 'base'
  const focusedField = searchParams.get('field') || detail?.fields.find(
    (item) => item.id === Number(searchParams.get('field_id') || searchParams.get('fieldId')),
  )?.field
  const automationId = Number(searchParams.get('automation')) || undefined
  const layoutTypeParam = searchParams.get('layoutType')
  const [layoutType, setLayoutType] = useState<EntityLayoutType>(
    layoutTypeParam === 'detail' ||
      layoutTypeParam === 'list' ||
      layoutTypeParam === 'mobile'
      ? layoutTypeParam
      : 'new',
  )
  const [layout, setLayout] = useState<EntityLayoutDTO | null>(null)
  const [layoutConfigured, setLayoutConfigured] = useState(false)
  const [layoutName, setLayoutName] = useState('')
  const [layoutFields, setLayoutFields] = useState<LayoutFieldDTO[]>([])
  const [layoutComponents, setLayoutComponents] = useState<PageComponentConfig[]>([])
  const [layoutEvents, setLayoutEvents] = useState<PageEventConfig[]>([])
  const [layoutLoading, setLayoutLoading] = useState(false)
  const [layoutSaving, setLayoutSaving] = useState(false)
  const [layoutReady, setLayoutReady] = useState(false)
  const [layoutHistoryRevision, setLayoutHistoryRevision] = useState(0)
  const [baseSaving, setBaseSaving] = useState(false)
  const [checking, setChecking] = useState(false)
  const [checkOpen, setCheckOpen] = useState(false)
  const [checkStale, setCheckStale] = useState(false)
  const [issues, setIssues] = useState<DesignIssue[]>([])
  const [issueFilters, setIssueFilters] = useState(initialDesignIssueFilters)
  const [permissionDraft, setPermissionDraft] = useState<EntityPermissionDraft>()
  const [layoutCacheRevision, setLayoutCacheRevision] = useState(0)
  const baseActionsRef = useRef<BaseInfoActions | null>(null)
  const layoutSnapshotRef = useRef<EntityLayoutDraftSnapshot | null>(null)
  const layoutBaselineRef = useRef<EntityLayoutDraftSnapshot | null>(null)
  const layoutBackupCheckedRef = useRef('')
  const checkSequenceRef = useRef(0)
  const checkFingerprintRef = useRef('')
  const layoutDraftCacheRef = useRef<
    Partial<Record<EntityLayoutType, EntityLayoutDraftSnapshot>>
  >({})

  const setActiveTab = useCallback(
    (tab: EntityDesignerTab) => {
      const next = new URLSearchParams(searchParams)
      if (tab === 'layout') next.set('tab', 'layout')
      else if (tab === 'simulation') next.set('tab', 'simulation')
      else if (tab === 'permissions') next.set('tab', 'permissions')
      else if (tab === 'fields') next.set('tab', 'fields')
      else if (tab === 'relations') next.set('tab', 'relations')
      else if (tab === 'rules') next.set('tab', 'rules')
      else next.set('tab', 'base')
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  useEffect(() => {
    if (
      layoutTypeParam === 'new' ||
      layoutTypeParam === 'detail' ||
      layoutTypeParam === 'list' ||
      layoutTypeParam === 'mobile'
    ) {
      setLayoutType(layoutTypeParam)
    }
  }, [layoutTypeParam])

  const load = useCallback(async () => {
    setLoadError('')
    try {
      setDetail(await fetchAdminEntityDetail(entityId))
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '加载失败')
    }
  }, [entityId])

  useEffect(() => {
    void load()
  }, [load])

  const loadLayout = useCallback(
    async (type: EntityLayoutType) => {
      setLayoutLoading(true)
      setLayoutReady(false)
      try {
        const data = await fetchAdminEntityLayout(entityId, type)
        const nextFields = configuredLayoutFields(data) || []
        const nextComponents = readPageComponents(data.schema_json?.components)
        const nextEvents = readPageEvents(data.schema_json?.events)
        const baseline: EntityLayoutDraftSnapshot = {
          name: data.name || '',
          fields: nextFields,
          components: nextComponents,
          events: nextEvents,
        }
        setLayout(data)
        setLayoutConfigured(isEntityLayoutConfigured(data))
        layoutBaselineRef.current = baseline
        const draft = layoutDraftCacheRef.current[type] || baseline
        setLayoutName(draft.name)
        setLayoutFields(draft.fields)
        setLayoutComponents(draft.components)
        setLayoutEvents(draft.events)
      } catch {
        setLayout(null)
        setLayoutConfigured(false)
        setLayoutName('')
        setLayoutFields([])
        setLayoutComponents([])
        setLayoutEvents([])
        layoutBaselineRef.current = {
          name: '',
          fields: [],
          components: [],
          events: [],
        }
      } finally {
        setLayoutLoading(false)
        setLayoutReady(true)
        setLayoutHistoryRevision((revision) => revision + 1)
      }
    },
    [entityId],
  )

  useEffect(() => {
    if (activeTab === 'layout') {
      void loadLayout(layoutType)
    }
  }, [activeTab, layoutType, loadLayout])

  const onLayoutTypeChange = (type: EntityLayoutType) => {
    layoutDraftCacheRef.current[layoutType] = {
      name: layoutName,
      fields: layoutFields,
      components: layoutComponents,
      events: layoutEvents,
    }
    setLayoutType(type)
  }

  const onSaveLayout = async (): Promise<boolean> => {
    if (!detail) return false
    if (layoutEvents.some((event) => !event.action.trim())) {
      message.error('请填写 UI 事件的执行动作')
      return false
    }
    const requestDesign: EntityLayoutDraftSnapshot = {
      name: layoutName,
      fields: layoutFields,
      components: layoutComponents,
      events: layoutEvents,
    }
    const requestSerialized = JSON.stringify(requestDesign)
    const backupKey = entityLayoutBackupKey(currentUserId, entityId, layoutType)
    setLayoutSaving(true)
    try {
      const saved = await saveEntityLayout(entityId, layoutType, {
        name: layoutName.trim() || undefined,
        schema_json: {
          ...(layout?.schema_json || {}),
          fields: layoutFields,
          components: layoutComponents,
          events: layoutEvents,
        },
      })
      const savedBaseline: EntityLayoutDraftSnapshot = {
        name: saved.name || '',
        fields: saved.schema_json?.fields || [],
        components: readPageComponents(saved.schema_json?.components),
        events: readPageEvents(saved.schema_json?.events),
      }
      const latestDesign = layoutSnapshotRef.current
      layoutBaselineRef.current = savedBaseline
      setLayout(saved)
      if (!latestDesign || JSON.stringify(latestDesign) === requestSerialized) {
        delete layoutDraftCacheRef.current[layoutType]
        setLayoutName(savedBaseline.name)
        setLayoutFields(savedBaseline.fields)
        setLayoutComponents(savedBaseline.components)
        setLayoutEvents(savedBaseline.events)
        setLayoutHistoryRevision((revision) => revision + 1)
        removeEntityLayoutBackup(backupKey)
      } else {
        layoutDraftCacheRef.current[layoutType] = latestDesign
        message.info('保存期间的新修改已保留为待保存内容')
      }
      message.success('布局已保存')
      return true
    } catch (e) {
      message.error(e instanceof Error ? e.message : '保存失败')
      return false
    } finally {
      setLayoutSaving(false)
    }
  }

  const layoutSnapshot = useMemo(
    (): EntityLayoutDraftSnapshot => ({
      name: layoutName,
      fields: layoutFields,
      components: layoutComponents,
      events: layoutEvents,
    }),
    [layoutComponents, layoutEvents, layoutFields, layoutName],
  )
  layoutSnapshotRef.current = layoutSnapshot
  const entityDesignFingerprint = useMemo(
    () =>
      JSON.stringify({
        detail,
        layoutType,
        layout: layoutSnapshot,
        layoutCache: layoutDraftCacheRef.current,
        permissionDraft,
      }),
    [
      detail,
      layoutCacheRevision,
      layoutSnapshot,
      layoutType,
      permissionDraft,
    ],
  )
  useEffect(() => {
    const requested = checkFingerprintRef.current
    if (requested && requested !== entityDesignFingerprint) {
      checkSequenceRef.current += 1
      checkFingerprintRef.current = ''
      setChecking(false)
      setIssues((current) => markDesignIssuesStale(current))
      setCheckStale(true)
    }
    if (!detail) return
    const timer = window.setTimeout(() => {
      const localIssues = collectEntityLocalIssues(
        detail,
        collectEntityLayoutCandidates(
          detail,
          layoutType,
          layoutSnapshot,
          layoutDraftCacheRef.current,
          layoutReady,
        ),
        permissionDraft,
      )
      setIssues((current) =>
        mergeDesignIssueResults(current, localIssues, {
          ownsRule: (rule) => rule.startsWith('local.'),
        }),
      )
    }, 300)
    return () => window.clearTimeout(timer)
  }, [
    detail,
    entityDesignFingerprint,
    layoutSnapshot,
    layoutType,
    layoutReady,
    permissionDraft,
  ])

  useEffect(() => {
    checkSequenceRef.current += 1
    checkFingerprintRef.current = ''
    setIssues([])
    setCheckOpen(false)
    setCheckStale(false)
    setPermissionDraft(undefined)
  }, [entityId])

  const restoreLayoutSnapshot = useCallback(
    (snapshot: EntityLayoutDraftSnapshot) => {
      setLayoutName(snapshot.name)
      setLayoutFields(snapshot.fields)
      setLayoutComponents(snapshot.components)
      setLayoutEvents(snapshot.events)
    },
    [],
  )
  const layoutHistory = useUndoRedo(layoutSnapshot, restoreLayoutSnapshot, {
    resetKey: `${entityId}:${layoutType}:${layoutHistoryRevision}`,
  })
  const layoutBackupKey = entityLayoutBackupKey(
    currentUserId,
    entityId,
    layoutType,
  )
  const layoutDirty =
    layoutReady &&
    JSON.stringify(layoutSnapshot) !== JSON.stringify(layoutBaselineRef.current)

  useEffect(() => {
    if (activeTab !== 'layout' || !layoutReady || !layoutDirty || !layoutBackupKey) return
    const timer = window.setTimeout(() => {
      const backup: EntityLayoutBackup = {
        savedAt: new Date().toISOString(),
        baseline: serializeDesignBackup(layoutBaselineRef.current),
        design: layoutSnapshot,
      }
      try {
        window.localStorage.setItem(layoutBackupKey, JSON.stringify(backup))
        const prefix = `modelorg:entity-layout:${currentUserId}:${entityId}:`
        const expiredBefore = Date.now() - 7 * 24 * 60 * 60 * 1000
        for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
          const key = window.localStorage.key(index)
          if (!key || !key.startsWith(prefix) || key === layoutBackupKey) continue
          try {
            const cached = JSON.parse(window.localStorage.getItem(key) || '') as EntityLayoutBackup
            if (!cached.savedAt || new Date(cached.savedAt).getTime() < expiredBefore) {
              window.localStorage.removeItem(key)
            }
          } catch {
            window.localStorage.removeItem(key)
          }
        }
      } catch {
        message.warning('浏览器本地存储不可用，刷新后无法恢复未保存布局')
      }
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [
    activeTab,
    currentUserId,
    entityId,
    layoutBackupKey,
    layoutDirty,
    layoutReady,
    layoutSnapshot,
    message,
  ])

  useEffect(() => {
    if (activeTab !== 'layout' || !layoutReady || !layoutBackupKey) return
    const checkKey = `${layoutBackupKey}:${layoutHistoryRevision}`
    if (layoutBackupCheckedRef.current === checkKey) return
    layoutBackupCheckedRef.current = checkKey
    let backup: EntityLayoutBackup
    try {
      const raw = window.localStorage.getItem(layoutBackupKey)
      if (!raw) return
      backup = JSON.parse(raw) as EntityLayoutBackup
    } catch (error) {
      console.warn('读取本地布局副本失败', error)
      return
    }
    if (!backup?.design || !backup.savedAt) {
      removeEntityLayoutBackup(layoutBackupKey)
      return
    }
    if (Date.now() - new Date(backup.savedAt).getTime() > 7 * 24 * 60 * 60 * 1000) {
      removeEntityLayoutBackup(layoutBackupKey)
      return
    }
    const baseline = layoutBaselineRef.current
    const stale = !backup.baseline || backup.baseline !== serializeDesignBackup(baseline)
    modal.confirm({
      title: '发现未提交的布局恢复副本',
      content: <>
        副本保存于 {new Date(backup.savedAt).toLocaleString()}。
        {stale
          ? '基线已经变化，仅可比较或下载另存。'
          : '可以恢复后继续比较，或丢弃副本保留当前线上配置。'}
        <details>
          <summary>查看差异</summary>
          {Object.entries(backup.design).map(([key, value]) => {
            const latest: unknown = baseline ? Reflect.get(baseline, key) : undefined
            return JSON.stringify(value) === JSON.stringify(latest) ? null : (
              <pre key={key} style={{ maxHeight: 260, overflow: 'auto' }}>
                {JSON.stringify({ key, 本地: value, 当前: latest }, null, 2)}
              </pre>
            )
          })}
        </details>
      </>,
      okText: stale ? '下载副本' : '恢复副本',
      cancelText: '丢弃副本',
      onOk: () => {
        if (stale) {
          downloadDesignBackup(
            `layout-${entityId}-${layoutType}-${backup.savedAt.replace(/[:.]/g, '-')}.json`,
            backup,
          )
          return
        }
        restoreLayoutSnapshot(backup.design)
        layoutHistory.seed(
          baseline ? [baseline, backup.design] : [backup.design],
          baseline ? 1 : 0,
        )
      },
      onCancel: () => removeEntityLayoutBackup(layoutBackupKey),
    })
  }, [
    activeTab,
    layoutBackupKey,
    layoutHistory,
    layoutHistoryRevision,
    layoutReady,
    modal,
    restoreLayoutSnapshot,
  ])

  useEffect(() => {
    if (activeTab !== 'layout' || detail?.entity.status === 1) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (hasVisibleDesignOverlay()) return
      const target = event.target as HTMLElement | null
      if (
        event.isComposing ||
        (target instanceof HTMLElement &&
          target.matches('input, textarea, select, [contenteditable="true"]'))
      ) {
        return
      }
      const modifier = event.metaKey || event.ctrlKey
      if (!modifier || event.key.toLowerCase() !== 'z') return
      event.preventDefault()
      if (event.shiftKey) layoutHistory.redo()
      else layoutHistory.undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeTab, detail?.entity.status, layoutHistory])

  const onPublished = () => {
    void load()
    message.success('发布成功')
  }

  const saveBaseAndExit = async () => {
    const saved = await baseActionsRef.current?.save()
    if (saved) navigate(listURL)
  }

  const runCheck = async () => {
    if (!detail) return
    const fingerprint = entityDesignFingerprint
    const sequence = ++checkSequenceRef.current
    checkFingerprintRef.current = fingerprint
    setChecking(true)
    setCheckStale(false)
    try {
      const layouts = collectEntityLayoutCandidates(
        detail,
        layoutType,
        layoutSnapshot,
        layoutDraftCacheRef.current,
        layoutReady,
      )
      const result = await validateEntityDesign(entityId, {
        entity: detail.entity,
        fields: detail.fields,
        relations: detail.relations,
        layouts,
        acls: permissionDraft?.acls ?? detail.acls,
        ...(permissionDraft
          ? {
              field_permissions: permissionDraft.field_permissions,
              field_acl_enabled: permissionDraft.field_acl_enabled,
            }
          : {}),
      })
      if (
        sequence !== checkSequenceRef.current ||
        checkFingerprintRef.current !== fingerprint
      ) {
        return
      }
      setIssues((current) =>
        mergeDesignIssueResults(current, result.issues, { complete: true }),
      )
      setCheckOpen(true)
      if (result.valid && result.issues.length === 0) message.success('检查通过')
    } catch (error) {
      message.error(error instanceof Error ? error.message : '实体设计检查失败')
    } finally {
      if (sequence === checkSequenceRef.current) setChecking(false)
    }
  }

  const locateIssue = (issue: DesignIssue) => {
    const next = new URLSearchParams(searchParams)
    for (const key of [
      'path',
      'role',
      'field',
      'fieldId',
      'field_id',
      'relation',
      'layoutType',
    ]) {
      next.delete(key)
    }
    if (issue.path) next.set('path', issue.path)
    if (issue.step === 'permissions') {
      const role = (issue.path || '').match(/(?:field_permissions|acls)[.:](\d+)/)
      next.set('tab', 'permissions')
      if (role) next.set('role', role[1])
      if (issue.field) next.set('field', issue.field)
      if (issue.field_id) next.set('fieldId', String(issue.field_id))
      setSearchParams(next, { replace: true })
      setCheckOpen(false)
      return
    }
    if (issue.step === 'layout') {
      if (
        issue.layout_type === 'new' ||
        issue.layout_type === 'detail' ||
        issue.layout_type === 'list' ||
        issue.layout_type === 'mobile'
      ) {
        setLayoutType(issue.layout_type)
        next.set('layoutType', issue.layout_type)
      }
      next.set('tab', 'layout')
      if (issue.field) next.set('field', issue.field)
      setSearchParams(next, { replace: true })
      setCheckOpen(false)
      return
    }
    if (issue.step === 'base') {
      next.set('tab', 'base')
      setSearchParams(next, { replace: true })
      setCheckOpen(false)
      return
    }
    if (issue.step === 'relations') {
      next.set('tab', 'relations')
      if (issue.relation_id) next.set('relation', String(issue.relation_id))
      if (issue.field) next.set('field', issue.field)
      setSearchParams(next, { replace: true })
      setCheckOpen(false)
      return
    }
    if (issue.step === 'fields' || issue.field) {
      next.set('tab', 'fields')
      if (issue.field) next.set('field', issue.field)
      setSearchParams(next, { replace: true })
      setCheckOpen(false)
      return
    }
    next.set('tab', 'base')
    setSearchParams(next, { replace: true })
    setCheckOpen(false)
  }

  // 路径参数非法或实体不存在：展示错误态，提供返回列表/重试入口，避免永久加载。
  const invalidId = !Number.isInteger(entityId) || entityId <= 0
  if (loadError || invalidId) {
    const notFound = /不存在/.test(loadError)
    return (
      <div>
        <Button type="text" icon={<Icon name="arrow_back" size={14} />} onClick={() => navigate(listURL)}>
          返回
        </Button>
        <div className="state-demo is-error">
          <Icon name="error" size={36} />
          <p>{invalidId || notFound ? '实体不存在或已被删除' : '实体加载失败'}</p>
          <span className="v-meta">{invalidId ? '访问地址无效' : loadError}</span>
          <Space style={{ marginTop: 8 }}>
            <Button type="primary" onClick={() => navigate(listURL)}>
              返回实体列表
            </Button>
            {!invalidId && (
              <Button
                onClick={() => {
                  setDetail(null)
                  void load()
                }}
              >
                重试
              </Button>
            )}
          </Space>
        </div>
      </div>
    )
  }

  if (!detail) {
    return (
      <div>
        <Button type="text" icon={<Icon name="arrow_back" size={14} />} onClick={() => navigate(listURL)}>
          返回
        </Button>
        <div className="state-demo">
          <span style={{ color: 'var(--c-primary)', animation: 'v3-spin 0.9s linear infinite', display: 'inline-flex' }}>
            <Icon name="progress_activity" size={22} />
          </span>
          <p>正在加载…</p>
        </div>
      </div>
    )
  }

  if (detail.entity.published_version_id) {
    return <section className="entity-design-version">
      <Space wrap>
        <Button onClick={() => navigate(listURL)}>返回实体列表</Button>
        <strong>{detail.entity.name}</strong>
        <Tag>线上版本 v{detail.entity.version}</Tag>
        <EntityDraftEditor key={entityId} entity={detail.entity} FieldEditor={FieldEditorModal} onOpened={load} />
      </Space>
      <Alert type="info" showIcon message="已启用版本管理。线上结构仅供查看，请通过设计草稿修改并发布。" />
      <details onToggle={event => setMaintenance(event.currentTarget.open)}>
        <summary>字段迁移与线上数据回填</summary>
        <p>先发布可空新列，再选择目标字段和来源列。执行后重新预览，核对待回填数和差异数，切换引用后再停用旧字段。</p>
        {maintenance && <EntityMaintenancePanel key={entityId} entityId={entityId} fields={detail.fields} />}
      </details>
      <details open={Boolean(automationId) || automationOpen} onToggle={(event) => setAutomationOpen(event.currentTarget.open)}>
        <summary>实体自动化</summary>
        {(automationId || automationOpen) && <EntityAutomationPanel key={entityId} entityId={entityId} fields={detail.fields} focusId={automationId} />}
      </details>
      <EntityFieldsPanel key={entityId} detail={detail} initialField={focusedField} readOnly onChanged={load} />
    </section>
  }

  const renderTab = () => {
    switch (activeTab) {
      case 'base':
      default:
        return (
          <BaseInfoPanel
            detail={detail}
            onChanged={() => void load()}
            onPublished={onPublished}
            actionsRef={baseActionsRef}
            onSavingChange={setBaseSaving}
            focusPath={searchParams.get('path') || undefined}
            onInvalidPublish={(nextIssues) => {
              setIssues((current) =>
                mergeDesignIssueResults(current, nextIssues, { complete: true }),
              )
              setCheckOpen(true)
            }}
          />
        )
      case 'layout':
        return (
          <LayoutDesigner
            detail={detail}
            layoutType={layoutType}
            configured={layoutConfigured}
            focusField={focusedField}
            layoutName={layoutName}
            layoutFields={layoutFields}
            layoutComponents={layoutComponents}
            layoutEvents={layoutEvents}
            loading={layoutLoading}
            onLayoutTypeChange={onLayoutTypeChange}
            onLayoutNameChange={setLayoutName}
            onLayoutFieldsChange={setLayoutFields}
            onLayoutComponentsChange={setLayoutComponents}
            onLayoutEventsChange={setLayoutEvents}
            onCopyLayout={(target) => {
              const skipped: string[] = []
              const copied = layoutFields.map((item) => {
                const next: LayoutFieldDTO = {
                  field: item.field,
                  visible: item.visible,
                  width: target === 'mobile' ? 'full' : item.width,
                }
                if (target === 'new') {
                  if (item.placeholder) next.placeholder = item.placeholder
                } else if (target === 'detail') {
                  if (item.summary) next.summary = item.summary
                  if (item.group) next.group = item.group
                } else if (target === 'mobile') {
                  if (item.summary) next.summary = item.summary
                } else if (target === 'list') {
                  if (item.columnWidth) next.columnWidth = item.columnWidth
                  if (item.fixed) next.fixed = item.fixed
                  if (item.defaultSort) next.defaultSort = item.defaultSort
                }
                if (target === 'mobile' && item.width !== 'full') skipped.push(`${item.field}.width`)
                if (target !== 'new' && item.placeholder) skipped.push(`${item.field}.placeholder`)
                if (target !== 'detail' && target !== 'mobile' && item.summary) skipped.push(`${item.field}.summary`)
                if (target !== 'detail' && item.group) skipped.push(`${item.field}.group`)
                if (target !== 'list' && item.columnWidth) skipped.push(`${item.field}.columnWidth`)
                if (target !== 'list' && item.fixed) skipped.push(`${item.field}.fixed`)
                if (target !== 'list' && item.defaultSort) skipped.push(`${item.field}.defaultSort`)
                return next
              })
              const supportsExtended = false
              if (!supportsExtended) {
                layoutComponents.forEach((item) => skipped.push(`component:${item.id}`))
                layoutEvents.forEach((item) => skipped.push(`event:${item.id}`))
              }
              layoutDraftCacheRef.current[target] = {
                name: `${layoutName || '当前布局'}（复制）`,
                fields: copied,
                components: supportsExtended ? layoutComponents : [],
                events: supportsExtended ? layoutEvents : [],
              }
              setLayoutCacheRevision((revision) => revision + 1)
              message.success(
                skipped.length > 0
                  ? `布局已复制到目标草稿，跳过 ${skipped.length} 项：${skipped.slice(0, 5).join('、')}${skipped.length > 5 ? '…' : ''}`
                  : '布局已复制到目标草稿',
              )
              return { skipped }
            }}
          />
        )
      case 'fields':
        return (
          <EntityFieldsPanel
            key={entityId}
            detail={detail}
            initialField={focusedField}
            onChanged={() => void load()}
          />
        )
      case 'relations':
        return (
          <RelationGraphPanel
            entityId={detail.entity.id}
            focusRelationId={Number(searchParams.get('relation')) || undefined}
            focusField={focusedField}
            onOpenRelation={(edge) => {
              if (edge.direction === 'incoming') {
                const next = new URLSearchParams()
                next.set('tab', 'fields')
                if (edge.field) next.set('field', edge.field)
                next.set('edit', '1')
                navigate(`/admin/entities/${edge.source_entity_id}?${next.toString()}`)
                return
              }
              const next = new URLSearchParams(searchParams)
              next.set('tab', 'fields')
              if (edge.field) next.set('field', edge.field)
              next.set('edit', '1')
              setSearchParams(next, { replace: true })
            }}
            onJumpEntity={(targetEntityId) => {
              navigate(`/admin/entities/${targetEntityId}`)
            }}
          />
        )
      case 'rules':
        return (
          <EntityRulePanel
            automationId={automationId}
            entityId={detail.entity.id}
            fields={detail.fields}
            onChanged={() => void load()}
            onLocate={(field) => {
              const next = new URLSearchParams(searchParams)
              next.set('tab', 'fields')
              next.set('field', field)
              setSearchParams(next, { replace: true })
            }}
          />
        )
      case 'permissions':
        return (
          <PermissionPanel
            entityId={detail.entity.id}
            focusRoleId={Number(searchParams.get('role')) || undefined}
            focusField={focusedField}
            focusFieldId={Number(searchParams.get('fieldId')) || undefined}
            onChanged={() => void load()}
            onDraftChange={setPermissionDraft}
          />
        )
      case 'simulation':
        return <EntitySimulationPanel detail={detail} />
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div className="stepper-bar">
        <div className="stepper">
          <span className="st-title">{detail.entity.name}</span>
          <button
            type="button"
            className={`st-step${activeTab === 'base' ? ' is-current' : ' is-done'}`}
            aria-label="基础信息"
            aria-current={activeTab === 'base' ? 'step' : undefined}
            onClick={() => setActiveTab('base')}
          >
            <i>{activeTab === 'base' ? '1' : <Icon name="check" size={12} />}</i>基础信息
          </button>
          <span className="st-dash" />
          <button
            type="button"
            className={`st-step${activeTab === 'fields' ? ' is-current' : ''}`}
            aria-label="字段管理"
            aria-current={activeTab === 'fields' ? 'step' : undefined}
            onClick={() => setActiveTab('fields')}
          >
            <i>2</i>字段管理
          </button>
          <button
            type="button"
            className={`st-step${activeTab === 'layout' ? ' is-current' : ''}`}
            aria-label="布局配置"
            aria-current={activeTab === 'layout' ? 'step' : undefined}
            onClick={() => setActiveTab('layout')}
          >
            <i>3</i>布局配置
          </button>
          <button
            type="button"
            className={`st-step${activeTab === 'relations' ? ' is-current' : ''}`}
            aria-label="关系设计"
            aria-current={activeTab === 'relations' ? 'step' : undefined}
            onClick={() => setActiveTab('relations')}
          >
            <i>4</i>关系设计
          </button>
          <button
            type="button"
            className={`st-step${activeTab === 'rules' ? ' is-current' : ''}`}
            aria-label="规则与计算"
            aria-current={activeTab === 'rules' ? 'step' : undefined}
            onClick={() => setActiveTab('rules')}
          >
            <i>5</i>规则与计算
          </button>
          <button
            type="button"
            className={`st-step${activeTab === 'permissions' ? ' is-current' : ''}`}
            aria-label="权限配置"
            aria-current={activeTab === 'permissions' ? 'step' : undefined}
            onClick={() => setActiveTab('permissions')}
          >
            <i>6</i>权限配置
          </button>
          <button
            type="button"
            className={`st-step${activeTab === 'simulation' ? ' is-current' : ''}`}
            aria-label="运行模拟"
            aria-current={activeTab === 'simulation' ? 'step' : undefined}
            onClick={() => setActiveTab('simulation')}
          >
            <i>7</i>运行模拟
          </button>
        </div>
        <div className="stepper-btns">
          {detail.entity.status === 1 && (!detail.entity.is_system || detail.entity.api_name.startsWith('flow_private_')) && (
            <EntityDraftEditor key={entityId} entity={detail.entity} FieldEditor={FieldEditorModal} onOpened={load} />
          )}
          <Button loading={checking} onClick={() => void runCheck()}>
            检查
            {issues.filter((item) => item.severity === 'error').length > 0
              ? `(${issues.filter((item) => item.severity === 'error').length})`
              : ''}
          </Button>
          <button type="button" className="icon-btn" title="帮助">
            <Icon name="help" size={15} />
          </button>
          {activeTab === 'layout' && (
            <>
              <Button disabled={!layoutHistory.canUndo} onClick={() => layoutHistory.undo()}>
                撤销
              </Button>
              <Button disabled={!layoutHistory.canRedo} onClick={() => layoutHistory.redo()}>
                重做
              </Button>
              <Button onClick={() => setActiveTab('fields')}>上一步</Button>
              <Button type="primary" loading={layoutSaving} onClick={() => void onSaveLayout()}>
                保存
              </Button>
              <Button
                onClick={async () => {
                  if (await onSaveLayout()) navigate(listURL)
                }}
              >
                保存并退出
              </Button>
              <Button
                onClick={() => {
                  removeEntityLayoutBackup(layoutBackupKey)
                  navigate(listURL)
                }}
              >
                取消
              </Button>
            </>
          )}
          {activeTab === 'fields' && (
            <>
              <Button onClick={() => setActiveTab('base')}>上一步</Button>
              <Button type="primary" onClick={() => setActiveTab('layout')}>
                下一步
              </Button>
              <Button onClick={() => navigate(listURL)}>取消</Button>
            </>
          )}
          {activeTab === 'base' && (
            <>
              <Button type="primary" onClick={() => setActiveTab('fields')}>
                下一步
              </Button>
              <Button loading={baseSaving} onClick={() => void saveBaseAndExit()}>
                保存并退出
              </Button>
              <Button onClick={() => navigate(listURL)}>取消</Button>
            </>
          )}
          {activeTab === 'permissions' && (
            <>
              <Button onClick={() => setActiveTab('rules')}>上一步</Button>
              <Button type="primary" onClick={() => setActiveTab('simulation')}>
                下一步
              </Button>
              <Button onClick={() => navigate(listURL)}>返回列表</Button>
            </>
          )}
          {activeTab === 'simulation' && (
            <>
              <Button onClick={() => setActiveTab('permissions')}>上一步</Button>
              <Button onClick={() => navigate(listURL)}>返回列表</Button>
            </>
          )}
          {activeTab === 'relations' && (
            <>
              <Button onClick={() => setActiveTab('layout')}>上一步</Button>
              <Button type="primary" onClick={() => setActiveTab('rules')}>
                下一步
              </Button>
            </>
          )}
          {activeTab === 'rules' && (
            <>
              <Button onClick={() => setActiveTab('relations')}>上一步</Button>
              <Button type="primary" onClick={() => setActiveTab('permissions')}>
                下一步
              </Button>
            </>
          )}
        </div>
      </div>
      {checkOpen && (
        <DesignIssuePanel
          title="实体设计检查"
          issues={issues}
          filters={issueFilters}
          onFiltersChange={setIssueFilters}
          emptyMessage={checkStale ? '设计已修改，请重新运行检查。' : undefined}
          onLocate={locateIssue}
          onClose={() => setCheckOpen(false)}
        />
      )}
      {renderTab()}
    </div>
  )
}

const ENTITY_FEATURE_OPTIONS = [
  { label: '相关团队', value: 'related_team' },
  { label: '全局搜索', value: 'global_search' },
  { label: '动态', value: 'activity' },
  { label: '修改记录', value: 'change_log' },
  { label: '多字段排序', value: 'multi_sort' },
]

const ENTITY_ICON_OPTIONS: Array<{ name: IconName; label: string }> = [
  { name: 'description', label: '文档' },
  { name: 'folder', label: '文件夹' },
  { name: 'campaign', label: '业务' },
  { name: 'person', label: '人员' },
  { name: 'groups', label: '团队' },
  { name: 'payments', label: '财务' },
  { name: 'home', label: '资产' },
  { name: 'settings', label: '配置' },
  { name: 'table_view', label: '表格' },
  { name: 'insert_chart', label: '数据' },
]

interface BasePrimaryFieldFormValues {
  label?: string
  remark?: string
  help?: string
  type?: string
  full_row?: boolean
  placeholder?: string
  max_length?: number
  min_length?: number
  allow_duplicate?: boolean
  fill_mode?: string
  masked?: boolean
  ai_generate?: boolean
  list_searchable?: boolean
}

interface BaseInfoFormValues {
  name: string
  name_en?: string
  remark_en?: string
  acl_mode: string
  remark?: string
  features?: string[]
  primary_field?: BasePrimaryFieldFormValues
}

const ENTITY_BASIC_SECTIONS = [
  { key: 'basic', label: '实体基本信息' },
  { key: 'features', label: '可选功能' },
  { key: 'primary', label: '主属性字段设置' },
] as const

type EntityBasicSection = (typeof ENTITY_BASIC_SECTIONS)[number]['key']

function BaseInfoPanel({
  detail,
  onChanged,
  onPublished,
  actionsRef,
  onSavingChange,
  onInvalidPublish,
  focusPath,
}: {
  detail: EntityDetailDTO
  onChanged: () => void
  onPublished: () => void
  actionsRef: { current: BaseInfoActions | null }
  onSavingChange: (saving: boolean) => void
  onInvalidPublish: (issues: DesignIssue[]) => void
  focusPath?: string
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const translation = useDesignTranslation()
  const [saving, setSaving] = useState(false)
  const [drySql, setDrySql] = useState<string[] | null>(null)
  const [warning, setWarning] = useState('')
  const [publishSummary, setPublishSummary] = useState<string[]>([])
  const [publishValidation, setPublishValidation] = useState<EntityPublishResult['validation'] | null>(null)
  const [publishIssues, setPublishIssues] = useState<DesignIssue[]>([])
  const [publishing, setPublishing] = useState(false)
  const [icon, setIcon] = useState<IconName>('description')
  const [iconModalOpen, setIconModalOpen] = useState(false)
  const [activeSection, setActiveSection] = useState<EntityBasicSection>('basic')
  const scrollRootRef = useRef<HTMLDivElement>(null)
  const sectionRefs = useRef<Partial<Record<EntityBasicSection, HTMLElement | null>>>({})
  const e = detail.entity
  const savedLabels = asRecord(e.labels_json) || {}
  const savedPrimary = asRecord(savedLabels.primary_field) || {}
  const allowDuplicateLocked = savedPrimary.allow_duplicate === true

  useEffect(() => {
    if (!focusPath) return
    const sectionKey: EntityBasicSection = focusPath.includes('title_field')
      ? 'primary'
      : focusPath.includes('features') || focusPath.includes('labels_json.features')
        ? 'features'
        : 'basic'
    setActiveSection(sectionKey)
    const frame = window.requestAnimationFrame(() => {
      const section = sectionRefs.current[sectionKey]
      if (!section) return
      const target = focusPath.includes('title_field')
        ? section.querySelector<HTMLElement>('[data-entity-focus="title_field"]') || section
        : section
      target.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      target.classList.add('is-reference-focus')
      target.tabIndex = -1
      const focusable = target.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])',
      )
      if (focusable) focusable.focus()
      else target.focus()
      window.setTimeout(() => target.classList.remove('is-reference-focus'), 1600)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [focusPath])

  useEffect(() => {
    const labels = asRecord(e.labels_json) || {}
    const features = asRecord(labels.features) || {}
    const primary = asRecord(labels.primary_field) || {}
    const savedIcon = typeof labels.icon === 'string' && isIconName(labels.icon)
      ? labels.icon
      : 'description'
    setIcon(savedIcon)
    form.setFieldsValue({
      name: e.name,
      name_en: typeof labels.en === 'string' ? labels.en : '',
      remark_en: typeof labels.remark_en === 'string' ? labels.remark_en : '',
      acl_mode: e.acl_mode,
      remark: e.remark,
      features: ENTITY_FEATURE_OPTIONS.map((option) => option.value).filter(
        (key) => features[key] === true,
      ),
      primary_field: {
        label: typeof primary.label === 'string' && primary.label ? primary.label : '标题',
        remark: typeof primary.remark === 'string' ? primary.remark : '',
        help: typeof primary.help === 'string' ? primary.help : '',
        type: 'text',
        full_row: primary.full_row === true,
        placeholder: typeof primary.placeholder === 'string' ? primary.placeholder : '',
        max_length: typeof primary.max_length === 'number' ? primary.max_length : 255,
        min_length: typeof primary.min_length === 'number' ? primary.min_length : 0,
        allow_duplicate: primary.allow_duplicate === true,
        fill_mode: typeof primary.fill_mode === 'string' ? primary.fill_mode : 'manual',
        masked: primary.masked === true,
        ai_generate: primary.ai_generate === true,
        list_searchable: primary.list_searchable !== false,
      },
    })
  }, [form, e])

  useEffect(() => {
    const root = scrollRootRef.current
    if (!root) return
    let frame = 0

    const updateActiveSection = () => {
      frame = 0
      if (root.clientHeight <= 0) return
      const rootTop = root.getBoundingClientRect().top
      const probeTop = rootTop + Math.min(120, root.clientHeight * 0.25)
      let current: EntityBasicSection = ENTITY_BASIC_SECTIONS[0].key

      ENTITY_BASIC_SECTIONS.forEach((item) => {
        const section = sectionRefs.current[item.key]
        if (section && section.getBoundingClientRect().top <= probeTop) {
          current = item.key
        }
      })

      if (
        root.scrollHeight > root.clientHeight &&
        root.scrollTop + root.clientHeight >= root.scrollHeight - 4
      ) {
        current = ENTITY_BASIC_SECTIONS[ENTITY_BASIC_SECTIONS.length - 1].key
      }
      setActiveSection((previous) => (previous === current ? previous : current))
    }

    const scheduleUpdate = () => {
      if (frame) return
      frame = window.requestAnimationFrame(updateActiveSection)
    }

    root.addEventListener('scroll', scheduleUpdate, { passive: true })
    window.addEventListener('resize', scheduleUpdate)
    scheduleUpdate()
    return () => {
      root.removeEventListener('scroll', scheduleUpdate)
      window.removeEventListener('resize', scheduleUpdate)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])

  const jumpToSection = (section: EntityBasicSection) => {
    setActiveSection(section)
    const root = scrollRootRef.current
    const target = sectionRefs.current[section]
    if (!root || !target) return
    const offset =
      target.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop
    root.scrollTo({ top: Math.max(0, offset - 16), behavior: 'smooth' })
  }

  const onSave = async (): Promise<boolean> => {
    if (translation.pending) return false
    let values: BaseInfoFormValues
    try {
      values = (await form.validateFields()) as BaseInfoFormValues
    } catch {
      return false
    }
    setSaving(true)
    onSavingChange(true)
    try {
      const existingLabels = asRecord(e.labels_json) || {}
      const featureValues: string[] = Array.isArray(values.features) ? values.features : []
      const featureConfig = Object.fromEntries(
        ENTITY_FEATURE_OPTIONS.map((option) => [
          option.value,
          featureValues.includes(option.value),
        ]),
      )
      const primary = values.primary_field || {}
      const maxLength =
        typeof primary.max_length === 'number' ? primary.max_length : 255
      const minLength =
        typeof primary.min_length === 'number' ? primary.min_length : 0
      await updateEntity(e.id, {
        name: values.name,
        title_field: e.title_field,
        acl_mode: values.acl_mode,
        remark: values.remark || '',
        labels_json: {
          ...existingLabels,
          ...(values.name_en || existingLabels.en !== undefined ? { en: values.name_en || '' } : {}),
          ...(values.remark_en || existingLabels.remark_en !== undefined ? { remark_en: values.remark_en || '' } : {}),
          icon,
          features: featureConfig,
          primary_field: {
            label:
              typeof primary.label === 'string' && primary.label.trim()
                ? primary.label.trim()
                : '标题',
            remark: typeof primary.remark === 'string' ? primary.remark.trim() : '',
            help: typeof primary.help === 'string' ? primary.help.trim() : '',
            type: 'text',
            full_row: primary.full_row === true,
            placeholder:
              typeof primary.placeholder === 'string' ? primary.placeholder.trim() : '',
            max_length: maxLength,
            min_length: minLength,
            allow_duplicate: primary.allow_duplicate === true,
            fill_mode: typeof primary.fill_mode === 'string' ? primary.fill_mode : 'manual',
            masked: primary.masked === true,
            ai_generate: primary.ai_generate === true,
            list_searchable: primary.list_searchable === true,
          },
        },
      })
      message.success('已保存')
      onChanged()
      return true
    } catch (err) {
      message.error(err instanceof Error ? err.message : '保存失败')
      return false
    } finally {
      setSaving(false)
      onSavingChange(false)
    }
  }

  useEffect(() => {
    actionsRef.current = { save: onSave }
    return () => {
      actionsRef.current = null
    }
  }, [actionsRef, onSave])

  const preview = async () => {
    try {
      const validation = await validateEntityDesign(e.id)
      setPublishIssues(validation.issues)
      setPublishValidation(validation)
      if (!validation.valid) {
        setDrySql(null)
        onInvalidPublish(validation.issues)
        message.error('设计检查未通过，请先修复错误')
        return
      }
      const result = await publishEntity(e.id, true)
      setDrySql(result.sql || [])
      setPublishSummary(Array.isArray(result.summary) ? result.summary : [])
      setPublishValidation(result.validation || validation)
      setWarning(result.warning || '')
    } catch (err) {
      message.error(err instanceof Error ? err.message : '预览失败')
    }
  }

  const doPublish = async () => {
    setPublishing(true)
    try {
      await publishEntity(e.id, false)
      setDrySql(null)
      setPublishSummary([])
      setPublishValidation(null)
      setPublishIssues([])
      onPublished()
    } catch (err) {
      message.error(err instanceof Error ? err.message : '发布失败')
    } finally {
      setPublishing(false)
    }
  }

  const doOffline = async () => {
    try {
      await offlineEntity(e.id)
      message.success('已下架')
      onChanged()
    } catch (err) {
      message.error(err instanceof Error ? err.message : '下架失败')
    }
  }

  const statusLabel = e.status === 1 ? '已发布' : e.status === 2 ? '已下架' : '草稿'

  return (
    <div className="designer-body designer-simple entity-basic-page">
      <div className="entity-basic-editor">
        <aside className="entity-basic-nav">
          {ENTITY_BASIC_SECTIONS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={activeSection === item.key ? 'is-active' : ''}
              onClick={() => jumpToSection(item.key)}
            >
              {item.label}
            </button>
          ))}
        </aside>
        <div className="entity-basic-main" ref={scrollRootRef}>
          <Form form={form} layout="vertical">
            <section
              id="entity-basic-basic"
              className="entity-basic-section"
              ref={(node) => {
                sectionRefs.current.basic = node
              }}
            >
              <div className="entity-basic-section-title">实体基本信息</div>
              <div className="entity-basic-grid">
                <Form.Item
                  name="name"
                  label="名称"
                  rules={[
                    { required: true, message: '实体名称不能为空' },
                    { max: 64, message: '实体名称不能超过 64 个字符' },
                  ]}
                >
                  <Input onBlur={event => {
                    const source = event.target.value
                    if (!form.getFieldValue('name_en')) void translation.run('name', source, result => {
                      if (form.getFieldValue('name') === source && !form.getFieldValue('name_en')) form.setFieldValue('name_en', result.text)
                    })
                  }} />
                </Form.Item>
                <Form.Item name="name_en" label="英文名称"><Input placeholder="自动翻译，可修改" /></Form.Item>
                <Form.Item
                  label="API Name"
                  tooltip="实体创建后 API 名称不可修改"
                >
                  <Input
                    value={e.api_name}
                    disabled
                    suffix={<Icon name="lock" size={14} />}
                  />
                </Form.Item>
                <Form.Item
                  label="状态"
                  tooltip="状态由发布、下架操作控制"
                >
                  <Radio.Group
                    className="base-readonly-radios"
                    value={e.status === 1 ? 'enabled' : 'disabled'}
                    disabled
                  >
                    <Radio value="enabled">启用</Radio>
                    <Radio value="disabled">禁用</Radio>
                  </Radio.Group>
                </Form.Item>
                <Form.Item name="acl_mode" label="记录级权限">
                  <Select
                    options={[
                      { value: 'all', label: '全部可见' },
                      { value: 'dept', label: '本部门可见' },
                      { value: 'private', label: '仅创建人可见' },
                    ]}
                  />
                </Form.Item>
                <Form.Item name="remark" label="描述" className="base-full">
                  <Input.TextArea rows={3} placeholder="请输入描述" maxLength={255} onBlur={event => {
                    const source = event.target.value
                    if (!form.getFieldValue('remark_en')) void translation.run('remark', source, result => {
                      if (form.getFieldValue('remark') === source && !form.getFieldValue('remark_en')) form.setFieldValue('remark_en', result.text)
                    })
                  }} />
                </Form.Item>
                <Form.Item name="remark_en" label="英文描述" className="base-full"><Input.TextArea rows={3} /></Form.Item>
                <Form.Item label="实体图标" className="base-full">
                  <div className="base-icon-picker">
                    <div className="base-icon-preview">
                      <Icon name={icon} size={26} />
                    </div>
                    <Space>
                      <Button onClick={() => setIconModalOpen(true)}>更换</Button>
                      <Button onClick={() => setIcon('description')}>恢复默认</Button>
                    </Space>
                  </div>
                </Form.Item>
              </div>
            </section>

            <section
              id="entity-basic-features"
              className="entity-basic-section"
              ref={(node) => {
                sectionRefs.current.features = node
              }}
            >
              <div className="entity-basic-section-title">
                <span>可选功能</span>
                <Tooltip title="按业务需要启用相关能力，配置会保存到实体元数据。">
                  <Icon name="help" size={14} />
                </Tooltip>
              </div>
              <Form.Item name="features" className="base-feature-options">
                <Checkbox.Group options={ENTITY_FEATURE_OPTIONS} />
              </Form.Item>
            </section>

            <section
              id="entity-basic-primary"
              className="entity-basic-section"
              ref={(node) => {
                sectionRefs.current.primary = node
              }}
            >
              <div className="entity-basic-section-title">主属性字段设置</div>
              <div className="entity-basic-grid">
                <Form.Item
                  name={['primary_field', 'label']}
                  label="字段名称"
                  rules={[{ required: true, message: '主属性字段名称不能为空' }]}
                >
                  <Input />
                </Form.Item>
                <div data-entity-focus="title_field">
                  <Form.Item label="API Name" tooltip="系统主属性列，当前不可修改">
                    <Input value={e.title_field} disabled suffix={<Icon name="lock" size={14} />} />
                  </Form.Item>
                </div>
                <Form.Item name={['primary_field', 'remark']} label="备注信息">
                  <Input.TextArea
                    rows={3}
                    placeholder="这里是备注信息，可以补充字段说明，帮助管理员更好地理解和使用该字段。"
                  />
                </Form.Item>
                <Form.Item name={['primary_field', 'help']} label="帮助信息">
                  <Input.TextArea rows={3} />
                </Form.Item>
                <Form.Item name={['primary_field', 'type']} label="类型">
                  <Select
                    disabled
                    options={[{ value: 'text', label: '文本' }]}
                  />
                </Form.Item>
                <Form.Item name={['primary_field', 'full_row']} label="是否整行显示">
                  <Radio.Group>
                    <Radio value={true}>是</Radio>
                    <Radio value={false}>否</Radio>
                  </Radio.Group>
                </Form.Item>
                <Form.Item name={['primary_field', 'placeholder']} label="新建页字段为空时提示">
                  <Input />
                </Form.Item>
                <Form.Item
                  name={['primary_field', 'max_length']}
                  label="最大字符数"
                  dependencies={[['primary_field', 'min_length']]}
                  rules={[
                    { required: true, message: '请输入最大字符数' },
                    ({ getFieldValue }) => ({
                      validator(_, value) {
                        const minLength = getFieldValue(['primary_field', 'min_length'])
                        if (
                          typeof value === 'number' &&
                          typeof minLength === 'number' &&
                          value < minLength
                        ) {
                          return Promise.reject(new Error('最大字符数不能小于最小字符数'))
                        }
                        return Promise.resolve()
                      },
                    }),
                  ]}
                >
                  <InputNumber min={1} max={255} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item
                  name={['primary_field', 'min_length']}
                  label="最小字符数"
                  dependencies={[['primary_field', 'max_length']]}
                  rules={[
                    { required: true, message: '请输入最小字符数' },
                    ({ getFieldValue }) => ({
                      validator(_, value) {
                        const maxLength = getFieldValue(['primary_field', 'max_length'])
                        if (
                          typeof value === 'number' &&
                          typeof maxLength === 'number' &&
                          value > maxLength
                        ) {
                          return Promise.reject(new Error('最小字符数不能大于最大字符数'))
                        }
                        return Promise.resolve()
                      },
                    }),
                  ]}
                >
                  <InputNumber min={0} max={255} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item
                  name={['primary_field', 'allow_duplicate']}
                  label="是否允许重复"
                  extra="设为允许重复后，不支持改成不允许重复"
                >
                  <Radio.Group>
                    <Radio value={true}>允许重复</Radio>
                    <Radio value={false} disabled={allowDuplicateLocked}>
                      不允许重复
                    </Radio>
                  </Radio.Group>
                </Form.Item>
                <Form.Item name={['primary_field', 'fill_mode']} label="填写设置">
                  <Radio.Group>
                    <Radio value="manual">手动填写</Radio>
                    <Radio value="scan">扫码识别填写</Radio>
                    <Radio value="both">手动填写&amp;扫码识别填写</Radio>
                  </Radio.Group>
                </Form.Item>
                <Form.Item name={['primary_field', 'masked']} label="是否掩码显示">
                  <Radio.Group>
                    <Radio value={true}>是</Radio>
                    <Radio value={false}>否</Radio>
                  </Radio.Group>
                </Form.Item>
                <Form.Item name={['primary_field', 'ai_generate']} label="是否使用AI内容生成">
                  <Radio.Group>
                    <Radio value={true}>是</Radio>
                    <Radio value={false}>否</Radio>
                  </Radio.Group>
                </Form.Item>
                <Form.Item
                  name={['primary_field', 'list_searchable']}
                  label="是否支持列表搜索和筛选"
                >
                  <Radio.Group>
                    <Radio value={true}>是</Radio>
                    <Radio value={false}>否</Radio>
                  </Radio.Group>
                </Form.Item>
              </div>
            </section>
          </Form>

          <div className="base-action-bar">
            <Space>
              <Button type="primary" loading={saving || translation.pending > 0} onClick={() => void onSave()}>
                保存
              </Button>
              <Button onClick={() => void preview()}>发布</Button>
              {e.status === 1 && (
                <Popconfirm title="确定下架？表与列保留" onConfirm={() => void doOffline()}>
                  <Button danger>下架</Button>
                </Popconfirm>
              )}
            </Space>
            <span className="v-meta">当前状态：{statusLabel}</span>
          </div>
          <p className="v-meta" style={{ marginTop: 10 }}>
            发布将根据字段改动生成 DDL 并弹窗预览；已发布实体下架后不可访问。
          </p>
        </div>
      </div>

      <Modal
        title="选择实体图标"
        open={iconModalOpen}
        footer={null}
        width={420}
        onCancel={() => setIconModalOpen(false)}
      >
        <div className="base-icon-grid">
          {ENTITY_ICON_OPTIONS.map((option) => (
            <button
              key={option.name}
              type="button"
              className={icon === option.name ? 'is-active' : ''}
              onClick={() => {
                setIcon(option.name)
                setIconModalOpen(false)
              }}
            >
              <Icon name={option.name} size={22} />
              <span>{option.label}</span>
            </button>
          ))}
        </div>
      </Modal>

      <Modal
        title="发布前检查与变更预览"
        open={drySql !== null}
        width={720}
        onCancel={() => setDrySql(null)}
        onOk={() => void doPublish()}
        confirmLoading={publishing}
        okText="确认发布"
        cancelText="取消"
      >
        {publishValidation && (
          <div className="entity-publish-check">
            <strong>设计检查通过</strong>
            <span>
              {publishValidation.counts.warning} 项警告，{publishValidation.counts.suggestion} 项建议
            </span>
          </div>
        )}
        {publishSummary.length > 0 && (
          <section className="entity-publish-summary" aria-label="发布变更摘要">
            <strong>本次变更</strong>
            <ul>
              {publishSummary.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        )}
        {publishIssues.filter((item) => item.severity !== 'error').length > 0 && (
          <DesignIssuePanel
            title="发布提示"
            issues={publishIssues.filter((item) => item.severity !== 'error')}
          />
        )}
        {warning && (
          <p style={{ color: 'var(--c-warning)', margin: '0 0 8px' }}>
            <Icon name="warning" size={14} /> {warning}
          </p>
        )}
        <details className="entity-publish-ddl">
          <summary>展开 DDL（{drySql?.length || 0} 条）</summary>
          <pre
            style={{
              background: '#F7F8FA',
              border: '1px solid var(--c-border)',
              borderRadius: 4,
              padding: 12,
              maxHeight: 420,
              overflow: 'auto',
              fontSize: 12,
              fontFamily: "'Inter','Roboto',monospace",
              margin: 0,
            }}
          >
            {drySql?.join('\n\n') || '（无物理结构变更）'}
          </pre>
        </details>
      </Modal>
    </div>
  )
}

// 布局配置：v3 页面设计器（组件库/大纲树 + 页面画布 + 全局/属性面板）。
type DesignerSelection =
  | { kind: 'field'; field: string }
  | { kind: 'component'; id: string }
  | { kind: 'core'; key: PageCoreKey }
  | null

interface LayoutDesignerProps {
  detail: EntityDetailDTO
  layoutType: EntityLayoutType
  configured: boolean
  focusField?: string
  layoutName: string
  layoutFields: LayoutFieldDTO[]
  layoutComponents: PageComponentConfig[]
  layoutEvents: PageEventConfig[]
  loading: boolean
  onLayoutTypeChange: (type: EntityLayoutType) => void
  onLayoutNameChange: (name: string) => void
  onLayoutFieldsChange: (fields: LayoutFieldDTO[]) => void
  onLayoutComponentsChange: (components: PageComponentConfig[]) => void
  onLayoutEventsChange: (events: PageEventConfig[]) => void
  onCopyLayout: (target: EntityLayoutType) => LayoutCopyResult
}

const LAYOUT_TYPE_OPTIONS: Array<{ value: EntityLayoutType; label: string }> = [
  { value: 'new', label: '新建布局' },
  { value: 'detail', label: '详情布局' },
  { value: 'list', label: '列表布局' },
  { value: 'mobile', label: '移动布局' },
]

const LAYOUT_WIDTH_OPTIONS: Array<{ value: LayoutFieldDTO['width']; label: string }> = [
  { value: 'full', label: '整行' },
  { value: 'half', label: '1/2' },
  { value: 'third', label: '1/3' },
]

function LayoutDesigner({
  detail,
  layoutType,
  configured,
  focusField,
  layoutName,
  layoutFields,
  layoutComponents,
  layoutEvents,
  loading,
  onLayoutTypeChange,
  onLayoutNameChange,
  onLayoutFieldsChange,
  onLayoutComponentsChange,
  onLayoutEventsChange,
  onCopyLayout,
}: LayoutDesignerProps) {
  const { message } = App.useApp()
  const [searchParams] = useSearchParams()
  const requestedViewParam = Number(searchParams.get('view') || 0)
  const requestedViewId =
    Number.isSafeInteger(requestedViewParam) && requestedViewParam > 0
      ? requestedViewParam
      : 0
  const [query, setQuery] = useState('')
  const [leftMode, setLeftMode] = useState<'palette' | 'outline'>('palette')
  const [selection, setSelection] = useState<DesignerSelection>(null)
  const [propsTab, setPropsTab] = useState<'global' | 'attr'>('global')
  const [globalTab, setGlobalTab] = useState<'basic' | 'events'>('basic')
  const [activeTab, setActiveTab] = useState<PageTabKey>('detail')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [viewCatalog, setViewCatalog] = useState<EntityViewCatalogDTO | null>(null)
  const [adminActiveViewId, setAdminActiveViewId] = useState(0)
  const initializedFor = useRef<string | null>(null)
  const focusedFieldRef = useRef('')

  const allFields = useMemo<EntityFieldDTO[]>(
    () => [TITLE_FIELD, ...detail.fields.filter((f) => f.status === 1).sort((a, b) => a.sort - b.sort)],
    [detail.fields],
  )
  const fieldMap = useMemo(() => new Map(allFields.map((f) => [f.field, f])), [allFields])
  const inLayout = useMemo(() => new Set(layoutFields.map((f) => f.field)), [layoutFields])

  useEffect(() => {
    setSelection(null)
    setPropsTab('global')
    setGlobalTab('basic')
    setActiveTab('detail')
  }, [layoutType])

  useEffect(() => {
    if (layoutType !== 'list') {
      setViewCatalog(null)
      setAdminActiveViewId(0)
      return
    }
    let cancelled = false
    void fetchAdminEntityViews(detail.entity.id)
      .then((catalog) => {
        if (cancelled) return
        const preferred = catalog.preferred_view_id || 0
        const selected = [requestedViewId, preferred].find(
          (viewId) => viewId > 0 && catalog.views.some((view) => view.id === viewId),
        )
        setViewCatalog(catalog)
        setAdminActiveViewId(selected || 0)
      })
      .catch((error) => {
        if (!cancelled) {
          setViewCatalog(null)
          setAdminActiveViewId(0)
          message.error(errorMessage(error, '加载共享视图失败'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [detail.entity.id, layoutType, message, requestedViewId])

  // 空布局（如首次进入移动布局）默认铺满全部启用字段。
  useEffect(() => {
    if (
      !loading &&
      !configured &&
      layoutFields.length === 0 &&
      allFields.length > 0 &&
      initializedFor.current !== layoutType
    ) {
      initializedFor.current = layoutType
      onLayoutFieldsChange(allFields.map((f) => ({ field: f.field, visible: true, width: 'full' })))
    }
  }, [loading, configured, layoutFields.length, allFields, layoutType, onLayoutFieldsChange])

  const selectField = (field: string) => {
    setSelection({ kind: 'field', field })
    setPropsTab('attr')
    setActiveTab('detail')
  }

  useEffect(() => {
    if (!focusField || loading) return
    const key = `${layoutType}:${focusField}`
    if (focusedFieldRef.current === key) return
    if (!layoutFields.some((item) => item.field === focusField)) return
    focusedFieldRef.current = key
    setSelection({ kind: 'field', field: focusField })
    setPropsTab('attr')
    setActiveTab('detail')
    window.requestAnimationFrame(() => {
      const target = [
        ...document.querySelectorAll<HTMLElement>('[data-layout-field]'),
      ].find((element) => element.dataset.layoutField === focusField)
      if (!target) return
      target.classList.add('is-reference-focus')
      target.tabIndex = -1
      target.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      target.focus()
      window.setTimeout(() => target.classList.remove('is-reference-focus'), 1600)
    })
  }, [focusField, layoutFields, layoutType, loading])

  const selectComponent = (id: string) => {
    setSelection({ kind: 'component', id })
    setPropsTab('attr')
  }

  const selectCore = (key: PageCoreKey) => {
    setSelection({ kind: 'core', key })
    setPropsTab('attr')
  }

  const addField = (field: string) => {
    if (inLayout.has(field)) return
    onLayoutFieldsChange([...layoutFields, { field, visible: true, width: 'full' }])
    selectField(field)
  }

  const updateField = (field: string, patch: Partial<LayoutFieldDTO>) => {
    onLayoutFieldsChange(layoutFields.map((f) => (f.field === field ? { ...f, ...patch } : f)))
  }

  const moveField = (field: string, delta: number) => {
    const index = layoutFields.findIndex((f) => f.field === field)
    const target = index + delta
    if (index < 0 || target < 0 || target >= layoutFields.length) return
    const next = [...layoutFields]
    ;[next[index], next[target]] = [next[target], next[index]]
    onLayoutFieldsChange(next)
  }

  const removeField = (field: string) => {
    onLayoutFieldsChange(layoutFields.filter((f) => f.field !== field))
    if (selection?.kind === 'field' && selection.field === field) setSelection(null)
  }

  const resetLayout = () => {
    onLayoutFieldsChange(allFields.map((f) => ({ field: f.field, visible: true, width: 'full' })))
  }

  const addPageComponent = (item: PagePaletteItem) => {
    const component: PageComponentConfig = {
      id: nextLocalId(
        `page-${item.type}`,
        layoutComponents.map((entry) => entry.id),
      ),
      type: item.type,
      label: item.label,
      tab: item.tab || activeTab,
    }
    onLayoutComponentsChange([...layoutComponents, component])
    setActiveTab(component.tab)
    selectComponent(component.id)
  }

  const handlePaletteClick = (item: PagePaletteItem) => {
    if (item.builtIn) {
      const key = item.type as PageCoreKey
      selectCore(key)
      if (key === 'businessFlow') setActiveTab('business')
      else if (key === 'approvalFlow') setActiveTab('approval')
      else setActiveTab('detail')
      return
    }
    addPageComponent(item)
  }

  const updateComponent = (id: string, patch: Partial<PageComponentConfig>) => {
    onLayoutComponentsChange(
      layoutComponents.map((component) =>
        component.id === id ? { ...component, ...patch } : component,
      ),
    )
    if (patch.tab) setActiveTab(patch.tab)
  }

  const removeComponent = (id: string) => {
    onLayoutComponentsChange(layoutComponents.filter((component) => component.id !== id))
    if (selection?.kind === 'component' && selection.id === id) setSelection(null)
  }

  const moveComponent = (id: string, delta: number) => {
    const current = layoutComponents.find((component) => component.id === id)
    if (!current) return
    const peers = layoutComponents
      .map((component, index) => ({ component, index }))
      .filter(({ component }) => component.tab === current.tab)
    const position = peers.findIndex(({ component }) => component.id === id)
    const target = position + delta
    if (position < 0 || target < 0 || target >= peers.length) return
    const next = [...layoutComponents]
    const currentIndex = peers[position].index
    const targetIndex = peers[target].index
    ;[next[currentIndex], next[targetIndex]] = [next[targetIndex], next[currentIndex]]
    onLayoutComponentsChange(next)
  }

  const addPageEvent = (group: 'data' | 'validation') => {
    const validation = group === 'validation'
    onLayoutEventsChange([
      ...layoutEvents,
      {
        id: nextLocalId(
          'page-event',
          layoutEvents.map((event) => event.id),
        ),
        category: validation ? 'validation' : 'page_load',
        trigger: validation ? 'before_save' : 'page_load',
        action: '',
      },
    ])
  }

  const updatePageEvent = (id: string, patch: Partial<PageEventConfig>) => {
    onLayoutEventsChange(
      layoutEvents.map((event) => {
        if (event.id !== id) return event
        const next = { ...event, ...patch }
        if (patch.category) {
          const triggers = PAGE_EVENT_TRIGGER_OPTIONS[patch.category] || []
          if (!triggers.some((item) => item.value === next.trigger)) {
            next.trigger = triggers[0]?.value || ''
          }
        }
        return next
      }),
    )
  }

  const removePageEvent = (id: string) => {
    onLayoutEventsChange(layoutEvents.filter((event) => event.id !== id))
  }

  const selectedLayoutField =
    selection?.kind === 'field'
      ? layoutFields.find((field) => field.field === selection.field) || null
      : null
  const selectedFieldMeta = selectedLayoutField ? fieldMap.get(selectedLayoutField.field) : null
  const selectedComponent =
    selection?.kind === 'component'
      ? layoutComponents.find((component) => component.id === selection.id) || null
      : null
  const selectedCoreKey = selection?.kind === 'core' ? selection.key : null
  const selectedCoreMeta = selectedCoreKey
    ? PAGE_PALETTE_GROUPS.flatMap((group) => group.items).find(
        (item) => item.type === selectedCoreKey,
      ) || null
    : null
  const selectedComponentPeers = selectedComponent
    ? layoutComponents.filter((component) => component.tab === selectedComponent.tab)
    : []
  const selectedComponentIndex = selectedComponent
    ? selectedComponentPeers.findIndex((component) => component.id === selectedComponent.id)
    : -1

  const paletteFields = allFields.filter(
    (field) => !query || field.label.includes(query) || field.field.includes(query),
  )
  const visibleComponents = layoutComponents.filter((component) => component.tab === activeTab)
  const activeTabLabel = PAGE_TAB_OPTIONS.find((item) => item.value === activeTab)?.label || ''

  const renderComponentCard = (component: PageComponentConfig) => {
    const isSelected = selection?.kind === 'component' && selection.id === component.id
    return (
      <div
        key={component.id}
        className={`cv-block page-component-block${isSelected ? ' is-selected' : ''}`}
        onClick={() => selectComponent(component.id)}
      >
        {isSelected && <em className="cv-tag">{component.label}</em>}
        <div className="cv-block-head">
          <Icon name="drag_indicator" size={13} />
          <span>{component.label}</span>
          <Tag className="v-tag" style={{ marginLeft: 'auto' }}>
            {PAGE_TAB_OPTIONS.find((item) => item.value === component.tab)?.label}
          </Tag>
        </div>
        <div className="page-component-skeleton" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
    )
  }

  const outlineSection = (label: string, level: number, children?: ReactNode) => (
    <div key={`${label}-${level}`} className="outline-branch">
      <div className="outline-node" style={{ paddingLeft: 10 + level * 14 }}>
        <Icon name="arrow_drop_down" size={14} />
        <span>{label}</span>
      </div>
      {children}
    </div>
  )

  const outlineLink = (
    key: string,
    label: string,
    level: number,
    active: boolean,
    onClick: () => void,
  ) => (
    <button
      key={key}
      type="button"
      className={`outline-node outline-link${active ? ' is-selected' : ''}`}
      style={{ paddingLeft: 28 + level * 14 }}
      onClick={onClick}
    >
      <span>{label}</span>
    </button>
  )

  const outlineTabNodes = (tab: PageTabKey, level: number) => {
    const label = PAGE_TAB_OPTIONS.find((item) => item.value === tab)?.label || tab
    const components = layoutComponents.filter(
      (component) =>
        component.tab === tab &&
        (!query || component.label.toLowerCase().includes(query.toLowerCase())),
    )
    const fields =
      tab === 'detail'
        ? layoutFields.filter((item) => {
            const meta = fieldMap.get(item.field)
            return (
              !query ||
              (meta?.label || item.field).toLowerCase().includes(query.toLowerCase()) ||
              item.field.toLowerCase().includes(query.toLowerCase())
            )
          })
        : []
    return outlineSection(
      label,
      level,
      <>
        {components.map((component) =>
          outlineLink(
            `outline-component-${component.id}`,
            component.label,
            level + 1,
            selection?.kind === 'component' && selection.id === component.id,
            () => selectComponent(component.id),
          ),
        )}
        {fields.map((item) =>
          outlineLink(
            `outline-field-${item.field}`,
            fieldMap.get(item.field)?.label || item.field,
            level + 1,
            selection?.kind === 'field' && selection.field === item.field,
            () => selectField(item.field),
          ),
        )}
      </>,
    )
  }

  const basicProps = (
    <>
      <label className="v-meta" style={{ display: 'block', marginBottom: 4 }}>
        布局名称
      </label>
      <Input
        value={layoutName}
        placeholder="留空使用默认名称"
        onChange={(event) => onLayoutNameChange(event.target.value)}
      />
      <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
        布局类型
      </label>
      <Select
        value={layoutType}
        options={LAYOUT_TYPE_OPTIONS}
        style={{ width: '100%' }}
        onChange={(value) => onLayoutTypeChange(value)}
      />
      <div className="f-switch-line" style={{ marginTop: 10 }}>
        <span>已放入字段</span>
        <span className="v-meta">
          {layoutFields.length} / {allFields.length}
        </span>
      </div>
      <div className="f-switch-line">
        <span>页面组件</span>
        <span className="v-meta">{layoutComponents.length}</span>
      </div>
      <Button size="small" style={{ marginTop: 8 }} onClick={resetLayout}>
        重置为全部字段
      </Button>
      <p className="v-meta" style={{ marginTop: 12 }}>
        页面组件、字段显隐、宽度和 UI 事件会随布局一起保存。
      </p>
    </>
  )

  const renderPageEvent = (
    event: PageEventConfig,
    index: number,
    group: 'data' | 'validation',
  ) => {
    const triggerOptions = PAGE_EVENT_TRIGGER_OPTIONS[event.category] || []
    const categoryOptions = PAGE_EVENT_CATEGORY_OPTIONS.filter((option) =>
      group === 'validation'
        ? option.value === 'validation'
        : option.value !== 'validation',
    )
    return (
      <div className="page-event-card" key={event.id}>
        <div className="page-event-card-head">
          <span>事件-{index + 1}</span>
          <Button
            type="text"
            danger
            size="small"
            aria-label={`删除事件-${index + 1}`}
            icon={<Icon name="delete" size={13} />}
            onClick={() => removePageEvent(event.id)}
          />
        </div>
        <label className="v-meta">分类</label>
        <Select
          aria-label={`事件${index + 1}分类`}
          value={event.category}
          options={categoryOptions}
          style={{ width: '100%' }}
          onChange={(value) => updatePageEvent(event.id, { category: value })}
        />
        <label className="v-meta">触发条件</label>
        <Select
          aria-label={`事件${index + 1}触发条件`}
          value={event.trigger || undefined}
          options={triggerOptions}
          style={{ width: '100%' }}
          onChange={(value) => updatePageEvent(event.id, { trigger: value })}
        />
        <label className="v-meta">执行动作</label>
        <Input.TextArea
          aria-label={`事件${index + 1}执行动作`}
          rows={2}
          value={event.action}
          status={event.action.trim() ? undefined : 'error'}
          placeholder="请输入执行动作"
          onChange={(changeEvent) =>
            updatePageEvent(event.id, { action: changeEvent.target.value })
          }
        />
        {!event.action.trim() && <span className="page-event-error">执行动作不能为空</span>}
      </div>
    )
  }

  const dataEvents = layoutEvents.filter((event) => event.category !== 'validation')
  const validationEvents = layoutEvents.filter((event) => event.category === 'validation')

  const eventProps = (
    <div className="page-event-sections">
      <p className="v-meta" style={{ margin: 0 }}>
        通过触发 UI 事件执行函数，改变界面信息。
      </p>
      <section className="page-event-section">
        <div className="page-event-section-title">数据更新事件</div>
        <div className="page-event-list">
          {dataEvents.map((event, index) => renderPageEvent(event, index, 'data'))}
        </div>
        <Button
          type="text"
          className="page-event-add"
          aria-label="添加数据更新事件"
          onClick={() => addPageEvent('data')}
        >
          + 添加事件
        </Button>
      </section>
      <section className="page-event-section">
        <div className="page-event-section-title">校验事件</div>
        <div className="page-event-list">
          {validationEvents.map((event, index) =>
            renderPageEvent(event, index, 'validation'),
          )}
        </div>
        <Button
          type="text"
          className="page-event-add"
          aria-label="添加校验事件"
          onClick={() => addPageEvent('validation')}
        >
          + 添加事件
        </Button>
      </section>
      <LegacyPageEventMappingList
        fields={detail.fields}
        events={layoutEvents}
      />
    </div>
  )

  const attrProps = selectedLayoutField && selectedFieldMeta ? (
    <>
      <div className="attr-block-name">{selectedFieldMeta.label}</div>
      <p className="v-meta" style={{ marginBottom: 8 }}>
        {selectedFieldMeta.field} · {FIELD_TYPE_LABEL[selectedFieldMeta.type] || selectedFieldMeta.type}
      </p>
      <div className="f-switch-line" style={{ paddingTop: 0 }}>
        <span>显示该字段</span>
        <Switch
          checked={selectedLayoutField.visible}
          size="small"
          onChange={(checked) => updateField(selectedLayoutField.field, { visible: checked })}
        />
      </div>
      <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
        宽度
      </label>
      <Select
        value={selectedLayoutField.width}
        options={LAYOUT_WIDTH_OPTIONS}
        style={{ width: '100%' }}
        onChange={(value) => updateField(selectedLayoutField.field, { width: value })}
      />
      {layoutType === 'new' && (
        <>
          <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
            输入提示
          </label>
          <Input
            aria-label="输入提示"
            value={selectedLayoutField.placeholder || ''}
            onChange={(event) =>
              updateField(selectedLayoutField.field, {
                placeholder: event.target.value || undefined,
              })
            }
          />
        </>
      )}
      {(layoutType === 'detail' || layoutType === 'mobile') && (
        <div className="f-switch-line" style={{ paddingTop: 10 }}>
          <span>{layoutType === 'mobile' ? '显示在卡片摘要' : '显示在摘要'}</span>
          <Switch
            size="small"
            checked={!!selectedLayoutField.summary}
            onChange={(checked) =>
              updateField(selectedLayoutField.field, {
                summary: checked || undefined,
              })
            }
          />
        </div>
      )}
      {layoutType === 'detail' && (
        <>
          <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
            详情分组
          </label>
          <Input
            aria-label="详情分组"
            placeholder="如：基本信息"
            value={selectedLayoutField.group || ''}
            onChange={(event) =>
              updateField(selectedLayoutField.field, {
                group: event.target.value || undefined,
              })
            }
          />
        </>
      )}
      {layoutType === 'list' && (
        <>
          <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
            列宽
          </label>
          <InputNumber
            aria-label="列表列宽"
            min={80}
            max={600}
            value={selectedLayoutField.columnWidth || 140}
            style={{ width: '100%' }}
            onChange={(value) =>
              updateField(selectedLayoutField.field, {
                columnWidth: typeof value === 'number' ? value : undefined,
              })
            }
          />
          <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
            固定列
          </label>
          <Select
            aria-label="固定列"
            allowClear
            value={selectedLayoutField.fixed}
            options={[
              { value: 'left', label: '左侧固定' },
              { value: 'right', label: '右侧固定' },
            ]}
            style={{ width: '100%' }}
            onChange={(value) =>
              updateField(selectedLayoutField.field, {
                fixed: value,
              })
            }
          />
          <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
            默认排序
          </label>
          <Select
            aria-label="默认排序"
            allowClear
            value={selectedLayoutField.defaultSort}
            options={[
              { value: 'asc', label: '升序' },
              { value: 'desc', label: '降序' },
            ]}
            style={{ width: '100%' }}
            onChange={(value) =>
              updateField(selectedLayoutField.field, {
                defaultSort: value,
              })
            }
          />
        </>
      )}
      <Space style={{ marginTop: 12 }}>
        <Button size="small" onClick={() => moveField(selectedLayoutField.field, -1)}>
          上移
        </Button>
        <Button size="small" onClick={() => moveField(selectedLayoutField.field, 1)}>
          下移
        </Button>
        <Button
          danger
          size="small"
          icon={<Icon name="delete" size={13} />}
          onClick={() => removeField(selectedLayoutField.field)}
        >
          移除
        </Button>
      </Space>
    </>
  ) : selectedComponent ? (
    <>
      <div className="attr-block-name">组件属性</div>
      <p className="v-meta" style={{ marginBottom: 8 }}>
        类型：{selectedComponent.type}
      </p>
      <label className="v-meta" style={{ display: 'block', marginBottom: 4 }}>
        组件名称
      </label>
      <Input
        value={selectedComponent.label}
        onChange={(event) =>
          updateComponent(selectedComponent.id, { label: event.target.value })
        }
      />
      <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
        所在页签
      </label>
      <Select
        value={selectedComponent.tab}
        options={PAGE_TAB_OPTIONS}
        style={{ width: '100%' }}
        onChange={(value) => updateComponent(selectedComponent.id, { tab: value })}
      />
      <Space style={{ marginTop: 12 }} wrap>
        <Button
          size="small"
          disabled={selectedComponentIndex <= 0}
          onClick={() => moveComponent(selectedComponent.id, -1)}
        >
          上移
        </Button>
        <Button
          size="small"
          disabled={
            selectedComponentIndex < 0 ||
            selectedComponentIndex >= selectedComponentPeers.length - 1
          }
          onClick={() => moveComponent(selectedComponent.id, 1)}
        >
          下移
        </Button>
        <Button
          danger
          size="small"
          icon={<Icon name="delete" size={13} />}
          onClick={() => removeComponent(selectedComponent.id)}
        >
          移除
        </Button>
      </Space>
    </>
  ) : selectedCoreKey && selectedCoreMeta ? (
    <>
      <div className="attr-block-name">{selectedCoreMeta.label}</div>
      <p className="v-meta" style={{ marginTop: 0 }}>
        {selectedCoreMeta.description}
      </p>
      <p className="v-meta">该组件是页面内置结构，不能移除。</p>
      {selectedCoreKey === 'detailTabs' && (
        <p className="v-meta">当前详细信息区域包含 {layoutFields.length} 个字段。</p>
      )}
    </>
  ) : (
    <p className="v-meta">请选择画布中的字段或组件</p>
  )

  const propsBody =
    propsTab === 'global' ? (
      <>
        <div className="props-subtabs">
          <button
            type="button"
            className={`props-subtab${globalTab === 'basic' ? ' is-active' : ''}`}
            onClick={() => setGlobalTab('basic')}
          >
            基本信息
          </button>
          <button
            type="button"
            className={`props-subtab${globalTab === 'events' ? ' is-active' : ''}`}
            onClick={() => setGlobalTab('events')}
          >
            UI 事件
          </button>
        </div>
        {globalTab === 'basic' ? basicProps : eventProps}
      </>
    ) : (
      attrProps
    )

  return (
    <div className="designer-body page-designer">
      <div className="designer-rail">
        <button
          type="button"
          className={`designer-rail-btn${leftMode === 'palette' ? ' is-active' : ''}`}
          title="组件"
          aria-label="组件"
          onClick={() => setLeftMode('palette')}
        >
          <Icon name="space_dashboard" size={18} />
        </button>
        <button
          type="button"
          className={`designer-rail-btn${leftMode === 'outline' ? ' is-active' : ''}`}
          title="大纲树"
          aria-label="大纲树"
          onClick={() => setLeftMode('outline')}
        >
          <Icon name="account_tree" size={18} />
        </button>
      </div>
      {leftMode === 'palette' ? (
        <aside className="palette">
          <div className="palette-head">
            <span>组件</span>
          </div>
          <Alert
            type="warning"
            showIcon
            message="页面组件仍仅保存元数据；旧 UI 事件会列出规则映射清单，无法转换项保留原配置，确认前不自动覆盖。"
          />
          <div className="palette-search">
            <Icon name="search" size={13} />
            <input
              placeholder="搜索组件或字段"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="palette-groups">
            {PAGE_PALETTE_GROUPS.map((group) => {
              const items = group.items.filter(
                (item) => !query || item.label.toLowerCase().includes(query.toLowerCase()),
              )
              if (items.length === 0) return null
              return (
                <div className="pg-group" key={group.key}>
                  <div className="pg-head">
                    <Icon name="arrow_drop_down" size={14} />
                    {group.title}
                  </div>
                  <div className="pg-grid">
                    {items.map((item) => (
                      <button
                        key={`${group.key}-${item.type}`}
                        type="button"
                        className={`pg-btn${item.builtIn ? ' is-built-in' : ''}`}
                        title={item.description}
                        onClick={() => handlePaletteClick(item)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
            <div className="pg-group">
              <div className="pg-head">
                <Icon name="arrow_drop_down" size={14} />
                字段信息
              </div>
              <div className="palette-subtitle">可用字段</div>
              <div className="pg-grid">
                {paletteFields.map((field) => (
                  <button
                    key={field.field}
                    type="button"
                    className="pg-btn"
                    disabled={inLayout.has(field.field)}
                    title={`${field.label}（${field.field}）`}
                    onClick={() => addField(field.field)}
                  >
                    {field.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>
      ) : (
        <aside className="page-outline">
          <div className="palette-head">
            <span>大纲树</span>
            <button
              type="button"
              className="outline-close"
              aria-label="关闭大纲树"
              onClick={() => setLeftMode('palette')}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
          <div className="palette-search">
            <Icon name="search" size={13} />
            <input
              placeholder="搜索大纲"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="page-outline-tree">
            {outlineSection(
              '页面',
              0,
              outlineSection(
                '布局容器',
                1,
                <>
                  {outlineLink(
                    'outline-title',
                    '标题和按钮',
                    2,
                    selection?.kind === 'core' && selection.key === 'titleButtons',
                    () => selectCore('titleButtons'),
                  )}
                  {outlineLink(
                    'outline-summary',
                    '摘要信息',
                    2,
                    selection?.kind === 'core' && selection.key === 'summary',
                    () => selectCore('summary'),
                  )}
                  {outlineSection(
                    '页签容器',
                    2,
                    <>
                      {outlineTabNodes('detail', 3)}
                      {outlineTabNodes('business', 3)}
                      {outlineTabNodes('approval', 3)}
                    </>,
                  )}
                </>,
              ),
            )}
          </div>
        </aside>
      )}
      <div className="canvas page-preview-canvas">
        <div className="layout-preview-toolbar">
          <Button icon={<Icon name="visibility" size={14} />} onClick={() => setPreviewOpen(true)}>
            预览当前布局
          </Button>
        </div>
        {layoutType === 'list' && (
          <EntityViewManager
            entityId={detail.entity.id}
            fields={detail.fields}
            mode="admin"
            catalog={viewCatalog}
            activeViewId={adminActiveViewId}
            display="panel"
            onCatalogChange={setViewCatalog}
            onActiveViewChange={setAdminActiveViewId}
          />
        )}
        {loading ? (
          <div className="state-demo">
            <Icon name="progress_activity" size={22} />
            <p>正在加载布局…</p>
          </div>
        ) : (
          <div className="page-preview">
            <div
              className={`cv-block page-preview-header${
                selection?.kind === 'core' && selection.key === 'titleButtons' ? ' is-selected' : ''
              }`}
              onClick={() => selectCore('titleButtons')}
            >
              <div className="page-preview-icon">
                <Icon name="description" size={18} />
              </div>
              <div className="page-preview-title">
                <strong>{detail.entity.name}</strong>
                <Tag className="v-tag">标准实体</Tag>
              </div>
              <div className="page-preview-actions" aria-hidden="true">
                <span>编辑</span>
                <span>复制</span>
                <span>转发</span>
                <span>···</span>
              </div>
            </div>
            <div
              className={`page-preview-summary${
                selection?.kind === 'core' && selection.key === 'summary' ? ' is-selected' : ''
              }`}
              onClick={() => selectCore('summary')}
            >
              <div className="page-preview-section-head">
                <span>摘要信息</span>
                <span className="v-meta">自动汇总关键字段</span>
              </div>
              <div className="page-preview-summary-grid" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </div>
            </div>
            <div className="cv-detail-tabs page-preview-tabs">
              {PAGE_TAB_OPTIONS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  className={activeTab === tab.value ? 'is-active' : ''}
                  onClick={() => setActiveTab(tab.value)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="page-preview-body">
              {visibleComponents.map(renderComponentCard)}
              {activeTab === 'detail' ? (
                <div
                  className={`cv-block page-field-block${
                    selection?.kind === 'core' && selection.key === 'detailTabs'
                      ? ' is-selected'
                      : ''
                  }`}
                >
                  <div className="cv-block-head">
                    <Icon name="drag_indicator" size={13} />
                    <span>详细信息</span>
                    <span className="v-meta" style={{ marginLeft: 'auto' }}>
                      {layoutFields.length} 个字段
                    </span>
                  </div>
                  {layoutFields.length === 0 ? (
                    <div className="page-preview-empty">
                      从左侧字段信息中添加字段到页面。
                    </div>
                  ) : (
                    <div className="page-fields-grid">
                      {layoutFields.map((item) => {
                        const meta = fieldMap.get(item.field)
                        const isSelected =
                          selection?.kind === 'field' && selection.field === item.field
                        const span =
                          item.width === 'full' ? 6 : item.width === 'half' ? 3 : 2
                        return (
                          <div
                            key={item.field}
                            data-layout-field={item.field}
                            className={`page-canvas-field${isSelected ? ' is-selected' : ''}`}
                            style={{
                              gridColumn: `span ${span}`,
                              opacity: item.visible ? 1 : 0.45,
                            }}
                            onClick={() => selectField(item.field)}
                          >
                            {isSelected && <em className="cv-tag">{meta?.label || item.field}</em>}
                            <label>{meta?.label || item.field}</label>
                            <div className="page-canvas-input">
                              {item.visible
                                ? `[{${FIELD_TYPE_LABEL[meta?.type || ''] || meta?.type || item.field}}]`
                                : '已隐藏'}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : visibleComponents.length === 0 ? (
                <div className="state-demo page-preview-empty-tab">
                  <Icon name="inbox" size={30} />
                  <p>当前页签还没有配置组件</p>
                  <span className="v-meta">从左侧组件库添加{activeTabLabel}组件。</span>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>
      <EntityLayoutPreview
        open={previewOpen}
        detail={detail}
        layoutType={layoutType}
        configured={configured || layoutFields.some((item) => item.visible !== true)}
        name={layoutName}
        fields={layoutFields}
        components={layoutComponents}
        events={layoutEvents}
        onClose={() => setPreviewOpen(false)}
        onCopy={onCopyLayout}
        onReset={resetLayout}
      />
      <aside className="props">
        <div className="props-tabs">
          <button
            type="button"
            className={`props-tab${propsTab === 'global' ? ' is-active' : ''}`}
            onClick={() => setPropsTab('global')}
          >
            全局
          </button>
          <button
            type="button"
            className={`props-tab${propsTab === 'attr' ? ' is-active' : ''}`}
            onClick={() => setPropsTab('attr')}
          >
            属性
          </button>
        </div>
        <div className="props-body">{propsBody}</div>
      </aside>
    </div>
  )
}
