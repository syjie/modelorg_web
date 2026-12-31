import { useState } from 'react'
import { Button, Input, Modal, Select, Space, Table } from 'antd'
import type { EntityFieldOption } from '../../api/entity'

/** Shared searchable selector with an expanded paginated candidate view. */
export default function LookupField({ value, options, disabled, loading, placeholder, onSearch, onSelect, onMore, hasMore }: {
  value?: unknown; options: EntityFieldOption[]; disabled?: boolean; loading?: boolean; placeholder?: string
  onSearch?: (keyword: string) => void; onSelect: (value: string | undefined) => void
  onMore?: () => void; hasMore?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const select = (id: string | undefined) => { onSelect(id); setExpanded(false) }
  return <>
    <Select value={value == null || value === '' ? undefined : String(value)} options={options}
      onChange={select} disabled={disabled} loading={loading} allowClear showSearch filterOption={false}
      onSearch={onSearch} style={{ width: '100%' }} placeholder={placeholder}
      dropdownRender={onMore ? menu => <>{menu}<Button type="link" block onMouseDown={event => event.preventDefault()} onClick={() => { setExpanded(true); onSearch?.('') }}>查看更多</Button></> : undefined} />
    {expanded && <Modal title="选择关联记录" open width={640} footer={null} onCancel={() => setExpanded(false)}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Input.Search allowClear placeholder="搜索可见记录" onChange={event => onSearch?.(event.target.value)} />
        <Table size="small" rowKey="value" pagination={false} loading={loading} dataSource={options} scroll={{ y: 360 }} columns={[
          { title: '候选记录', dataIndex: 'label' },
          { title: '操作', width: 80, render: (_, option) => <Button type="link" onClick={() => select(option.value)}>选择</Button> },
        ]} />
        {hasMore && <Button block loading={loading} onClick={onMore}>加载下一页</Button>}
      </Space>
    </Modal>}
  </>
}
