import { createElement, useEffect, useRef, useState, type ReactNode } from 'react'
import { App, Button, Input, Modal, Space, Upload } from 'antd'
import { downloadAttachment, uploadAttachment } from '../../api/support'
import { errorMessage } from '../../utils/error'

const tags = new Set(['P', 'DIV', 'BR', 'H1', 'H2', 'H3', 'B', 'STRONG', 'I', 'EM', 'U', 'OL', 'UL', 'LI', 'A', 'IMG', 'SPAN'])
function validLink(raw: string) {
  try {
    const url = new URL(raw)
    return ['https:', 'http:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password
  } catch { return false }
}

/** Keep semantic markup and private attachment references from the editor. */
export function cleanRichText(raw: string): string {
  const document = new DOMParser().parseFromString(raw, 'text/html')
  for (const element of Array.from(document.body.querySelectorAll('*'))) {
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH'].includes(element.tagName)) { element.remove(); continue }
    if (!tags.has(element.tagName)) { element.replaceWith(...element.childNodes); continue }
    const href = element.getAttribute('href') || ''
    const imageID = element.getAttribute('data-attachment-id')
    const alt = element.getAttribute('alt') || '图片'
    for (const attribute of Array.from(element.attributes)) element.removeAttribute(attribute.name)
    if (element.tagName === 'A' && validLink(href)) element.setAttribute('href', href)
    if (element.tagName === 'IMG') {
      if (!imageID || !/^[1-9]\d*$/.test(imageID)) { element.remove(); continue }
      element.setAttribute('data-attachment-id', imageID)
      element.setAttribute('alt', alt)
    }
  }
  return document.body.innerHTML
}
function ProtectedImage({ id, alt, instanceId }: { id: number; alt: string; instanceId?: number }) {
  const [url, setURL] = useState('')
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    let objectURL = ''
    void downloadAttachment(id, instanceId).then(blob => {
      if (!active) return
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) { setError(true); return }
      objectURL = URL.createObjectURL(blob); setURL(objectURL)
    }, () => { if (active) setError(true) })
    return () => { active = false; if (objectURL) URL.revokeObjectURL(objectURL) }
  }, [id, instanceId])
  return url ? <img src={url} alt={alt} style={{ maxWidth: '100%' }} /> : <span>{error ? '图片不可读取' : '正在加载图片…'}</span>
}

export function RichTextValue({ value, instanceId }: { value: unknown; instanceId?: number }) {
  const doc = new DOMParser().parseFromString(cleanRichText(String(value ?? '')), 'text/html')
  const render = (node: Node, key: number): ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent
    if (!(node instanceof Element)) return null
    const tag = node.tagName.toLowerCase()
    if (tag === 'img') return <ProtectedImage instanceId={instanceId} key={key} id={Number(node.getAttribute('data-attachment-id'))} alt={node.getAttribute('alt') || '图片'} />
    const props = tag === 'a' && validLink(node.getAttribute('href') || '') ? { href: node.getAttribute('href'), target: '_blank', rel: 'noopener noreferrer', key } : { key }
    return createElement(tag, props, ...Array.from(node.childNodes).map(render))
  }
  return <div className="rich-content" style={{ overflowWrap: 'anywhere' }}>{Array.from(doc.body.childNodes).map(render)}</div>
}

export default function RichTextField({ value, onChange, disabled, entityId, height, previewOnly, instanceId }: {
  value?: unknown; onChange?: (value: unknown) => void; disabled?: boolean; entityId: number; height?: number; previewOnly?: boolean; instanceId?: number
}) {
  const editor = useRef<HTMLDivElement>(null)
  const last = useRef('')
  const [linkOpen, setLinkOpen] = useState(false)
  const [link, setLink] = useState('')
  const selection = useRef<Range>()
  const [uploading, setUploading] = useState(false)
  const { message } = App.useApp()
  useEffect(() => {
    const next = cleanRichText(String(value ?? ''))
    if (editor.current && last.current !== next) { editor.current.innerHTML = next; last.current = next }
  }, [value])
  function changed() {
    if (!editor.current) return
    const next = cleanRichText(editor.current.innerHTML)
    last.current = next
    onChange?.(next)
  }
  function command(name: string, argument?: string) {
    editor.current?.focus()
    document.execCommand(name, false, argument)
    changed()
  }
  function addLink() {
    if (!validLink(link)) { message.warning('请输入有效的 HTTP 或 HTTPS 链接'); return }
    editor.current?.focus()
    if (selection.current) { const current = window.getSelection(); current?.removeAllRanges(); current?.addRange(selection.current) }
    command('createLink', link); setLinkOpen(false)
  }
  async function addImage(file: File) {
    if (file.size > 10 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      message.warning('请选择不超过 10 MB 的 JPG、PNG 或 WebP 图片'); return
    }
    setUploading(true)
    try {
      const uploaded = await uploadAttachment(file, { entity_id: entityId })
      const image = document.createElement('img')
      image.setAttribute('data-attachment-id', String(uploaded.id))
      image.alt = uploaded.original_name
      editor.current?.append(image)
      changed()
    } catch (error) { message.error(errorMessage(error, '图片上传失败')) }
    finally { setUploading(false) }
  }
  if (disabled) return <RichTextValue value={value} instanceId={instanceId} />
  return <div style={{ border: '1px solid #d9d9d9', borderRadius: 6 }}>
    <Space wrap size={3} style={{ padding: 6, borderBottom: '1px solid #e5e7eb' }}>
      {[['formatBlock', '标题', 'h2'], ['formatBlock', '正文', 'p'], ['bold', '粗体'], ['italic', '斜体'], ['underline', '下划线'],
        ['insertUnorderedList', '列表'], ['insertOrderedList', '编号'], ['undo', '撤销'], ['redo', '重做'], ['removeFormat', '清除格式']].map(([name, label, argument]) =>
        <Button key={label} size="small" type="text" onMouseDown={event => event.preventDefault()} onClick={() => command(name, argument)}>{label}</Button>)}
      <Button size="small" type="text" onMouseDown={event => event.preventDefault()} onClick={() => {
        const current = window.getSelection(); selection.current = current?.rangeCount ? current.getRangeAt(0).cloneRange() : undefined
        setLink(''); setLinkOpen(true)
      }}>链接</Button>
      {!previewOnly && <Upload accept="image/jpeg,image/png,image/webp" showUploadList={false} beforeUpload={file => { void addImage(file); return false }}>
        <Button size="small" loading={uploading}>图片</Button>
      </Upload>}
    </Space>
    <div ref={editor} contentEditable role="textbox" aria-label="富文本内容" aria-multiline
      style={{ minHeight: height || 160, padding: 10, outline: 'none', overflowWrap: 'anywhere' }}
      onInput={changed} onPaste={event => { event.preventDefault(); command('insertText', event.clipboardData.getData('text/plain')) }}
      onDrop={event => event.preventDefault()} />
    <Modal title="添加链接" open={linkOpen} onCancel={() => setLinkOpen(false)} onOk={addLink}><Input value={link} onChange={event => setLink(event.target.value)} placeholder="https://example.com" /></Modal>
  </div>
}
