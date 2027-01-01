import { useMemo, useState, type DragEvent, type HTMLAttributes } from 'react'
import { App } from 'antd'

import { reorderMenus, type MenuDTO } from '../api/system'
import { errorMessage } from '../utils/error'

/** 在同级菜单内拖拽排序，所有页面均保存同一份完整兄弟节点顺序。 */
export function useMenuSort(menus: MenuDTO[], onSaved: () => Promise<unknown>, enabled = true) {
  const { message } = App.useApp()
  const [sourceId, setSourceId] = useState<number>()
  const [dropTarget, setDropTarget] = useState<{ id: number; after: boolean }>()
  const [saving, setSaving] = useState(false)
  const { byId, siblings } = useMemo(() => {
    const byId = new Map<number, MenuDTO>()
    const siblings = new Map<number, MenuDTO[]>()
    const visit = (nodes: MenuDTO[], parentId: number) => {
      siblings.set(parentId, nodes)
      nodes.forEach(node => {
        byId.set(node.id, node)
        if (node.children?.length) visit(node.children, node.id)
      })
    }
    visit(menus, 0)
    return { byId, siblings }
  }, [menus])

  const finishDrag = () => {
    setSourceId(undefined)
    setDropTarget(undefined)
  }

  const canDrop = (id?: number) => {
    const source = byId.get(sourceId ?? 0)
    const target = byId.get(id ?? 0)
    return Boolean(enabled && !saving && source && target && source.id !== target.id && source.parent_id === target.parent_id)
  }

  const handleProps = (id?: number): HTMLAttributes<HTMLSpanElement> | undefined => {
    const menu = byId.get(id ?? 0)
    if (!enabled || saving || !menu || (siblings.get(menu.parent_id)?.length || 0) < 2) return undefined
    return {
      draggable: true,
      title: '拖拽调整同级顺序',
      'aria-label': `拖拽排序 ${menu.title}`,
      style: { cursor: 'grab', display: 'inline-flex', verticalAlign: 'middle', marginRight: 4, color: 'var(--c-text-2)' },
      onDragStart: event => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', String(menu.id))
        setSourceId(menu.id)
      },
      onDragEnd: finishDrag,
    }
  }

  const isAfter = (event: DragEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return event.clientY > rect.top + rect.height / 2
  }

  const rowProps = <Element extends HTMLElement = HTMLTableRowElement>(id?: number): HTMLAttributes<Element> => {
    if (!id || !canDrop(id)) return {}
    return {
      style: dropTarget?.id === id ? { outline: '2px solid var(--c-primary, #1677ff)', outlineOffset: -2 } : undefined,
      onDragOver: event => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        const after = isAfter(event)
        setDropTarget(current => current?.id === id && current.after === after ? current : { id, after })
      },
      onDrop: event => {
        event.preventDefault()
        const source = byId.get(sourceId ?? 0)
        const target = byId.get(id)
        const after = isAfter(event)
        finishDrag()
        if (!source || !target || source.parent_id !== target.parent_id) return
        const ordered = (siblings.get(target.parent_id) || []).map(menu => menu.id)
        const next = ordered.filter(menuId => menuId !== source.id)
        next.splice(next.indexOf(id) + (after ? 1 : 0), 0, source.id)
        if (next.every((menuId, index) => menuId === ordered[index])) return
        setSaving(true)
        void reorderMenus(target.parent_id, next)
          .then(onSaved)
          .catch(error => {
            message.error(errorMessage(error, '保存菜单排序失败'))
            return onSaved()
          })
          .finally(() => setSaving(false))
      },
      onDragLeave: () => setDropTarget(current => current?.id === id ? undefined : current),
    }
  }

  return { handleProps, rowProps, saving, cancelDrag: finishDrag }
}
