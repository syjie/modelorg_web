import { useState } from 'react'
import { Form, Modal, Select, Space } from 'antd'
import type { EntityFieldDTO } from '../../api/entity'
import { isComputedField } from '../../components/fields/types'

export interface LookupProjection { source: string; mode: 'reference' | 'copy'; target?: string }
export function lookupScalar(field: EntityFieldDTO) {
  return field.status === 1 && !field.is_system && !field.props_json?.multiple &&
    ['input', 'textarea', 'richtext', 'number', 'date', 'datetime', 'time', 'select', 'radio', 'switch', 'serial', 'region', 'member', 'department', 'dataSource'].includes(field.type)
}
export function lookupCopyCompatible(source: EntityFieldDTO, target: EntityFieldDTO) {
  return lookupScalar(target) && !isComputedField(target) && target.type !== 'serial' &&
    (source.type === target.type || ['input', 'textarea'].includes(target.type) && ['input', 'textarea', 'serial'].includes(source.type))
}

export default function LookupProjectionDialog({ sources, targets, existingTargets, child, onClose, onAdd }: {
  sources: EntityFieldDTO[]; targets: EntityFieldDTO[]; existingTargets: string[]; child: boolean
  onClose: () => void; onAdd: (projections: LookupProjection[]) => void
}) {
  const [items, setItems] = useState<LookupProjection[]>([])
  return <Modal title="添加带出字段" open onCancel={onClose} onOk={() => onAdd(items)}
    okButtonProps={{ disabled: !items.length }}>
    <Form layout="vertical">
      <Form.Item label="来源字段">
        <Select mode="multiple" showSearch optionFilterProp="label" value={items.map(item => item.source)}
          options={sources.filter(lookupScalar).map(field => ({ value: field.field, label: field.label }))}
          onChange={codes => setItems(codes.map((source: string) => items.find(item => item.source === source) || { source, mode: 'copy' }))} />
      </Form.Item>
      {items.map(item => {
        const source = sources.find(field => field.field === item.source)!
        const used = new Set([...existingTargets, ...items.filter(other => other.source !== item.source && other.target).map(other => other.target!)])
        const choices = targets.filter(field => lookupCopyCompatible(source, field) && (!used.has(field.field) || item.target === field.field))
        return <Form.Item key={item.source} label={source.label}>
          <Space wrap>
            <Select value={item.mode} options={[{ value: 'copy', label: '复制到当前记录' }, ...(!child ? [{ value: 'reference', label: '实时引用' }] : [])]}
              onChange={mode => setItems(current => current.map(value => value.source === item.source ? { ...value, mode, target: undefined } : value))} />
            {item.mode === 'copy' && <Select style={{ minWidth: 160 }} value={item.target || 'new'} options={[{ value: 'new', label: '新建字段' }, ...choices.map(field => ({ value: field.field, label: field.label }))]}
              onChange={target => setItems(current => current.map(value => value.source === item.source ? { ...value, target: target === 'new' ? undefined : target } : value))} />}
          </Space>
        </Form.Item>
      })}
    </Form>
  </Modal>
}
