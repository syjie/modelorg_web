import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { EntityFieldDTO, EntityRelationDTO } from '../../api/entity'
import { fetchLookupCandidates } from '../../api/entity'
import type { RelationCandidatePageDTO } from '../../api/entity'
import { errorMessage } from '../../utils/error'
import type { OptionItem } from './useOptions'
import type { DesignRule } from '../../types/rules'
import { runtimeFieldType } from './types'

export interface LookupOptionsHandle {
  options: Record<number, OptionItem[]>
  loading: Record<number, boolean>
  error: Record<number, string>
  search: (fieldId: number, keyword: string) => Promise<void>
  more?: (fieldId: number) => Promise<void>
  hasMore?: Record<number, boolean>
  retry: (fieldId?: number) => void
  reset: () => void
}

export interface LookupOptionsScope {
  rules?: DesignRule[]
  identityUID?: number
  scopeKey?: string | number
  loadCandidates?: (
    field: EntityFieldDTO,
    relation: EntityRelationDTO,
    params: {
      page: number
      limit: number
      keyword?: string
      identityUID?: number
      sourceFields?: string[]
    },
  ) => Promise<RelationCandidatePageDTO>
}

const toOptions = (
  result: Awaited<ReturnType<typeof fetchLookupCandidates>>,
  fieldCode: string,
  displayFields: string[] = [],
): OptionItem[] => result.records.list
  .filter((row) => row.id != null)
  .map((row) => ({
    label: [
      [row[result.title_field], row.title, row[`${fieldCode}_title`], row.id].find(value => value != null && value !== ''),
      ...displayFields.filter(code => code !== result.title_field).map(code => row[code]),
    ].filter(value => value != null && value !== '').join(' · '),
    value: String(row.id),
    record: row,
  }))

// useLookupOptions 根据实体关联配置加载 lookup 字段的可选记录，并支持远程搜索。
export function useLookupOptions(
  fields: EntityFieldDTO[] | undefined,
  relations: EntityRelationDTO[] | undefined,
  scope?: LookupOptionsScope,
): LookupOptionsHandle {
  const [options, setOptions] = useState<Record<number, OptionItem[]>>({})
  const [loading, setLoading] = useState<Record<number, boolean>>({})
  const [error, setError] = useState<Record<number, string>>({})
  const [hasMore, setHasMore] = useState<Record<number, boolean>>({})
  const pages = useRef<Record<number, number>>({})
  const [reloadToken, setReloadToken] = useState(0)
  const requestIds = useRef<Record<number, number>>({})
  const keywords = useRef<Record<number, string>>({})
  const loadCandidatesRef = useRef(scope?.loadCandidates)
  loadCandidatesRef.current = scope?.loadCandidates
  const identityUID = scope?.identityUID
  const scopeKey = scope?.scopeKey
  const rules = scope?.rules
  const sources = useMemo(() => {
    const byField = new Map<string, Set<string>>()
    for (const rule of rules || []) {
      if (!rule.enabled) continue
      for (const action of [...(rule.then || []), ...(rule.else || [])]) {
        if (action.action !== 'fill_lookup' || !action.lookup_field || !action.source_field) continue
        const codes = byField.get(action.lookup_field) || new Set<string>()
        codes.add(action.source_field)
        byField.set(action.lookup_field, codes)
      }
    }
    return byField
  }, [rules])
  const pairs = useMemo(
    () => (fields || [])
      .filter((field) => runtimeFieldType(field) === 'lookup')
      .map((field) => ({
        field,
        relation: (relations || []).find((rel) => rel.field_id === field.id),
      }))
      .filter((item): item is { field: EntityFieldDTO; relation: EntityRelationDTO } => !!item.relation),
    [fields, relations],
  )

  const loadPair = useCallback(
    async (
      pair: { field: EntityFieldDTO; relation: EntityRelationDTO },
      keyword: string,
      page = 1,
    ) => {
      const fieldId = pair.field.id
      const requestId = (requestIds.current[fieldId] || 0) + 1
      requestIds.current[fieldId] = requestId
      keywords.current[fieldId] = keyword
      setLoading(current => ({ ...current, [fieldId]: true }))
      setError(current => {
        const next = { ...current }
        delete next[fieldId]
        return next
      })
      try {
        const params: {
          page: number
          limit: number
          keyword?: string
          identityUID?: number
          sourceFields?: string[]
        } = {
          page,
          limit: 50,
          keyword: keyword.trim() || undefined,
        }
        if (identityUID !== undefined) params.identityUID = identityUID
        const codes = sources.get(pair.field.field)
        if (codes) params.sourceFields = [...codes]
        const result = loadCandidatesRef.current
          ? await loadCandidatesRef.current(pair.field, pair.relation, params)
          : await fetchLookupCandidates(pair.field.entity_id, pair.relation.id, {
              page: params.page,
              limit: params.limit,
              keyword: params.keyword,
              source_fields: params.sourceFields?.join(','),
            })
        if (requestIds.current[fieldId] !== requestId) return
        const nextOptions = toOptions(result, pair.field.field, pair.relation.display_fields_json)
        pages.current[fieldId] = page
        setHasMore(current => ({ ...current, [fieldId]: page * params.limit < result.records.total }))
        setOptions(current => ({ ...current, [fieldId]: page === 1 ? nextOptions :
          Array.from(new Map([...(current[fieldId] || []), ...nextOptions].map(option => [option.value, option])).values()) }))
      } catch (loadError) {
        if (requestIds.current[fieldId] !== requestId) return
        const message = errorMessage(loadError, '关联候选加载失败')
        if (page === 1) setOptions((current) => ({ ...current, [fieldId]: [] }))
        setError((current) => ({ ...current, [fieldId]: message }))
      } finally {
        if (requestIds.current[fieldId] === requestId) {
          setLoading(current => ({ ...current, [fieldId]: false }))
        }
      }
    },
    [identityUID, sources],
  )

  useEffect(() => {
    keywords.current = {}
  }, [identityUID, scopeKey])

  useEffect(() => {
    setOptions({})
    setHasMore({}); pages.current = {}
    setLoading({})
    setError({})
    pairs.forEach(pair => {
      void loadPair(pair, keywords.current[pair.field.id] || '')
    })
    return () => {
      pairs.forEach(({ field }) => {
        requestIds.current[field.id] = (requestIds.current[field.id] || 0) + 1
      })
    }
  }, [loadPair, pairs, reloadToken, scopeKey])

  const search = useCallback(async (fieldId: number, keyword: string) => {
    const pair = pairs.find((item) => item.field.id === fieldId)
    if (!pair) return
    await loadPair(pair, keyword)
  }, [loadPair, pairs])

  const retry = useCallback((fieldId?: number) => {
    if (fieldId === undefined) {
      setReloadToken((token) => token + 1)
      return
    }
    const pair = pairs.find((item) => item.field.id === fieldId)
    if (!pair) return
    void loadPair(pair, keywords.current[fieldId] || '')
  }, [loadPair, pairs])

  const reset = useCallback(() => {
    pairs.forEach(({ field }) => {
      requestIds.current[field.id] = (requestIds.current[field.id] || 0) + 1
      keywords.current[field.id] = ''
    })
    setOptions({})
    setHasMore({}); pages.current = {}
    setLoading({})
    setError({})
  }, [pairs])

  const more = useCallback(async (fieldId: number) => {
    if (!hasMore[fieldId] || loading[fieldId]) return
    const pair = pairs.find(item => item.field.id === fieldId)
    if (pair) await loadPair(pair, keywords.current[fieldId] || '', (pages.current[fieldId] || 1) + 1)
  }, [hasMore, loading, pairs, loadPair])
  return { options, loading, error, search, more, hasMore, retry, reset }
}
