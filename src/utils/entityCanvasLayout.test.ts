import { describe, expect, it } from 'vitest'
import type { FormLayout } from './process/formLayout'
import { moveCanvasNode, placeBeside, placeCanvasRow } from './entityCanvasLayout'
import { formatDecimalText, shiftDecimalText } from './decimal'

describe('实体画布宽度与十进制展示', () => {
  it('左右落点均分同一行，四列后自动进入下一行', () => {
    let tree: FormLayout = { version: 1, nodes: [{ id: 'a', type: 'field', field: 'a', span: 24 }] }
    for (const id of ['b', 'c', 'd']) tree = placeBeside(tree, 'a', { id, type: 'field', field: id }, true)
    expect(tree.nodes.map(node => node.span)).toEqual([6, 6, 6, 6])
    tree = placeBeside(tree, 'a', { id: 'e', type: 'field', field: 'e' }, true)
    expect(tree.nodes.map(node => node.span)).toEqual([6, 6, 6, 6, 24])
  })
  it('在并排字段上下插入新行时保持原有行的宽度和顺序', () => {
    const tree: FormLayout = { version: 1, nodes: [
      { id: 'a', type: 'field', field: 'a', span: 16 },
      { id: 'b', type: 'field', field: 'b', span: 8 },
      { id: 'c', type: 'field', field: 'c', span: 24 },
    ] }
    const source = { id: 'new', type: 'field' as const, field: 'new' }
    const before = placeCanvasRow(tree, 'b', source, false)
    expect(before.nodes.map(node => [node.id, node.span])).toEqual([['new', 24], ['a', 16], ['b', 8], ['c', 24]])
    const after = placeCanvasRow(tree, 'a', source, true)
    expect(after.nodes.map(node => [node.id, node.span])).toEqual([['a', 16], ['b', 8], ['new', 24], ['c', 24]])
  })
  it('移动容器整棵子树，非法嵌套与自身落点保持原布局', () => {
    const group = { id: 'group', type: 'group' as const, title: '分组', children: [
      { id: 'a', type: 'field' as const, field: 'a', span: 8 },
      { id: 'b', type: 'field' as const, field: 'b', span: 16 },
    ] }
    const tabs = { id: 'tabs', type: 'tabs' as const, sections: [{ id: 'tab', title: '标签', children: [] }] }
    const other = { id: 'other', type: 'group' as const, title: '其他分组', children: [] }
    const tree: FormLayout = { version: 1, nodes: [group, tabs, other] }
    const inside = moveCanvasNode(tree, group.id, { container: 'tab', position: 'after' })
    expect(inside.nodes).toEqual([{ ...tabs, sections: [{ ...tabs.sections[0], children: [group] }] }, other])
    expect(moveCanvasNode(tree, tabs.id, { container: 'tab', position: 'after' })).toBe(tree)
    expect(moveCanvasNode(tree, group.id, { container: other.id, position: 'after' })).toBe(tree)
    expect(moveCanvasNode(tree, group.id, { target: 'a', position: 'before' })).toBe(tree)
    expect(moveCanvasNode(tree, group.id, { target: 'missing', position: 'before' })).toBe(tree)
    const outside = moveCanvasNode(inside, group.id, { target: other.id, position: 'before' })
    expect(outside.nodes).toEqual([tabs, group, other])
  })
  it('字段跨分组并排移动时保留字段标识并重新均分来源行与目标行', () => {
    const tree: FormLayout = { version: 1, nodes: [
      { id: 'first', type: 'group', title: '第一组', children: [
        { id: 'a', type: 'field', field: 'a', span: 12 },
        { id: 'b', type: 'field', field: 'b', span: 12 },
      ] },
      { id: 'second', type: 'group', title: '第二组', children: [
        { id: 'c', type: 'field', field: 'c', span: 24 },
      ] },
    ] }
    const moved = moveCanvasNode(tree, 'a', { target: 'c', position: 'right' })
    expect(moved.nodes).toEqual([
      { id: 'first', type: 'group', title: '第一组', children: [{ id: 'b', type: 'field', field: 'b', span: 24 }] },
      { id: 'second', type: 'group', title: '第二组', children: [
        { id: 'c', type: 'field', field: 'c', span: 12 },
        { id: 'a', type: 'field', field: 'a', span: 12 },
      ] },
    ])
    expect(moveCanvasNode(moved, 'a', { position: 'after' }).nodes[2]).toEqual({ id: 'a', type: 'field', field: 'a', span: 24 })
  })
  it('百分比以比例存储，8 位展示精度不丢失', () => {
    expect(shiftDecimalText('13', -2)).toBe('0.13')
    expect(shiftDecimalText('13.12345678', -2)).toBe('0.1312345678')
    expect(formatDecimalText(shiftDecimalText('0.1312345678', 2), 8)).toBe('13.12345678')
    expect(formatDecimalText('15999.995', 2, true)).toBe('16,000.00')
  })
})
