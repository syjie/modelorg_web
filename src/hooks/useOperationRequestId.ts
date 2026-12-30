import { useCallback, useRef } from 'react'

import { createMasterDetailRequestId } from '../utils/masterDetail'

/** 为相同提交内容复用 request_id，内容变化或提交成功后生成新标识。 */
export function useOperationRequestId() {
  const current = useRef<{ signature: string; requestId: string } | null>(null)

  const keyFor = useCallback((signature: string): string => {
    if (!current.current || current.current.signature !== signature) {
      current.current = {
        signature,
        requestId: createMasterDetailRequestId(),
      }
    }
    return current.current.requestId
  }, [])

  const reset = useCallback(() => {
    current.current = null
  }, [])

  return { keyFor, reset }
}
