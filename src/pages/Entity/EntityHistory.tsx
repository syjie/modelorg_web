import { useState } from 'react'
import { Alert, App, Button, Modal, Select, Space, Table } from 'antd'
import { compareEntityVersions, listEntityVersions, type DesignComparison, type DraftDesign, type EntityDraft, type EntityVersion } from '../../api/entityDraft'
import { errorMessage } from '../../utils/error'

function properties(design: DraftDesign) {
  const result = new Map<string, string>()
  const add = (prefix: string, value: object) => {
    for (const [key, item] of Object.entries(value)) {
      if (['id', 'entity_id', 'update_uid', 'create_uid', 'update_time', 'create_time', 'design_revision', 'version', 'published_version_id'].includes(key)) continue
      result.set(prefix + ' · ' + key, JSON.stringify(item, (_, child: unknown) =>
        child && typeof child === 'object' && !Array.isArray(child)
          ? Object.fromEntries(Object.entries(child).sort(([a], [b]) => a.localeCompare(b))) : child))
    }
  }
  add('基础设置', design.entity)
  design.fields.forEach(f => add('字段 ' + f.field, f))
  design.relations.forEach(r => add('关系 ' + r.field_id + ' → 目标实体', r))
  design.layouts.forEach(l => add('布局 ' + l.layout_type + ' #' + l.id, l))
  design.rules?.forEach(rule => add('规则 ' + rule.id, rule))
  design.acls.forEach(row => add('角色 ' + row.role_id, row))
  design.field_acls.forEach(row => add('角色 ' + row.role_id + ' 字段 ' + row.field_id, row))
  design.unique_rules.forEach(row => add('唯一约束 ' + row.id, row))
  return result
}

export function compareEntityDesigns(before: DraftDesign, after: DraftDesign) {
  const left = properties(before)
  const right = properties(after)
  return Array.from(new Set([...left.keys(), ...right.keys()])).filter(key => left.get(key) !== right.get(key))
    .map(key => ({ key, before: left.get(key) ?? '未配置', after: right.get(key) ?? '未配置' }))
}

function sourceLabel(source: string) {
  if (source === 'baseline') return '初始基线'
  if (source === 'online') return '线上基线'
  if (source === 'publish') return '普通发布'
  if (source === 'edit') return '手工编辑'
  if (source.startsWith('restore:')) return '恢复自 v' + source.slice('restore:'.length)
  return source
}

function resultLabel(result: string) {
  if (result === 'baseline') return '已建立基线'
  if (result === 'published') return '发布成功'
  return '草稿未发布'
}

function versionResult(source: string) {
  return source === 'baseline' || source === 'online' ? 'baseline' : 'published'
}

function showValue(value: unknown) {
  if (value === null || value === undefined) return '未配置'
  return typeof value === 'string' ? value : JSON.stringify(value)
}

export default function EntityHistory({ draft, disabled, restore }: {
  draft: EntityDraft
  disabled: boolean
  restore: (id: number) => Promise<void>
}) {
  const { message, modal } = App.useApp()
  const [versions, setVersions] = useState<EntityVersion[]>([])
  const [from, setFrom] = useState(0)
  const [to, setTo] = useState(0)
  const [comparison, setComparison] = useState<DesignComparison>()
  const [loading, setLoading] = useState(false)
  const loadComparison = async (left: number, right: number) => {
    setLoading(true)
    try { setComparison(await compareEntityVersions(draft.entity_id, left, right)) }
    catch (error) { message.error(errorMessage(error, '版本比较失败')) }
    finally { setLoading(false) }
  }
  const open = async () => {
    setLoading(true)
    try {
      const records = await listEntityVersions(draft.entity_id)
      setVersions(records)
      setFrom(draft.base_version_id)
      setTo(0)
      await loadComparison(draft.base_version_id, 0)
    } catch (error) { message.error(errorMessage(error, '加载版本失败')) }
    finally { setLoading(false) }
  }
  const options = versions.map(v => ({ value: v.id,
    label: 'v' + v.version_no + (v.id === draft.base_version_id ? ' 线上' : ' 历史') + ' · ' +
      sourceLabel(v.source) + ' · ' + resultLabel(versionResult(v.source)) + ' · #' + v.create_uid + ' · ' + v.create_time }))
  const source = versions.find(v => v.id === from)
  const rows = comparison?.items.map(item => ({
    ...item,
    before: showValue(item.before),
    after: showValue(item.after),
    modifier: '#' + item.modified_uid,
    time: item.modified_at,
    sourceText: sourceLabel(item.source),
    result: resultLabel(item.publish_result),
  })) || []
  return <>
    <Button loading={loading} onClick={() => void open()}>版本比较</Button>
    {source && <Modal open width={960} title="版本比较" onCancel={() => setVersions([])}
      okText="将左侧版本恢复为草稿" okButtonProps={{ disabled }} onOk={() => modal.confirm({
        title: '用 v' + source.version_no + ' 替换当前共享草稿？',
        content: '将保留线上权限、新增列和业务数据。恢复后请重新检查和发布。',
        onOk: async () => { setVersions([]); await restore(source.id) },
      })}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Select aria-label="左侧版本" style={{ width: '100%' }} value={from} onChange={value => { setFrom(value); void loadComparison(value, to) }} options={options} />
        <Select aria-label="右侧版本" style={{ width: '100%' }} value={to} onChange={value => { setTo(value); void loadComparison(from, value) }}
          options={[{ value: 0, label: '当前草稿 · 修订 ' + draft.revision }, ...options]} />
        <Alert type="info" message="恢复仅写入草稿，保留当前权限和已新增字段。布局数组按显示顺序比较。" />
        <Table size="small" rowKey="key" tableLayout="fixed"
          dataSource={rows}
          locale={{ emptyText: '两个设计相同' }} columns={[
            { title: '变更项', dataIndex: 'label', width: '22%' },
            { title: '左侧版本', dataIndex: 'before', render: showValue },
            { title: '右侧版本', dataIndex: 'after', render: showValue },
            { title: '修改人', dataIndex: 'modifier', width: 76 },
            { title: '时间', dataIndex: 'time', width: 170 },
            { title: '来源', dataIndex: 'sourceText', width: 110 },
            { title: '发布结果', dataIndex: 'result', width: 90 },
          ]} />
      </Space>
    </Modal>}
  </>
}
