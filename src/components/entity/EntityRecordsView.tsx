import LookupLiveReference, { LookupReferenceDisplay, referenceValue } from '../fields/LookupLiveReference'
import useLookupProtection from '../../hooks/useLookupProtection'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import {
  Alert,
  App,
  Button,
  Col,
  Descriptions,
  Drawer,
  Form,
  Input,
  Pagination,
  Popconfirm,
  Row,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useNavigate } from 'react-router-dom'

import type {
  EntityDetailDTO,
  EntityFieldDTO,
  EntityLayoutDTO,
  EntityListItem,
  EntityRelationDTO,
  EntityViewCatalogDTO,
  EntityViewDTO,
  LayoutFieldDTO,
  MasterDetailChange,
  MasterDetailConflict,
  MasterDetailListDTO,
  PageResult,
  RecordRow,
} from '../../api/entity'
import {
  createRecord,
  createRecordWithDetails,
  deleteRecord,
  exportEntity,
  fetchRecord,
  fetchRecordDetails,
  fetchEntityViewRecords,
  fetchEntityViews,
  fetchRecords,
  updateRecord,
  updateRecordWithDetails,
} from '../../api/entity'
import { ApiError } from '../../api/http'
import { useMasterDetailLists } from '../../hooks/useMasterDetailLists'
import { useOperationRequestId } from '../../hooks/useOperationRequestId'
import EntityImportModal from '../../pages/Entity/ImportModal'
import MasterDetailEditor from './MasterDetailEditor'
import EntityViewManager from './EntityViewManager'
import FieldFormItem from '../fields/FieldFormItem'
import FieldValue from '../fields/FieldValue'
import { isComputedField, isInlineEditableField } from '../fields/types'
import { useLookupOptions, type LookupOptionsHandle } from '../fields/useLookupOptions'
import Icon from '../icons'
import FormLayoutRenderer, { type FormLayoutRendererHandle } from '../forms/FormLayoutRenderer'
import { collectLayoutFields, parseFormLayout } from '../../utils/process/formLayout'
import { useRuntimeRules } from '../../hooks/useRuntimeRules'
import { useAuthStore } from '../../store/auth'
import { saveBlob } from '../../utils/download'
import { errorMessage } from '../../utils/error'
import { parseTimestampNanoseconds } from '../../utils/timestamp'
import { buildRuleVariables } from '../../utils/ruleVariables'
import {
  applyLookupWriteback,
  baseFieldStates,
  lookupRecordsOf,
} from '../../utils/rules/evaluate'
import {
  asMasterDetailConflict,
  masterDetailRelationOf,
} from '../../utils/masterDetail'
import { configuredLayoutFields } from '../../utils/entityLayout'
import { RECORD_SYSTEM_FIELDS, RECORD_SYSTEM_CODES, recordSystemField, systemFieldText, listLayoutFields, hasExplicitSystemColumns } from '../../utils/recordSystemFields'
import { entityInitialValues } from '../../utils/entityDefaults'
import { TITLE_FIELD } from './recordField'

interface ResolvedFieldEntry {
  field: EntityFieldDTO
  width: LayoutFieldDTO['width']
  layout?: LayoutFieldDTO
}

interface ResolvedTableEntry extends ResolvedFieldEntry {
  isTitle: boolean
}

export interface EntityRecordsViewProps {
  detail: EntityDetailDTO
  listLayout?: EntityLayoutDTO | null
  newLayout?: EntityLayoutDTO | null
  detailLayout?: EntityLayoutDTO | null
  mobileLayout?: EntityLayoutDTO | null
}

const COLUMN_WIDTH: Record<LayoutFieldDTO['width'], number> = {
  full: 240,
  half: 180,
  third: 140,
  quarter: 120,
  twoThirds: 280,
  threeQuarters: 320,
}

const FORM_GRID_SPAN: Record<LayoutFieldDTO['width'], number> = {
  full: 24,
  half: 12,
  third: 8,
  quarter: 6,
  twoThirds: 16,
  threeQuarters: 18,
}

function enabledFieldsOf(fields: EntityFieldDTO[]): EntityFieldDTO[] {
  return fields
    .filter((field) => field.status === 1)
    .slice()
    .sort((left, right) => left.sort - right.sort)
}

// Opt-in detail entry preserves native field actions and text selection.
function detailEntryProps(open: () => void) {
  return {
    className: 'entity-detail-entry-cell',
    tabIndex: 0,
    title: '点击查看详情，拖选文字可复制',
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (event.target instanceof Element && event.target.closest('a, button, input, select, textarea, [role="button"], .v-link')) return
      const selection = window.getSelection()
      if (selection && !selection.isCollapsed && selection.rangeCount > 0 && selection.getRangeAt(0).intersectsNode(event.currentTarget)) return
      open()
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.target === event.currentTarget && event.key === 'Enter') {
        event.preventDefault()
        open()
      }
    },
  }
}

function resolveTableEntries(
  enabledFields: EntityFieldDTO[],
  layout?: EntityLayoutDTO | null,
): ResolvedTableEntry[] {
  const configured = listLayoutFields(layout, enabledFields)
  const fieldMap = new Map([...enabledFields, ...RECORD_SYSTEM_FIELDS].map((field) => [field.field, field]))
  const entries: ResolvedTableEntry[] = []
  const seen = new Set<string>()
  for (const item of configured) {
    if (!item.visible || seen.has(item.field)) {
      continue
    }
    if (item.field === 'title') {
      entries.push({ field: TITLE_FIELD, width: item.width, isTitle: true, layout: item })
      seen.add(item.field)
      continue
    }
    const field = fieldMap.get(item.field)
    if (!field) {
      continue
    }
    entries.push({ field, width: item.width, isTitle: false, layout: item })
    seen.add(item.field)
  }
  return entries
}

function resolveViewTableEntries(
  enabledFields: EntityFieldDTO[],
  layout: EntityLayoutDTO | null | undefined,
  view?: EntityViewDTO,
): ResolvedTableEntry[] {
  if (!view || view.id === 0) return resolveTableEntries(enabledFields, layout)
  const fieldMap = new Map([...enabledFields, ...RECORD_SYSTEM_FIELDS].map((field) => [field.field, field]))
  const layoutMap = new Map(
    listLayoutFields(layout, enabledFields).map((item) => [item.field, item]),
  )
  const entries: ResolvedTableEntry[] = []
  const seen = new Set<string>()
  const names = view.config_json.fields || []
  const selectedNames = hasExplicitSystemColumns(layout) || names.some(recordSystemField) ? names : ['id', ...names, 'create_uid', 'update_time']
  for (const name of selectedNames) {
    if (seen.has(name)) continue
    const configured = layoutMap.get(name)
    if (name === 'title') {
      entries.push({
        field: TITLE_FIELD,
        width: configured?.width || 'full',
        isTitle: true,
        layout: configured,
      })
      seen.add(name)
      continue
    }
    const field = fieldMap.get(name)
    if (!field) continue
    entries.push({
      field,
      width: configured?.width || 'full',
      isTitle: false,
      layout: configured,
    })
    seen.add(name)
  }
  return entries
}

function resolveFormEntries(
  enabledFields: EntityFieldDTO[],
  layout?: EntityLayoutDTO | null,
): ResolvedFieldEntry[] {
  const configured = configuredLayoutFields(layout)
  if (!configured) {
    return enabledFields.map((field) => ({ field, width: 'full' as const }))
  }

  const fieldMap = new Map([...enabledFields, ...RECORD_SYSTEM_FIELDS].map((field) => [field.field, field]))
  const entries: ResolvedFieldEntry[] = []
  const seen = new Set<string>()
  for (const item of configured) {
    if (!item.visible || item.field === 'title' || seen.has(item.field)) {
      continue
    }
    const field = fieldMap.get(item.field)
    if (!field) {
      continue
    }
    entries.push({ field, width: item.width, layout: item })
    seen.add(item.field)
  }
  return entries
}

function titleVisibleInLayout(layout?: EntityLayoutDTO | null): boolean {
  const configured = configuredLayoutFields(layout)
  if (!configured) {
    return true
  }
  const title = configured.find((item) => item.field === 'title')
  return Boolean(title?.visible)
}

function runtimeBaseStates(
  fields: EntityFieldDTO[],
  fieldPermissions?: Record<string, 'read' | 'edit'>,
) {
  if (!fieldPermissions) return baseFieldStates(fields)
  const permissions: Record<string, 'E' | 'R' | 'H'> = {}
  fields.forEach((field) => {
    const access = fieldPermissions[field.field]
    if (field.type === 'masterDetail') {
      permissions[field.field] = access === 'read' ? 'R' : 'E'
      return
    }
    permissions[field.field] =
      access === 'edit' ? 'E' : access === 'read' ? 'R' : 'H'
  })
  return baseFieldStates(fields, permissions)
}

/** 实体记录运行时视图：按布局渲染记录列表、详情、独立编辑、新增、删除与导入导出。 */
export default function EntityRecordsView({
  detail,
  listLayout,
  newLayout,
  detailLayout,
  mobileLayout,
}: EntityRecordsViewProps) {
  const { message } = App.useApp()
  const [rows, setRows] = useState<RecordRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [keyword, setKeyword] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [viewCatalog, setViewCatalog] = useState<EntityViewCatalogDTO | null>(null)
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [activeViewId, setActiveViewId] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [accessDenied, setAccessDenied] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [selectedRow, setSelectedRow] = useState<RecordRow | null>(null)
  const [editingRow, setEditingRow] = useState<RecordRow | null>(null)
  const loadSequence = useRef(0)
  const [mobileViewport, setMobileViewport] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 768px)').matches,
  )

  const enabledFields = useMemo(() => enabledFieldsOf(detail.fields), [detail.fields])
  const defaultSort = useMemo(() => {
    const configured = configuredLayoutFields(listLayout) || []
    const sorts = configured.filter(entry => entry.visible && entry.defaultSort).map(item => `${item.defaultSort === 'desc' ? '-' : ''}${item.field}`)
    return sorts.length ? sorts.join(',') : undefined
  }, [listLayout])
  const lookupState = useLookupOptions(detail.fields, detail.relations)
  const importEntity = useMemo<EntityListItem>(
    () => ({ ...detail.entity, field_count: detail.fields.length }),
    [detail],
  )
  const activeView = useMemo<EntityViewDTO | undefined>(() => {
    if (!viewCatalog) return undefined
    if (activeViewId === 0) return viewCatalog.default_view
    return viewCatalog.views.find((view) => view.id === activeViewId)
  }, [activeViewId, viewCatalog])

  useEffect(() => {
    let cancelled = false
    setActiveViewId(0)
    setViewCatalog(null)
    setCatalogStatus('loading')
    setLoadError('')
    setAccessDenied(false)
    setLoading(false)
    setRows([])
    setTotal(0)
    setPage(1)
    void fetchEntityViews(detail.entity.id)
      .then((catalog) => {
        if (cancelled) return
        const preferred = catalog.preferred_view_id
        const validPreferred =
          preferred === 0 || catalog.views.some((view) => view.id === preferred)
        setViewCatalog(catalog)
        setActiveViewId(validPreferred ? preferred : 0)
        setCatalogStatus('ready')
      })
      .catch((error) => {
        if (!cancelled) {
          setViewCatalog(null)
          setActiveViewId(0)
          setCatalogStatus('error')
          message.warning(errorMessage(error, '加载视图失败，已使用默认视图'))
        }
      })
    return () => {
      cancelled = true
      loadSequence.current += 1
    }
  }, [detail.entity.id, message])

  useEffect(() => {
    if (catalogStatus !== 'ready' || !viewCatalog || activeViewId === 0) return
    if (viewCatalog.views.some((view) => view.id === activeViewId)) return
    setActiveViewId(0)
    setPage(1)
  }, [activeViewId, catalogStatus, viewCatalog])

  const viewKey = `${detail.entity.id}:${activeViewId}`
  useEffect(() => {
    setRows([])
    setTotal(0)
    setLoadError('')
  }, [viewKey])

  const reload = useCallback(async () => {
    if (viewCatalog && viewCatalog.entity_id !== detail.entity.id) return
    if (catalogStatus === 'loading') return
    if (catalogStatus === 'ready' && activeViewId > 0 && !activeView) return
    const sequence = ++loadSequence.current
    setLoading(true)
    setLoadError('')
    try {
      let result: PageResult<RecordRow>
      if (activeViewId > 0) {
        const fetchAll =
          activeView?.view_type === 'kanban' || activeView?.view_type === 'calendar'
        if (fetchAll) {
          const pageSize = 200
          const all: RecordRow[] = []
          let currentPage = 1
          let expectedTotal = 0
          for (;;) {
            const batch = await fetchEntityViewRecords(detail.entity.id, activeViewId, {
              page: currentPage,
              limit: pageSize,
              keyword,
            })
            if (sequence !== loadSequence.current) return
            expectedTotal = batch.total
            all.push(...batch.list)
            if (all.length >= batch.total || batch.list.length === 0) break
            currentPage += 1
          }
          result = { total: expectedTotal, list: all }
        } else {
          result = await fetchEntityViewRecords(detail.entity.id, activeViewId, {
            page,
            limit,
            keyword,
          })
        }
      } else {
        result = await fetchRecords(detail.entity.id, {
          page,
          limit,
          keyword,
          sort: defaultSort,
        })
      }
      if (sequence === loadSequence.current) {
        setRows(result.list)
        setTotal(result.total)
        setLoadError('')
        setAccessDenied(false)
      }
    } catch (error) {
      if (sequence === loadSequence.current) {
        const text = errorMessage(error, '加载记录失败')
        setRows([])
        setTotal(0)
        setLoadError(text)
        setAccessDenied(error instanceof ApiError && error.code === 403 || /无权限|无权访问/.test(text))
        message.error(text)
      }
    } finally {
      if (sequence === loadSequence.current) {
        setLoading(false)
      }
    }
  }, [
    activeView,
    activeViewId,
    catalogStatus,
    defaultSort,
    detail.entity.id,
    keyword,
    limit,
    message,
    page,
    viewCatalog,
  ])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(max-width: 768px)')
    const update = () => setMobileViewport(media.matches)
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])

  const doDelete = async (recordId: number) => {
    try {
      await deleteRecord(detail.entity.id, recordId)
      message.success('已删除')
      void reload()
    } catch (error) {
      message.error(errorMessage(error, '删除失败'))
    }
  }

  const doExport = async () => {
    setExporting(true)
    try {
      const blob = await exportEntity(detail.entity.id, {
        keyword: keyword || undefined,
        sort: defaultSort,
      })
      saveBlob(blob, `${detail.entity.name}-${dayjs().format('YYYYMMDD-HHmm')}.xlsx`)
      message.success('导出成功')
    } catch (error) {
      message.error(errorMessage(error, '导出失败'))
    } finally {
      setExporting(false)
    }
  }

  const configuredTitle = enabledFields.find((field) => field.field === detail.entity.title_field && field.field !== 'title')
  const entries = resolveViewTableEntries(enabledFields, listLayout, activeView)
  const canCreate = detail.record_permissions?.can_create !== false
  const canEdit = detail.record_permissions?.can_edit !== false
  const canDelete = detail.record_permissions?.can_delete !== false
  const tableEntries = activeViewId === 0 && configuredTitle && entries.some((entry) => entry.field.field === configuredTitle.field)
    ? entries.filter((entry) => !entry.isTitle)
    : entries
  const columns: ColumnsType<RecordRow> = [
    ...tableEntries.map(({ field, width, isTitle, layout }) => ({
      title: isTitle ? (configuredTitle?.label || '标题') : field.label,
      dataIndex: field.field,
      width: layout?.columnWidth || COLUMN_WIDTH[width],
      fixed: layout?.fixed,
      ellipsis: isTitle,
      align: field.field === 'id' ? 'right' as const : undefined,
      onCell: layout?.openDetail === true ? (row: RecordRow) => detailEntryProps(() => setSelectedRow(row)) : undefined,
      render: (_: unknown, row: RecordRow) =>
        recordSystemField(field.field) ? systemFieldText(field.field, row) : isPendingFormula(field, row) ? (
          <Tag color="orange">待计算</Tag>
        ) : (
          <FieldValue
            field={field}
            value={field.type === 'lookup' ? row[`${field.field}_title`] || row[`${field.field}_id`] : row[field.field]}
            organizationLabels={row.__organization_labels}
          />
        ),
    })),
    {
      title: '操作',
      width: 180,
      align: 'right',
      render: (_, row) => (
        <Space size={2} onClick={(event) => event.stopPropagation()}>
          <Button
            size="small"
            type="link"
            onClick={() => setSelectedRow(row)}
          >
            详情
          </Button>
          {canEdit && <Button
            size="small"
            type="link"
            onClick={(event) => {
              event.stopPropagation()
              setEditingRow(row)
            }}
          >
            编辑
          </Button>}
          {canDelete && <Popconfirm title={`确定删除「${String(row.title || `记录 #${row.id}`)}」？`} onConfirm={() => void doDelete(row.id)}>
            <Button
              size="small"
              type="link"
              danger
              onClick={(event) => event.stopPropagation()}
            >
              删除
            </Button>
          </Popconfirm>}
        </Space>
      ),
    },
  ]
  const groupFields = (activeView?.config_json.group_by || []).filter(
    (field) => field === 'title' || enabledFields.some((item) => item.field === field),
  )
  const groupedRows = groupFields.length
    ? Array.from(
        rows.reduce<Map<string, { key: string; label: string; rows: RecordRow[] }>>((groups, row) => {
          const values = groupFields.map((field) => {
            if (field === 'title') return String(row.title || '未命名')
            const meta = enabledFields.find((item) => item.field === field)
            if (meta?.type === 'lookup') {
              return String(row[`${field}_title`] || row[`${field}_id`] || '受限')
            }
            return String(row[field] ?? '未设置')
          })
          const key = values.join('\u0000')
          const current = groups.get(key) || { key, label: values.join(' / '), rows: [] }
          current.rows.push(row)
          groups.set(key, current)
          return groups
        }, new Map<string, { key: string; label: string; rows: RecordRow[] }>()),
      ).map(([, group]) => group)
    : []
  const renderRecordTable = (dataSource: RecordRow[], paginated: boolean) => (
    <Table
      rowKey="id"
      size="small"
      loading={loading}
      dataSource={dataSource}
      columns={columns}
      scroll={{ x: 'max-content' }}
      pagination={
        paginated
          ? {
              current: page,
              pageSize: limit,
              total,
              showSizeChanger: true,
              onChange: (nextPage, nextLimit) => {
                setPage(nextPage)
                setLimit(nextLimit)
              },
            }
          : false
      }
    />
  )

  return (
    <div className="entity-records-view">
      <div style={{ marginBottom: 10 }}>
        <EntityViewManager
          entityId={detail.entity.id}
          fields={detail.fields}
          mode="runtime"
          catalog={viewCatalog}
          activeViewId={activeViewId}
          display="toolbar"
          onCatalogChange={setViewCatalog}
          onActiveViewChange={(viewId) => {
            setActiveViewId(viewId)
            setPage(1)
          }}
        />
      </div>
      <div className="toolbar">
        <span className="tb-search-inline">
          <Icon name="search" size={13} />
          <input
            placeholder={configuredTitle ? `搜索${configuredTitle.label}关键字` : "搜索标题关键字"}
            value={keywordInput}
            onChange={(event) => setKeywordInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                setKeyword(keywordInput)
                setPage(1)
              }
            }}
          />
        </span>
        <button type="button" className="icon-btn" title="刷新" onClick={() => void reload()}>
          <Icon name="refresh" size={15} />
        </button>
        {!accessDenied && <span className="toolbar-right">
          <Space size={8}>
            <Button
              size="small"
              icon={<Icon name="download" size={13} />}
              loading={exporting}
              onClick={() => void doExport()}
            >
              导出
            </Button>
            {canCreate && <Button
              size="small"
              icon={<Icon name="upload" size={13} />}
              onClick={() => setImportOpen(true)}
            >
              导入
            </Button>}
            {canCreate && <Button
              type="primary"
              size="small"
              icon={<Icon name="add" size={13} />}
              onClick={() => setDrawerOpen(true)}
            >
              新增记录
            </Button>}
          </Space>
        </span>}
      </div>
      {loadError ? (
        <Alert
          type="error"
          showIcon
          message="记录加载失败"
          description={loadError}
          action={
            <Space>
              {activeViewId > 0 && activeView?.available === false && (
                <Button
                  size="small"
                  onClick={() => {
                    setActiveViewId(0)
                    setPage(1)
                  }}
                >
                  选择默认视图
                </Button>
              )}
              <Button size="small" onClick={() => void reload()}>
                重试
              </Button>
            </Space>
          }
        />
      ) : activeView?.view_type === 'kanban' ? (
        <EntityKanbanBoard
          detail={detail}
          fields={enabledFields}
          rows={rows}
          view={activeView}
          loading={loading}
          onOpen={setSelectedRow}
          onReload={() => void reload()}
        />
      ) : activeView?.view_type === 'calendar' ? (
        <EntityCalendarView
          entityId={detail.entity.id}
          loading={loading}
          onReload={() => void reload()}
          rows={rows}
          fields={enabledFields}
          view={activeView}
          onOpen={setSelectedRow}
        />
      ) : groupFields.length > 0 ? (
        <div className="entity-records-grouped">
          {groupedRows.map((group) => (
            <section key={group.key} style={{ marginBottom: 14 }}>
              <div className="v-meta" style={{ marginBottom: 6 }}>
                分组：{group.label}（{group.rows.length} 条）
              </div>
              {renderRecordTable(group.rows, false)}
            </section>
          ))}
          <Pagination
            current={page}
            pageSize={limit}
            total={total}
            showSizeChanger
            onChange={(nextPage, nextLimit) => {
              setPage(nextPage)
              setLimit(nextLimit)
            }}
          />
        </div>
      ) : (
        <div className="entity-records-table-wrap">{renderRecordTable(rows, true)}</div>
      )}
      {mobileViewport && (
        <MobileRecordCards
          rows={rows}
          fields={enabledFields}
          titleField={detail.entity.title_field}
          layout={mobileLayout}
          listLayout={listLayout}
          onOpen={setSelectedRow}
        />
      )}
      <RecordDetailDrawer
        detail={detail}
        row={selectedRow}
        layout={detailLayout}
        onClose={() => setSelectedRow(null)}
        onEdit={(row) => {
          setSelectedRow(null)
          setEditingRow(row)
        }}
        onRecordUpdated={(updated) => {
          setSelectedRow(updated)
          void reload()
        }}
      />
      <RecordCreateDrawer
        detail={detail}
        fields={enabledFields}
        lookupOptions={lookupState}
        newLayout={newLayout}
        fieldPermissions={activeView?.field_access}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onCreated={() => {
          setDrawerOpen(false)
          void reload()
        }}
      />
      <RecordEditDrawer
        detail={detail}
        fields={enabledFields}
        lookupOptions={lookupState}
        layout={detailLayout || newLayout}
        fieldPermissions={activeView?.field_access}
        row={editingRow}
        open={editingRow !== null}
        onClose={() => setEditingRow(null)}
        onSaved={() => {
          setEditingRow(null)
          void reload()
        }}
      />
      {importOpen && (
        <EntityImportModal
          entity={importEntity}
          onClose={() => setImportOpen(false)}
          onImported={() => void reload()}
        />
      )}
    </div>
  )
}

function useViewMove(
  entityId: number,
  field: EntityFieldDTO | undefined,
  view: EntityViewDTO,
  loading: boolean,
  onReload: () => void,
) {
  const { message } = App.useApp()
  const [savingId, setSavingId] = useState<number | null>(null)
  const canEdit = Boolean(field && !loading && view.field_access[field.field] === 'edit' && isInlineEditableField(field))
  const moveRecord = async (record: RecordRow, nextValue: string) => {
    if (!field) return
    const current = String(record[field.field] ?? '')
    if (!canEdit || !record.update_time || current === nextValue || savingId != null) return
    setSavingId(Number(record.id))
    try {
      await updateRecord(
        entityId,
        Number(record.id),
        { [field.field]: nextValue },
        record.update_time,
      )
      message.success('记录已移动')
      onReload()
    } catch (error) {
      message.error(errorMessage(error, '移动记录失败'))
      if (error instanceof ApiError && error.code === 409) onReload()
    } finally {
      setSavingId(null)
    }
  }

  return { canEdit, savingId, moveRecord }
}

function EntityKanbanBoard({
  detail,
  fields,
  rows,
  view,
  loading,
  onOpen,
  onReload,
}: {
  detail: EntityDetailDTO
  fields: EntityFieldDTO[]
  rows: RecordRow[]
  view: EntityViewDTO
  loading: boolean
  onOpen: (row: RecordRow) => void
  onReload: () => void
}) {
  const kanbanField = fields.find((field) => field.field === view.config_json.kanban?.field)
  const { canEdit, savingId, moveRecord } = useViewMove(detail.entity.id, kanbanField, view, loading, onReload)
  if (!kanbanField) {
    return <div className="v-meta">看板分列字段已不可用，请修复视图配置。</div>
  }
  const options = [
    ...(kanbanField.options_json || []).map((option) => ({
      value: String(option.value),
      label: option.label,
    })),
    { value: '__empty__', label: '未设置' },
  ]
  const displayFields = (view.config_json.fields || [])
    .filter((field) => field !== kanbanField.field && field !== 'title')
    .map((field) => fields.find((item) => item.field === field))
    .filter((field): field is EntityFieldDTO => Boolean(field))
    .slice(0, 4)

  return (
    <div
      aria-label="看板视图"
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(220px, 1fr))`,
        gap: 12,
        overflowX: 'auto',
        paddingBottom: 8,
        opacity: loading ? 0.65 : 1,
      }}
    >
      {options.map((option) => {
        const columnRows = rows.filter((row) => {
          const value = String(row[kanbanField.field] ?? '')
          return option.value === '__empty__' ? !value : value === option.value
        })
        return (
          <section
            key={option.value}
            aria-label={`看板列 ${option.label}`}
            style={{
              minHeight: 180,
              padding: 10,
              borderRadius: 10,
              background: 'var(--c-bg-muted, #f6f7f9)',
              border: '1px solid var(--c-border)',
            }}
            onDragOver={(event) => {
              if (canEdit) event.preventDefault()
            }}
            onDrop={(event) => {
              event.preventDefault()
              const rawId = event.dataTransfer.getData('text/entity-record-id')
              const record = rows.find((row) => String(row.id) === rawId)
              if (record) {
                void moveRecord(record, option.value === '__empty__' ? '' : option.value)
              }
            }}
          >
            <div className="v-panel-head" style={{ padding: 0, marginBottom: 8 }}>
              <strong>{option.label}</strong>
              <Tag>{columnRows.length}</Tag>
            </div>
            <Space direction="vertical" style={{ width: '100%' }} size={8}>
              {columnRows.map((row) => (
                <article
                  key={row.id}
                  draggable={canEdit && savingId == null}
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/entity-record-id', String(row.id))
                    event.dataTransfer.effectAllowed = 'move'
                  }}
                  onClick={() => onOpen(row)}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: '#fff',
                    border: '1px solid var(--c-border)',
                    cursor: canEdit ? 'grab' : 'pointer',
                  }}
                >
                  <strong>{String(row.title || `#${row.id}`)}</strong>
                  {displayFields.map((field) => (
                    <div key={field.id} className="v-meta" style={{ marginTop: 4 }}>
                      {field.label}：
                      {isPendingFormula(field, row) ? (
                        <Tag color="orange">待计算</Tag>
                      ) : field.type === 'lookup' ? (
                        String(row[`${field.field}_title`] || '受限')
                      ) : (
                        <FieldValue field={field} value={row[field.field]} organizationLabels={row.__organization_labels} />
                      )}
                    </div>
                  ))}
                </article>
              ))}
              {columnRows.length === 0 && <span className="v-meta">暂无记录</span>}
            </Space>
          </section>
        )
      })}
      {!canEdit && (
        <div className="v-meta" style={{ gridColumn: '1 / -1' }}>
          当前账号对该分列字段只读，仅可查看或打开记录详情，不能拖动改值。
        </div>
      )}
    </div>
  )
}

function EntityCalendarView({
  entityId,
  loading,
  onReload,
  rows,
  fields,
  view,
  onOpen,
}: {
  entityId: number
  loading: boolean
  onReload: () => void
  rows: RecordRow[]
  fields: EntityFieldDTO[]
  view: EntityViewDTO
  onOpen: (row: RecordRow) => void
}) {
  const [month, setMonth] = useState(() => dayjs().startOf('month'))
  const dateFieldName = view.config_json.calendar?.date_field
  const dateField = fields.find((field) => field.field === dateFieldName)
  const { canEdit, savingId, moveRecord } = useViewMove(entityId, dateField, view, loading, onReload)
  if (!dateField) {
    return <div className="v-meta">日历日期字段已不可用，请修复视图配置。</div>
  }
  const start = month.startOf('month')
  const gridStart = start.subtract(start.day(), 'day')
  const cells = Array.from({ length: 42 }, (_, index) => gridStart.add(index, 'day'))
  const byDate = new Map<string, RecordRow[]>()
  const outside: RecordRow[] = []
  for (const row of rows) {
    const value = row[dateField.field]
    const date = value ? dayjs(String(value)) : null
    if (!date || !date.isValid()) {
      outside.push(row)
      continue
    }
    const key = date.format('YYYY-MM-DD')
    const current = byDate.get(key) || []
    current.push(row)
    byDate.set(key, current)
  }
  const displayFields = (view.config_json.fields || [])
    .filter((field) => field !== dateField.field && field !== 'title')
    .map((field) => fields.find((item) => item.field === field))
    .filter((field): field is EntityFieldDTO => Boolean(field))
    .slice(0, 2)

  return (
    <section aria-label="日历视图">
      <Space style={{ marginBottom: 10 }}>
        <Button size="small" onClick={() => setMonth(month.subtract(1, 'month'))}>
          上个月
        </Button>
        <strong>{month.format('YYYY 年 MM 月')}</strong>
        <Button size="small" onClick={() => setMonth(month.add(1, 'month'))}>
          下个月
        </Button>
        <Button size="small" onClick={() => setMonth(dayjs().startOf('month'))}>
          本月
        </Button>
      </Space>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(130px, 1fr))',
          gap: 1,
          background: 'var(--c-border)',
          border: '1px solid var(--c-border)',
          overflowX: 'auto',
        }}
      >
        {['日', '一', '二', '三', '四', '五', '六'].map((label) => (
          <div key={label} style={{ padding: 8, background: 'var(--c-bg-muted, #f6f7f9)' }}>
            <strong>{label}</strong>
          </div>
        ))}
        {cells.map((date) => {
          const dateRows = byDate.get(date.format('YYYY-MM-DD')) || []
          return (
            <div
              key={date.format('YYYY-MM-DD')}
              data-calendar-date={date.format('YYYY-MM-DD')}
              onDragOver={event => { if (canEdit) event.preventDefault() }}
              onDrop={event => {
                event.preventDefault()
                if (!canEdit || savingId != null) return
                const id = event.dataTransfer.getData('text/entity-record-id')
                const record = rows.find(row => String(row.id) === id)
                if (!record) return
                const current = dayjs(String(record[dateField.field]))
                if (!current.isValid() || current.isSame(date, 'day')) return
                const next = dateField.type === 'datetime'
                  ? date.hour(current.hour()).minute(current.minute()).second(current.second())
                    .millisecond(current.millisecond()).toISOString()
                  : date.format('YYYY-MM-DD')
                void moveRecord(record, next)
              }}
              style={{
                minHeight: 112,
                padding: 8,
                background: date.month() === month.month() ? '#fff' : '#fafafa',
              }}
            >
              <div className="v-meta" style={{ marginBottom: 4 }}>
                {date.date()}
              </div>
              <Space direction="vertical" size={4} style={{ width: '100%' }}>
                {dateRows.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    className="entity-calendar-event"
                    draggable={canEdit && savingId == null && Boolean(row.update_time)}
                    onDragStart={event => {
                      event.dataTransfer.setData('text/entity-record-id', String(row.id))
                      event.dataTransfer.effectAllowed = 'move'
                    }}
                    onClick={() => onOpen(row)}
                    style={{
                      width: '100%',
                      padding: '5px 7px',
                      textAlign: 'left',
                      border: '1px solid #b7d3ff',
                      borderRadius: 6,
                      background: '#edf5ff',
                      cursor: 'pointer',
                    }}
                  >
                    <strong>{String(row.title || `#${row.id}`)}</strong>
                    {displayFields.map((field) => (
                      <span key={field.id} className="v-meta" style={{ display: 'block' }}>
                        {field.label}：{String(row[field.field] ?? '—')}
                      </span>
                    ))}
                  </button>
                ))}
              </Space>
            </div>
          )
        })}
      </div>
      {outside.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <strong>未设置日期或日期无效</strong>
          <Space wrap size={6} style={{ marginTop: 6 }}>
            {outside.map((row) => (
              <Button key={row.id} size="small" onClick={() => onOpen(row)}>
                {String(row.title || `#${row.id}`)}
              </Button>
            ))}
          </Space>
        </div>
      )}
    </section>
  )
}

function RecordCreateDrawer({
  detail,
  fields,
  lookupOptions,
  newLayout,
  fieldPermissions,
  open,
  onClose,
  onCreated,
}: {
  detail: EntityDetailDTO
  fields: EntityFieldDTO[]
  lookupOptions: LookupOptionsHandle
  newLayout?: EntityLayoutDTO | null
  fieldPermissions?: Record<string, 'read' | 'edit'>
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const [form] = Form.useForm()
  const protectLookup = useLookupProtection(open ? detail.entity.id : 'closed')
  const [saving, setSaving] = useState(false)
  const [masterDetailChanges, setMasterDetailChanges] = useState<
    Record<number, MasterDetailChange>
  >({})
  const operationRequestId = useOperationRequestId()
  const showTitleInput =
    (!detail.entity.title_field || detail.entity.title_field === 'title') &&
    titleVisibleInLayout(newLayout) &&
    (!fieldPermissions ||
      fieldPermissions.title === 'edit' ||
      fieldPermissions.title === 'read')
  const formEntries = resolveFormEntries(fields, newLayout)
  const masterDetailEntries = formEntries.filter(
    ({ field }) => Boolean(masterDetailRelationOf(field, detail.relations)),
  )
  const rules = detail.rules || []
  const lookupRecords = useMemo(
    () => lookupRecordsOf(lookupOptions.options, detail.fields),
    [lookupOptions.options, detail.fields],
  )
  const baseStates = useMemo(
    () => runtimeBaseStates(fields, fieldPermissions),
    [fieldPermissions, fields],
  )
  const formulaConfigs = useMemo(
    () => fields
      .filter((field) => Boolean(field.formula_json?.expression) && !field.formula_json?.redacted)
      .map((field) => ({
        target: field.field,
        config: {
          ...(field.formula_json || { expression: '' }),
          target: field.field,
        },
      })),
    [fields],
  )
  const computedFields = useMemo(
    () => new Set(fields.filter(isComputedField).map((field) => field.field)),
    [fields],
  )
  const variables = useMemo(() => buildRuleVariables(user), [user])
  const runtimeRules = useRuntimeRules(form, {
    fields,
    rules,
    baseStates,
    triggers: ['page_load', 'field_change', 'submit'],
    variables,
    lookupRecords,
    formulas: formulaConfigs,
    active: open,
    resetKey: open ? `${detail.entity.id}:create` : 'closed',
    onJump: (target) => {
      onClose()
      navigate(target)
    },
  })

  useEffect(() => {
    if (open) {
      form.resetFields()
      form.setFieldsValue(entityInitialValues(fields, user))
      setMasterDetailChanges({})
      operationRequestId.reset()
      runtimeRules.resetButtonState()
    }
  }, [open, form, operationRequestId.reset, runtimeRules.resetButtonState])

  const doCreate = async () => {
    let values: Record<string, unknown>
    try {
      values = await form.validateFields()
    } catch {
      treeRef.current?.locateErrors()
      return
    }
    const isEmptyValue = (value: unknown): boolean =>
      value == null || value === '' || (Array.isArray(value) && value.length === 0)
    if (Object.values(values).every(isEmptyValue)) {
      message.warning('请至少填写一项内容再保存')
      return
    }
    setSaving(true)
    try {
      const payload = Object.fromEntries(
        Object.entries(values).filter(([key]) =>
          !recordSystemField(key) &&
          !computedFields.has(key) &&
          !runtimeRules.states[key]?.readonly,
        ),
      )
      const details = Object.values(masterDetailChanges)
      if (details.length > 0 || masterDetailEntries.length > 0 || detail.entity.published_version_id || newLayout?.schema_json?.form_layout) {
        await createRecordWithDetails(
          detail.entity.id,
          payload,
          operationRequestId.keyFor(JSON.stringify({ payload, details })),
          details,
        )
        operationRequestId.reset()
      } else {
        await createRecord(detail.entity.id, payload)
      }
      message.success('已创建')
      onCreated()
    } catch (error) {
      message.error(errorMessage(error, '创建失败'))
    } finally {
      setSaving(false)
    }
  }

  const tree = parseFormLayout(newLayout?.schema_json?.form_layout, ['title', ...fields.map(field => field.field), ...RECORD_SYSTEM_CODES]).layout
  const treeRef = useRef<FormLayoutRendererHandle>(null)
  const renderField = ({ field, layout }: ResolvedFieldEntry) => {
    if (recordSystemField(field.field)) return <Form.Item label={field.label}><Typography.Text type="secondary">{systemFieldText(field.field)}</Typography.Text></Form.Item>
    const state = runtimeRules.states[field.field]
    if (state?.visible === false) return null
    return (<FieldFormItem
                    field={{
                      ...field,
                      props_json: {
                        ...(field.props_json || {}),
                        placeholder: layout?.placeholder || field.props_json?.placeholder,
                      },
                    }}
                    label={tree ? field.label : `${field.label}（${field.field}）`}
                    allowedOptions={state?.options}
                    options={lookupOptions.options[field.id]}
                    loading={lookupOptions.loading[field.id]}
                    onLookupMore={lookupOptions.more ? () => void lookupOptions.more?.(field.id) : undefined}
                    lookupHasMore={lookupOptions.hasMore?.[field.id]}
                    onLookupSearch={(keyword) => {
                      void lookupOptions.search(field.id, keyword)
                    }}
                    required={state?.required ?? Boolean(field.validate_json?.required)}
                    hint={state?.hint}
                    disabled={state?.readonly || isComputedField(field)}
                    onLookupChange={protectLookup(field.field, detail.relations.find(item => item.field_id === field.id)?.writeback_json,
                      fields, () => form.getFieldsValue(true), patch => form.setFieldsValue(patch))}
                    onLookupSelect={(record) => {
                      const relation = detail.relations.find(
                        (item) => item.field_id === field.id,
                      )
                      form.setFieldsValue(applyLookupWriteback(
                        record,
                        relation?.writeback_json,
                        form.getFieldsValue(true),
                      ) as any)
                    }}
                  />)
  }
  const renderDetail = (field: EntityFieldDTO) => {
const relation = masterDetailRelationOf(field, detail.relations)
          if (!relation) return null
          const state = runtimeRules.states[field.field]
          if (state?.visible === false) return null
          return (
            <MasterDetailEditor
              initialPlaceholder={field.props_json?.designer_component === "masterDetail"}
              key={relation.id}
              relationId={relation.id}
              targetEntityId={relation.target_entity_id}
              targetEntityName={relation.relation_name || field.label}
              subtable={relation.subtable_json}
              mode="create"
              disabled={state?.readonly}
              onChange={(change) => setMasterDetailChanges((current) => {
                const next = { ...current }
                if (change) next[relation.id] = change
                else delete next[relation.id]
                return next
              })}
            />
          )
  }
  const renderTitle = () => showTitleInput ? (<Form.Item name="title" label="标题">
                <Input
                  placeholder="记录标题，留空则取首个非空字段内容"
                  disabled={fieldPermissions?.title === 'read'}
                />
              </Form.Item>) : null

  return (
    <Drawer
      title={`新增记录：${detail.entity.name}`}
      width={tree ? "min(960px, 100vw)" : masterDetailEntries.length > 0 ? 860 : 520}
      open={open}
      onClose={onClose}
      extra={
        <Space>
          {runtimeRules.buttonRules.map((rule) => (
            <Button
              key={rule.id}
              onClick={() => runtimeRules.runButtonClick(rule.id)}
            >
              {rule.name || '执行页面动作'}
            </Button>
          ))}
          <Button type="primary" loading={saving} onClick={() => void doCreate()}>
            保存
          </Button>
        </Space>
      }
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        {tree ? <FormLayoutRenderer ref={treeRef} layout={tree} fields={[...fields.map(field => field.field), ...RECORD_SYSTEM_CODES]}
          renderReference={(reference, title) => runtimeRules.states[reference.lookup_field]?.visible !== false &&
            <LookupLiveReference reference={reference} title={title} form={form} fields={fields} candidates={lookupOptions.options} />}
          renderField={code => {
            if (code === 'title') return renderTitle()
            const entry = formEntries.find(item => item.field.field === code)
            if (!entry) return null
            return masterDetailRelationOf(entry.field, detail.relations) ? renderDetail(entry.field) : renderField(entry)
          }} /> : <>
          <Row gutter={16}>
            {showTitleInput && <Col span={24}>{renderTitle()}</Col>}
            {formEntries.filter(({ field }) => !masterDetailRelationOf(field, detail.relations) && runtimeRules.states[field.field]?.visible !== false)
              .map(entry => <Col key={entry.field.id} xs={24} sm={FORM_GRID_SPAN[entry.width]}>{renderField(entry)}</Col>)}
          </Row>
          {masterDetailEntries.map(({ field }) => renderDetail(field))}
        </>}
      </Form>
    </Drawer>
  )
}

function formValuesFromRecord(
  fields: EntityFieldDTO[],
  row: RecordRow | null,
): Record<string, unknown> {
  if (!row) return {}
  const values: Record<string, unknown> = {}
  if (row.title != null) values.title = row.title
  fields.forEach((field) => {
    if (field.type === 'lookup') {
      values[field.field] =
        row[`${field.field}_id`] ?? row[field.field]
    } else {
      values[field.field] = row[field.field]
    }
  })
  return values
}

function RecordEditDrawer({
  detail,
  fields,
  lookupOptions,
  layout,
  fieldPermissions,
  row,
  open,
  onClose,
  onSaved,
}: {
  detail: EntityDetailDTO
  fields: EntityFieldDTO[]
  lookupOptions: LookupOptionsHandle
  layout?: EntityLayoutDTO | null
  fieldPermissions?: Record<string, 'read' | 'edit'>
  row: RecordRow | null
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const [form] = Form.useForm()
  const protectLookup = useLookupProtection(open ? String(row?.id) : 'closed')
  const [record, setRecord] = useState<RecordRow | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const loadSequence = useRef(0)
  const formEntries = resolveFormEntries(fields, layout).filter(
    ({ field }) => !masterDetailRelationOf(field, detail.relations),
  )
  const hasMasterDetails = resolveFormEntries(fields, layout).some(
    ({ field }) => Boolean(masterDetailRelationOf(field, detail.relations)),
  )
  const rules = detail.rules || []
  const lookupRecords = useMemo(
    () => lookupRecordsOf(lookupOptions.options, detail.fields),
    [detail.fields, lookupOptions.options],
  )
  const baseStates = useMemo(
    () => runtimeBaseStates(fields, fieldPermissions),
    [fieldPermissions, fields],
  )
  const formulaConfigs = useMemo(
    () => fields
      .filter((field) => Boolean(field.formula_json?.expression) && !field.formula_json?.redacted)
      .map((field) => ({
        target: field.field,
        config: {
          ...(field.formula_json || { expression: '' }),
          target: field.field,
        },
      })),
    [fields],
  )
  const computedFields = useMemo(
    () => new Set(fields.filter(isComputedField).map((field) => field.field)),
    [fields],
  )
  const variables = useMemo(() => buildRuleVariables(user), [user])
  const initialSeed = useMemo(
    () => formValuesFromRecord(fields, record),
    [fields, record],
  )
  const runtimeActive = open && Boolean(record) && !loading && !loadError
  const runtimeKey = record
    ? [
        detail.entity.id,
        record.id,
        record.update_time || '',
        open ? 'open' : 'closed',
      ].join(':')
    : 'closed'
  const runtimeRules = useRuntimeRules(form, {
    fields,
    rules,
    baseStates,
    triggers: ['page_load', 'field_change', 'submit'],
    variables,
    lookupRecords,
    formulas: formulaConfigs,
    active: runtimeActive,
    resetKey: runtimeKey,
    initialValues: initialSeed,
    onJump: (target) => {
      onClose()
      navigate(target)
    },
  })

  useEffect(() => {
    if (!open || !row) {
      loadSequence.current += 1
      setRecord(null)
      setLoading(false)
      setLoadError('')
      return
    }
    const sequence = ++loadSequence.current
    setLoading(true)
    setLoadError('')
    setRecord(null)
    void fetchRecord(detail.entity.id, Number(row.id))
      .then((latest) => {
        if (sequence !== loadSequence.current) return
        setRecord(latest)
      })
      .catch((error) => {
        if (sequence !== loadSequence.current) return
        setLoadError(errorMessage(error, '加载记录失败'))
      })
      .finally(() => {
        if (sequence === loadSequence.current) setLoading(false)
      })
    return () => {
      loadSequence.current += 1
    }
  }, [detail.entity.id, open, row?.id])

  useEffect(() => {
    if (!runtimeActive || !record) return
    form.resetFields()
    form.setFieldsValue(initialSeed)
    runtimeRules.resetButtonState()
  }, [
    form,
    initialSeed,
    record,
    runtimeActive,
    runtimeRules.resetButtonState,
  ])

  const save = async () => {
    if (!record) return
    const titleAccess = fieldPermissions
      ? fieldPermissions.title === 'edit'
        ? 'edit'
        : fieldPermissions.title === 'read'
          ? 'read'
          : 'hidden'
      : undefined
    let values: Record<string, unknown>
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    const changed: Record<string, unknown> = {}
    if (
      titleVisibleInLayout(layout) &&
      titleAccess !== 'read' &&
      titleAccess !== 'hidden'
    ) {
      if (JSON.stringify(values.title) !== JSON.stringify(initialSeed.title)) {
        changed.title = values.title
      }
    }
    formEntries.forEach(({ field }) => {
      if (recordSystemField(field.field) || computedFields.has(field.field)) return
      if (runtimeRules.states[field.field]?.readonly) return
      if (runtimeRules.states[field.field]?.visible === false) return
      if (JSON.stringify(values[field.field]) !== JSON.stringify(initialSeed[field.field])) {
        changed[field.field] = values[field.field]
      }
    })
    if (Object.keys(changed).length === 0) {
      message.info('没有需要保存的修改')
      return
    }
    setSaving(true)
    try {
      await updateRecord(
        detail.entity.id,
        Number(record.id),
        changed,
        record.update_time == null ? undefined : String(record.update_time),
      )
      message.success('记录已更新')
      onSaved()
    } catch (error) {
      message.error(errorMessage(error, '更新失败'))
    } finally {
      setSaving(false)
    }
  }

  const titleAccess = fieldPermissions
    ? fieldPermissions.title === 'edit'
      ? 'edit'
      : fieldPermissions.title === 'read'
        ? 'read'
        : 'hidden'
    : undefined
  const showTitleInput = (!detail.entity.title_field || detail.entity.title_field === 'title') && titleVisibleInLayout(layout) && titleAccess !== 'hidden'

  const tree = parseFormLayout(layout?.schema_json?.form_layout, ['title', ...fields.map(field => field.field), ...RECORD_SYSTEM_CODES]).layout
  const treeRef = useRef<FormLayoutRendererHandle>(null)
  const renderField = ({ field, layout: item }: ResolvedFieldEntry) => {
    if (recordSystemField(field.field)) return <Form.Item label={field.label}><Typography.Text>{systemFieldText(field.field, record)}</Typography.Text></Form.Item>
    const state = runtimeRules.states[field.field]
    if (state?.visible === false) return null
    return (<FieldFormItem
                      field={{
                        ...field,
                        props_json: {
                          ...(field.props_json || {}),
                          placeholder: item?.placeholder || field.props_json?.placeholder,
                        },
                      }}
                      label={tree ? field.label : `${field.label}（${field.field}）`}
                      allowedOptions={state?.options}
                      options={lookupOptions.options[field.id]}
                      loading={lookupOptions.loading[field.id]}
                      onLookupMore={lookupOptions.more ? () => void lookupOptions.more?.(field.id) : undefined}
                      lookupHasMore={lookupOptions.hasMore?.[field.id]}
                      onLookupSearch={(keyword) => {
                        void lookupOptions.search(field.id, keyword)
                      }}
                      required={state?.required ?? Boolean(field.validate_json?.required)}
                      hint={state?.hint}
                      disabled={state?.readonly || isComputedField(field)}
                      onLookupChange={protectLookup(field.field, detail.relations.find(item => item.field_id === field.id)?.writeback_json,
                        fields, () => form.getFieldsValue(true), patch => form.setFieldsValue(patch))}
                      onLookupSelect={(selected) => {
                        const relation = detail.relations.find(
                          (candidate) => candidate.field_id === field.id,
                        )
                        form.setFieldsValue(applyLookupWriteback(
                          selected,
                          relation?.writeback_json,
                          form.getFieldsValue(true),
                        ))
                      }}
                    />)
  }
  const renderTitle = () => showTitleInput ? (<Form.Item name="title" label="标题">
                  <Input disabled={titleAccess === 'read'} maxLength={200} />
                </Form.Item>) : null

  return (
    <Drawer
      title={record ? `编辑记录：${String(record.title || `#${record.id}`)}` : '编辑记录'}
      width={hasMasterDetails ? 860 : 560}
      open={open}
      onClose={onClose}
      extra={
        <Space>
          {runtimeRules.buttonRules.map((rule) => (
            <Button
              key={rule.id}
              onClick={() => runtimeRules.runButtonClick(rule.id)}
            >
              {rule.name || '执行页面动作'}
            </Button>
          ))}
          <Button
            type="primary"
            loading={saving}
            disabled={!runtimeActive}
            onClick={() => void save()}
          >
            保存
          </Button>
        </Space>
      }
      destroyOnHidden
    >
      {loading && (
        <div className="v-meta">
          <Spin size="small" /> 正在加载记录…
        </div>
      )}
      {loadError && (
        <Alert
          type="error"
          showIcon
          message="记录加载失败"
          description={loadError}
        />
      )}
      {runtimeActive && record && (
        <Form form={form} layout="vertical">
          {hasMasterDetails && (
            <Alert
              type="info"
              showIcon
              message="关联明细请在记录详情中维护"
              style={{ marginBottom: 12 }}
            />
          )}
          {tree ? <FormLayoutRenderer ref={treeRef} layout={tree} fields={[...fields.map(field => field.field), ...RECORD_SYSTEM_CODES]}
            renderReference={(reference, title) => runtimeRules.states[reference.lookup_field]?.visible !== false &&
              <LookupLiveReference reference={reference} title={title} form={form} fields={fields} candidates={lookupOptions.options} record={record} />}
            renderField={code => {
              if (code === 'title') return renderTitle()
              const entry = formEntries.find(item => item.field.field === code)
              return entry ? renderField(entry) : null
            }} /> : <Row gutter={16}>
              {showTitleInput && <Col span={24}>{renderTitle()}</Col>}
              {formEntries.filter(({ field }) => runtimeRules.states[field.field]?.visible !== false)
                .map(entry => <Col key={entry.field.id} xs={24} sm={FORM_GRID_SPAN[entry.width]}>{renderField(entry)}</Col>)}
            </Row>}
        </Form>
      )}
    </Drawer>
  )
}

function MobileRecordCards({
  rows,
  fields,
  titleField,
  layout,
  listLayout,
  onOpen,
}: {
  rows: RecordRow[]
  fields: EntityFieldDTO[]
  titleField: string
  layout?: EntityLayoutDTO | null
  listLayout?: EntityLayoutDTO | null
  onOpen: (row: RecordRow) => void
}) {
  const entries = resolveFormEntries(fields, layout)
  const summaries = entries.filter((entry) => entry.layout?.summary)
  const candidates = summaries.length > 0 ? summaries : entries
  const customTitle = fields.find((field) => field.field === titleField && titleField !== 'title')
  const detailFields = new Set((configuredLayoutFields(listLayout) || []).filter(item => item.visible && item.openDetail === true).map(item => item.field))
  if (rows.length === 0) return null
  return (
    <div className="entity-mobile-cards">
      {rows.map((row) => {
        const primaryTitle = customTitle ? row[customTitle.field] : undefined
        const hasPrimaryTitle = primaryTitle != null && String(primaryTitle).trim() !== ''
        const title = hasPrimaryTitle ? primaryTitle : row.title
        const shown = candidates.filter(({ field }) => !hasPrimaryTitle || field.field !== titleField).slice(0, 4)
        return (
          <div key={row.id} className="entity-mobile-card">
            <strong {...(detailFields.has(hasPrimaryTitle ? titleField : 'title') ? { ...detailEntryProps(() => onOpen(row)), role: 'link' } : {})}>{String(title || `#${row.id}`)}</strong>
            <span>
              {shown.map(({ field }) => (
                <small key={field.id} {...(detailFields.has(field.field) ? { ...detailEntryProps(() => onOpen(row)), role: 'link' } : {})}>
                  {field.label}：
                  {recordSystemField(field.field) ? systemFieldText(field.field, row) : isPendingFormula(field, row)
                    ? <Tag color="orange">待计算</Tag>
                    : field.type === 'lookup'
                    ? String(row[`${field.field}_title`] || '受限')
                    : String(row[field.field] ?? '—')}
                </small>
              ))}
            </span>
            <Button type="link" size="small" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => onOpen(row)}>详情</Button>
          </div>
        )
      })}
    </div>
  )
}

function RecordDetailDrawer({
  detail,
  row,
  layout,
  onClose,
  onEdit,
  onRecordUpdated,
}: {
  detail: EntityDetailDTO
  row: RecordRow | null
  layout?: EntityLayoutDTO | null
  onClose: () => void
  onEdit: (row: RecordRow) => void
  onRecordUpdated: (row: RecordRow) => void
}) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const fields = enabledFieldsOf(detail.fields)
  const entries = resolveFormEntries(fields, layout).filter(
    ({ field }) => !masterDetailRelationOf(field, detail.relations),
  )
  const detailTree = parseFormLayout(layout?.schema_json?.form_layout, ['title', ...fields.map(field => field.field), ...RECORD_SYSTEM_CODES]).layout
  const summaryEntries = entries.filter((entry) => entry.layout?.summary)
  const masterDetailEntries = resolveFormEntries(fields, layout).filter(
    ({ field }) => Boolean(masterDetailRelationOf(field, detail.relations)),
  )
  const recordId = row?.id == null ? null : Number(row.id)
  const masterDetails = useMasterDetailLists(detail.entity.id, recordId, Boolean(row))
  const [changes, setChanges] = useState<Record<number, MasterDetailChange>>({})
  const [conflict, setConflict] = useState<MasterDetailConflict | null>(null)
  const [resetVersion, setResetVersion] = useState(0)
  const [saving, setSaving] = useState(false)
  const [rowUpdateTime, setRowUpdateTime] = useState('')
  const [subtableRelationID, setSubtableRelationID] = useState<number | null>(null)
  const operationRequestId = useOperationRequestId()
  const groups = new Map<string, ResolvedFieldEntry[]>()
  entries.forEach((entry) => {
    const group = entry.layout?.group || '详细信息'
    const current = groups.get(group) || []
    current.push(entry)
    groups.set(group, current)
  })
  const relationByField = new Map(
    detail.relations.map((relation) => [relation.field_id, relation]),
  )

  useEffect(() => {
    setChanges({})
    setConflict(null)
    setSubtableRelationID(null)
    setRowUpdateTime(row?.update_time == null ? '' : String(row.update_time))
    operationRequestId.reset()
  }, [operationRequestId.reset, row?.id])

  const adoptServerVersion = async () => {
    if (!row || !conflict) return
    try {
      if (conflict.scope === 'master') {
        const updated = await fetchRecord(
          detail.entity.id,
          Number(row.id),
        )
        setRowUpdateTime(
          updated.update_time == null ? '' : String(updated.update_time),
        )
        onRecordUpdated(updated)
        setConflict(null)
        return
      }
      setResetVersion((value) => value + 1)
      setChanges({})
      setConflict(null)
      await masterDetails.reload()
    } catch (error) {
      message.error(errorMessage(error, '刷新服务端版本失败'))
    }
  }

  const saveDetails = async () => {
    if (!row || !rowUpdateTime) {
      message.error('缺少主记录版本，无法保存明细')
      return
    }
    const details = Object.values(changes)
    if (details.length === 0) {
      message.info('明细没有变更')
      return
    }
    setSaving(true)
    try {
      await updateRecordWithDetails(
        detail.entity.id,
        Number(row.id),
        {},
        rowUpdateTime,
        operationRequestId.keyFor(JSON.stringify({
          recordId: row.id,
          rowUpdateTime,
          details,
        })),
        details,
      )
      const updated = await fetchRecord(detail.entity.id, Number(row.id))
      operationRequestId.reset()
      setRowUpdateTime(updated.update_time == null ? '' : String(updated.update_time))
      onRecordUpdated(updated)
      setChanges({})
      setConflict(null)
      setResetVersion((value) => value + 1)
      await masterDetails.reload()
      message.success('明细已保存')
    } catch (error) {
      if (error instanceof ApiError && error.code === 409) {
        setConflict(asMasterDetailConflict(error.data))
        void masterDetails.reload()
      }
      message.error(errorMessage(error, '保存明细失败'))
    } finally {
      setSaving(false)
    }
  }

  const activeSubtable = masterDetails.details.find(
    (item) => item.relation_id === subtableRelationID,
  )
  const activeSubtableRelation = detail.relations.find(
    (relation) => relation.id === subtableRelationID,
  )

  const renderRelatedDetail = (field: EntityFieldDTO) => {
    const relation = masterDetailRelationOf(field, detail.relations)
    if (!relation) return null
    const list = masterDetails.details.find(
      (item) => item.relation_id === relation.id,
    )
    return (
      <section key={relation.id} className="record-related-list">
        <div className="record-related-head">
          <strong>{field.label}</strong>
          <Button
            size="small"
            disabled={!list || Boolean(changes[relation.id])}
            onClick={() => setSubtableRelationID(relation.id)}
          >
            进入子表
          </Button>
        </div>
        <MasterDetailEditor
          relationId={relation.id}
          targetEntityId={relation.target_entity_id}
          targetEntityName={relation.relation_name || field.label}
          subtable={relation.subtable_json}
          list={list}
          mode={detail.record_permissions?.can_edit === false ? 'readonly' : 'edit'}
          conflict={conflict}
          resetVersion={resetVersion}
          onAdoptServerVersion={adoptServerVersion}
          onChange={(change) => setChanges((current) => {
            const next = { ...current }
            if (change) next[relation.id] = change
            else delete next[relation.id]
            return next
          })}
          onRefresh={() => {
            void masterDetails.reload()
          }}
        />
      </section>
    )
  }
  const placedDetailFields = new Set(collectLayoutFields(detailTree))
  const unplacedMasterDetails = masterDetailEntries.filter(({ field }) => !placedDetailFields.has(field.field))

  return (
    <Drawer
      title={row ? `记录详情：${String(row.title || `#${row.id}`)}` : '记录详情'}
      width="min(100vw, clamp(980px, 72vw, 1280px))"
      open={row !== null}
      onClose={onClose}
      extra={row && detail.record_permissions?.can_edit !== false ? <Button onClick={() => onEdit(row)}>编辑记录</Button> : undefined}
      destroyOnHidden
    >
      {row && (
        <>
          {summaryEntries.length > 0 && (
            <section className="record-detail-summary">
              <strong>摘要</strong>
              <Descriptions size="small" column={2}>
                {summaryEntries.map(({ field }) => (
                  <Descriptions.Item key={field.id} label={field.label}>
                    {field.type === 'lookup'
                      ? String(row[`${field.field}_title`] || '受限')
                      : recordSystemField(field.field) ? systemFieldText(field.field, row)
                        : isPendingFormula(field, row)
                        ? <Tag color="orange">待计算</Tag>
                        : <FieldValue field={field} value={row[field.field]} organizationLabels={row.__organization_labels} />}
                  </Descriptions.Item>
                ))}
              </Descriptions>
            </section>
          )}
          {detailTree ? <FormLayoutRenderer layout={detailTree} fields={[...fields.map(field => field.field), ...RECORD_SYSTEM_CODES]}
            renderReference={(reference, title) => fields.some(field => field.field === reference.lookup_field) &&
              <LookupReferenceDisplay title={title} value={referenceValue(row, reference)} />}
            renderField={code => {
              if (code === 'title') return <div><Typography.Text type="secondary">标题</Typography.Text><div>{String(row.title || '')}</div></div>
              const related = masterDetailEntries.find(item => item.field.field === code)
              if (related) return renderRelatedDetail(related.field)
              const entry = entries.find(item => item.field.field === code)
              if (!entry) return null
              const field = entry.field
              return <div className="record-detail-field"><Typography.Text type="secondary">{field.label}</Typography.Text><div>
                {field.type === 'lookup' ? String(row[field.field + '_title'] || '关联记录受限') :
                  recordSystemField(field.field) ? systemFieldText(field.field, row) :
                  isPendingFormula(field, row) ? <Tag color="orange">待计算</Tag> : <FieldValue field={field} value={row[field.field]} organizationLabels={row.__organization_labels} />}
              </div></div>
            }} /> : Array.from(groups.entries()).map(([group, groupEntries]) => (
            <section key={group} className="record-detail-group">
              <div className="record-detail-group-head">
                <strong>{group}</strong>
                <Tag>{groupEntries.length} 项</Tag>
              </div>
              <Descriptions size="small" column={2} bordered>
                {groupEntries.map(({ field, layout: item }) => (
                  <Descriptions.Item
                    key={field.id}
                    label={field.label}
                    span={item?.width === 'full' ? 2 : 1}
                  >
                    {field.type === 'lookup' ? (
                      <Button
                        type="link"
                        size="small"
                        onClick={() => {
                          const target = relationByField.get(field.id)?.target_entity_id
                          if (target) {
                            onClose()
                            navigate(`/app/entities/${target}`)
                          }
                        }}
                      >
                        {String(row[`${field.field}_title`] || '关联记录受限')}
                      </Button>
                    ) : (
                      recordSystemField(field.field) ? systemFieldText(field.field, row)
                        : isPendingFormula(field, row)
                        ? <Tag color="orange">待计算</Tag>
                        : <FieldValue field={field} value={row[field.field]} organizationLabels={row.__organization_labels} />
                    )}
                  </Descriptions.Item>
                ))}
              </Descriptions>
            </section>
          ))}
          {masterDetailEntries.length > 0 && masterDetails.error && (
            <div className="v-meta">{masterDetails.error}</div>
          )}
          {unplacedMasterDetails.length > 0 && (
            <section className="record-related-lists">
              <div className="record-detail-group-head">
                <strong>相关明细</strong>
                <Tag>{unplacedMasterDetails.length} 个关系</Tag>
              </div>
              {unplacedMasterDetails.map(({ field }) => renderRelatedDetail(field))}
            </section>
          )}
          {masterDetailEntries.length > 0 && detail.record_permissions?.can_edit !== false && <div className="record-related-actions">
                <Button
                  type="primary"
                  loading={saving}
                  disabled={Object.keys(changes).length === 0}
                  onClick={() => void saveDetails()}
                >
                  保存明细
                </Button>
              </div>}
        </>
      )}
      {row && activeSubtable && activeSubtableRelation && (
        <RecordSubtableDrawer
          detail={detail}
          relation={activeSubtableRelation}
          targetEntityName={activeSubtable.target_entity_name}
          recordId={Number(row.id)}
          rowUpdateTime={rowUpdateTime}
          onClose={() => setSubtableRelationID(null)}
          onRowUpdated={(updated) => {
            setRowUpdateTime(
              updated.update_time == null ? '' : String(updated.update_time),
            )
            onRecordUpdated(updated)
          }}
          onSaved={() => {
            void masterDetails.reload()
          }}
        />
      )}
    </Drawer>
  )
}

function RecordSubtableDrawer({
  detail,
  relation,
  targetEntityName,
  recordId,
  rowUpdateTime,
  onClose,
  onRowUpdated,
  onSaved,
}: {
  detail: EntityDetailDTO
  relation: EntityRelationDTO
  targetEntityName: string
  recordId: number
  rowUpdateTime: string
  onClose: () => void
  onRowUpdated: (row: RecordRow) => void
  onSaved: () => void
}) {
  const { message } = App.useApp()
  const pageSize = 50
  const [page, setPage] = useState(1)
  const [list, setList] = useState<MasterDetailListDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [change, setChange] = useState<MasterDetailChange | null>(null)
  const [conflict, setConflict] = useState<MasterDetailConflict | null>(null)
  const [resetVersion, setResetVersion] = useState(0)
  const [saving, setSaving] = useState(false)
  const operationRequestId = useOperationRequestId()

  const loadPage = useCallback(async (targetPage: number) => {
    setLoading(true)
    setError('')
    try {
      const result = await fetchRecordDetails(detail.entity.id, recordId, {
        relation_id: relation.id,
        page: targetPage,
        limit: pageSize,
      })
      const current = result.details.find(
        (item) => item.relation_id === relation.id,
      )
      if (!current) {
        setList(null)
        setError('当前账号无权查看该明细，或关系已停用。')
        return
      }
      setList(current)
    } catch (cause) {
      setError(errorMessage(cause, '加载子表失败'))
    } finally {
      setLoading(false)
    }
  }, [detail.entity.id, pageSize, recordId, relation.id])

  useEffect(() => {
    void loadPage(page)
  }, [loadPage, page])

  const changePage = (nextPage: number) => {
    if (nextPage === page) return
    if (change) {
      message.warning('请先保存当前页的明细修改，再翻页')
      return
    }
    setResetVersion((value) => value + 1)
    setPage(nextPage)
  }

  const save = async () => {
    if (!change || !rowUpdateTime) {
      message.warning('缺少主记录版本或没有明细变更')
      return
    }
    const details = [change]
    setSaving(true)
    try {
      await updateRecordWithDetails(
        detail.entity.id,
        recordId,
        {},
        rowUpdateTime,
        operationRequestId.keyFor(JSON.stringify({
          relationId: relation.id,
          recordId,
          rowUpdateTime,
          details,
        })),
        details,
      )
      const updated = await fetchRecord(detail.entity.id, recordId)
      operationRequestId.reset()
      onRowUpdated(updated)
      setConflict(null)
      setChange(null)
      setResetVersion((value) => value + 1)
      await loadPage(page)
      onSaved()
      message.success('明细已保存')
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 409) {
        setConflict(asMasterDetailConflict(cause.data))
        void loadPage(page)
      }
      message.error(errorMessage(cause, '保存明细失败'))
    } finally {
      setSaving(false)
    }
  }

  const adoptServerVersion = async () => {
    if (!conflict) return
    try {
      if (conflict.scope === 'master') {
        const updated = await fetchRecord(detail.entity.id, recordId)
        operationRequestId.reset()
        onRowUpdated(updated)
        setConflict(null)
        await loadPage(page)
        return
      }
      operationRequestId.reset()
      setChange(null)
      setConflict(null)
      setResetVersion((value) => value + 1)
      await loadPage(page)
    } catch (cause) {
      message.error(errorMessage(cause, '刷新服务端版本失败'))
    }
  }

  return (
    <Drawer
      title={`${targetEntityName} · ${relation.relation_name || relation.title_field}`}
      width={960}
      open
      onClose={onClose}
      destroyOnHidden
    >
      {error && <div className="v-meta">{error}</div>}
      {loading && !list && <div className="v-meta">正在加载子表…</div>}
      {list && (
        <MasterDetailEditor
          relationId={list.relation_id}
          targetEntityId={list.target_entity_id}
          targetEntityName={list.target_entity_name}
          subtable={relation.subtable_json}
          list={list}
          mode={detail.record_permissions?.can_edit === false ? 'readonly' : 'edit'}
          conflict={conflict}
          resetVersion={resetVersion}
          onAdoptServerVersion={adoptServerVersion}
          onChange={setChange}
          onRefresh={() => {
            void loadPage(page)
          }}
        />
      )}
      {list && (
        <div className="record-related-actions">
          <Pagination
            size="small"
            current={page}
            pageSize={pageSize}
            total={list.total}
            showSizeChanger={false}
            onChange={changePage}
          />
          {detail.record_permissions?.can_edit !== false && <Button
            type="primary"
            loading={saving}
            disabled={!change}
            onClick={() => void save()}
          >
            保存当前页明细
          </Button>}
        </div>
      )}
    </Drawer>
  )
}

export function isPendingFormula(
  field: EntityFieldDTO,
  row: RecordRow,
): boolean {
  const activatedAt = field.formula_json?.activated_at
  if (!activatedAt) return false
  const activatedTime = parseTimestampNanoseconds(activatedAt)
  const updatedTime = parseTimestampNanoseconds(row.update_time)
  return activatedTime !== null &&
    updatedTime !== null &&
    updatedTime < activatedTime
}
