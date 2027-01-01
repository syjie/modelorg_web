import { useState } from 'react'
import { Alert, App, Button, Modal, Space } from 'antd'
import { deletePersonalSignature, fetchPersonalSignature, savePersonalSignature, type PersonalSignature as Archive, type SignatureStrokes } from '../../api/signature'
import { SignatureImage } from '../../components/fields/SignatureFieldInput'
import SignaturePad, { hasSignature } from '../../components/fields/SignaturePad'
import { errorMessage } from '../../utils/error'

export default function PersonalSignature() {
  const { message, modal } = App.useApp()
  const [archive, setArchive] = useState<Archive>()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [strokes, setStrokes] = useState<SignatureStrokes>([])
  async function load() {
    setBusy(true)
    try { setArchive(await fetchPersonalSignature()); setStrokes([]); setOpen(true) }
    catch (error) { message.error(errorMessage(error, '读取个人签名失败')) }
    finally { setBusy(false) }
  }
  async function change(remove: boolean) {
    if (!archive) return
    setBusy(true)
    try {
      const result = remove ? await deletePersonalSignature(archive.revision) : await savePersonalSignature(archive.revision, strokes)
      setArchive(result); setStrokes([]); message.success(remove ? '签名存档已删除' : '签名存档已保存')
    } catch (error) { message.error(errorMessage(error, '更新个人签名失败')) }
    finally { setBusy(false) }
  }
  return <section className="v-panel" style={{ padding: 16 }}>
    <div className="v-panel-head">我的签名</div>
    <Button loading={busy} onClick={() => void load()}>管理本人签名</Button>
    <Modal title="我的签名" open={open} onCancel={() => setOpen(false)} footer={null}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert type="info" message="修改或删除存档后，已签署的业务记录仍保留原签名快照。" />
        {archive?.active && archive.image && <SignatureImage image={archive.image} />}
        <SignaturePad strokes={strokes} onChange={setStrokes} />
        <Space>
          <Button type="primary" loading={busy} disabled={!hasSignature(strokes)} onClick={() => void change(false)}>保存本人签名</Button>
          {archive?.active && <Button danger disabled={busy} onClick={() => modal.confirm({ title: '删除个人签名存档？', onOk: () => change(true) })}>删除存档</Button>}
        </Space>
      </Space>
    </Modal>
  </section>
}
