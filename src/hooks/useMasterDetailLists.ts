import { useCallback, useEffect, useRef, useState } from 'react'

import type { MasterDetailListDTO } from '../api/entity'
import { fetchRecordDetails } from '../api/entity'

/** 读取主记录的全部可访问明细列表，并暴露刷新方法。 */
export function useMasterDetailLists(
  entityId?: number,
  recordId?: number | null,
  enabled = true,
  revision?: string | number,
) {
  const [details, setDetails] = useState<MasterDetailListDTO[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(0)

  const reload = useCallback(async (): Promise<MasterDetailListDTO[]> => {
    const generation = ++request.current
    if (!enabled || !entityId || !recordId) {
      setDetails([])
      setError('')
      setLoading(false)
      return []
    }
    setLoading(true)
    setError('')
    try {
      const result = await fetchRecordDetails(entityId, recordId, {
        page: 1,
        limit: 200,
      })
      const details = await Promise.all((result.details || []).map(async detail => {
        const rows = new Map(detail.rows.map(row => [row.id, row]))
        const limit = detail.limit || 200
        const pages = Math.ceil(detail.total / limit)
        for (let page = 2; page <= pages && generation === request.current; page++) {
          const response = await fetchRecordDetails(entityId, recordId, {
            relation_id: detail.relation_id, page, limit,
          })
          const next = response.details.find(item => item.relation_id === detail.relation_id)
          if (!next) throw new Error('明细权限已变更，请重新加载')
          for (const row of next.rows) if (!rows.has(row.id)) rows.set(row.id, row)
        }
        return { ...detail, rows: [...rows.values()] }
      }))
      if (generation !== request.current) return []
      setDetails(details)
      return details
    } catch (cause) {
      if (generation === request.current) setError(cause instanceof Error ? cause.message : '加载明细失败')
      return []
    } finally {
      if (generation === request.current) setLoading(false)
    }
  }, [enabled, entityId, recordId, revision])

  useEffect(() => {
    void reload()
    return () => { request.current++ }
  }, [reload])

  return { details, setDetails, loading, error, reload }
}
