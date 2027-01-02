import { useEffect, useState } from 'react'
import { App, Button, Space, Tooltip } from 'antd'
import { CheckOutlined, CloseOutlined } from '@ant-design/icons'

import type { EntityFieldDTO, RecordRow } from '../../api/entity'
import { updateRecord } from '../../api/entity'
import FieldInput from './FieldInput'
import FieldValue from './FieldValue'
import { isInlineEditableField } from './types'

export interface InlineEditableCellProps {
  entityId: number
  field: EntityFieldDTO
  record: RecordRow
  options?: Array<{ label: string; value: string }>
  loading?: boolean
  onLookupSearch?: (keyword: string) => void
  onSaved?: () => void
  readOnly?: boolean
}

// InlineEditableCell 列表单元格点击即改：单格 patch + update_time 乐观锁。
export default function InlineEditableCell({
  entityId,
  field,
  record,
  options,
  loading,
  onLookupSearch,
  onSaved,
  readOnly = false,
}: InlineEditableCellProps) {
  const { message } = App.useApp()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<any>(undefined)
  const [saving, setSaving] = useState(false)

  const editable = !readOnly && isInlineEditableField(field)

  useEffect(() => {
    if (readOnly) setEditing(false)
  }, [readOnly])

  const editValue = (): any => {
    if (field.type === 'lookup') {
      return record[`${field.field}_id`] || undefined
    }
    return record[field.field]
  }

  const displayValue = (): any => {
    if (field.type === 'lookup') {
      return record[`${field.field}_title`] || record[`${field.field}_id`]
    }
    return record[field.field]
  }

  const startEdit = () => {
    if (!editable || saving) {
      return
    }
    setDraft(editValue())
    setEditing(true)
  }

  const save = async () => {
    if (!editable || saving) {
      return
    }
    setSaving(true)
    try {
      if (JSON.stringify(draft) !== JSON.stringify(editValue())) {
        await updateRecord(entityId, record.id, { [field.field]: draft }, record.update_time)
        message.success('已保存')
        onSaved?.()
      }
    } catch (e) {
      message.error(e instanceof Error ? e.message : '保存失败，请重试')
    } finally {
      setSaving(false)
      setEditing(false)
    }
  }

  const cancel = () => {
    if (!saving) {
      setEditing(false)
    }
  }

  if (!editing) {
    return (
      <Tooltip title={editable ? '点击编辑' : undefined}>
        <div
          onClick={(event) => {
            if (!editable) return
            event.stopPropagation()
            startEdit()
          }}
          style={{ minHeight: 24, cursor: editable ? 'pointer' : 'default', padding: '4px 0' }}
        >
          <FieldValue field={field} value={displayValue()} organizationLabels={record.__organization_labels} />
        </div>
      </Tooltip>
    )
  }

  return (
    <Space.Compact style={{ width: '100%' }} onClick={(event) => event.stopPropagation()} onKeyDown={(e) => {
      if (e.key === 'Enter') {
        void save()
      } else if (e.key === 'Escape') {
        cancel()
      }
    }}>
      <FieldInput
        field={field}
        value={draft}
        onChange={setDraft}
        options={options}
        loading={loading}
        onLookupSearch={onLookupSearch}
      />
      <Button
        size="small"
        type="text"
        aria-label="保存编辑"
        icon={<CheckOutlined />}
        loading={saving}
        onClick={() => void save()}
      />
      <Button
        size="small"
        type="text"
        aria-label="取消编辑"
        icon={<CloseOutlined />}
        disabled={saving}
        onClick={cancel}
      />
    </Space.Compact>
  )
}
