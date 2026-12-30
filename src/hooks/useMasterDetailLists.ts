import { useCallback, useEffect, useState } from 'react'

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

  const reload = useCallback(async (): Promise<MasterDetailListDTO[]> => {
    if (!enabled || !entityId || !recordId) {
      setDetails([])
      setError('')
      return []
    }
    setLoading(true)
    setError('')
    try {
      const result = await fetchRecordDetails(entityId, recordId, {
        page: 1,
        limit: 200,
      })
      setDetails(result.details || [])
      return result.details || []
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '加载明细失败')
      return []
    } finally {
      setLoading(false)
    }
  }, [enabled, entityId, recordId, revision])

  useEffect(() => {
    void reload()
  }, [reload])

  return { details, setDetails, loading, error, reload }
}
