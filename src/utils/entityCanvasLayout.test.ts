import { describe, expect, it } from 'vitest'
import type { FormLayout } from './process/formLayout'
import { placeBeside } from './entityCanvasLayout'
import { formatDecimalText, shiftDecimalText } from './decimal'

describe('实体画布宽度与十进制展示', () => {
  it('左右落点均分同一行，四列后自动进入下一行', () => {
    let tree: FormLayout = { version: 1, nodes: [{ id: 'a', type: 'field', field: 'a', span: 24 }] }
    for (const id of ['b', 'c', 'd']) tree = placeBeside(tree, 'a', { id, type: 'field', field: id }, true)
    expect(tree.nodes.map(node => node.span)).toEqual([6, 6, 6, 6])
    tree = placeBeside(tree, 'a', { id: 'e', type: 'field', field: 'e' }, true)
    expect(tree.nodes.map(node => node.span)).toEqual([6, 6, 6, 6, 24])
  })
  it('百分比以比例存储，8 位展示精度不丢失', () => {
    expect(shiftDecimalText('13', -2)).toBe('0.13')
    expect(shiftDecimalText('13.12345678', -2)).toBe('0.1312345678')
    expect(formatDecimalText(shiftDecimalText('0.1312345678', 2), 8)).toBe('13.12345678')
    expect(formatDecimalText('15999.995', 2, true)).toBe('16,000.00')
  })
})
