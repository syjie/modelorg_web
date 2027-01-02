import { useEffect, useState, type ComponentType } from 'react'
import { Alert, App, Button, Checkbox, Drawer, Form, Input, Select, Space, Table, Tabs, Tag } from 'antd'
import type { EntityDTO, EntityDetailDTO, EntityFieldDTO, EntityRelationDTO, LayoutFieldDTO } from '../../api/entity'
import { openEntityDraft, saveEntityDraft, type DraftDesign, type EntityDraft } from '../../api/entityDraft'
import { ApiError } from '../../api/http'
import { Modal, Upload } from 'antd'
import { importEntityDraft, previewEntityDraft, publishEntityDraft, restoreEntityVersion, type DesignPlan } from '../../api/entityDraft'
import { fetchRoles, type RoleDTO } from '../../api/system'
import RuleDesigner from '../../components/design/RuleDesigner'
import { isFormEditableField } from '../../components/fields/types'
import { errorMessage } from '../../utils/error'
import EntityHistory from './EntityHistory'
import { RECORD_SYSTEM_FIELDS, listLayoutFields } from '../../utils/recordSystemFields'

interface Props {
  entity: EntityDTO
  onOpened: () => Promise<void>
  FieldEditor: ComponentType<{
    detail: EntityDetailDTO
    editing: EntityFieldDTO | null
    onClose: () => void
    onSaved: () => void
    onDraft: (field: EntityFieldDTO, relation?: EntityRelationDTO) => void
  }>
}

const actions = { can_view: '查看', can_create: '新增', can_edit: '编辑', can_delete: '删除' }
const kinds: Record<string, string> = {
  display: '展示调整', add: '新增字段', constraint: '约束变更', permission: '权限变化',
  disable: '停用', enable: '启用', incompatible: '不兼容', formula: '计算', relation: '关系', rules: '规则',
}

/** 管理已发布实体的共享设计草稿，所有编辑在保存前只更新本地副本。 */
export default function EntityDraftEditor({ entity, FieldEditor, onOpened }: Props) {
  const { message, modal } = App.useApp()
  const [draft, setDraft] = useState<EntityDraft>()
  const [conflict, setConflict] = useState<EntityDraft>()
  const [plan, setPlan] = useState<DesignPlan>()
  const [editing, setEditing] = useState<EntityFieldDTO | null>()
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [roles, setRoles] = useState<RoleDTO[]>([])
  const [roleId, setRoleId] = useState<number>()
  const design = draft?.design_json
  const change = (patch: Partial<DraftDesign>) => {
    setPlan(undefined)
    setDraft((current) => current && ({ ...current, design_json: { ...current.design_json, ...patch } }))
    setDirty(true)
  }
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const open = async () => {
    setBusy(true)
    try {
      const currentRoles = await fetchRoles()
      const response = await openEntityDraft(entity.id)
      setRoles(currentRoles.list)
      setRoleId(currentRoles.list[0]?.id)
      setDraft(response)
      setDirty(false)
      setConflict(undefined)
      setPlan(undefined)
    } catch (error) {
      message.error(errorMessage(error, '打开草稿失败'))
    } finally { setBusy(false) }
  }
  const save = async (operation: 'save' | 'preview' | 'publish' | File | number = 'save') => {
    if (!draft) return
    setBusy(true)
    try {
      if (operation === 'preview') {
        setPlan(await previewEntityDraft(draft))
        return
      }
      if (operation === 'publish') {
        if (!plan || dirty) return
        setDraft(await publishEntityDraft(draft, plan))
        setPlan(undefined)
        message.success('已切换线上版本')
        await onOpened()
        return
      }
      if (typeof operation === 'number') {
        const restored = await restoreEntityVersion(draft, operation)
        setDraft(restored)
        setPlan(restored.review_plan)
        setConflict(undefined)
        setDirty(false)
        message.success('已恢复为草稿并按当前数据和引用重新检查')
        return
      }
      setDraft(await (operation === 'save' ? saveEntityDraft(draft) : importEntityDraft(draft, operation)))
      setPlan(undefined)
      setDirty(false)
      message.success('草稿已保存，线上版本保持不变')
    } catch (error) {
      setPlan(undefined)
      if (error instanceof ApiError && error.code === 409 && error.data && typeof error.data === 'object' && 'design_json' in error.data) {
        setConflict(error.data as EntityDraft)
      }
      if (operation === 'publish') {
        message.error(errorMessage(error, '发布失败') + '。线上版本及当前草稿保持不变，请重新预览后再发布。')
      } else if (!(error instanceof ApiError && error.code === 409 && error.data && typeof error.data === 'object' && 'design_json' in error.data)) {
        message.error(errorMessage(error, '保存草稿失败'))
      }
    } finally { setBusy(false) }
  }
  const close = () => {
    if (busy) return
    setEditing(undefined)
    const finish = () => {
      setDraft(undefined)
      setDirty(false)
      setPlan(undefined)
      void onOpened()
    }
    if (dirty) modal.confirm({ title: '放弃未保存的草稿修改？', onOk: finish })
    else finish()
  }
  const enabled = design?.fields.filter((field) => field.status === 1) || []
  const selectedACL = design?.acls.find((acl) => acl.role_id === roleId)
  return <>
    <Button loading={busy && !draft} onClick={() => {
      if (entity.published_version_id) void open()
      else modal.confirm({
        title: '启用实体版本管理？',
        content: '将为当前线上结构建立基线，后续结构、规则和权限变更统一通过草稿发布。原有直接保存接口将关闭。',
        okText: '启用并打开草稿', onOk: open,
      })
    }}>{entity.published_version_id ? '打开设计草稿' : '编辑新草稿'}</Button>
    {draft && design && <Drawer open width="85%" onClose={close} title={<>实体设计草稿 <Tag>修订 {draft.revision}</Tag></>}
      extra={<Space>
        <EntityHistory draft={draft} disabled={dirty || busy || !!conflict} restore={id => save(id)} />
        <Upload accept=".csv,.xls,.xlsx" showUploadList={false} disabled={busy || dirty || !!conflict}
          beforeUpload={(file) => { void save(file); return false }}>
          <Button disabled={busy || dirty || !!conflict}>导入修订</Button>
        </Upload>
        <Button type="primary" loading={busy} disabled={!dirty || !!conflict} onClick={() => void save()}>保存草稿</Button>
        <Button disabled={dirty || busy || !!conflict} onClick={() => void save('preview')}>发布预览</Button>
      </Space>}>
      {plan && <Modal open title={'发布预览 · 修订 ' + plan.revision} width={760}
        onCancel={() => setPlan(undefined)} onOk={() => void save('publish')}
        confirmLoading={busy} okText="确认发布" okButtonProps={{ disabled: !plan.allowed || !plan.changes.length }}>
        <p>当前数据共 {plan.rows} 条，变更 {plan.changes.length} 项</p>
        {!!plan.consumers?.length && <Alert type="info" showIcon
          message={plan.owner_flow_id ? '联合发布所属流程和私有实体' : '仅发布共享实体，引用流程需重新检查后独立发布'}
          description={'在途实例 ' + (plan.running ?? 0) + ' 条。' + plan.consumers.map(flow =>
            flow.name + ' v' + flow.version + (plan.owner_flow_id === flow.id ? ' → v' + (flow.version + 1) : '')).join('、')} />}
        {plan.validation.issues.map((issue, index) => <Alert key={index} type={issue.severity === 'error' ? 'error' : 'warning'} message={issue.message} />)}
        {plan.changes.map((item, index) => <p key={index}>
          <Tag color={item.blocked ? 'red' : 'blue'}>{item.blocked && '阻断 · '}{kinds[item.kind] ?? item.kind}</Tag>
          {item.field} {item.message}
          {item.modified_uid && <span className="v-meta"> · 修改人 #{item.modified_uid} · {item.modified_at} · {item.source}</span>}
          {item.impact && <span> · 空值 {item.impact.null_count}，超长 {item.impact.over_length_count}，无效选项 {item.impact.invalid_option_count}，精度不兼容 {item.impact.precision_incompatible_count}</span>}
        </p>)}
        <details><summary>引用与依赖版本</summary>
          {plan.consumers?.map(flow => <p key={flow.id}>流程 {flow.name} v{flow.version}</p>)}
          {plan.references?.map((ref, index) => <p key={index}>{ref.field} · {ref.name} v{ref.version || 0} · {ref.path}{ref.blocking ? '（强依赖）' : ''}</p>)}
        </details>
        <details><summary>拟执行 DDL（{plan.ddl.length}）</summary>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{plan.ddl.join('\n')}</pre>
        </details>
      </Modal>}
      <Alert type="info" showIcon message={'基线 #' + draft.base_version_id + ' · 编辑人 #' + draft.update_uid + ' · ' + draft.update_time + ' · 来源 ' + draft.source} />
      {conflict && <Alert type="warning" showIcon message={'修订冲突，最新修订 ' + conflict.revision + ' · 编辑人 #' + conflict.update_uid + ' · ' + conflict.update_time}
        description={<Space wrap>
          <Button onClick={() => {
            setDraft(conflict)
            setDirty(false)
            setConflict(undefined)
          }}>加载最新草稿</Button>
          <Button onClick={() => {
            const link = document.createElement('a')
            link.download = entity.api_name + '-draft.json'
            link.href = URL.createObjectURL(new Blob([JSON.stringify(draft)], { type: 'application/json' }))
            link.click()
            URL.revokeObjectURL(link.href)
          }}>导出本地副本</Button>
        </Space>} />}
      <Form component={false} disabled={busy}>
        <Tabs items={[
          { key: 'base', label: '基础信息', children: <>
            <Form.Item label="实体名称"><Input value={design.entity.name} maxLength={64}
              onChange={(event) => change({ entity: { ...design.entity, name: event.target.value } })} /></Form.Item>
            <Form.Item label="主标题"><Select value={design.entity.title_field}
              options={[{ value: 'title', label: '系统标题' }, ...enabled.map((field) => ({ value: field.field, label: field.label }))]}
              onChange={(title_field) => change({ entity: { ...design.entity, title_field } })} /></Form.Item>
            <Form.Item label="备注"><Input.TextArea maxLength={255} value={design.entity.remark}
              onChange={(event) => change({ entity: { ...design.entity, remark: event.target.value } })} /></Form.Item>
          </> },
          { key: 'fields', label: '字段与关系', children: <>
            <Button onClick={() => setEditing(null)}>添加草稿字段</Button>
            <Table rowKey="id" size="small" dataSource={design.fields} columns={[
              { title: '显示名称', dataIndex: 'label' }, { title: '编码', dataIndex: 'field' }, { title: '类型', dataIndex: 'type' },
              { title: '关联实体', render: (_, field) => design.relations.find((item) => item.field_id === field.id)?.target_entity_id || '—' },
              { title: '操作', render: (_, field) => field.is_system ? '系统字段' : <Space>
                <Button onClick={() => setEditing(field)}>编辑</Button>
                <Button onClick={() => change({ fields: design.fields.map((item) =>
                  item.id === field.id ? { ...item, status: item.status ? 0 : 1 } : item) })}>{field.status ? '停用' : '启用'}</Button>
              </Space> },
            ]} />
          </> },
          { key: 'layout', label: '布局', children: ['new', 'detail', 'list', 'mobile'].map((type, index) => {
            const layout = design.layouts.find((item) => item.layout_type === type)
            const columns: LayoutFieldDTO[] = type === 'list' ? listLayoutFields(layout, enabled) : layout?.schema_json?.fields || []
            return <Form.Item key={type} label={['新建', '详情', '列表', '手机'][index]}>
              <Select mode="multiple" placeholder="按显示顺序选择字段" value={columns.filter((item) => item.visible !== false).map((item) => item.field)}
                options={[{ value: 'title', label: '系统标题' }, ...enabled.map((field) => ({ value: field.field, label: field.label })), ...RECORD_SYSTEM_FIELDS.map(field => ({ value: field.field, label: field.label + '（只读）' }))]}
                onChange={(keys: string[]) => {
                  const next = { entity_id: entity.id, layout_type: type, name: type, is_default: true, ...layout,
                    schema_json: { ...layout?.schema_json, ...(type === 'list' ? { system_fields_configured: true } : {}), fields: keys.map((field) => ({
                      ...columns.find((item) => item.field === field), field, visible: true, width: columns.find(item => item.field === field)?.width || 'full',
                    })) } }
                  change({ layouts: layout ? design.layouts.map((item) => item === layout ? next : item) : [...design.layouts, next] })
                }} />
            </Form.Item>
          }) },
          { key: 'rules', label: '联动规则', children: <RuleDesigner mode="entity" rules={design.rules || []}
            fields={enabled.map((field) => ({ value: field.field, label: field.label, type: field.type,
              writable: !field.is_system && isFormEditableField(field) }))}
            onChange={(rules) => change({ rules })} /> },
          { key: 'access', label: '角色授权', children: <>
            <Alert type="warning" message="未配置任何角色时不限制角色访问。启用字段授权后，未授权的字段默认隐藏。" />
            <Select style={{ minWidth: 220 }} value={roleId} options={roles.map((role) => ({ value: role.id, label: role.name }))} onChange={setRoleId} />
            <Checkbox checked={design.entity.field_acl_enabled} onChange={(event) =>
              change({ entity: { ...design.entity, field_acl_enabled: event.target.checked } })}>启用字段授权</Checkbox>
            {roleId && <>
              <Form.Item label="实体权限">
                {Object.entries(actions).map(([action, label]) => <Checkbox key={action} checked={Boolean(selectedACL?.[action])}
                  onChange={(event) => change({ acls: [...design.acls.filter((acl) => acl.role_id !== roleId),
                    { ...selectedACL, entity_id: entity.id, role_id: roleId, [action]: event.target.checked }] })}>{label}</Checkbox>)}
              </Form.Item>
              {design.entity.field_acl_enabled && enabled.map((field) => <Form.Item key={field.id} label={field.label}>
                <Select value={design.field_acls.find((acl) => acl.role_id === roleId && acl.field_id === field.id)?.access || 'hidden'}
                  options={[{ value: 'hidden', label: '隐藏' }, { value: 'read', label: '只读' }, { value: 'edit', label: '编辑' }]}
                  onChange={(access) => change({ field_acls: [
                    ...design.field_acls.filter((acl) => acl.role_id !== roleId || acl.field_id !== field.id),
                    { entity_id: entity.id, field_id: field.id, role_id: roleId, access },
                  ] })} />
              </Form.Item>)}
            </>}
          </> },
        ]} />
      </Form>
      {editing !== undefined && <FieldEditor detail={design} editing={editing}
        onClose={() => setEditing(undefined)} onSaved={() => setEditing(undefined)}
        onDraft={(field, relation) => {
          const relations = design.relations.filter((item) => item.field_id !== field.id)
          change({
            fields: editing ? design.fields.map((item) => item.id === field.id ? field : item) : [...design.fields, field],
            relations: relation ? [...relations, relation] : relations,
          })
          setEditing(undefined)
        }} />}
    </Drawer>}
  </>
}
