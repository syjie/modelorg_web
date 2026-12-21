import { useEffect, useState } from 'react'

import type { EntityFieldDTO, EntityRelationDTO } from '../../api/entity'
import { fetchRecords } from '../../api/entity'
import type { OptionItem } from './useOptions'

// useLookupOptions 根据实体关联配置加载 lookup 字段的可选记录（失败时静默降级为空选项）。
export function useLookupOptions(
  fields: EntityFieldDTO[] | undefined,
  relations: EntityRelationDTO[] | undefined,
): Record<number, OptionItem[]> {
  const [options, setOptions] = useState<Record<number, OptionItem[]>>({})

  useEffect(() => {
    let cancelled = false
    const pairs = (fields || [])
      .filter((field) => field.type === 'lookup')
      .map((field) => ({
        field,
        relation: (relations || []).find((rel) => rel.field_id === field.id),
      }))
      .filter((item): item is { field: EntityFieldDTO; relation: EntityRelationDTO } => !!item.relation)

    if (pairs.length === 0) {
      setOptions({})
      return
    }

    Promise.all(
      pairs.map(async ({ field, relation }) => {
        try {
          const result = await fetchRecords(relation.target_entity_id, {
            page: 1,
            limit: 100,
            sort: '-update_time',
          })
          const list: OptionItem[] = result.list
            .filter((row) => row.id != null)
            .map((row) => ({
              label: String(row.title || row[`${field.field}_title`] || row.id),
              value: String(row.id),
            }))
          return [field.id, list] as const
        } catch {
          return [field.id, []] as const
        }
      }),
    ).then((entries) => {
      if (!cancelled) {
        setOptions(Object.fromEntries(entries))
      }
    })

    return () => {
      cancelled = true
    }
  }, [fields, relations])

  return options
}
