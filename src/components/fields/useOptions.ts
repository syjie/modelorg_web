import { useEffect, useState } from 'react'

import type { EntityFieldDTO } from '../../api/entity'
import { fetchDepts, fetchUsers } from '../../api/system'
import { fieldOptions } from './types'

export interface OptionItem {
  label: string
  value: string
}

// useFieldOptions 按字段类型加载选项：select/radio/checkbox 读 options_json；
// member 读用户、department 读部门；其余空数组。
export function useFieldOptions(field: EntityFieldDTO | undefined) {
  const [options, setOptions] = useState<OptionItem[]>([])
  useEffect(() => {
    if (!field) {
      setOptions([])
      return
    }
    if (field.type === 'select' || field.type === 'radio' || field.type === 'checkbox') {
      setOptions(fieldOptions(field))
      return
    }
    if (field.type === 'member') {
      fetchUsers()
        .then((r) => setOptions(r.list.map((u) => ({ label: `${u.nickname}(${u.username})`, value: String(u.id) }))))
        .catch(() => setOptions([]))
      return
    }
    if (field.type === 'department') {
      fetchDepts()
        .then((r) => setOptions(r.map((d) => ({ label: d.name, value: String(d.id) }))))
        .catch(() => setOptions([]))
      return
    }
    setOptions([])
  }, [field])
  return options
}
