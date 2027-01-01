import { useEffect, useRef, useState } from 'react'
import { App, Button, Modal, Progress, Space, Tag, Upload } from 'antd'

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
  instanceId?: number
  accept?: string
  maxCount?: number
  maxSizeMB?: number
  image?: boolean
  previewOnly?: boolean
}

// AttachmentInput 附件字段控件：上传得到附件 ID 数组，展示原始文件名并支持下载/移除。
export default function AttachmentInput({
  value,
  onChange,
  disabled,
  entityId,
  instanceId,
  accept,
  maxCount,
  maxSizeMB,
  image,
  previewOnly = false,
}: AttachmentInputProps) {
  const { message } = App.useApp()
  const [meta, setMeta] = useState<Record<number, AttachmentDTO>>({})
  const [uploading, setUploading] = useState(false)
  const [localFiles, setLocalFiles] = useState<Record<number, File>>({})
  const nextLocalId = useRef(-1)
  const ids = previewOnly ? (Array.isArray(value) ? value.map(Number).filter(id => id < 0) : []) : normalizeIds(value)
  const idsKey = ids.join(',')
  const currentIds = useRef(ids)
  const inFlight = useRef(0)
  const queue = useRef(Promise.resolve())
  const [progress, setProgress] = useState(0)
  const [preview, setPreview] = useState<{ url: string; name: string; mime: string }>()
  useEffect(() => { currentIds.current = ids }, [idsKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url) }, [preview])

  useEffect(() => {
    if (previewOnly || ids.length === 0) {
      setMeta({})
      return
    }
    let active = true
    fetchAttachments(instanceId ? { ids, instance_id: instanceId } : { ids })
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
  }, [idsKey, instanceId, previewOnly])

  const handleDownload = async (id: number) => {
    if (previewOnly) { void openPreview(id); return }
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

  const handleUpload = (file: File) => {
    if (maxCount && currentIds.current.length + inFlight.current >= maxCount) {
      message.warning('最多上传 ' + maxCount + ' 个文件'); return
    }
    if (maxSizeMB && file.size > maxSizeMB * 1024 * 1024) {
      message.warning('单个文件不能超过 ' + maxSizeMB + ' MB'); return
    }
    if (accept && !accept.split(',').some(raw => {
      const type = raw.trim().toLowerCase()
      return type.startsWith('.') ? file.name.toLowerCase().endsWith(type)
        : type.endsWith('/*') ? file.type.startsWith(type.slice(0, -1)) : file.type === type
    })) { message.warning('文件类型不符合要求'); return }
    if (previewOnly) {
      const id = nextLocalId.current--
      setLocalFiles(current => ({ ...current, [id]: file }))
      currentIds.current = [...currentIds.current, id]
      onChange?.(currentIds.current)
      return
    }
    inFlight.current++
    setUploading(true)
    queue.current = queue.current.then(async () => {
    setProgress(0)
    try {
      const uploaded = await uploadAttachment(file, { ...(entityId ? { entity_id: entityId } : {}), onProgress: setProgress })
      setMeta((prev) => ({ ...prev, [uploaded.id]: uploaded }))
      currentIds.current = [...currentIds.current, uploaded.id]
      onChange?.(currentIds.current)
      message.success(`已上传 ${uploaded.original_name}`)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '上传失败')
    } finally {
      inFlight.current--
      if (!inFlight.current) setUploading(false)
    }
    })
  }
  async function openPreview(id: number) {
    if (previewOnly) {
      const file = localFiles[id]
      if (file) setPreview({ url: URL.createObjectURL(file), mime: file.type, name: file.name })
      return
    }
    try {
      const blob = await downloadAttachment(id, instanceId)
      setPreview({ url: URL.createObjectURL(blob), name: meta[id]?.original_name || '附件', mime: blob.type || meta[id]?.mime || '' })
    } catch (error) { message.error(error instanceof Error ? error.message : '预览失败') }
  }
  const move = (index: number, direction: number) => {
    const next = ids.slice()
    const other = index + direction
    if (other < 0 || other >= ids.length) return
    ;[next[index], next[other]] = [next[other], next[index]]
    currentIds.current = next; onChange?.(next)
  }

  return (
    <div onPaste={event => { if (image && !disabled && event.clipboardData.files.length) { event.preventDefault(); Array.from(event.clipboardData.files).forEach(handleUpload) } }}
      onDragOver={event => { if (!disabled && event.dataTransfer.types.includes('Files')) event.preventDefault() }}
      onDrop={event => { if (!disabled && event.dataTransfer.files.length) { event.preventDefault(); Array.from(event.dataTransfer.files).forEach(handleUpload) } }}>
    <Space wrap size={[6, 6]}>
      {ids.map((id, index) => (
        <Tag
          key={id}
          closable={!disabled}
          onClose={(event) => {
            event.preventDefault()
            setLocalFiles(current => { const next = { ...current }; delete next[id]; return next })
            currentIds.current = currentIds.current.filter((item) => item !== id)
            onChange?.(currentIds.current)
          }}
        >
          {image && !previewOnly && <AttachmentThumbnail id={id} instanceId={instanceId} onClick={() => void openPreview(id)} />}
          <span className="v-link" onClick={() => void (image || meta[id]?.mime === 'application/pdf' || meta[id]?.mime?.startsWith('image/') ? openPreview(id) : handleDownload(id))}>
            {localFiles[id]?.name || meta[id]?.original_name || `附件 #${id}`}
          </span>
          {image && !disabled && <><Button type="text" size="small" aria-label="前移图片" disabled={index === 0} onClick={() => move(index, -1)}>↑</Button><Button type="text" size="small" aria-label="后移图片" disabled={index === ids.length - 1} onClick={() => move(index, 1)}>↓</Button></>}
        </Tag>
      ))}
      {!disabled && (
        <Upload
          accept={accept}
          multiple={maxCount !== 1}
          maxCount={maxCount}
          showUploadList={false}
          disabled={uploading || !!maxCount && ids.length >= maxCount}
          beforeUpload={(file) => {
            handleUpload(file as File)
            return false
          }}
        >
          <Button size="small" loading={uploading} icon={<Icon name="cloud_upload" size={13} />}>
            {previewOnly ? (image ? '试填图片' : '试填附件') : image ? '上传图片' : '上传附件'}
          </Button>
        </Upload>
      )}
      {uploading && <Progress percent={progress} size="small" style={{ width: 100 }} />}
      <Modal title={preview?.name} open={!!preview} footer={null} onCancel={() => setPreview(undefined)}>
        {preview && (preview.mime.startsWith('image/') ? <img src={preview.url} alt={preview.name} style={{ maxWidth: '100%' }} />
          : preview.mime === 'application/pdf' ? <iframe title={preview.name} src={preview.url} style={{ height: 480, width: '100%', border: 0 }} /> : null)}
      </Modal>
    </Space></div>
  )
}

function normalizeIds(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value.map(Number).filter((id) => Number.isFinite(id) && id > 0)
}

function AttachmentThumbnail({ id, instanceId, onClick }: { id: number; instanceId?: number; onClick: () => void }) {
  const [url, setURL] = useState('')
  useEffect(() => {
    let active = true
    let objectURL = ''
    const request = instanceId ? downloadAttachment(id, instanceId) : downloadAttachment(id)
    void request.then(blob => {
      if (!active || !['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) return
      objectURL = URL.createObjectURL(blob); setURL(objectURL)
    }, () => { if (active) setURL('') })
    return () => { active = false; if (objectURL) URL.revokeObjectURL(objectURL) }
  }, [id, instanceId])
  return url ? <img alt="图片缩略图" src={url} onClick={onClick} style={{ width: 48, height: 36, objectFit: 'cover', cursor: 'pointer', borderRadius: 3, marginRight: 6 }} /> : null
}
