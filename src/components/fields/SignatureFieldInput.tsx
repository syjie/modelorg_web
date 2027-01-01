import { useState } from 'react'
import { Alert, App, Button, Modal, Space } from 'antd'
import { fetchPersonalSignature, fetchRecordSignature, type PersonalSignature, type RecordSignature, type SignatureIntent, type SignatureStrokes } from '../../api/signature'
import SignaturePad, { hasSignature } from './SignaturePad'
import { errorMessage } from '../../utils/error'

export function SignatureImage({ image }: { image: string }) {
  return <img alt="签名" src={'data:image/png;base64,' + image} style={{ maxWidth: '100%', width: 450, border: '1px solid #ddd', background: '#fff' }} />
}

export function SignatureSnapshotValue({ id, instanceId }: { id: number; instanceId?: number }) {
  const { message } = App.useApp()
  const [signature, setSignature] = useState<RecordSignature>()
  const [loading, setLoading] = useState(false)
  async function open() {
    setLoading(true)
    try { setSignature(await fetchRecordSignature(id, instanceId)) }
    catch (error) { message.error(errorMessage(error, '读取签名失败')) }
    finally { setLoading(false) }
  }
  return <>
    <Button type="link" size="small" loading={loading} onClick={() => void open()}>查看签名</Button>
    <Modal title="签名快照" open={!!signature} footer={null} onCancel={() => setSignature(undefined)}>
      {signature && <Space direction="vertical"><SignatureImage image={signature.image} />
        <span>签署人 #{signature.signer_uid}</span><span>签署时间 {new Date(signature.signed_at).toLocaleString()}</span>
        <span>签署方式 {signature.source === 'stored' ? '本人存档签名' : '现场手写'}</span>
      </Space>}
    </Modal>
  </>
}

export default function SignatureFieldInput({ value, onChange, disabled, allowStored, previewOnly, instanceId }: {
  value?: unknown; onChange?: (value: unknown) => void; disabled?: boolean; allowStored?: boolean; previewOnly?: boolean; instanceId?: number
}) {
  const { message } = App.useApp()
  const [mode, setMode] = useState<'drawn' | 'stored'>()
  const [strokes, setStrokes] = useState<SignatureStrokes>([])
  const [stored, setStored] = useState<PersonalSignature>()
  const [loading, setLoading] = useState(false)
  const pending = value && typeof value === 'object' ? value as SignatureIntent : undefined
  async function chooseStored() {
    setLoading(true)
    try { setStored(await fetchPersonalSignature()); setMode('stored') }
    catch (error) { message.error(errorMessage(error, '加载本人存档失败')) }
    finally { setLoading(false) }
  }
  function confirm() {
    const request_id = globalThis.crypto.randomUUID?.() || globalThis.crypto.getRandomValues(new Uint32Array(4)).join('-')
    if (mode === 'drawn' && hasSignature(strokes)) onChange?.({ request_id, source: 'drawn', strokes } satisfies SignatureIntent)
    if (mode === 'stored' && stored?.active) onChange?.({ request_id, source: 'stored', stored_revision: stored.revision } satisfies SignatureIntent)
    setMode(undefined)
  }
  return <>
    <Space wrap>
      {typeof value === 'number' && value > 0 && <SignatureSnapshotValue id={value} instanceId={instanceId} />}
      {pending && <span>{pending.source === 'drawn' ? '已确认手写签名' : '已确认本人存档签名'}</span>}
      <Button disabled={disabled} onClick={() => { setStrokes(pending?.source === 'drawn' ? pending.strokes : []); setMode('drawn') }}>{value ? '重新手写' : '手写签名'}</Button>
      {allowStored && !previewOnly && <Button disabled={disabled} loading={loading} onClick={() => void chooseStored()}>使用本人存档</Button>}
      {pending && <Button disabled={disabled} onClick={() => onChange?.(undefined)}>取消本次签名</Button>}
    </Space>
    <Modal title={mode === 'stored' ? '确认使用本人存档签名' : '现场手写签名'} open={!!mode}
      okText="确认签名" onOk={confirm} okButtonProps={{ disabled: mode === 'drawn' ? !hasSignature(strokes) : !stored?.active }}
      onCancel={() => setMode(undefined)}>
      {mode === 'drawn' && <SignaturePad strokes={strokes} onChange={setStrokes} />}
      {mode === 'stored' && (stored?.active && stored.image ? <SignatureImage image={stored.image} /> : <Alert message="尚未设置个人签名，请现场手写或在个人设置录入。" />)}
      {previewOnly && <Alert type="info" message="本次仅为试填，不保存签名。" />}
    </Modal>
  </>
}
