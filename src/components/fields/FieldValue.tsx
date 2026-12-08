import { Tag, Typography } from 'antd'

import type { EntityFieldDTO } from '../../api/entity'
import { fieldOptions } from './types'

const { Text } = Typography

// FieldValue 字段展示（列表单元格/详情共用）。
export default function FieldValue({ field, value }: { field: EntityFieldDTO; value?: any }) {
  if (value === undefined || value === null || value === '') {
    return <Text type="secondary">—</Text>
  }
  switch (field.type) {
    case 'switch':
      return value ? <Tag color="green">是</Tag> : <Tag>否</Tag>
    case 'select':
    case 'radio': {
      const hit = fieldOptions(field).find((o) => o.value === String(value))
      return <span>{hit?.label ?? value}</span>
    }
    case 'checkbox': {
      const hits = fieldOptions(field)
      const arr = Array.isArray(value) ? value : []
      return (
        <>
          {arr.map((v: string) => {
            const hit = hits.find((o) => o.value === String(v))
            return (
              <Tag key={String(v)}>
                {hit?.label ?? v}
              </Tag>
            )
          })}
        </>
      )
    }
    case 'member':
    case 'department':
    case 'region':
    case 'attachment': {
      const arr = Array.isArray(value) ? value : value ? [value] : []
      return (
        <>
          {arr.map((v: any, i: number) => (
            <Tag key={i}>{String(v)}</Tag>
          ))}
        </>
      )
    }
    case 'lookup':
      return <span>{value?.title ?? value}</span>
    case 'location': {
      const loc = typeof value === 'object' ? value : {}
      return (
        <span>
          {Number(loc.lng) || 0}, {Number(loc.lat) || 0}
        </span>
      )
    }
    case 'masterDetail':
      return <Tag color="blue">子表</Tag>
    default:
      return <span>{String(value)}</span>
  }
}
