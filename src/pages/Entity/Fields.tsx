import { Navigate, useParams, useSearchParams } from 'react-router-dom'

/** 保留旧字段收藏链接及定位、筛选参数，统一进入实体设计器。 */
export default function EntityFields() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const next = new URLSearchParams(params)
  next.set('tab', 'fields')
  return <Navigate replace to={`/admin/entities/${encodeURIComponent(id || '')}?${next}`} />
}
