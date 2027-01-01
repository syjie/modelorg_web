import http, { downloadFile } from './http'

export interface AttachmentDTO {
  id: number
  name: string
  original_name: string
  mime: string
  ext: string
  size: number
  entity_id: number
  record_id: number
  upload_uid: number
  create_time: string
}

export interface UploadAttachmentOptions {
  entity_id?: number
  record_id?: number
  onProgress?: (percent: number) => void
}

export type MessageType = 'system' | 'todo' | 'audit'

export interface MessageDTO {
  id: number
  title: string
  content: string
  type: MessageType
  sender_uid: number
  sender_name?: string
  instance_title?: string
  instance_accessible?: boolean
  receiver_uid: number
  biz_type: string
  biz_id: number
  is_read: boolean
  read_time?: string | null
  create_time: string
}

export interface MessageListResult {
  total: number
  unread_count: number
  list: MessageDTO[]
}

export interface SendMessagePayload {
  title: string
  content: string
  type?: MessageType
  receiver_uids: number[]
  biz_type?: string
  biz_id?: number
}

// uploadAttachment 上传附件（multipart），可选返回上传进度百分比。
export function uploadAttachment(
  file: File,
  options: UploadAttachmentOptions = {},
): Promise<AttachmentDTO> {
  const formData = new FormData()
  formData.append('file', file)
  if (options.entity_id != null) {
    formData.append('entity_id', String(options.entity_id))
  }
  if (options.record_id != null) {
    formData.append('record_id', String(options.record_id))
  }
  return http.post('/attachments', formData, {
    onUploadProgress: (event) => {
      if (options.onProgress && event.total) {
        options.onProgress(Math.round((event.loaded / event.total) * 100))
      }
    },
  })
}

export function fetchAttachmentMeta(id: number): Promise<AttachmentDTO> {
  return http.get(`/attachments/${id}/meta`)
}

export function downloadAttachment(id: number, instanceId?: number): Promise<Blob> {
  return downloadFile(`/attachments/${id}`, instanceId ? { instance_id: instanceId } : undefined)
}

export function fetchAttachments(params: {
  ids?: number[]
  instance_id?: number
  entity_id?: number
  record_id?: number
}): Promise<{ list: AttachmentDTO[] }> {
  const query: Record<string, string | number | undefined> = {
    entity_id: params.entity_id,
    instance_id: params.instance_id,
    record_id: params.record_id,
  }
  if (params.ids && params.ids.length > 0) {
    query.ids = params.ids.join(',')
  }
  return http.get('/attachments', { params: query })
}

export function deleteAttachment(id: number): Promise<{ id: number }> {
  return http.delete(`/attachments/${id}`)
}

export function fetchMessages(params: {
  page?: number
  limit?: number
  unread?: 0 | 1
}): Promise<MessageListResult> {
  return http.get('/messages', { params })
}

export function fetchUnreadMessageCount(): Promise<{ count: number }> {
  return http.get('/messages/unread-count')
}

export function sendMessage(payload: SendMessagePayload): Promise<{ ids: number[] }> {
  return http.post('/messages', payload)
}

export function markMessageRead(id: number): Promise<{ id: number }> {
  return http.post(`/messages/${id}/read`)
}

export function markAllMessagesRead(): Promise<{ updated: number }> {
  return http.post('/messages/read-all')
}

export function deleteMessage(id: number): Promise<{ id: number }> {
  return http.delete(`/messages/${id}`)
}
