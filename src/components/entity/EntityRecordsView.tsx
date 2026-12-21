import { useCallback, useEffect, useMemo, useState } from 'react'
import { App, Button, Col, Drawer, Form, Input, Popconfirm, Row, Space, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'

import type {
  EntityDetailDTO,
  EntityFieldDTO,
  EntityLayoutDTO,
  EntityListItem,
  LayoutFieldDTO,
  RecordRow,
} from '../../api/entity'
import {
  createRecord,
  deleteRecord,
  exportEntity,
  fetchRecords,
} from '../../api/entity'
import EntityImportModal from '../../pages/Entity/ImportModal'
import FieldFormItem from '../fields/FieldFormItem'
import FieldValue from '../fields/FieldValue'
import InlineEditableCell from '../fields/InlineEditableCell'
import { isInlineEditableField } from '../fields/types'
import { useLookupOptions } from '../fields/useLookupOptions'
import Icon from '../icons'
import { saveBlob } from '../../utils/download'
import { errorMessage } from '../../utils/error'
import { TITLE_FIELD } from './recordField'

interface ResolvedFieldEntry {
  field: EntityFieldDTO
  width: LayoutFieldDTO['width']
}

interface ResolvedTableEntry extends ResolvedFieldEntry {
  isTitle: boolean
}

export interface EntityRecordsViewProps {
  detail: EntityDetailDTO
  listLayout?: EntityLayoutDTO | null
  newLayout?: EntityLayoutDTO | null
}

const COLUMN_WIDTH: Record<LayoutFieldDTO['width'], number> = {
  full: 240,
  half: 180,
  third: 140,
}

const FORM_GRID_SPAN: Record<LayoutFieldDTO['width'], number> = {
  full: 24,
  half: 12,
  third: 8,
}

function configuredLayoutFields(layout?: EntityLayoutDTO | null): LayoutFieldDTO[] | null {
  const fields = layout?.schema_json?.fields
  return Array.isArray(fields) && fields.length > 0 ? fields : null
}

function enabledFieldsOf(fields: EntityFieldDTO[]): EntityFieldDTO[] {
  return fields
    .filter((field) => field.status === 1)
    .slice()
    .sort((left, right) => left.sort - right.sort)
}

function resolveTableEntries(
  enabledFields: EntityFieldDTO[],
  layout?: EntityLayoutDTO | null,
): ResolvedTableEntry[] {
  const configured = configuredLayoutFields(layout)
  if (!configured) {
    return [
      { field: TITLE_FIELD, width: 'full', isTitle: true },
      ...enabledFields.map((field) => ({ field, width: 'full' as const, isTitle: false })),
    ]
  }

  const fieldMap = new Map(enabledFields.map((field) => [field.field, field]))
  const entries: ResolvedTableEntry[] = []
  const seen = new Set<string>()
  for (const item of configured) {
    if (!item.visible || seen.has(item.field)) {
      continue
    }
    if (item.field === 'title') {
      entries.push({ field: TITLE_FIELD, width: item.width, isTitle: true })
      seen.add(item.field)
      continue
    }
    const field = fieldMap.get(item.field)
    if (!field) {
      continue
    }
    entries.push({ field, width: item.width, isTitle: false })
    seen.add(item.field)
  }
  return entries
}

function resolveFormEntries(
  enabledFields: EntityFieldDTO[],
  layout?: EntityLayoutDTO | null,
): ResolvedFieldEntry[] {
  const configured = configuredLayoutFields(layout)
  if (!configured) {
    return enabledFields.map((field) => ({ field, width: 'full' }))
  }

  const fieldMap = new Map(enabledFields.map((field) => [field.field, field]))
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
    entries.push({ field, width: item.width })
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

/** 实体记录运行时视图：按列表/新建布局渲染记录表格、行内编辑、新增、删除与导入导出。 */
export default function EntityRecordsView({
  detail,
  listLayout,
  newLayout,
}: EntityRecordsViewProps) {
  const { message } = App.useApp()
  const [rows, setRows] = useState<RecordRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [keyword, setKeyword] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const enabledFields = useMemo(() => enabledFieldsOf(detail.fields), [detail.fields])
  const lookupOptions = useLookupOptions(detail.fields, detail.relations)
  const importEntity = useMemo<EntityListItem>(
    () => ({ ...detail.entity, field_count: detail.fields.length }),
    [detail],
  )

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchRecords(detail.entity.id, { page, limit, keyword })
      setRows(result.list)
      setTotal(result.total)
    } catch (error) {
      message.error(errorMessage(error, '加载记录失败'))
    } finally {
      setLoading(false)
    }
  }, [detail.entity.id, page, limit, keyword, message])

  useEffect(() => {
    void reload()
  }, [reload])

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
      const blob = await exportEntity(detail.entity.id, { keyword: keyword || undefined })
      saveBlob(blob, `${detail.entity.name}-${dayjs().format('YYYYMMDD-HHmm')}.xlsx`)
      message.success('导出成功')
    } catch (error) {
      message.error(errorMessage(error, '导出失败'))
    } finally {
      setExporting(false)
    }
  }

  const tableEntries = resolveTableEntries(enabledFields, listLayout)
  const columns: ColumnsType<RecordRow> = [
    { title: 'ID', dataIndex: 'id', width: 80, align: 'right' },
    ...tableEntries.map(({ field, width, isTitle }) => ({
      title: isTitle ? (
        '标题'
      ) : (
        <span>
          {field.label}
          <span className="v-meta" style={{ marginLeft: 4 }}>
            {field.field}
          </span>
        </span>
      ),
      dataIndex: field.field,
      width: COLUMN_WIDTH[width],
      ellipsis: isTitle,
      render: (_: unknown, row: RecordRow) =>
        isInlineEditableField(field) ? (
          <InlineEditableCell
            entityId={detail.entity.id}
            field={field}
            record={row}
            options={lookupOptions[field.id]}
            onSaved={() => void reload()}
          />
        ) : (
          <FieldValue field={field} value={row[field.field]} />
        ),
    })),
    { title: '创建人', dataIndex: 'create_uid', width: 90 },
    {
      title: '更新时间',
      dataIndex: 'update_time',
      width: 170,
      render: (value: string) => (value ? new Date(value).toLocaleString() : '—'),
    },
    {
      title: '操作',
      width: 90,
      align: 'right',
      render: (_, row) => (
        <Popconfirm title="确定删除？" onConfirm={() => void doDelete(row.id)}>
          <Button size="small" type="link" danger>
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ]

  return (
    <div className="entity-records-view">
      <div className="toolbar">
        <span className="tb-search-inline">
          <Icon name="search" size={13} />
          <input
            placeholder="搜索标题关键字"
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
        <span className="toolbar-right">
          <Space size={8}>
            <Button
              size="small"
              icon={<Icon name="download" size={13} />}
              loading={exporting}
              onClick={() => void doExport()}
            >
              导出
            </Button>
            <Button
              size="small"
              icon={<Icon name="upload" size={13} />}
              onClick={() => setImportOpen(true)}
            >
              导入
            </Button>
            <Button
              type="primary"
              size="small"
              icon={<Icon name="add" size={13} />}
              onClick={() => setDrawerOpen(true)}
            >
              新增记录
            </Button>
          </Space>
        </span>
      </div>
      <Table
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: page,
          pageSize: limit,
          total,
          showSizeChanger: true,
          onChange: (nextPage, nextLimit) => {
            setPage(nextPage)
            setLimit(nextLimit)
          },
        }}
      />
      <RecordCreateDrawer
        detail={detail}
        fields={enabledFields}
        lookupOptions={lookupOptions}
        newLayout={newLayout}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onCreated={() => {
          setDrawerOpen(false)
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

function RecordCreateDrawer({
  detail,
  fields,
  lookupOptions,
  newLayout,
  open,
  onClose,
  onCreated,
}: {
  detail: EntityDetailDTO
  fields: EntityFieldDTO[]
  lookupOptions: Record<number, Array<{ label: string; value: string }>>
  newLayout?: EntityLayoutDTO | null
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm<Record<string, unknown>>()
  const [saving, setSaving] = useState(false)
  const showTitleInput =
    (!detail.entity.title_field || detail.entity.title_field === 'title') &&
    titleVisibleInLayout(newLayout)
  const formEntries = resolveFormEntries(fields, newLayout)

  useEffect(() => {
    if (open) {
      form.resetFields()
    }
  }, [open, form])

  const doCreate = async () => {
    let values: Record<string, unknown>
    try {
      values = await form.validateFields()
    } catch {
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
      await createRecord(detail.entity.id, values)
      message.success('已创建')
      onCreated()
    } catch (error) {
      message.error(errorMessage(error, '创建失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer
      title={`新增记录：${detail.entity.name}`}
      width={520}
      open={open}
      onClose={onClose}
      extra={
        <Button type="primary" loading={saving} onClick={() => void doCreate()}>
          保存
        </Button>
      }
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Row gutter={16}>
          {showTitleInput && (
            <Col span={24}>
              <Form.Item name="title" label="标题">
                <Input placeholder="记录标题，留空则取首个非空字段内容" />
              </Form.Item>
            </Col>
          )}
          {formEntries.map(({ field, width }) => (
            <Col key={field.id} xs={24} sm={FORM_GRID_SPAN[width]}>
              <FieldFormItem
                field={field}
                label={`${field.label}（${field.field}）`}
                options={lookupOptions[field.id]}
              />
            </Col>
          ))}
        </Row>
      </Form>
    </Drawer>
  )
}
