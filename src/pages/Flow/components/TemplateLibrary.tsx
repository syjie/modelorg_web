import { useMemo, useRef, useState } from 'react'
import { App, Button, Divider, Drawer, Form, Input, Select, Space, Typography } from 'antd'
import type { DeptOption, RoleDTO, UserOption } from '../../../api/system'
import {
  copyTemplate, getTemplate, listTemplates, saveTemplate,
  type FlowTemplate, type TemplateKind, type TemplateVersion,
} from '../../../api/flowTemplates'
import type { ProcessFormJson } from '../../../types/process'
import { errorMessage } from '../../../utils/error'
import { collectAllFieldKeys, getFormFieldDescriptors } from '../../../utils/process/formJson'
import { parseFormLayout } from '../../../utils/process/formLayout'
import type { FlowGraphNode } from '../../../utils/process/flowDesign'
import {
  captureFragment, insertFragment, isFormKind, requiredBindings, type Bindings,
} from '../../../utils/process/flowTemplates'

interface TemplateLibraryProps {
  form: ProcessFormJson
  nodes: FlowGraphNode[]
  uid: number
  roles: RoleDTO[]
  users: UserOption[]
  depts: DeptOption[]
  disabled: boolean
  onForm: (value: ProcessFormJson) => void
  onNodes: (nodes: FlowGraphNode[]) => void
}

const kinds: Record<TemplateKind, string> = {
  fields: '字段组', layout: '布局片段', nodes: '审批节点组', branch: '条件分支',
}

/** 保存选中片段，预览历史版本并将重新绑定后的副本插入当前设计。 */
export default function TemplateLibrary(props: TemplateLibraryProps) {
  const { form, nodes, uid, roles, users, depts } = props
  const { message } = App.useApp()
  const [open, setOpen] = useState(false)
  const [catalog, setCatalog] = useState<FlowTemplate[]>([])
  const [preview, setPreview] = useState<TemplateVersion>()
  const [kind, setKind] = useState<TemplateKind>('fields')
  const [selected, setSelected] = useState<string[]>([])
  const [name, setName] = useState('')
  const [grants, setGrants] = useState<number[]>([])
  const [bindings, setBindings] = useState<Bindings>({})
  const [after, setAfter] = useState<string>()
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const layout = parseFormLayout(form.designer?.layout, collectAllFieldKeys(form.rule)).layout
  const options = kind === 'fields' ? form.rule.map((rule) => ({ value: String(rule.field), label: rule.title || rule.field }))
    : kind === 'layout' ? (layout?.nodes || []).map((node) => ({
        value: node.id, label: ('title' in node ? node.title : '') || node.type + ' · ' + node.id,
      }))
    : nodes.filter((node) => !['start', 'end'].includes(node.type))
        .map((node) => ({ value: node.nodeId, label: node.nodeDisplayName || node.nodeName }))
  const roleOptions = roles.filter((role) => role.status === 1).map((role) => ({ label: role.name, value: role.id }))
  const sources: Record<string, { value: string; label: string }[]> = {
    field: getFormFieldDescriptors(form).map((item) => ({ value: item.field, label: item.label })),
    user: users.map((user) => ({ value: String(user.id), label: user.nickname || user.username })),
    dept: depts.map((dept) => ({ value: String(dept.id), label: dept.name })),
    role: roleOptions.map((role) => ({ ...role, value: String(role.value) })),
  }
  const refs = useMemo(() => preview ? requiredBindings(preview.version.definition_json, preview.kind) : [], [preview])
  const run = async (work: () => Promise<void>) => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      await work()
    } catch (error) {
      message.error(errorMessage(error, '模板操作失败'))
    } finally {
      setBusy(false)
      pending.current = false
    }
  }
  const choose = async (id: number, revision = 0) => {
    setPreview(undefined)
    const item = await getTemplate(id, revision)
    requiredBindings(item.version.definition_json, item.kind)
    setPreview(item)
    setBindings({})
    setAfter(undefined)
    setKind(item.kind)
    setName(item.name)
    setSelected([])
    setGrants(item.create_uid === uid ? item.role_ids_json : [])
  }
  const refresh = async (id: number) => {
    setCatalog(await listTemplates())
    await choose(id)
  }
  const save = async (mode: 'new' | 'revise' | 'toggle') => {
    const current = mode === 'new' ? undefined : preview
    if (!name.trim()) throw new Error('请填写模板名称')
    if (mode !== 'new' && !current) throw new Error('请先选择模板')
    const definition = current && (!selected.length || mode === 'toggle')
      ? current.version.definition_json : captureFragment(kind, selected, form, nodes)
    const saved = await saveTemplate(current?.id || 0, {
      name, kind, role_ids_json: grants, revision: current?.revision || 0,
      disabled: mode === 'toggle' ? !current?.disabled : Boolean(current?.disabled),
      definition_json: definition,
    })
    message.success('已保存模板版本 ' + saved.revision)
    await refresh(saved.id)
  }
  const insert = () => {
    if (!preview) return
    const next = insertFragment(preview.version.definition_json, preview.kind, bindings, form, nodes, after || '')
    if (isFormKind(preview.kind)) props.onForm(next.form)
    else props.onNodes(next.nodes)
    setOpen(false)
    message.success('已插入独立副本，请检查后保存设计')
  }
  const canRevise = preview?.create_uid === uid && preview.version.revision === preview.revision
  return <>
    <Button disabled={props.disabled} onClick={() => {
      setOpen(true)
      setPreview(undefined)
      setSelected([])
      setName('')
      setGrants([])
      void run(async () => { setCatalog(await listTemplates()) })
    }}>片段模板</Button>
    <Drawer title="片段模板" width={560} open={open} onClose={() => setOpen(false)}>
      <Form layout="vertical" disabled={busy} component={false}>
        <Form.Item label="模板库">
          <Select placeholder="选择模板预览" value={preview?.id} showSearch optionFilterProp="label"
            options={catalog.map((item) => ({
              label: [kinds[item.kind], item.name, 'v' + item.revision, item.disabled ? '已停用' : ''].filter(Boolean).join(' · '),
              value: item.id,
            }))} onChange={(id) => void run(() => choose(id))} />
        </Form.Item>
        {preview && <>
          <Form.Item label="预览版本">
            <Select value={preview.version.revision} onChange={(revision) => void run(() => choose(preview.id, revision))}
              options={preview.revisions.map((revision) => ({ label: 'v' + revision, value: revision }))} />
          </Form.Item>
          <pre style={{ maxHeight: 220, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{JSON.stringify(preview.version.definition_json, null, 2)}</pre>
          {refs.map((ref) => {
            const type = ref.split(':')[0]
            return <Form.Item key={ref} label={'重新绑定 ' + ref} required>
              <Select showSearch optionFilterProp="label" options={sources[type]} value={bindings[ref]}
                onChange={(value) => setBindings((old) => ({ ...old, [ref]: value }))} />
            </Form.Item>
          })}
          {!isFormKind(preview.kind) && <Form.Item label="插入到节点之后" required>
            <Select options={nodes.filter((node) => node.type !== 'condition' && node.nodeTo.length === 1)
              .map((node) => ({ label: node.nodeDisplayName || node.nodeName, value: node.nodeId }))}
              value={after} onChange={setAfter} />
          </Form.Item>}
          <Button type="primary" disabled={preview.disabled || refs.some((ref) => !bindings[ref]) || (!isFormKind(preview.kind) && !after)}
            onClick={() => void run(async () => insert())}>插入独立副本</Button>
        </>}
        <Divider />
        <Form.Item label="片段类型">
          <Select value={kind} options={Object.entries(kinds).map(([value, label]) => ({ value, label }))}
            onChange={(next) => { setKind(next); setPreview(undefined); setSelected([]); setGrants([]) }} />
        </Form.Item>
        <Form.Item label="当前设计中的片段">
          <Select mode="multiple" value={selected} options={options} onChange={setSelected} placeholder="选择设计项" />
        </Form.Item>
        <Form.Item label="模板名称"><Input value={name} maxLength={128} onChange={(event) => setName(event.target.value)} /></Form.Item>
        <Form.Item label="授权角色">
          <Select mode="multiple" placeholder="仅自己可见" value={grants} onChange={setGrants} options={roleOptions} />
        </Form.Item>
        <Space wrap>
          <Button type="primary" onClick={() => void run(() => save('new'))}>保存为新模板</Button>
          {canRevise && <Button onClick={() => void run(() => save('revise'))}>保存新版本</Button>}
          {canRevise && <Button onClick={() => void run(() => save('toggle'))}>{preview?.disabled ? '启用模板' : '停用模板'}</Button>}
          {preview && !preview.disabled && <Button onClick={() => void run(async () => {
            const copy = await copyTemplate(preview.id, preview.version.revision, name + ' 副本')
            await refresh(copy.id)
          })}>复制为个人模板</Button>}
        </Space>
        <Typography.Paragraph type="secondary">修订时未选择片段将保留当前内容。已插入的副本不会随版本变化。</Typography.Paragraph>
      </Form>
    </Drawer>
  </>
}
