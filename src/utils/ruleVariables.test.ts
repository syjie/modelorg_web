import { describe, expect, it } from 'vitest'

import { buildRuleVariables } from './ruleVariables'

describe('buildRuleVariables', () => {
  it('统一提供当前用户与部门 ID、名称及时间变量', () => {
    const result = buildRuleVariables(
      { uid: 7, username: 'alice', dept_id: 12, dept_name: '研发部' },
      new Date('2026-12-24T04:00:00.000Z'),
    )
    expect(result).toMatchObject({
      current_user: 'alice',
      current_user_id: 7,
      current_dept: '研发部',
      current_dept_id: 12,
      now: '2026-12-24T12:00:00+08:00',
      submit_time: '2026-12-24T12:00:00+08:00',
    })
    expect(result.today).toBe('2026-12-24')
  })
})
