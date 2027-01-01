import http from '../api/http'
import { suggestEntityName } from './entityNames'

/** 根据中文名称生成小写英文编码。 */
export interface DesignTranslation {
  code: string
}

/** 常见业务词本地即时翻译，其他中文由后台翻译。 */
export async function translateDesignText(value: string): Promise<DesignTranslation> {
  const text = value.trim()
  const code = suggestEntityName(text)
  if (code || !/[\p{Script=Han}]/u.test(text)) return { code }
  return http.post('/admin/entity-translation', { text })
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
