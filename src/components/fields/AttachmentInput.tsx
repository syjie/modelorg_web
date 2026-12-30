import { useEffect, useState } from 'react'
import { App, Button, Space, Tag, Upload } from 'antd'

import {
  downloadAttachment,
  fetchAttachments,
  uploadAttachment,
  type AttachmentDTO,
} from '../../api/support'
import Icon from '../icons'

export interface AttachmentInputProps {
  value?: unknown
  onChange?: (value: number[]) => void
  disabled?: boolean
  entityId?: number
  accept?: string
}

// AttachmentInput 附件字段控件：上传得到附件 ID 数组，展示原始文件名并支持下载/移除。
export default function AttachmentInput({
  value,
  onChange,
  disabled,
  entityId,
  accept,
}: AttachmentInputProps) {
  const { message } = App.useApp()
  const [meta, setMeta] = useState<Record<number, AttachmentDTO>>({})
  const [uploading, setUploading] = useState(false)
  const ids = normalizeIds(value)
  const idsKey = ids.join(',')

  useEffect(() => {
    if (ids.length === 0) {
      setMeta({})
      return
    }
    let active = true
    fetchAttachments({ ids })
      .then((result) => {
        if (!active) return
        setMeta(Object.fromEntries(result.list.map((item) => [item.id, item])))
      })
      .catch(() => {
        // 元数据获取失败时仍展示附件 ID，不阻塞表单填写。
      })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey])

  const handleDownload = async (id: number) => {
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

  const handleUpload = async (file: File) => {
    setUploading(true)
    try {
      const uploaded = await uploadAttachment(file, entityId ? { entity_id: entityId } : {})
      setMeta((prev) => ({ ...prev, [uploaded.id]: uploaded }))
      onChange?.([...ids, uploaded.id])
      message.success(`已上传 ${uploaded.original_name}`)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '上传失败')
    } finally {
      setUploading(false)
    }
    return false
  }

  return (
    <Space wrap size={[6, 6]}>
      {ids.map((id) => (
        <Tag
          key={id}
          closable={!disabled}
          onClose={(event) => {
            event.preventDefault()
            onChange?.(ids.filter((item) => item !== id))
          }}
        >
          <span className="v-link" onClick={() => void handleDownload(id)}>
            {meta[id]?.original_name || `附件 #${id}`}
          </span>
        </Tag>
      ))}
      {!disabled && (
        <Upload
          accept={accept}
          showUploadList={false}
          disabled={uploading}
          beforeUpload={(file) => {
            void handleUpload(file as File)
            return false
          }}
        >
          <Button size="small" loading={uploading} icon={<Icon name="cloud_upload" size={13} />}>
            上传附件
          </Button>
        </Upload>
      )}
    </Space>
  )
}

function normalizeIds(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value.map(Number).filter((id) => Number.isFinite(id) && id > 0)
}
