import { afterEach, expect, it, vi } from 'vitest'
import {
  clearDesignBackups,
  downloadDesignBackup,
  serializeDesignBackup,
} from './designBackup'

afterEach(() => localStorage.clear())

it('设计恢复副本递归清理凭证、试填值和附件，保留普通配置', () => {
  const raw = serializeDesignBackup({
    design: { nodes: [{ name: '外部操作', nodeProperty: { connectionId: 5, api_key: 'secret', nested: { accessToken: 'secret' } } }] },
    form_data: { amount: 18 }, fileList: ['attachment'], simulationResult: { actor: 12 },
  })
  expect(JSON.parse(raw)).toEqual({
    design: { nodes: [{ name: '外部操作', nodeProperty: { connectionId: 5, nested: {} } }] },
  })
})

it('过期清理和退出清理只作用于设计副本', () => {
  localStorage.setItem('other', 'keep')
  localStorage.setItem('modelorg:flow-design:1', JSON.stringify({ savedAt: new Date().toISOString() }))
  localStorage.setItem('modelorg:entity-layout:1', JSON.stringify({ savedAt: '2020-01-01' }))
  clearDesignBackups()
  expect(localStorage.length).toBe(2)
  clearDesignBackups(true)
  expect(Object.keys(localStorage)).toEqual(['other'])
})

it('基线变化后的副本可过滤敏感字段并下载另存', () => {
  const createObjectURL = vi.fn(() => 'blob:design-backup')
  const revokeObjectURL = vi.fn()
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL,
    revokeObjectURL,
  })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  downloadDesignBackup('flow-copy', {
    design: { name: '保留副本', token: 'secret' },
    savedAt: '2026-12-24T10:00:00Z',
  })
  expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
  expect(click).toHaveBeenCalledTimes(1)
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:design-backup')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
