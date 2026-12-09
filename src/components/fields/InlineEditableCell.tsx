import { useState } from 'react'
import { App, Button, Space, Tooltip } from 'antd'
import { CheckOutlined, CloseOutlined } from '@ant-design/icons'

import type { EntityFieldDTO, RecordRow } from '../../api/entity'
import { updateRecord } from '../../api/entity'
import FieldInput from './FieldInput'
import FieldValue from './FieldValue'
import { isEditableType } from './types'

export interface InlineEditableCellProps {
  entityId: number
  field: EntityFieldDTO
  record: RecordRow
  options?: Array<{ label: string; value: string }>
  onSaved?: () => void
}

// InlineEditableCell 列表单元格点击即改：单格 patch + update_time 乐观锁。
export default function InlineEditableCell({ entityId, field, record, options, onSaved }: InlineEditableCellProps) {
  const { message } = App.useApp()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<any>(undefined)
  const [saving, setSaving] = useState(false)

  const editable = isEditableType(field.type)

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
    if (saving) {
      return
    }
    // 空值不提交：后端对空字段跳过更新（不支持“清空”语义），UI 上直接提示并保持原值。
    if (
      draft == null ||
      draft === '' ||
      (Array.isArray(draft) && draft.length === 0)
    ) {
      message.warning('内容为空，未保存')
      setEditing(false)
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
          onClick={startEdit}
          style={{ minHeight: 24, cursor: editable ? 'pointer' : 'default', padding: '4px 0' }}
        >
          <FieldValue field={field} value={displayValue()} />
        </div>
      </Tooltip>
    )
  }

  return (
    <Space.Compact style={{ width: '100%' }} onKeyDown={(e) => {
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
      />
      <Button size="small" type="text" icon={<CheckOutlined />} loading={saving} onClick={() => void save()} />
      <Button size="small" type="text" icon={<CloseOutlined />} disabled={saving} onClick={cancel} />
    </Space.Compact>
  )
}
