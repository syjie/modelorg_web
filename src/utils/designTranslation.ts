import http from '../api/http'
import { suggestEntityName } from './entityNames'

/** 设计名称的英文显示名和编码建议。 */
export interface DesignTranslation {
  text: string
  code: string
}

/** 常见业务词本地即时翻译，其他中文由后台翻译。 */
export async function translateDesignText(value: string): Promise<DesignTranslation> {
  const text = value.trim()
  const code = suggestEntityName(text)
  if (!/[\p{Script=Han}]/u.test(text)) {
    return { text, code }
  }
  if (code) {
    const english = code.replace(/_/g, ' ')
    return { text: english.charAt(0).toUpperCase() + english.slice(1), code }
  }
  return http.post('/admin/entity-translation', { text })
}

/** 读取翻译元数据中的字符串。 */
export function translatedLabel(labels: Record<string, unknown> | null | undefined, key = 'en'): string {
  const value = labels?.[key]
  return typeof value === 'string' ? value : ''
}

/** 让自动建议避开已使用的标识符。 */
export function uniqueTranslationCode(code: string, used: Iterable<string>, max = 53): string {
  const occupied = new Set(used)
  let result = code.slice(0, max)
  for (let i = 2; occupied.has(result); i++) {
    const suffix = '_' + i
    result = code.slice(0, max - suffix.length) + suffix
  }
  return result
}
