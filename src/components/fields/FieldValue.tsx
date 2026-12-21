import { useEffect, useState } from 'react'
import { App, Rate, Tag, Typography } from 'antd'

import type { EntityFieldDTO } from '../../api/entity'
import { downloadAttachment, fetchAttachments, type AttachmentDTO } from '../../api/support'
import { fieldOptions, runtimeFieldType, type FieldOption } from './types'

const { Text } = Typography

// FieldValue 字段展示（列表单元格/详情共用）。
export default function FieldValue({ field, value }: { field: EntityFieldDTO; value?: unknown }) {
  if (
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  ) {
    return <Text type="secondary">—</Text>
  }

  const fieldType = runtimeFieldType(field)
  const options = fieldOptions(field)

  switch (fieldType) {
    case 'switch':
      return value ? <Tag color="green">是</Tag> : <Tag>否</Tag>
    case 'select':
    case 'radio':
    case 'imageRadio': {
      const hit = options.find((option) => option.value === String(value))
      return <span>{hit?.label ?? String(value)}</span>
    }
    case 'checkbox':
    case 'imageCheckbox': {
      const values = Array.isArray(value) ? value : [value]
      return (
        <>
          {values.map((item) => {
            const hit = options.find((option) => option.value === String(item))
            return <Tag key={String(item)}>{hit?.label ?? String(item)}</Tag>
          })}
        </>
      )
    }
    case 'cascader':
      return <span>{cascaderPathLabel(options, value) || String(value)}</span>
    case 'datetimerange':
      return <span>{formatDateTimeRange(value)}</span>
    case 'date':
    case 'datetime':
    case 'time':
      return <span>{String(value).replace('T', ' ')}</span>
    case 'rate': {
      const max = Number(field.props_json?.max) || 5
      return <Rate disabled value={Number(value) || 0} count={max} />
    }
    case 'attachment':
    case 'signature':
    case 'electronicSignature':
      return <AttachmentValue value={value} />
    case 'member':
    case 'department':
    case 'region': {
      const values = Array.isArray(value) ? value : [value]
      return (
        <>
          {values.map((item, index) => (
            <Tag key={`${String(item)}-${index}`}>{String(item)}</Tag>
          ))}
        </>
      )
    }
    case 'dataSource': {
      const values = Array.isArray(value) ? value : [value]
      return (
        <>
          {values.map((item, index) => {
            const hit = options.find((option) => option.value === String(item))
            return <Tag key={`${String(item)}-${index}`}>{hit?.label ?? String(item)}</Tag>
          })}
        </>
      )
    }
    case 'lookup':
      return (
        <span>
          {isRecord(value) && 'title' in value ? String(value.title) : String(value)}
        </span>
      )
    case 'location': {
      const loc = isRecord(value) ? value : {}
      return (
        <span>
          {Number(loc.lng) || 0}, {Number(loc.lat) || 0}
        </span>
      )
    }
    case 'masterDetail':
    case 'subform':
      return <Tag color="blue">子表单</Tag>
    default:
      return <span>{String(value)}</span>
  }
}

function AttachmentValue({ value }: { value: unknown }) {
  const { message } = App.useApp()
  const [meta, setMeta] = useState<Record<number, AttachmentDTO>>({})
  const ids = (Array.isArray(value) ? value : [value])
    .map(Number)
    .filter((id) => Number.isFinite(id) && id > 0)
  const idsKey = ids.join(',')

  useEffect(() => {
    if (ids.length === 0) return
    let active = true
    fetchAttachments({ ids })
      .then((result) => {
        if (active) setMeta(Object.fromEntries(result.list.map((item) => [item.id, item])))
      })
      .catch(() => {
        // 获取文件名失败时回退显示附件 ID。
      })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey])

  const onDownload = async (id: number) => {
    try {
      const blob = await downloadAttachment(id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = meta[id]?.original_name || `attachment-${id}`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '下载失败')
    }
  }

  return (
    <>
      {ids.map((id) => (
        <Tag key={id}>
          <span className="v-link" onClick={() => void onDownload(id)}>
            {meta[id]?.original_name || `附件 #${id}`}
          </span>
        </Tag>
      ))}
    </>
  )
}

function formatDateTimeRange(value: unknown): string {
  if (!Array.isArray(value)) return String(value)
  const parts = value
    .slice(0, 2)
    .filter((item) => item !== undefined && item !== null && item !== '')
    .map((item) => String(item).replace('T', ' '))
  return parts.join(' ~ ')
}

function cascaderPathLabel(options: FieldOption[], value: unknown): string {
  if (!Array.isArray(value)) return String(value)
  const labels: string[] = []
  let current = options
  for (const rawItem of value) {
    const item = current.find((option) => option.value === String(rawItem))
    if (!item) return value.map(String).join(' / ')
    labels.push(item.label)
    current = item.children || []
  }
  return labels.join(' / ')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
