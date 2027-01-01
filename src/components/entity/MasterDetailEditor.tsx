import useLookupProtection from '../../hooks/useLookupProtection'
import { useEffect, useMemo, useRef, useState, type ReactNode, type KeyboardEvent, type ClipboardEvent } from 'react'
import {
  Alert,
  App,
  Button,
  Descriptions,
  Popconfirm,
  Pagination,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type {
  EntityDetailDTO,
  EntityFieldDTO,
  EntityFieldOption,
  MasterDetailChange,
  MasterDetailConflict,
  MasterDetailListDTO,
  MasterDetailSubtableConfigDTO,
} from '../../api/entity'
import { fetchEntityDetail } from '../../api/entity'
import {
  assignMasterDetailSortOrder,
  buildMasterDetailChange,
  createMasterDetailRequestId,
  hasDetailValues,
  type MasterDetailLocalRow,
  validateMasterDetailRow,
} from '../../utils/masterDetail'
import {
  effectiveSubtableColumns,
  normalizeMasterDetailSubtableConfig,
} from '../../utils/subtableConfig'
import FieldInput from '../fields/FieldInput'
import FieldValue from '../fields/FieldValue'
import {
  isFormEditableField,
  isFormVisibleField,
  runtimeFieldType,
} from '../fields/types'
import { useLookupOptions, type LookupOptionsScope } from '../fields/useLookupOptions'
import { evaluateFormulas } from '../../hooks/useRuntimeRules'
import { formulaFieldType, evaluateFormula } from '../../utils/formula'
import { snapshotBusinessClock } from '../../utils/businessClock'
import { applyLookupWriteback } from '../../utils/rules/evaluate'
import { entityInitialValues } from '../../utils/entityDefaults'
import { useAuthStore } from '../../store/auth'
import { addDecimalText, decimalText, shiftDecimalText, compareDecimalText } from '../../utils/decimal'

export interface MasterDetailEditorProps {
  previewOnly?: boolean
  instanceId?: number
  initialPlaceholder?: boolean
  loadOrganizationOptions?: (field: EntityFieldDTO) => Promise<EntityFieldOption[]>
  fieldAccessOverride?: Record<string, 'hidden' | 'read' | 'edit'>
  device?: 'desktop' | 'mobile'
  designDetail?: EntityDetailDTO
  lookupScope?: LookupOptionsScope
  relationId: number
  targetEntityId: number
  targetEntityName: string
  list?: MasterDetailListDTO | null
  subtable?: MasterDetailSubtableConfigDTO
  mode?: 'create' | 'edit' | 'readonly'
  disabled?: boolean
  conflict?: MasterDetailConflict | null
  resetVersion?: number
  onChange?: (change: MasterDetailChange | null) => void
  onRefresh?: () => void
  onAdoptServerVersion?: () => void | Promise<void>
}

interface DraftState {
  rows: MasterDetailLocalRow[]
  removed: MasterDetailLocalRow[]
}

function integerValue(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const numeric = Number(value)
  return Number.isInteger(numeric) ? numeric : undefined
}

function rowsFromList(list?: MasterDetailListDTO | null): MasterDetailLocalRow[] {
  if (!list) return []
  return list.rows.map((row) => {
    const id = Number(row.id)
    const sortNo = integerValue(row.sort_no)
    const values: Record<string, unknown> = {}
    const lookupTitles: Record<string, string> = {}
    for (const field of list.fields) {
      values[field.field] = runtimeFieldType(field) === 'lookup'
        ? row[`${field.field}_id`] ?? row[field.field]
        : row[field.field]
      if (runtimeFieldType(field) === 'lookup') {
        const title = row[`${field.field}_title`]
        if (title != null && title !== '') {
          lookupTitles[field.field] = String(title)
        }
      }
    }
    return {
      key: `existing-${id}`,
      id,
      updateTime: typeof row.update_time === 'string' ? row.update_time : undefined,
      original: { ...values },
      values,
      lookupTitles,
      organizationLabels: row.__organization_labels,
      sortNo,
      originalSortNo: sortNo,
    }
  })
}

function emptyRow(placeholder = false): MasterDetailLocalRow {
  const clientRowId = createMasterDetailRequestId()
  return {
    key: `new-${clientRowId}`,
    clientRowId,
    placeholder,
    original: {},
    values: {},
  }
}

/** 可复用主从明细编辑器，支持新增行、更新行、删除行、列权限与冲突差异展示。 */
export default function MasterDetailEditor({
  previewOnly = false,
  instanceId,
  initialPlaceholder = false,
  fieldAccessOverride,
  loadOrganizationOptions,
  device,
  designDetail,
  lookupScope,
  relationId,
  targetEntityId,
  targetEntityName,
  list,
  subtable,
  mode = 'edit',
  disabled = false,
  conflict,
  resetVersion = 0,
  onChange,
  onRefresh,
  onAdoptServerVersion,
}: MasterDetailEditorProps) {
  const { message } = App.useApp()
  const user = useAuthStore(state => state.user)
  const root = useRef<HTMLElement>(null)
  const dragRow = useRef<string>()
  const priorCell = useRef<{ row: string; field: string; value: unknown }>()
  const [page, setPage] = useState(1)
  const pageSize = 25
  const [pasteUndo, setPasteUndo] = useState<DraftState>()
  const [pasteErrors, setPasteErrors] = useState<string[]>([])
  const [autoMobile, setAutoMobile] = useState(false)
  const time = useRef(snapshotBusinessClock())
  const protectLookup = useLookupProtection(String(resetVersion ?? 0) + ":" + relationId)
  useEffect(() => {
    if (device || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(max-width: 680px)')
    const update = () => setAutoMobile(media.matches)
    update()
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [device])
  const [targetDetail, setTargetDetail] = useState<EntityDetailDTO | null>(designDetail || null)
  const [serverList, setServerList] = useState<MasterDetailListDTO | null>(list || null)
  const [draft, setDraft] = useState<DraftState>(() => ({
    rows: !list && mode === 'create' && initialPlaceholder ? [emptyRow(true)] : rowsFromList(list),
    removed: [],
  }))
  const pageCount = Math.max(1, Math.ceil(draft.rows.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const firstRowIndex = (currentPage - 1) * pageSize
  const visibleRows = draft.rows.slice(firstRowIndex, firstRowIndex + pageSize)
  const initialized = useRef(Boolean(list))
  const lastReset = useRef(resetVersion)
  const pendingReset = useRef(false)
  const lastObservedList = useRef(list)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    if (designDetail) { setTargetDetail(designDetail); return }
    let active = true
    fetchEntityDetail(targetEntityId)
      .then((detail) => {
        if (active) setTargetDetail(detail)
      })
      .catch(() => {
        if (active) setTargetDetail(null)
      })
    return () => {
      active = false
    }
  }, [targetEntityId, designDetail])

  useEffect(() => {
    if (lastReset.current === resetVersion) return
    lastReset.current = resetVersion
    setPage(1)
    if (list && list !== lastObservedList.current) {
      lastObservedList.current = list
      initialized.current = true
      pendingReset.current = false
      setServerList(list)
      setDraft({ rows: rowsFromList(list), removed: [] })
    } else {
      pendingReset.current = true
    }
  }, [list, resetVersion])

  useEffect(() => {
    if (!list) return
    const listChanged = list !== lastObservedList.current
    lastObservedList.current = list
    setServerList(list)
    if (!initialized.current || (pendingReset.current && listChanged)) {
      initialized.current = true
      pendingReset.current = false
      setDraft({ rows: rowsFromList(list), removed: [] })
    }
  }, [list])

  const readonly = mode === 'readonly' || disabled
  const config = useMemo(
    () => normalizeMasterDetailSubtableConfig(list?.subtable || subtable),
    [list?.subtable, subtable],
  )
  const fields = useMemo(
    () => {
      const available = (list ? list.fields : targetDetail?.fields)?.filter(
        (field) => field.status === 1 && runtimeFieldType(field) !== 'masterDetail' && (!fieldAccessOverride || fieldAccessOverride[field.field] !== 'hidden' && !!fieldAccessOverride[field.field]),
      ) || []
      if (config.columns.length === 0) {
        if (config.columns_restricted) return []
        return list ? available : available.filter(isFormVisibleField)
      }
      const ordered = effectiveSubtableColumns(config, available)
        .filter((column) => column.permission !== 'hidden')
        .map((column) => column.field)
      const byField = new Map(available.map((field) => [field.field, field]))
      return ordered
        .map((fieldName) => byField.get(fieldName))
        .filter((field): field is EntityFieldDTO => Boolean(field))
    },
    [config, list, targetDetail?.fields, fieldAccessOverride],
  )
  const lookup = useLookupOptions(fields, targetDetail?.relations, lookupScope)
  const [organization, setOrganization] = useState<Record<number, EntityFieldOption[]>>({})
  const organizationLoader = useRef(loadOrganizationOptions)
  organizationLoader.current = loadOrganizationOptions
  useEffect(() => {
    const loader = organizationLoader.current
    if (!loader) return
    let active = true
    for (const field of fields.filter(field => ['member', 'department'].includes(field.type))) void loader(field).then(result => {
      if (active) setOrganization(current => ({ ...current, [field.id]: result }))
    }, error => { if (active) message.error(error instanceof Error ? error.message : '组织候选加载失败') })
    return () => { active = false }
  }, [fields, lookupScope?.scopeKey, message])
  const baselineTotal = serverList?.total ?? 0
  const draftTotal = (state: DraftState) => Math.max(
    0,
    baselineTotal - state.removed.length +
      state.rows.filter((row) => !row.id && hasDetailValues(row.values)).length,
  )
  const effectiveTotal = draftTotal(draft)
  const canAddMore = !readonly &&
    config.allow_add &&
    (config.max_rows === 0 || draft.rows.length + Math.max(0, baselineTotal - (serverList?.rows.length || 0)) < config.max_rows)
  const canCopyMore = canAddMore && config.allow_copy
  const canReorder = !readonly && config.allow_sort && (!serverList || serverList.rows.length === serverList.total)
  const canSort = canReorder && draft.rows.length > 1
  const belowMinimum = effectiveTotal < config.min_rows
  const aboveMaximum = config.max_rows > 0 && effectiveTotal > config.max_rows

  const evaluateRow = (values: Record<string, unknown>) => evaluateFormulas(
    values, fields.flatMap(field => field.formula_json?.expression && !field.formula_json.redacted
      ? [{ target: field.field, config: field.formula_json }] : []),
    Object.fromEntries(fields.map(field => [field.field, formulaFieldType(field.type)])),
    {}, time.current.now, time.current.location,
  )

  const updateCell = (rowKey: string, field: EntityFieldDTO, value: unknown) => {
    setDraft((current) => ({
      ...current,
      rows: current.rows.map((row) =>
        row.key === rowKey
          ? { ...row, values: evaluateRow({ ...(Object.keys(row.values).length === 0 && !row.id && initialPlaceholder ? entityInitialValues(fields, user, time.current.now) : {}), ...row.values, [field.field]: value }) }
          : row,
      ),
    }))
  }

  const updateLookupTitle = (
    rowKey: string,
    field: string,
    title: string,
  ) => {
    setDraft((current) => ({
      ...current,
      rows: current.rows.map((row) => row.key === rowKey
        ? {
            ...row,
            lookupTitles: {
              ...(row.lookupTitles || {}),
              [field]: title,
            },
          }
        : row),
    }))
  }

  const removeRow = (row: MasterDetailLocalRow) => {
    setDraft((current) => ({
      rows: current.rows.filter((item) => item.key !== row.key),
      removed: row.id ? [...current.removed, row] : current.removed,
    }))
  }

  const addRow = () => {
    setPage(Math.ceil((draft.rows.length + 1) / pageSize))
    setDraft((current) => {
      if (config.max_rows > 0 && current.rows.length + Math.max(0, baselineTotal - (serverList?.rows.length || 0)) >= config.max_rows) {
        return current
      }
      return { ...current, rows: [...current.rows, emptyRow()] }
    })
  }

  const copyRow = (row: MasterDetailLocalRow) => {
    setDraft((current) => {
      if (
        !config.allow_add ||
        !config.allow_copy ||
        (config.max_rows > 0 && draftTotal(current) >= config.max_rows)
      ) {
        return current
      }
      const clientRowId = createMasterDetailRequestId()
      const copied: MasterDetailLocalRow = {
        key: `copy-${clientRowId}`,
        clientRowId,
        original: {},
        values: Object.fromEntries(
          Object.entries(row.values).filter(([field]) => writableFields.has(field)),
        ),
        lookupTitles: row.lookupTitles
          ? Object.fromEntries(
              Object.entries(row.lookupTitles).filter(
                ([field]) => writableFields.has(field),
              ),
            )
          : undefined,
      }
      const nextRows = [...current.rows]
      if (canReorder) {
        const index = nextRows.findIndex((item) => item.key === row.key)
        nextRows.splice(index + 1, 0, copied)
        return { ...current, rows: assignMasterDetailSortOrder(nextRows) }
      }
      nextRows.push(copied)
      return { ...current, rows: nextRows }
    })
  }

  const moveRow = (rowKey: string, offset: -1 | 1) => {
    setDraft((current) => {
      const index = current.rows.findIndex((row) => row.key === rowKey)
      const target = index + offset
      if (index < 0 || target < 0 || target >= current.rows.length) {
        return current
      }
      const rows = [...current.rows]
      const [moved] = rows.splice(index, 1)
      rows.splice(target, 0, moved)
      return { ...current, rows: assignMasterDetailSortOrder(rows) }
    })
  }

  const fieldAccess = (field: EntityFieldDTO): 'read' | 'edit' => {
    if (fieldAccessOverride && fieldAccessOverride[field.field] !== 'edit') return 'read'
    const serverAccess = list?.field_access?.[field.field]
    if (field.is_system || (list && serverAccess !== 'edit')) return 'read'
    if (config.columns.length === 0) return 'edit'
    const column = config.columns.find((item) => item.field === field.field)
    return column?.permission === 'edit' ? 'edit' : 'read'
  }
  const writableFields = useMemo(
    () => new Set(
      fields
        .filter(
          (field) => fieldAccess(field) === 'edit' && isFormEditableField(field),
        )
        .map((field) => field.field),
    ),
    [config.columns, fields, list, fieldAccessOverride],
  )

  useEffect(() => {
    onChangeRef.current?.(
      buildMasterDetailChange(
        relationId,
        draft.rows,
        draft.removed,
        writableFields,
      ),
    )
  }, [draft, relationId, writableFields])

  const editableColumns = fields.filter(field => writableFields.has(field.field))
  const rowErrors = (row: MasterDetailLocalRow) => readonly || row.placeholder && Object.keys(row.values).length === 0
    ? {} : validateMasterDetailRow(editableColumns, row.values)
  const offPageError = draft.rows.map((row, index) => ({ row, index, errors: rowErrors(row) }))
    .find(({ index, errors }) => (index < firstRowIndex || index >= firstRowIndex + pageSize) && Object.keys(errors).length > 0)

  const focusCell = (row: string, code: string) => window.setTimeout(() => {
    const cell = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-md-row][data-md-field]') || [])
      .find(element => element.dataset.mdRow === row && element.dataset.mdField === code)
    cell?.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled]), [tabindex="0"]')?.focus()
  }, 30)
  const cellKey = (event: KeyboardEvent<HTMLDivElement>, row: MasterDetailLocalRow, field: EntityFieldDTO) => {
    if (readonly || event.nativeEvent.isComposing || (event.target as HTMLElement).closest('.ant-select-open, .ant-picker-focused, .ant-cascader')) return
    if (event.key === 'Escape' && priorCell.current?.row === row.key && priorCell.current.field === field.field) {
      event.preventDefault(); updateCell(row.key, field, priorCell.current.value); return
    }
    if (event.key !== 'Tab' && (event.key !== 'Enter' || (event.target as HTMLElement).tagName === 'TEXTAREA')) return
    const rowIndex = draft.rows.findIndex(item => item.key === row.key)
    const columnIndex = editableColumns.findIndex(item => item.field === field.field)
    if (columnIndex < 0) return
    let nextRow = rowIndex, nextColumn = columnIndex
    if (event.key === 'Enter') nextRow++
    else {
      nextColumn += event.shiftKey ? -1 : 1
      if (nextColumn < 0) { nextRow--; nextColumn = editableColumns.length - 1 }
      if (nextColumn >= editableColumns.length) { nextRow++; nextColumn = 0 }
    }
    if (nextRow < 0) return
    const target = draft.rows[nextRow]
    if (target) { event.preventDefault(); setPage(Math.floor(nextRow / pageSize) + 1); focusCell(target.key, editableColumns[nextColumn].field); return }
    if (canAddMore) {
      event.preventDefault()
      const next = emptyRow()
      setPage(Math.ceil((draft.rows.length + 1) / pageSize))
      setDraft(current => ({ ...current, rows: [...current.rows, next] }))
      focusCell(next.key, editableColumns[nextColumn].field)
    }
  }
  const pasteCells = (event: ClipboardEvent<HTMLDivElement>, row: MasterDetailLocalRow, field: EntityFieldDTO) => {
    if (readonly || !writableFields.has(field.field)) return
    const text = event.clipboardData.getData('text/plain').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    if (!text.includes('\t') && !text.trimEnd().includes('\n')) return
    event.preventDefault()
    const lines = text.replace(/\n$/, '').split('\n').map(line => line.split('\t'))
    const initialRow = draft.rows.findIndex(item => item.key === row.key)
    const initialColumn = editableColumns.findIndex(item => item.field === field.field)
    if (initialRow < 0 || initialColumn < 0) return
    const rows = draft.rows.map(item => ({ ...item, values: { ...item.values } }))
    const issues: string[] = []
    for (let index = 0; index < lines.length; index++) {
      const position = initialRow + index
      if (position >= rows.length) {
        if (!config.allow_add || (config.max_rows > 0 && rows.length + Math.max(0, baselineTotal - (serverList?.rows.length || 0)) >= config.max_rows)) {
          issues.push('第 ' + (position + 1) + ' 行超过明细限制'); break
        }
        rows.push(emptyRow())
      }
      const current = rows[position]
      const values = { ...current.values }
      for (let cell = 0; cell < lines[index].length; cell++) {
        const column = editableColumns[initialColumn + cell]
        if (!column) { issues.push('第 ' + (position + 1) + ' 行存在超出可编辑列的内容'); break }
        const raw = lines[index][cell].trim()
        const location = '第 ' + (position + 1) + ' 行 · ' + column.label
        if (['lookup', 'select', 'radio', 'member', 'department'].includes(column.type)) {
          const choices = column.type === 'lookup' ? lookup.options[column.id] || [] : column.options_json || []
          const matches = choices.filter(option => !option.disabled && (String(option.value) === raw || option.label === raw))
          if (!raw) values[column.field] = null
          else if (matches.length !== 1) { issues.push(location + '：请选择唯一候选'); continue }
          else values[column.field] = ['lookup', 'member', 'department'].includes(column.type) ? Number(matches[0].value) : matches[0].value
        } else if (column.type === 'number') {
          if (raw && decimalText(raw.replace(/%$/, "")) === undefined) { issues.push(location + '：数字格式无效'); continue }
          values[column.field] = raw ? column.props_json?.numeric_format === 'percent' ? shiftDecimalText(raw.replace(/%$/, ''), -2) : raw : null
        } else if (column.type === 'switch') {
          if (!['是', '否', 'true', 'false', '1', '0', ''].includes(raw.toLowerCase())) { issues.push(location + '：开关值无效'); continue }
          values[column.field] = ['是', 'true', '1'].includes(raw.toLowerCase())
        } else if (['attachment', 'checkbox', 'datetimerange'].includes(column.type)) {
          if (raw) issues.push(location + '：请使用对应控件填写')
        } else values[column.field] = raw
      }
      rows[position] = { ...current, values: evaluateRow(values) }
      for (const [code, error] of Object.entries(validateMasterDetailRow(fields, rows[position].values))) issues.push('第 ' + (position + 1) + ' 行 · ' + (fields.find(item => item.field === code)?.label || code) + '：' + error)
    }
    setPasteUndo(draft)
    setPasteErrors(issues)
    setDraft(current => ({ ...current, rows }))
    if (!issues.length) message.success('已粘贴 ' + lines.length + ' 行明细')
  }
  const insertRow = (row: MasterDetailLocalRow, after: boolean) => {
    if (!canAddMore) return
    setDraft(current => {
      const rows = [...current.rows]
      const at = rows.findIndex(item => item.key === row.key)
      rows.splice(at + (after ? 1 : 0), 0, emptyRow())
      return { ...current, rows: assignMasterDetailSortOrder(rows) }
    })
  }

  const hasRowActions = !readonly && (
    config.allow_delete ||
    config.allow_copy ||
    config.allow_sort ||
    draft.rows.some((row) => !row.id)
  )

  const columns: ColumnsType<MasterDetailLocalRow> = [
    {
      title: 'ID',
      width: 70,
      align: 'right',
      render: (_, row, index) => <Space size={4}>
        {canSort && <span tabIndex={0} aria-label="拖动明细行" draggable style={{ cursor: 'grab' }}
          onDragStart={event => { dragRow.current = row.key; event.dataTransfer.effectAllowed = 'move' }}
          onDragEnd={() => { dragRow.current = undefined }}>⠿</span>}
        {initialPlaceholder ? firstRowIndex + index + 1 : row.id || <Tag color="blue">新</Tag>}
      </Space>,
    },
    ...fields.map((field) => {
      const access = fieldAccess(field)
      const editable = !readonly && access === 'edit' && isFormEditableField(field)
      const relation = targetDetail?.relations.find(
        (item) => item.field_id === field.id,
      )
      return {
        title: (
          <span>
            {field.label}
            {field.validate_json?.required && <span className="md-required"> *</span>}
          </span>
        ),
        width: Number(field.props_json?.column_width) || (field.type === 'textarea' || field.type === 'richtext' ? 240 : 170),
        render: (_: unknown, row: MasterDetailLocalRow) => {
          const error = rowErrors(row)[field.field]
          if (previewOnly && ['signature', 'electronicSignature'].includes(runtimeFieldType(field))) {
            return <span>仅试填，不上传文件或签名</span>
          }
          return (
            <div className="master-detail-cell" data-md-row={row.key} data-md-field={field.field}
              onFocusCapture={() => { priorCell.current = { row: row.key, field: field.field, value: row.values[field.field] } }}
              onKeyDown={event => cellKey(event, row, field)} onPaste={event => pasteCells(event, row, field)}>
              {editable ? (
                <FieldInput
                  previewOnly={previewOnly}
                  instanceId={instanceId}
                  field={field}
                  value={row.values[field.field]}
                  options={field.type === "lookup" ? optionsForRow(field, row, lookup.options[field.id]) : loadOrganizationOptions && ["member", "department"].includes(field.type) ? organization[field.id] || [] : undefined}
                  loading={lookup.loading[field.id]}
                  onLookupMore={lookup.more ? () => void lookup.more?.(field.id) : undefined}
                    lookupHasMore={lookup.hasMore?.[field.id]}
                    onLookupSearch={(keyword) => {
                    void lookup.search(field.id, keyword)
                  }}
                  onChange={(value) => {
                    updateCell(row.key, field, value)
                    if (value == null || value === '') {
                      updateLookupTitle(row.key, field.field, '')
                    }
                  }}
                  onLookupChange={protectLookup(row.key + ':' + field.field, relation?.writeback_json, fields, () => row.values,
                    patch => setDraft(current => ({ ...current, rows: current.rows.map(item => item.key === row.key
                      ? { ...item, values: evaluateRow({ ...item.values, ...patch }) } : item) })))}
                  onLookupSelect={(record) => {
                    updateLookupTitle(row.key, field.field, lookupRecordTitle(record, relation?.title_field, field.field))
                    if (relation?.writeback_json) setDraft(current => ({
                      ...current, rows: current.rows.map(item => item.key === row.key
                        ? { ...item, values: evaluateRow(applyLookupWriteback(record, relation.writeback_json, item.values)) }
                        : item),
                    }))
                  }}
                />
              ) : (
                <FieldValue
                  instanceId={instanceId}
                  field={field}
                  organizationLabels={row.organizationLabels}
                  value={displayValue(
                    field,
                    row.values[field.field],
                    lookup.options[field.id],
                  )}
                />
              )}
              {editable && error && (
                <div className="master-detail-cell-error" role="alert">{error}</div>
              )}
            </div>
          )
        },
      }
    }),
    ...(hasRowActions ? [{
      title: '操作',
      width: 210,
      fixed: 'right' as const,
      render: (_: unknown, row: MasterDetailLocalRow, index: number) => (
        <Space size={2} wrap>
          {!readonly && config.allow_sort && (
            <>
              <Button
                type="link"
                size="small"
                aria-label="上移"
                disabled={!canSort || firstRowIndex + index === 0}
                onClick={() => moveRow(row.key, -1)}
              >
                上移
              </Button>
              <Button
                type="link"
                size="small"
                aria-label="下移"
                disabled={!canSort || firstRowIndex + index === draft.rows.length - 1}
                onClick={() => moveRow(row.key, 1)}
              >
                下移
              </Button>
            </>
          )}
          {canReorder && config.allow_add && <><Button type="link" size="small" disabled={!canAddMore} onClick={() => insertRow(row, false)}>上插</Button>
            <Button type="link" size="small" disabled={!canAddMore} onClick={() => insertRow(row, true)}>下插</Button></>}
          {!readonly && config.allow_copy && config.allow_add && (
            <Button
              type="link"
              size="small"
              disabled={!canCopyMore}
              onClick={() => copyRow(row)}
            >
              复制
            </Button>
          )}
          {!readonly && (!row.id || config.allow_delete) && (
            <Popconfirm
              title={row.id ? '确定删除该明细？' : '确定移除该行？'}
              onConfirm={() => removeRow(row)}
            >
              <Button type="link" danger size="small">删除</Button>
            </Popconfirm>
          )}
        </Space>
      ),
    }] : []),
  ]

  const conflictVisible = Boolean(
    conflict &&
    (conflict.relation_id == null || conflict.relation_id === relationId),
  )
  const [adopting, setAdopting] = useState(false)
  const adoptServerVersion = async () => {
    setAdopting(true)
    try {
      if (onAdoptServerVersion) {
        await onAdoptServerVersion()
      } else {
        const source = serverList || list
        setDraft({
          rows: rowsFromList(source),
          removed: [],
        })
      }
    } finally {
      setAdopting(false)
    }
  }
  const conflictText = conflict
    ? [
        conflict.scope === 'master' ? '主记录版本冲突' : '明细版本冲突',
        conflict.row_id ? `行 #${conflict.row_id}` : '',
        conflict.client_row_id ? `临时行 ${conflict.client_row_id}` : '',
        conflict.current_update_time ? `当前版本 ${conflict.current_update_time}` : '',
      ].filter(Boolean).join('，')
    : ''
  const summary = config.summary_position === 'none' ? null : (
    <div className="master-detail-summary" role="status">
      当前共 {effectiveTotal} 行明细
      {config.max_rows > 0 ? `，最多 ${config.max_rows} 行` : ''}
      {mode === 'create' && <Space wrap>
        {fields.filter(field => field.type === 'number' && (field.props_json?.column_summary && field.props_json.column_summary !== 'none' ||
          !field.props_json?.designer_component && !!field.formula_json?.expression)).map(field => {
          const numbers = draft.rows.filter(row => row.id || hasDetailValues(row.values)).map(row => decimalText(row.values[field.field])).filter((value): value is string => value !== undefined)
          const total = numbers.reduce((sum, value) => addDecimalText(sum, value) || sum, '0')
          const functionName = field.props_json?.column_summary || 'sum'
          const label = ({ sum: '合计', avg: '平均', max: '最大', min: '最小', count: '计数' } as Record<string, string>)[functionName]
          let value: unknown = functionName === 'sum' ? total : undefined
          if (functionName === 'count') value = numbers.length
          if (numbers.length && functionName === 'avg') {
            try { value = evaluateFormula({ expression: 'total / count', result_type: 'number', scale: field.props_json?.scale ?? 2 }, { values: { total, count: numbers.length } }).value } catch { value = undefined }
          }
          if (numbers.length && (functionName === 'max' || functionName === 'min')) value = numbers.reduce((best, number) => {
            const compared = compareDecimalText(number, best)
            return compared !== null && (functionName === 'max' ? compared > 0 : compared < 0) ? number : best
          })
          return <strong key={field.field}>{field.label}{label}：{functionName === 'count' ? String(value) : <FieldValue field={field} value={value} />}</strong>
        })}
      </Space>}
      {!!list?.summaries?.length && (
        <Space wrap>
          <Typography.Text type="secondary">已保存汇总（保存后重算）</Typography.Text>
          {list.summaries.map((item) => (
            <strong key={item.field}>{item.label}：{item.value ?? '—'}</strong>
          ))}
        </Space>
      )}
    </div>
  )

  return (
    <section className="master-detail-editor" ref={root}>
      <div className="master-detail-head">
        <div>
          <strong>{targetEntityName || '明细'}</strong>
          <Typography.Text type="secondary" className="master-detail-count">
            {serverList ? `服务端共 ${effectiveTotal} 行` : '新建明细'}
          </Typography.Text>
        </div>
        <Space size={6}>
          {pasteUndo && !readonly && <Button size="small" onClick={() => { setDraft(pasteUndo); setPasteUndo(undefined); setPasteErrors([]) }}>撤销粘贴</Button>}
          {onRefresh && (
            <Button size="small" onClick={onRefresh}>刷新最新版本</Button>
          )}
          {!readonly && config.allow_add && (
            <Button
              size="small"
              type="primary"
              disabled={!canAddMore}
              onClick={addRow}
            >
              添加明细
            </Button>
          )}
        </Space>
      </div>
      {conflictVisible && (
        <Alert
          type="error"
          showIcon
          message="明细已被其他人修改，本地输入已保留"
          description={conflictText}
          action={list || onAdoptServerVersion ? (
            <Button
              size="small"
              loading={adopting}
              onClick={() => void adoptServerVersion()}
            >
              采用服务端版本
            </Button>
          ) : undefined}
          style={{ marginBottom: 10 }}
        />
      )}
      {!!pasteErrors.length && <Alert type="warning" showIcon message="部分粘贴内容需要检查" description={pasteErrors.slice(0, 20).map((issue, index) => <div key={index}>{issue}</div>)} closable onClose={() => setPasteErrors([])} />}
      {config.summary_position === 'top' && summary}
      {(belowMinimum || aboveMaximum) && (
        <Alert
          type={aboveMaximum ? 'error' : 'warning'}
          showIcon
          message={
            aboveMaximum
              ? `明细行数超过最多 ${config.max_rows} 行`
              : `明细至少需要 ${config.min_rows} 行`
          }
          style={{ marginBottom: 10 }}
        />
      )}
      {(device === 'mobile' || !device && autoMobile) ? <div className="master-detail-cards">
        {visibleRows.map((row, index) => <div key={row.key} style={{ border: '1px solid #e1e7ef', borderRadius: 6, padding: 12, marginBottom: 8 }}>
          <strong>第 {firstRowIndex + index + 1} 行</strong>
          {columns.slice(1).map((column, position) => 'render' in column && column.render
            ? <div key={position} style={{ marginTop: 8 }}><div>{typeof column.title === 'function' ? '' : column.title}</div>{column.render(undefined, row, index) as ReactNode}</div> : null)}
        </div>)}
      </div> : <Table
        rowKey="key"
        onRow={row => ({
          onDragOver: event => { if (dragRow.current && canSort) event.preventDefault() },
          onDrop: event => {
            if (!dragRow.current || !canSort) return
            event.preventDefault()
            const source = dragRow.current
            dragRow.current = undefined
            setDraft(current => {
              const rows = current.rows.slice(), from = rows.findIndex(item => item.key === source), to = rows.findIndex(item => item.key === row.key)
              if (from < 0 || to < 0 || from === to) return current
              const [moved] = rows.splice(from, 1); rows.splice(to, 0, moved)
              return { ...current, rows: assignMasterDetailSortOrder(rows) }
            })
          },
        })}
        size="small"
        bordered
        pagination={false}
        dataSource={visibleRows}
        columns={columns}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: readonly ? '暂无明细' : '点击“添加明细”录入子表数据' }}
      />}
      {offPageError && <div className="master-detail-cell"><Button type="link" danger tabIndex={0} className="master-detail-cell-error"
        onFocus={() => { setPage(Math.floor(offPageError.index / pageSize) + 1); focusCell(offPageError.row.key, Object.keys(offPageError.errors)[0]) }}
        onClick={() => { setPage(Math.floor(offPageError.index / pageSize) + 1); focusCell(offPageError.row.key, Object.keys(offPageError.errors)[0]) }}>
        第 {offPageError.index + 1} 行：{Object.values(offPageError.errors)[0]}
      </Button></div>}
      {pageCount > 1 && <Pagination size="small" current={currentPage} total={draft.rows.length} pageSize={pageSize}
        showSizeChanger={false} onChange={setPage} style={{ marginTop: 12, textAlign: 'right' }} />}
      {config.summary_position === 'bottom' && summary}
      {conflictVisible && serverList && serverList.rows.length > 0 && (
        <div className="master-detail-conflict">
          <Typography.Text strong>服务端最新数据</Typography.Text>
          {serverList.rows.slice(0, 5).map((row) => (
            <Descriptions key={String(row.id)} size="small" column={2} bordered>
              {serverList.fields.map((field) => (
                <Descriptions.Item key={field.id} label={field.label}>
                  <FieldValue field={field} value={row[field.field]} organizationLabels={row.__organization_labels} />
                </Descriptions.Item>
              ))}
            </Descriptions>
          ))}
        </div>
      )}
    </section>
  )
}

function displayValue(
  field: EntityFieldDTO,
  value: unknown,
  options?: Array<{ label: string; value: string }>,
): unknown {
  if (field.type === 'lookup' && options) {
    return options.find((option) => String(option.value) === String(value))?.label ?? value
  }
  return value
}

function optionsForRow(
  field: EntityFieldDTO,
  row: { values: Record<string, unknown>; lookupTitles?: Record<string, string> },
  options?: EntityFieldOption[],
): EntityFieldOption[] {
  const current = options || []
  const value = row.values[field.field]
  const title = row.lookupTitles?.[field.field]
  if (
    runtimeFieldType(field) !== 'lookup' ||
    value == null ||
    value === '' ||
    !title ||
    current.some((option) => String(option.value) === String(value))
  ) {
    return current
  }
  return [{ label: title, value: String(value) }, ...current]
}

function lookupRecordTitle(
  record: Record<string, unknown>,
  titleField: string | undefined,
  field: string,
): string {
  const candidates = [
    titleField ? record[titleField] : undefined,
    record.title,
    record[`${field}_title`],
    record.id,
  ]
  const value = candidates.find((item) => item != null && item !== '')
  return value == null ? '' : String(value)
}
