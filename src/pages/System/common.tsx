import { Tag } from 'antd'

import type { SystemStatus } from '../../api/system'

export const STATUS_OPTIONS: Array<{ value: SystemStatus; label: string }> = [
  { value: 1, label: '启用' },
  { value: 0, label: '停用' },
]

// StatusTag 渲染系统管理的启用/停用状态标签（1 启用，0 停用）。
export function StatusTag({ status }: { status: SystemStatus }) {
  return status === 1 ? (
    <Tag className="v-tag v-tag-green">启用</Tag>
  ) : (
    <Tag className="v-tag v-tag-orange">停用</Tag>
  )
}
