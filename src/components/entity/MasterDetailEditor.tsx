import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Descriptions,
  Popconfirm,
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
import { useLookupOptions } from '../fields/useLookupOptions'

export interface MasterDetailEditorProps {
  previewOnly?: boolean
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
      sortNo,
      originalSortNo: sortNo,
    }
  })
}

function emptyRow(): MasterDetailLocalRow {
  const clientRowId = createMasterDetailRequestId()
  return {
    key: `new-${clientRowId}`,
    clientRowId,
    original: {},
    values: {},
  }
}

/** 可复用主从明细编辑器，支持新增行、更新行、删除行、列权限与冲突差异展示。 */
export default function MasterDetailEditor({
  previewOnly = false,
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
  const [targetDetail, setTargetDetail] = useState<EntityDetailDTO | null>(null)
  const [serverList, setServerList] = useState<MasterDetailListDTO | null>(list || null)
  const [draft, setDraft] = useState<DraftState>(() => ({
    rows: rowsFromList(list),
    removed: [],
  }))
  const initialized = useRef(Boolean(list))
  const lastReset = useRef(resetVersion)
  const pendingReset = useRef(false)
  const lastObservedList = useRef(list)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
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
  }, [targetEntityId])

  useEffect(() => {
    if (lastReset.current === resetVersion) return
    lastReset.current = resetVersion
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
        (field) => field.status === 1 && runtimeFieldType(field) !== 'masterDetail',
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
    [config, list, targetDetail?.fields],
  )
  const lookup = useLookupOptions(fields, targetDetail?.relations)
  const baselineTotal = serverList?.total ?? 0
  const draftTotal = (state: DraftState) => Math.max(
    0,
    baselineTotal - state.removed.length +
      state.rows.filter((row) => !row.id).length,
  )
  const effectiveTotal = draftTotal(draft)
  const canAddMore = !readonly &&
    config.allow_add &&
    (config.max_rows === 0 || effectiveTotal < config.max_rows)
  const canCopyMore = canAddMore && config.allow_copy
  const canSort = !readonly && config.allow_sort && draft.rows.length > 1
  const belowMinimum = effectiveTotal < config.min_rows
  const aboveMaximum = config.max_rows > 0 && effectiveTotal > config.max_rows

  const updateCell = (rowKey: string, field: EntityFieldDTO, value: unknown) => {
    setDraft((current) => ({
      ...current,
      rows: current.rows.map((row) =>
        row.key === rowKey
          ? { ...row, values: { ...row.values, [field.field]: value } }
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
    setDraft((current) => {
      if (config.max_rows > 0 && draftTotal(current) >= config.max_rows) {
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
      if (config.allow_sort) {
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
    [config.columns, fields, list],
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
      render: (_, row) => row.id || <Tag color="blue">新</Tag>,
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
        width: field.type === 'textarea' || field.type === 'richtext' ? 240 : 170,
        render: (_: unknown, row: MasterDetailLocalRow) => {
          const errors = validateMasterDetailRow(fields, row.values)
          const error = errors[field.field]
          if (previewOnly && ['attachment', 'signature', 'electronicSignature'].includes(runtimeFieldType(field))) {
            return <span>仅试填，不上传文件或签名</span>
          }
          return (
            <div className="master-detail-cell">
              {editable ? (
                <FieldInput
                  field={field}
                  value={row.values[field.field]}
                  options={optionsForRow(field, row, lookup.options[field.id])}
                  loading={lookup.loading[field.id]}
                  onLookupSearch={(keyword) => {
                    void lookup.search(field.id, keyword)
                  }}
                  onChange={(value) => {
                    updateCell(row.key, field, value)
                    if (value == null || value === '') {
                      updateLookupTitle(row.key, field.field, '')
                    }
                  }}
                  onLookupSelect={(record) => {
                    updateLookupTitle(
                      row.key,
                      field.field,
                      lookupRecordTitle(record, relation?.title_field, field.field),
                    )
                  }}
                />
              ) : (
                <FieldValue
                  field={field}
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
                disabled={!canSort || index === 0}
                onClick={() => moveRow(row.key, -1)}
              >
                上移
              </Button>
              <Button
                type="link"
                size="small"
                aria-label="下移"
                disabled={!canSort || index === draft.rows.length - 1}
                onClick={() => moveRow(row.key, 1)}
              >
                下移
              </Button>
            </>
          )}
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
    <section className="master-detail-editor">
      <div className="master-detail-head">
        <div>
          <strong>{targetEntityName || '明细'}</strong>
          <Typography.Text type="secondary" className="master-detail-count">
            {serverList ? `服务端共 ${effectiveTotal} 行` : '新建明细'}
          </Typography.Text>
        </div>
        <Space size={6}>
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
      <Table
        rowKey="key"
        size="small"
        bordered
        pagination={false}
        dataSource={draft.rows}
        columns={columns}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: readonly ? '暂无明细' : '点击“添加明细”录入子表数据' }}
      />
      {config.summary_position === 'bottom' && summary}
      {conflictVisible && serverList && serverList.rows.length > 0 && (
        <div className="master-detail-conflict">
          <Typography.Text strong>服务端最新数据</Typography.Text>
          {serverList.rows.slice(0, 5).map((row) => (
            <Descriptions key={String(row.id)} size="small" column={2} bordered>
              {serverList.fields.map((field) => (
                <Descriptions.Item key={field.id} label={field.label}>
                  <FieldValue field={field} value={row[field.field]} />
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
