import { useEffect, useMemo, useState } from 'react'
import { Cascader, Typography } from 'antd'
import { fetchRegions, type RegionOption } from '../../api/regions'

interface RegionNode { value: string; label: string; children?: RegionNode[] }
let cached: RegionOption[] | undefined
let loading: Promise<RegionOption[]> | undefined
function useRegions() {
  const [regions, setRegions] = useState(cached)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (cached) return
    let active = true
    loading ||= fetchRegions().then(result => { cached = result; return result }).finally(() => { loading = undefined })
    void loading.then(result => { if (active) setRegions(result) }, () => { if (active) setFailed(true) })
    return () => { active = false }
  }, [])
  return { regions, failed }
}
function buildTree(regions: RegionOption[], level: number): RegionNode[] {
  const children = new Map<string, RegionOption[]>()
  for (const option of regions) children.set(option.parent, [...(children.get(option.parent) || []), option])
  const visit = (parent: string): RegionNode[] => (children.get(parent) || []).flatMap(option => {
    if (option.level > level) return []
    let descendants = option.level < level ? visit(option.code) : []
    if (level === 2 && option.level === 1 && descendants.length > 0) descendants = [...descendants,
      ...(children.get(option.code) || []).filter(child => child.level === 3).map(child => ({ value: child.code, label: child.name }))]
    return [{ value: option.code, label: option.name, ...(descendants.length ? { children: descendants } : {}) }]
  })
  return visit('')
}
function findPath(nodes: RegionNode[], value: string): string[] | undefined {
  for (const node of nodes) {
    if (node.value === value) return [value]
    const child = node.children && findPath(node.children, value)
    if (child) return [node.value, ...child]
  }
}

export default function RegionField({ value, onChange, disabled, level }: {
  value?: unknown; onChange?: (value: unknown) => void; disabled?: boolean; level: number
}) {
  const { regions, failed } = useRegions()
  const options = useMemo(() => buildTree(regions || [], level), [regions, level])
  if (failed) return <Typography.Text type="danger">行政区划加载失败，请重新打开表单。</Typography.Text>
  return <Cascader options={options} value={value ? findPath(options, String(value)) : undefined}
    disabled={disabled || !regions} allowClear showSearch placeholder={regions ? '请选择行政区划' : '正在加载行政区划'}
    onChange={path => onChange?.(path?.length ? String(path[path.length - 1]) : undefined)} style={{ width: '100%' }} />
}

export function RegionValue({ value }: { value: unknown }) {
  const { regions } = useRegions()
  const options = useMemo(() => buildTree(regions || [], 3), [regions])
  const path = findPath(options, String(value))
  const byCode = new Map(regions?.map(option => [option.code, option.name]))
  return <span>{path ? path.map(code => byCode.get(code) || code).join(' / ') : String(value)}</span>
}
