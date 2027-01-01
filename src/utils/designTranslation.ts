import http from '../api/http'
import { suggestEntityName } from './entityNames'

/** 根据中文名称生成小写英文编码。 */
export interface DesignTranslation {
  code: string
}

// 在当前页面会话中复用相同文本的翻译结果及正在进行的请求。
const remoteTranslations = new Map<string, Promise<DesignTranslation>>()

/** 常见业务词本地即时翻译，其他中文由后台翻译。 */
export async function translateDesignText(value: string): Promise<DesignTranslation> {
  const text = value.trim()
  const code = suggestEntityName(text)
  if (code || !/[\p{Script=Han}]/u.test(text)) return { code }

  const cached = remoteTranslations.get(text)
  if (cached) return cached

  const request = http.post<unknown, DesignTranslation>('/admin/entity-translation', { text })
    .then(result => {
      if (!result.code) remoteTranslations.delete(text)
      return result
    })
    .catch(error => {
      remoteTranslations.delete(text)
      throw error
    })
  remoteTranslations.set(text, request)
  return request
}

/** 让自动建议避开已使用的标识符。 */
export function uniqueTranslationCode(code: string, used: Iterable<string>, max = 53): string {
  const occupied = new Set(used)
  let result = code.slice(0, max)
  for (let i = 2; occupied.has(result); i++) {
    const suffix = '_' + i
    result = code.slice(0, max - suffix.length).replace(/_+$/, '') + suffix
  }
  return result
}
