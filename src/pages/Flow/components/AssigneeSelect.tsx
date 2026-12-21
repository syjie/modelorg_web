import type { CSSProperties } from 'react'
import { Select } from 'antd'

import type { DeptOption, RoleDTO, UserOption } from '../../../api/system'
import type { FillAssignee, FillAssigneeType } from '../../../types/process'

export type AssigneeDirectory = {
  users: UserOption[]
  depts: DeptOption[]
  roles?: RoleDTO[]
}

interface AssigneeSelectProps {
  value?: FillAssignee[]
  onChange?: (value: FillAssignee[]) => void
  directory: AssigneeDirectory
  types?: FillAssigneeType[]
  disabled?: boolean
  placeholder?: string
  style?: CSSProperties
  ariaLabel?: string
}

const TYPE_LABELS: Record<FillAssigneeType, string> = {
  1: '成员',
  2: '角色',
  4: '部门',
}

const toKey = (item: Pick<FillAssignee, 'type' | 'targetId'>) => `${item.type}-${String(item.targetId)}`

const parseKey = (key: string): { type: FillAssigneeType; targetId: number | string } | null => {
  const separator = key.indexOf('-')
  if (separator <= 0) return null
  const type = Number(key.slice(0, separator)) as FillAssigneeType
  const rawId = key.slice(separator + 1)
  if (![1, 2, 4].includes(type) || !rawId) return null
  const numericId = Number(rawId)
  return {
    type,
    targetId: Number.isFinite(numericId) && String(numericId) === rawId ? numericId : rawId,
  }
}

/** 成员/角色/部门统一选择器，严格输出 FillAssignee 结构 */
export default function AssigneeSelect({
  value = [],
  onChange,
  directory,
  types = [1, 4],
  disabled,
  placeholder = '请选择成员或部门',
  style,
  ariaLabel,
}: AssigneeSelectProps) {
  const allowedTypes = Array.from(new Set(types))
  const userOptions = directory.users.map((user) => ({
    label: user.nickname || user.username,
    value: `1-${user.id}`,
  }))
  const roleOptions = (directory.roles || []).map((role) => ({
    label: role.name,
    value: `2-${role.id}`,
  }))
  const deptOptions = directory.depts.map((dept) => ({
    label: dept.name,
    value: `4-${dept.id}`,
  }))

  const options: Array<{ label: string; options: Array<{ label: string; value: string }> }> = []
  if (allowedTypes.includes(1)) {
    options.push({ label: '成员', options: userOptions })
  }
  if (allowedTypes.includes(2)) {
    options.push({ label: '角色', options: roleOptions })
  }
  if (allowedTypes.includes(4)) {
    options.push({ label: '部门', options: deptOptions })
  }

  const optionMap = new Map<string, FillAssignee>()
  options.forEach((group) => {
    group.options.forEach((option) => {
      const parsed = parseKey(option.value)
      if (parsed) {
        optionMap.set(option.value, {
          ...parsed,
          name: option.label,
        })
      }
    })
  })

  const selectedKeys: string[] = []
  const extraOptions: Array<{ label: string; value: string }> = []
  value.forEach((item) => {
    const key = toKey(item)
    selectedKeys.push(key)
    if (!optionMap.has(key)) {
      const displayName = item.name || `${TYPE_LABELS[item.type]} #${String(item.targetId)}`
      extraOptions.push({ label: displayName, value: key })
      optionMap.set(key, { ...item, name: displayName })
    }
  })

  const selectOptions = extraOptions.length
    ? [...options, { label: '已选对象', options: extraOptions }]
    : options

  return (
    <Select<string[]>
      mode="multiple"
      allowClear
      showSearch
      optionFilterProp="label"
      maxTagCount="responsive"
      disabled={disabled}
      value={selectedKeys}
      placeholder={placeholder}
      options={selectOptions}
      style={{ width: '100%', ...style }}
      aria-label={ariaLabel}
      onChange={(keys) => {
        const next = (keys || [])
          .map((key) => optionMap.get(key) || null)
          .filter((item): item is FillAssignee => Boolean(item))
        onChange?.(next)
      }}
    />
  )
}
