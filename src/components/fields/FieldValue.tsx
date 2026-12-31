import { useEffect, useState } from 'react'
import { App, Rate, Tag, Typography } from 'antd'

import type { EntityFieldDTO } from '../../api/entity'
import { downloadAttachment, fetchAttachments, type AttachmentDTO } from '../../api/support'
import AttachmentInput from './AttachmentInput'
import { managedTemporal, formatTemporalValue, temporalDuration } from '../../utils/temporalComponent'
import { RegionValue } from './RegionField'
import { RichTextValue } from './RichTextField'
import { SignatureSnapshotValue } from './SignatureFieldInput'
import { fieldOptions, runtimeFieldType, type FieldOption } from './types'
import { formatDecimalText, shiftDecimalText, formatChineseCurrency } from '../../utils/decimal'

const { Text } = Typography

// FieldValue 字段展示（列表单元格/详情共用）。
export default function FieldValue({ field, value, instanceId, organizationLabels }: { field: EntityFieldDTO; value?: unknown; instanceId?: number; organizationLabels?: unknown }) {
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

  if (field.type === 'number' && field.props_json?.designer_component) {
    const props = field.props_json
    const percent = props.numeric_format === 'percent'
    const number = formatDecimalText(percent ? shiftDecimalText(value, 2) : value, Number(percent ? props.display_scale ?? 2 : props.scale ?? 2), !!props.thousands)
    if (number !== undefined) return <span>{props.numeric_format === 'currency' ? String(props.currency || 'CNY') + ' ' : ''}{number}{percent ? '%' : props.unit || ''}{props.currency === 'CNY' && props.chinese_uppercase && <small style={{ display: 'block' }}>{formatChineseCurrency(value)}</small>}</span>
  }
  if (managedTemporal(field)) return <span>{formatTemporalValue(field, value)}{field.type === 'datetimerange' && field.props_json?.show_duration && '（' + temporalDuration(field, value) + '）'}</span>
  if (field.type === 'region' && field.props_json?.designer_component === 'region') return <RegionValue value={value} />
  if (field.type === 'richtext' && field.props_json?.richtext_format === 'html_v1') return <RichTextValue value={value} instanceId={instanceId} />
  if (field.props_json?.designer_component === 'mobile' || field.props_json?.designer_component === 'telephone') return <a href={'tel:' + String(value)}>{String(value)}</a>
  if (field.props_json?.designer_component === 'email') return <a href={'mailto:' + String(value)}>{String(value)}</a>
  if (field.props_json?.designer_component === 'url') {
    try { const url = new URL(String(value)); if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return <a href={url.href} target="_blank" rel="noopener noreferrer">{String(value)}</a> } catch { /* display invalid historical URL as text */ }
  }
  if (field.type === 'attachment' && field.props_json?.designer_component === 'image') return <AttachmentInput value={value} disabled image instanceId={instanceId} />
  if (field.type === 'signature') return <SignatureSnapshotValue id={Number(value)} instanceId={instanceId} />
  switch (fieldType) {
    case 'switch':
      return value ? <Tag color="green">{field.props_json?.checked_text || "是"}</Tag> : <Tag>{field.props_json?.unchecked_text || "否"}</Tag>
    case 'select':
      if (Array.isArray(value)) return <>{value.map(item => <Tag key={String(item)}>{options.find(option => option.value === String(item))?.label || String(item)}</Tag>)}</>
      return <span>{options.find(option => option.value === String(value))?.label ?? String(value)}</span>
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
            return <Tag key={String(item)} color={hit?.color}>{hit?.label ?? String(item)}</Tag>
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
      return <AttachmentValue value={value} instanceId={instanceId} />
    case 'member':
    case 'department':
    case 'region': {
      const labels = (organizationLabels as Record<string, string[]> | undefined)?.[field.field]
      const values = Array.isArray(value) ? value : [value]
      return (
        <>
          {values.map((item, index) => (
            <Tag key={`${String(item)}-${index}`}>{labels?.[index] || String(item)}</Tag>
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
      return <Tag color="blue">子表</Tag>
    default:
      return <span>{String(value)}</span>
  }
}

function AttachmentValue({ value, instanceId }: { value: unknown; instanceId?: number }) {
  const { message } = App.useApp()
  const [meta, setMeta] = useState<Record<number, AttachmentDTO>>({})
  const ids = (Array.isArray(value) ? value : [value])
    .map(Number)
    .filter((id) => Number.isFinite(id) && id > 0)
  const idsKey = ids.join(',')

  useEffect(() => {
    if (ids.length === 0) return
    let active = true
    fetchAttachments(instanceId ? { ids, instance_id: instanceId } : { ids })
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
  }, [idsKey, instanceId])

  const onDownload = async (id: number) => {
    try {
      const blob = await downloadAttachment(id, instanceId)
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
