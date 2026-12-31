import { describe, expect, it } from 'vitest'
import { organizationTree } from './OrganizationField'

describe('organization picker', () => {
  it('groups authorized users by stable department identity', () => {
    const first = { id: 1, name: '销售部' }
    const second = { id: 2, name: '销售部' }
    const result = organizationTree([
      { value: '11', label: '甲', path: [first] },
      { value: '12', label: '乙', path: [second] },
    ], true)
    expect(result.map(node => node.value)).toEqual(['dept:1', 'dept:2'])
    expect(result[0].selectable).toBe(false)
    expect(result[1].children[0].value).toBe('12')
  })
  it('keeps parent departments selectable only if they are authorized candidates', () => {
    const parent = { id: 1, name: '销售部' }
    const child = { id: 2, name: '销售组' }
    const value = organizationTree([{ value: '2', label: '销售部 / 销售组', path: [parent, child] }], false)
    expect(value[0].selectable).toBe(false)
    expect(value[0].children[0].selectable).toBe(true)
  })
})
