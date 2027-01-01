import { App } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { translateDesignText, type DesignTranslation } from '../utils/designTranslation'
import { errorMessage } from '../utils/error'

/** 管理失焦翻译请求，丢弃过期请求并提供保存前的等待状态。 */
export function useDesignTranslation() {
  const { message } = App.useApp()
  const requests = useRef(new Map<string, symbol>())
  const [pending, setPending] = useState(0)
  useEffect(() => () => requests.current.clear(), [])

  const cancel = () => {
    requests.current.clear()
    setPending(0)
  }

  const run = async (key: string, source: string, apply: (result: DesignTranslation) => void) => {
    if (!source.trim()) return
    const token = Symbol(key)
    requests.current.set(key, token)
    setPending(requests.current.size)
    try {
      const result = await translateDesignText(source)
      if (requests.current.get(key) === token) apply(result)
    } catch (error) {
      if (requests.current.get(key) === token) message.warning(errorMessage(error, '自动翻译失败，请手动填写英文'))
    } finally {
      if (requests.current.get(key) === token) {
        requests.current.delete(key)
        setPending(requests.current.size)
      }
    }
  }

  return { pending, run, cancel }
}
