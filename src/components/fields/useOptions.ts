import { useEffect, useState } from 'react'

import type { EntityFieldDTO } from '../../api/entity'
import { fetchOrganizationFieldOptions } from '../../api/organizationFields'
import { fetchDepts, fetchUsers } from '../../api/system'
import { fieldOptions, type FieldOption, runtimeFieldType } from './types'

export type OptionItem = FieldOption

// useFieldOptions 按字段类型加载选项：选择类控件读 options_json；
// member 读用户、department 读部门；其余空数组。
export function useFieldOptions(field: EntityFieldDTO | undefined) {
  return useFieldOptionsState(field).options
}

/** 返回选项、加载错误与重试动作，供运行时控件明确展示失败。 */
export function useFieldOptionsState(field: EntityFieldDTO | undefined) {
  const [options, setOptions] = useState<OptionItem[]>([])
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!field) {
      setOptions([])
      setError('')
      return
    }
    let active = true
    setError('')
    const type = runtimeFieldType(field)
    if (
      type === 'select' ||
      type === 'radio' ||
      type === 'checkbox' ||
      type === 'imageRadio' ||
      type === 'imageCheckbox' ||
      type === 'cascader' ||
      type === 'dataSource'
    ) {
      setOptions(fieldOptions(field))
      return () => {
        active = false
      }
    }
    if (['member', 'department'].includes(field.type) && field.props_json?.designer_component === field.type) {
      if (field.id <= 0 || field.entity_id <= 0) { setOptions([]); return }
      fetchOrganizationFieldOptions(field.entity_id, field.id).then(result => {
        if (active) setOptions(result)
      }, () => { if (active) { setOptions([]); setError('组织候选加载失败') } })
      return () => { active = false }
    }
    if (field.type === 'member') {
      fetchUsers()
        .then((r) => {
          if (active) {
            setOptions(r.list.map((u) => ({ label: `${u.nickname}(${u.username})`, value: String(u.id) })))
          }
        })
        .catch(() => {
          if (active) {
            setOptions([])
            setError('用户选项加载失败')
          }
        })
      return () => {
        active = false
      }
    }
    if (field.type === 'department') {
      fetchDepts()
        .then((r) => {
          if (active) {
            setOptions(r.map((d) => ({ label: d.name, value: String(d.id) })))
          }
        })
        .catch(() => {
          if (active) {
            setOptions([])
            setError('部门选项加载失败')
          }
        })
      return () => {
        active = false
      }
    }
    setOptions([])
    return () => {
      active = false
    }
  }, [field, revision])
  return {
    options,
    error,
    retry: () => setRevision((value) => value + 1),
  }
}
