import type { MenuDTO } from '../../api/system'

export interface SelectOption {
  value: number
  label: string
}

interface DeptLike {
  id: number
  name: string
  parent_id: number
  sort?: number
}

export interface MenuSelectNode {
  value: number
  title: string
  children?: MenuSelectNode[]
}

export interface MenuCheckNode {
  key: number
  title: string
  children?: MenuCheckNode[]
}

// buildDeptSelectOptions 将部门平铺列表按父子关系展开为带层级缩进的下拉项，
// 传入 excludeId 时同时排除该部门及其全部后代，避免上级指向自身或环。
export function buildDeptSelectOptions(depts: DeptLike[], excludeId?: number): SelectOption[] {
  const excluded = new Set<number>()
  if (excludeId != null) {
    const collect = (id: number) => {
      excluded.add(id)
      for (const dept of depts) {
        if (dept.parent_id === id) {
          collect(dept.id)
        }
      }
    }
    collect(excludeId)
  }

  const childrenMap = new Map<number, DeptLike[]>()
  for (const dept of depts) {
    const parent = dept.parent_id || 0
    const siblings = childrenMap.get(parent)
    if (siblings) {
      siblings.push(dept)
    } else {
      childrenMap.set(parent, [dept])
    }
  }

  const options: SelectOption[] = []
  const visited = new Set<number>()
  const walk = (parentId: number, depth: number) => {
    const children = (childrenMap.get(parentId) ?? [])
      .slice()
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id)
    for (const dept of children) {
      if (visited.has(dept.id)) {
        continue
      }
      visited.add(dept.id)
      if (!excluded.has(dept.id)) {
        options.push({
          value: dept.id,
          label: `${'　'.repeat(depth)}${depth > 0 ? '└ ' : ''}${dept.name}`,
        })
      }
      walk(dept.id, depth + 1)
    }
  }
  walk(0, 0)

  // 父级缺失的部门也补充展示，避免异常数据下无法选择。
  for (const dept of depts) {
    if (!visited.has(dept.id) && !excluded.has(dept.id)) {
      options.push({ value: dept.id, label: dept.name })
    }
  }
  return options
}

// collectMenuIds 收集菜单树全部节点 id，用于表格/授权树默认展开。
export function collectMenuIds(menus: MenuDTO[]): number[] {
  const ids: number[] = []
  const walk = (nodes: MenuDTO[]) => {
    for (const node of nodes) {
      ids.push(node.id)
      if (node.children?.length) {
        walk(node.children)
      }
    }
  }
  walk(menus)
  return ids
}

// toMenuCheckTreeData 将菜单树转为 antd Tree 数据；excludeId 会连同其子树一并排除。
export function toMenuCheckTreeData(menus: MenuDTO[], excludeId?: number): MenuCheckNode[] {
  return menus
    .filter((node) => node.id !== excludeId)
    .map((node) => ({
      key: node.id,
      title: node.target_type === 'button' ? `${node.title}（按钮）` : node.title,
      children: node.children?.length ? toMenuCheckTreeData(node.children, excludeId) : undefined,
    }))
}

// toMenuSelectTreeData 将菜单树转为 TreeSelect 数据；excludeId 会连同其子树一并排除。
export function toMenuSelectTreeData(menus: MenuDTO[], excludeId?: number): MenuSelectNode[] {
  return menus
    .filter((node) => node.id !== excludeId)
    .map((node) => ({
      value: node.id,
      title: node.title,
      children: node.children?.length ? toMenuSelectTreeData(node.children, excludeId) : undefined,
    }))
}

// normalizeMenuTree 清理空 children，避免树表在叶子节点渲染展开图标。
export function normalizeMenuTree(menus: MenuDTO[]): MenuDTO[] {
  return menus.map((node) => ({
    ...node,
    children: node.children?.length ? normalizeMenuTree(node.children) : undefined,
  }))
}
