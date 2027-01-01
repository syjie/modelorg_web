export type FormLayoutNodeType =
  | 'field'
  | 'grid'
  | 'group'
  | 'collapse'
  | 'tabs'
  | 'steps'
  | 'table'

type FormLayoutNodeBase = {
  id: string
  span?: number
  mobileSpan?: number
}

export type FormLayoutFieldNode = FormLayoutNodeBase & {
  type: 'field'
  field: string
}

export type FormLayoutGridNode = FormLayoutNodeBase & {
  type: 'grid'
  children: FormLayoutNode[]
}

export type FormLayoutReference = { lookup_field: string; source_field: string }
export type FormLayoutGroupNode = FormLayoutNodeBase & {
  type: 'group'
  title: string
  description?: string
  reference?: FormLayoutReference
  groupStyle?: 'card' | 'divider'
  noticeStyle?: 'plain' | 'info' | 'warning'
  children: FormLayoutNode[]
}

export type FormLayoutCollapseNode = FormLayoutNodeBase & {
  type: 'collapse'
  title: string
  defaultOpen: boolean
  children: FormLayoutNode[]
}

export type FormLayoutSection = {
  id: string
  title: string
  children: FormLayoutNode[]
}

export type FormLayoutTabsNode = FormLayoutNodeBase & {
  type: 'tabs'
  sections: FormLayoutSection[]
}

export type FormLayoutStepsNode = FormLayoutNodeBase & {
  type: 'steps'
  sections: FormLayoutSection[]
}

export type FormLayoutTableColumn = {
  id: string
  title: string
  width: number
  children: FormLayoutNode[]
}

export type FormLayoutTableNode = FormLayoutNodeBase & {
  type: 'table'
  columns: FormLayoutTableColumn[]
}

export type FormLayoutNode =
  | FormLayoutFieldNode
  | FormLayoutGridNode
  | FormLayoutGroupNode
  | FormLayoutCollapseNode
  | FormLayoutTabsNode
  | FormLayoutStepsNode
  | FormLayoutTableNode

export type FormLayoutLabelPosition = 'left' | 'right' | 'top'

export type FormLayoutDesktopSettings = {
  gap?: number
  labelPosition?: FormLayoutLabelPosition
  labelWidth?: number
}

export type FormLayoutMobileSettings = FormLayoutDesktopSettings & {
  columns?: number
}

export type FormLayoutDeviceSettings = {
  columns: number
  gap: number
  labelPosition: FormLayoutLabelPosition
  labelWidth: number
}

export type FormLayout = {
  version: 1
  nodes: FormLayoutNode[]
  desktop?: FormLayoutDesktopSettings
  mobile?: FormLayoutMobileSettings
}

export type FormLayoutParseResult = {
  layout: FormLayout | null
  issues: string[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

const integer = (value: unknown, min: number, max: number): number | null => {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null
}

const validSpan = (raw: Record<string, unknown>): number | undefined | null => {
  if (raw.span === undefined) return undefined
  return integer(raw.span, 1, 24)
}

const labelPositionValue = (value: unknown): FormLayoutLabelPosition | null => {
  const current = text(value)
  return current === 'left' || current === 'right' || current === 'top' ? current : null
}

export const parseFormLayout = (
  raw: unknown,
  allowedFields: Iterable<string>,
): FormLayoutParseResult => {
  if (raw === undefined || raw === null) return { layout: null, issues: [] }
  const issues: string[] = []
  if (!isRecord(raw)) return { layout: null, issues: ['布局必须是对象'] }
  if (raw.version !== 1) issues.push('布局版本仅支持 1')
  const rawNodes = raw.nodes
  if (!Array.isArray(rawNodes)) return { layout: null, issues: [...issues, '布局 nodes 必须是数组'] }
  if (issues.length > 0) return { layout: null, issues }

  let desktop: FormLayoutDesktopSettings | undefined
  if (raw.desktop !== undefined) {
    if (!isRecord(raw.desktop)) {
      issues.push('桌面布局设置必须是对象')
    } else {
      desktop = {}
      if (raw.desktop.gap !== undefined) {
        const gap = integer(raw.desktop.gap, 0, 48)
        if (gap === null) issues.push('桌面间距必须在 0 到 48 之间')
        else desktop.gap = gap
      }
      if (raw.desktop.labelPosition !== undefined) {
        const position = labelPositionValue(raw.desktop.labelPosition)
        if (!position) issues.push('桌面标题位置不合法')
        else desktop.labelPosition = position
      }
      if (raw.desktop.labelWidth !== undefined) {
        const width = integer(raw.desktop.labelWidth, 60, 240)
        if (width === null) issues.push('桌面标题宽度必须在 60 到 240 之间')
        else desktop.labelWidth = width
      }
    }
  }
  let mobile: FormLayoutMobileSettings | undefined
  let mobileColumns = 1
  if (raw.mobile !== undefined) {
    if (!isRecord(raw.mobile)) {
      issues.push('手机布局设置必须是对象')
    } else {
      mobile = {}
      if (raw.mobile.columns !== undefined) {
        const columns = integer(raw.mobile.columns, 1, 4)
        if (columns === null) issues.push('手机列数必须在 1 到 4 之间')
        else {
          mobile.columns = columns
          mobileColumns = columns
        }
      }
      if (raw.mobile.gap !== undefined) {
        const gap = integer(raw.mobile.gap, 0, 48)
        if (gap === null) issues.push('手机间距必须在 0 到 48 之间')
        else mobile.gap = gap
      }
      if (raw.mobile.labelPosition !== undefined) {
        const position = labelPositionValue(raw.mobile.labelPosition)
        if (!position) issues.push('手机标题位置不合法')
        else mobile.labelPosition = position
      }
      if (raw.mobile.labelWidth !== undefined) {
        const width = integer(raw.mobile.labelWidth, 60, 240)
        if (width === null) issues.push('手机标题宽度必须在 60 到 240 之间')
        else mobile.labelWidth = width
      }
    }
  }

  const allowed = new Set(allowedFields)
  const ids = new Set<string>()
  const boundFields = new Set<string>()
  let nodeCount = 0

  const parseNode = (value: unknown, depth: number): FormLayoutNode | null => {
    if (depth > 32) {
      issues.push('布局层级不能超过 32 层')
      return null
    }
    if (!isRecord(value)) {
      issues.push('布局节点必须是对象')
      return null
    }
    nodeCount += 1
    if (nodeCount > 2000) {
      issues.push('布局节点不能超过 2000 个')
      return null
    }
    const id = text(value.id)
    const type = text(value.type) as FormLayoutNodeType
    if (!id) issues.push('布局节点缺少 id')
    else if (ids.has(id)) issues.push(`布局标识 ${id} 重复`)
    else ids.add(id)
    const span = validSpan(value)
    if (span === null) issues.push(`布局节点 ${id || '(未命名)'} 的栅格宽度必须在 1 到 24 之间`)
    let mobileSpan: number | undefined
    if (value.mobileSpan !== undefined) {
      const parsed = integer(value.mobileSpan, 1, mobileColumns)
      if (parsed === null) {
        issues.push(
          `布局节点 ${id || '(未命名)'} 的手机宽度必须在 1 到 ${mobileColumns} 之间`,
        )
      } else {
        mobileSpan = parsed
      }
    }
    const base = {
      id,
      ...(typeof span === 'number' ? { span } : {}),
      ...(typeof mobileSpan === 'number' ? { mobileSpan } : {}),
    }

    if (type === 'field') {
      const field = text(value.field)
      if (!field) {
        issues.push(`布局节点 ${id || '(未命名)'} 缺少字段编码`)
      } else {
        if (!allowed.has(field)) issues.push(`布局引用了不存在的字段 ${field}`)
        if (boundFields.has(field)) issues.push(`字段 ${field} 在布局中重复绑定`)
        boundFields.add(field)
      }
      if (!id || !field || span === null ||
        (value.mobileSpan !== undefined && mobileSpan === undefined)) return null
      return { ...base, type, field }
    }

    const parseNodes = (items: unknown, path: string): FormLayoutNode[] => {
      if (!Array.isArray(items)) {
        issues.push(`${path} 的 children 必须是数组`)
        return []
      }
      return items
        .map((item) => parseNode(item, depth + 1))
        .filter((item): item is FormLayoutNode => Boolean(item))
    }

    if (type === 'grid') {
      const children = parseNodes(value.children, `栅格 ${id}`)
      return id && span !== null && (value.mobileSpan === undefined || mobileSpan !== undefined)
        ? { ...base, type, children }
        : null
    }
    if (type === 'group' || type === 'collapse') {
      const children = parseNodes(value.children, `${type} ${id}`)
      const title = text(value.title)
      if (!title) issues.push(`容器 ${id || '(未命名)'} 缺少标题`)
      const defaultOpen = value.defaultOpen
      if (type === 'collapse' && typeof defaultOpen !== 'boolean') {
        issues.push(`折叠面板 ${id || '(未命名)'} 的 defaultOpen 必须是布尔值`)
      }
      if (!id || !title || span === null ||
        (value.mobileSpan !== undefined && mobileSpan === undefined)) return null
      const reference = isRecord(value.reference) && typeof value.reference.lookup_field === 'string' && typeof value.reference.source_field === 'string'
        ? { lookup_field: value.reference.lookup_field, source_field: value.reference.source_field } : undefined
      return type === 'group'
        ? { ...base, type, title, children, ...(typeof value.description === 'string' ? { description: value.description } : {}), ...(reference ? { reference } : {}),
          ...(value.groupStyle === 'card' || value.groupStyle === 'divider' ? { groupStyle: value.groupStyle } : {}),
          ...(value.noticeStyle === 'plain' || value.noticeStyle === 'info' || value.noticeStyle === 'warning' ? { noticeStyle: value.noticeStyle } : {}) }
        : {
            ...base,
            type,
            title,
            defaultOpen: defaultOpen as boolean,
            children,
          }
    }

    const parseSections = (items: unknown, path: string): FormLayoutSection[] => {
      if (!Array.isArray(items) || items.length === 0) {
        issues.push(`${path} 至少需要一个分区`)
        return []
      }
      return items.flatMap((item, index) => {
        if (!isRecord(item)) {
          issues.push(`${path} 第 ${index + 1} 个分区必须是对象`)
          return []
        }
        const sectionId = text(item.id)
        const titleValue = text(item.title)
        if (!sectionId) issues.push(`${path} 第 ${index + 1} 个分区缺少 id`)
        else if (ids.has(sectionId)) issues.push(`布局标识 ${sectionId} 重复`)
        else ids.add(sectionId)
        if (!titleValue) issues.push(`${path} 第 ${index + 1} 个分区缺少标题`)
        const children = parseNodes(item.children, `${path}.${sectionId || index + 1}`)
        return sectionId && titleValue
          ? [{ id: sectionId, title: titleValue, children }]
          : []
      })
    }

    if (type === 'tabs' || type === 'steps') {
      const sections = parseSections(value.sections, type === 'tabs' ? '标签页' : '分步骤')
      return id && span !== null && (value.mobileSpan === undefined || mobileSpan !== undefined)
        ? { ...base, type, sections }
        : null
    }

    if (type === 'table') {
      if (!Array.isArray(value.columns) || value.columns.length === 0) {
        issues.push('表格布局至少需要一列')
        return null
      }
      const columns = value.columns.flatMap((item, index) => {
        if (!isRecord(item)) {
          issues.push(`表格第 ${index + 1} 列必须是对象`)
          return []
        }
        const columnId = text(item.id)
        const titleValue = text(item.title)
        const width = integer(item.width, 80, 800)
        if (!columnId) issues.push(`表格第 ${index + 1} 列缺少 id`)
        else if (ids.has(columnId)) issues.push(`布局标识 ${columnId} 重复`)
        else ids.add(columnId)
        if (!titleValue) issues.push(`表格第 ${index + 1} 列缺少标题`)
        if (width === null) issues.push(`表格第 ${index + 1} 列宽度必须在 80 到 800 之间`)
        const children = parseNodes(item.children, `表格列 ${columnId || index + 1}`)
        return columnId && titleValue && width !== null
          ? [{ id: columnId, title: titleValue, width, children }]
          : []
      })
      return id && span !== null && (value.mobileSpan === undefined || mobileSpan !== undefined)
        ? { ...base, type, columns }
        : null
    }

    issues.push(`不支持的布局节点类型 ${type || '(空)'}`)
    return null
  }

  const nodes = (rawNodes as unknown[])
    .map((item) => parseNode(item, 1))
    .filter((item): item is FormLayoutNode => Boolean(item))
  if (issues.length > 0) return { layout: null, issues }
  return {
    layout: {
      version: 1,
      nodes,
      ...(desktop ? { desktop } : {}),
      ...(mobile ? { mobile } : {}),
    },
    issues: [],
  }
}

/** 解析指定终端最终生效的列数、间距和标题样式。 */
export const getFormLayoutDeviceSettings = (
  layout: FormLayout | null,
  device: 'desktop' | 'mobile',
  fallback: Partial<FormLayoutDeviceSettings> = {},
): FormLayoutDeviceSettings => {
  const desktop = {
    columns: 24,
    gap: layout?.desktop?.gap ?? fallback.gap ?? 12,
    labelPosition: layout?.desktop?.labelPosition ?? fallback.labelPosition ?? 'left',
    labelWidth: layout?.desktop?.labelWidth ?? fallback.labelWidth ?? 120,
  }
  if (device === 'desktop') return desktop
  return {
    columns: layout?.mobile?.columns ?? 1,
    gap: layout?.mobile?.gap ?? desktop.gap,
    labelPosition: layout?.mobile?.labelPosition ?? desktop.labelPosition,
    labelWidth: layout?.mobile?.labelWidth ?? desktop.labelWidth,
  }
}

/** 更新桌面或手机布局设置，并在手机列数缩小时收敛节点的手机列宽。 */
export const updateFormLayoutSettings = (
  layout: FormLayout,
  patch: {
    desktop?: Partial<FormLayoutDesktopSettings>
    mobile?: Partial<FormLayoutMobileSettings>
  },
): FormLayout => {
  const desktop = patch.desktop
    ? { ...(layout.desktop || {}), ...patch.desktop }
    : layout.desktop
  const mobile = patch.mobile
    ? { ...(layout.mobile || {}), ...patch.mobile }
    : layout.mobile
  const mobileColumns = mobile?.columns ?? 1
  const visit = (nodes: FormLayoutNode[]): FormLayoutNode[] =>
    nodes.map((node) => {
      const mobileSpan = node.mobileSpan === undefined
        ? undefined
        : Math.max(1, Math.min(mobileColumns, node.mobileSpan))
      const next: FormLayoutNode = {
        ...node,
        ...(mobileSpan === undefined ? {} : { mobileSpan }),
      }
      if (next.type === 'field') return next
      if (next.type === 'tabs' || next.type === 'steps') {
        return {
          ...next,
          sections: next.sections.map((section) => ({
            ...section,
            children: visit(section.children),
          })),
        }
      }
      if (next.type === 'table') {
        return {
          ...next,
          columns: next.columns.map((column) => ({
            ...column,
            children: visit(column.children),
          })),
        }
      }
      return { ...next, children: visit(next.children) }
    })
  return {
    ...layout,
    nodes: visit(layout.nodes),
    ...(desktop ? { desktop } : {}),
    ...(mobile ? { mobile } : {}),
  }
}

export const createFormLayoutFromFields = (fields: Iterable<string>): FormLayout => ({
  version: 1,
  nodes: Array.from(new Set(fields)).map((field, index) => ({
    id: `layout_field_${index + 1}`,
    type: 'field',
    field,
  })),
})

export const collectLayoutFields = (layout: FormLayout | null): string[] => {
  if (!layout) return []
  const fields: string[] = []
  const walk = (nodes: FormLayoutNode[]) => {
    nodes.forEach((node) => {
      if (node.type === 'field') fields.push(node.field)
      else if (node.type === 'tabs' || node.type === 'steps') {
        node.sections.forEach((section) => walk(section.children))
      } else if (node.type === 'table') {
        node.columns.forEach((column) => walk(column.children))
      } else walk(node.children)
    })
  }
  walk(layout.nodes)
  return fields
}

export const updateLayoutNodeSpan = (
  layout: FormLayout,
  nodeId: string,
  span: number,
): FormLayout => {
  const normalized = Math.max(1, Math.min(24, Math.round(span)))
  const visit = (nodes: FormLayoutNode[]): FormLayoutNode[] =>
    nodes.map((node) => {
      if (node.id === nodeId) return { ...node, span: normalized }
      if (node.type === 'tabs' || node.type === 'steps') {
        return {
          ...node,
          sections: node.sections.map((section) => ({
            ...section,
            children: visit(section.children),
          })),
        }
      }
      if (node.type === 'table') {
        return {
          ...node,
          columns: node.columns.map((column) => ({
            ...column,
            children: visit(column.children),
          })),
        }
      }
      if (node.type === 'field') return node
      return { ...node, children: visit(node.children) }
    })
  return { ...layout, nodes: visit(layout.nodes) }
}

const removeNode = (
  nodes: FormLayoutNode[],
  nodeId: string,
): { nodes: FormLayoutNode[]; removed: FormLayoutNode | null } => {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]
    if (node.id === nodeId) {
      return {
        nodes: [...nodes.slice(0, index), ...nodes.slice(index + 1)],
        removed: node,
      }
    }
    if (node.type === 'tabs' || node.type === 'steps') {
      for (let sectionIndex = 0; sectionIndex < node.sections.length; sectionIndex += 1) {
        const result = removeNode(node.sections[sectionIndex].children, nodeId)
        if (!result.removed) continue
        const sections = node.sections.slice()
        sections[sectionIndex] = { ...sections[sectionIndex], children: result.nodes }
        return {
          nodes: [...nodes.slice(0, index), { ...node, sections }, ...nodes.slice(index + 1)],
          removed: result.removed,
        }
      }
    } else if (node.type === 'table') {
      for (let columnIndex = 0; columnIndex < node.columns.length; columnIndex += 1) {
        const result = removeNode(node.columns[columnIndex].children, nodeId)
        if (!result.removed) continue
        const columns = node.columns.slice()
        columns[columnIndex] = { ...columns[columnIndex], children: result.nodes }
        return {
          nodes: [...nodes.slice(0, index), { ...node, columns }, ...nodes.slice(index + 1)],
          removed: result.removed,
        }
      }
    } else if (node.type !== 'field') {
      const result = removeNode(node.children, nodeId)
      if (result.removed) {
        return {
          nodes: [
            ...nodes.slice(0, index),
            { ...node, children: result.nodes },
            ...nodes.slice(index + 1),
          ],
          removed: result.removed,
        }
      }
    }
  }
  return { nodes, removed: null }
}

const insertBeforeNode = (
  nodes: FormLayoutNode[],
  targetId: string,
  source: FormLayoutNode,
): FormLayoutNode[] | null => {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]
    if (node.id === targetId) {
      return [...nodes.slice(0, index), source, node, ...nodes.slice(index + 1)]
    }
    if (node.type === 'tabs' || node.type === 'steps') {
      for (let sectionIndex = 0; sectionIndex < node.sections.length; sectionIndex += 1) {
        const children = insertBeforeNode(
          node.sections[sectionIndex].children,
          targetId,
          source,
        )
        if (!children) continue
        const sections = node.sections.slice()
        sections[sectionIndex] = { ...sections[sectionIndex], children }
        return [...nodes.slice(0, index), { ...node, sections }, ...nodes.slice(index + 1)]
      }
    } else if (node.type === 'table') {
      for (let columnIndex = 0; columnIndex < node.columns.length; columnIndex += 1) {
        const children = insertBeforeNode(
          node.columns[columnIndex].children,
          targetId,
          source,
        )
        if (!children) continue
        const columns = node.columns.slice()
        columns[columnIndex] = { ...columns[columnIndex], children }
        return [...nodes.slice(0, index), { ...node, columns }, ...nodes.slice(index + 1)]
      }
    } else if (node.type !== 'field') {
      const children = insertBeforeNode(node.children, targetId, source)
      if (children) {
        return [...nodes.slice(0, index), { ...node, children }, ...nodes.slice(index + 1)]
      }
    }
  }
  return null
}

const containsNode = (node: FormLayoutNode, targetId: string): boolean => {
  if (node.id === targetId) return true
  if (node.type === 'tabs' || node.type === 'steps') {
    return node.sections.some((section) =>
      section.id === targetId || section.children.some((item) => containsNode(item, targetId)),
    )
  }
  if (node.type === 'table') {
    return node.columns.some((column) =>
      column.id === targetId || column.children.some((item) => containsNode(item, targetId)),
    )
  }
  if (node.type === 'field') return false
  return node.children.some((item) => containsNode(item, targetId))
}

export const moveLayoutNodeBefore = (
  layout: FormLayout,
  sourceId: string,
  targetId: string,
): FormLayout => {
  if (sourceId === targetId) return layout
  const source = removeNode(layout.nodes, sourceId)
  if (!source.removed || containsNode(source.removed, targetId)) return layout
  const inserted = insertBeforeNode(source.nodes, targetId, source.removed)
  return inserted ? { ...layout, nodes: inserted } : layout
}

const appendToContainer = (
  nodes: FormLayoutNode[],
  containerId: string,
  node: FormLayoutNode,
): FormLayoutNode[] =>
  nodes.map((item) => {
    if (item.id === containerId) {
      if (item.type === 'tabs' || item.type === 'steps') {
        if (!item.sections.length) return item
        const sections = item.sections.slice()
        sections[0] = {
          ...sections[0],
          children: [...sections[0].children, node],
        }
        return { ...item, sections }
      }
      if (item.type === 'table') {
        if (!item.columns.length) return item
        const columns = item.columns.slice()
        columns[0] = {
          ...columns[0],
          children: [...columns[0].children, node],
        }
        return { ...item, columns }
      }
      if (item.type === 'field') return item
      return { ...item, children: [...item.children, node] }
    }
    if (item.type === 'tabs' || item.type === 'steps') {
      return {
        ...item,
        sections: item.sections.map((section) =>
          section.id === containerId
            ? { ...section, children: [...section.children, node] }
            : {
                ...section,
                children: appendToContainer(section.children, containerId, node),
              },
        ),
      }
    }
    if (item.type === 'table') {
      return {
        ...item,
        columns: item.columns.map((column) =>
          column.id === containerId
            ? { ...column, children: [...column.children, node] }
            : {
                ...column,
                children: appendToContainer(column.children, containerId, node),
              },
        ),
      }
    }
    if (item.type === 'field') return item
    return { ...item, children: appendToContainer(item.children, containerId, node) }
  })

export const insertLayoutNode = (
  layout: FormLayout,
  node: FormLayoutNode,
  containerId?: string | null,
): FormLayout => {
  if (collectNodeIds(layout).has(node.id)) return layout
  if (!containerId) return { ...layout, nodes: [...layout.nodes, node] }
  return { ...layout, nodes: appendToContainer(layout.nodes, containerId, node) }
}

export const moveLayoutNodeToContainer = (
  layout: FormLayout,
  sourceId: string,
  containerId: string | null,
): FormLayout => {
  if (containerId !== null && !collectNodeIds(layout).has(containerId)) return layout
  const source = removeNode(layout.nodes, sourceId)
  if (!source.removed) return layout
  if (containerId === null) {
    return { ...layout, nodes: [...source.nodes, source.removed] }
  }
  if (containsNode(source.removed, containerId)) return layout
  const nodes = appendToContainer(source.nodes, containerId, source.removed)
  return collectNodeIds({ ...layout, nodes }).has(sourceId)
    ? { ...layout, nodes }
    : layout
}

const dissolveNode = (node: FormLayoutNode): FormLayoutNode[] => {
  if (node.type === 'field') return []
  if (node.type === 'tabs' || node.type === 'steps') {
    return node.sections.flatMap((section) => section.children)
  }
  if (node.type === 'table') {
    return node.columns.flatMap((column) => column.children)
  }
  return node.children
}

export const dissolveLayoutNode = (layout: FormLayout, nodeId: string): FormLayout => {
  const visit = (nodes: FormLayoutNode[]): FormLayoutNode[] =>
    nodes.flatMap((node) => {
      if (node.id === nodeId) return dissolveNode(node)
      if (node.type === 'tabs' || node.type === 'steps') {
        return [{
          ...node,
          sections: node.sections.map((section) => ({
            ...section,
            children: visit(section.children),
          })),
        }]
      }
      if (node.type === 'table') {
        return [{
          ...node,
          columns: node.columns.map((column) => ({
            ...column,
            children: visit(column.children),
          })),
        }]
      }
      if (node.type === 'field') return [node]
      return [{ ...node, children: visit(node.children) }]
    })
  return { ...layout, nodes: visit(layout.nodes) }
}

const mapFieldReference = (
  nodes: FormLayoutNode[],
  mapper: (node: FormLayoutNode) => FormLayoutNode[],
): FormLayoutNode[] =>
  nodes.flatMap((node) => {
    if (node.type === 'tabs' || node.type === 'steps') {
      return [{
        ...node,
        sections: node.sections.map((section) => ({
          ...section,
          children: mapFieldReference(section.children, mapper),
        })),
      }]
    }
    if (node.type === 'table') {
      return [{
        ...node,
        columns: node.columns.map((column) => ({
          ...column,
          children: mapFieldReference(column.children, mapper),
        })),
      }]
    }
    if (node.type === 'field') return mapper(node)
    return mapper({ ...node, children: mapFieldReference(node.children, mapper) })
  })

export const removeLayoutField = (layout: FormLayout, field: string): FormLayout => ({
  ...layout,
  nodes: mapFieldReference(layout.nodes, (node) =>
    node.type === 'field' && node.field === field ? [] : [node],
  ),
})

export const renameLayoutField = (
  layout: FormLayout,
  oldField: string,
  newField: string,
): FormLayout => ({
  ...layout,
  nodes: mapFieldReference(layout.nodes, (node) =>
    node.type === 'field' && node.field === oldField ? [{ ...node, field: newField }]
      : node.type === 'group' && node.reference?.lookup_field === oldField
        ? [{ ...node, reference: { ...node.reference, lookup_field: newField } }] : [node],
  ),
})

export const duplicateLayoutField = (
  layout: FormLayout,
  oldField: string,
  nextId: string,
  newField: string,
): FormLayout => {
  const visit = (nodes: FormLayoutNode[]): FormLayoutNode[] => {
    const result: FormLayoutNode[] = []
    nodes.forEach((node) => {
      if (node.type === 'tabs' || node.type === 'steps') {
        result.push({
          ...node,
          sections: node.sections.map((section) => ({
            ...section,
            children: visit(section.children),
          })),
        })
        return
      }
      if (node.type === 'table') {
        result.push({
          ...node,
          columns: node.columns.map((column) => ({
            ...column,
            children: visit(column.children),
          })),
        })
        return
      }
      if (node.type === 'field') {
        result.push(node)
        if (node.field === oldField) {
          result.push({
            id: nextId,
            type: 'field',
            field: newField,
            ...(node.span === undefined ? {} : { span: node.span }),
          })
        }
        return
      }
      result.push({ ...node, children: visit(node.children) })
    })
    return result
  }
  return { ...layout, nodes: visit(layout.nodes) }
}

/** 按字段映射复制布局绑定，并为所有副本生成新的唯一节点标识。 */
export const duplicateLayoutFields = (
  layout: FormLayout,
  fieldMap: ReadonlyMap<string, string>,
  createNodeId: () => string,
): FormLayout => {
  if (fieldMap.size === 0) return layout
  const visit = (nodes: FormLayoutNode[]): FormLayoutNode[] => {
    const result: FormLayoutNode[] = []
    nodes.forEach((node) => {
      if (node.type === 'tabs' || node.type === 'steps') {
        result.push({
          ...node,
          sections: node.sections.map((section) => ({
            ...section,
            children: visit(section.children),
          })),
        })
        return
      }
      if (node.type === 'table') {
        result.push({
          ...node,
          columns: node.columns.map((column) => ({
            ...column,
            children: visit(column.children),
          })),
        })
        return
      }
      if (node.type !== 'field') {
        result.push({ ...node, children: visit(node.children) })
        return
      }
      const nextField = fieldMap.get(node.field)
      result.push(node)
      if (nextField) {
        result.push({
          ...node,
          id: createNodeId(),
          field: nextField,
        })
      }
    })
    return result
  }
  return { ...layout, nodes: visit(layout.nodes) }
}

/** 查找指定布局节点。 */
export const findLayoutNode = (
  layout: FormLayout,
  nodeId: string,
): FormLayoutNode | null => {
  const visit = (nodes: FormLayoutNode[]): FormLayoutNode | null => {
    for (const node of nodes) {
      if (node.id === nodeId) return node
      if (node.type === 'tabs' || node.type === 'steps') {
        for (const section of node.sections) {
          const found = visit(section.children)
          if (found) return found
        }
      } else if (node.type === 'table') {
        for (const column of node.columns) {
          const found = visit(column.children)
          if (found) return found
        }
      } else if (node.type !== 'field') {
        const found = visit(node.children)
        if (found) return found
      }
    }
    return null
  }
  return visit(layout.nodes)
}

/** 按字段编码查找字段布局节点。 */
export const findLayoutNodeByField = (
  layout: FormLayout,
  field: string,
): FormLayoutNode | null => {
  const visit = (nodes: FormLayoutNode[]): FormLayoutNode | null => {
    for (const node of nodes) {
      if (node.type === 'field' && node.field === field) return node
      if (node.type === 'tabs' || node.type === 'steps') {
        for (const section of node.sections) {
          const found = visit(section.children)
          if (found) return found
        }
      } else if (node.type === 'table') {
        for (const column of node.columns) {
          const found = visit(column.children)
          if (found) return found
        }
      } else if (node.type !== 'field') {
        const found = visit(node.children)
        if (found) return found
      }
    }
    return null
  }
  return visit(layout.nodes)
}

/** 更新指定布局节点并返回新布局。 */
export const updateLayoutNode = (
  layout: FormLayout,
  nodeId: string,
  update: (node: FormLayoutNode) => FormLayoutNode,
): FormLayout => {
  const visit = (nodes: FormLayoutNode[]): FormLayoutNode[] =>
    nodes.map((node) => {
      if (node.id === nodeId) return update(node)
      if (node.type === 'tabs' || node.type === 'steps') {
        return {
          ...node,
          sections: node.sections.map((section) => ({
            ...section,
            children: visit(section.children),
          })),
        }
      }
      if (node.type === 'table') {
        return {
          ...node,
          columns: node.columns.map((column) => ({
            ...column,
            children: visit(column.children),
          })),
        }
      }
      if (node.type === 'field') return node
      return { ...node, children: visit(node.children) }
    })
  return { ...layout, nodes: visit(layout.nodes) }
}

export const collectNodeIds = (layout: FormLayout | null): Set<string> => {
  const ids = new Set<string>()
  if (!layout) return ids
  const visit = (nodes: FormLayoutNode[]) => {
    nodes.forEach((node) => {
      ids.add(node.id)
      if (node.type === 'tabs' || node.type === 'steps') {
        node.sections.forEach((section) => {
          ids.add(section.id)
          visit(section.children)
        })
      } else if (node.type === 'table') {
        node.columns.forEach((column) => {
          ids.add(column.id)
          visit(column.children)
        })
      } else if (node.type !== 'field') {
        visit(node.children)
      }
    })
  }
  visit(layout.nodes)
  return ids
}

export const createLayoutNodeId = (
  layout: FormLayout | null,
  prefix: string,
): string => {
  const ids = collectNodeIds(layout)
  let index = ids.size + 1
  while (ids.has(`${prefix}_${index}`)) index += 1
  return `${prefix}_${index}`
}

export const createLayoutContainerNode = (
  type: Exclude<FormLayoutNodeType, 'field'>,
  layout: FormLayout | null,
): FormLayoutNode => {
  const id = createLayoutNodeId(layout, `layout_${type}`)
  if (type === 'grid') return { id, type, children: [] }
  if (type === 'group') {
    return {
      id,
      type,
      title: '新分组',
      children: [],
    }
  }
  if (type === 'collapse') {
    return {
      id,
      type,
      title: '新折叠面板',
      defaultOpen: true,
      children: [],
    }
  }
  if (type === 'tabs' || type === 'steps') {
    return {
      id,
      type,
      sections: [
        { id: `${id}_section_1`, title: type === 'tabs' ? '标签 1' : '第一步', children: [] },
        { id: `${id}_section_2`, title: type === 'tabs' ? '标签 2' : '第二步', children: [] },
      ],
    }
  }
  return {
    id,
    type,
    columns: [
      { id: `${id}_col_1`, title: '列 1', width: 240, children: [] },
      { id: `${id}_col_2`, title: '列 2', width: 240, children: [] },
    ],
  }
}
