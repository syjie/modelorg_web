import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { EntityRelationDTO, RelationCandidatePageDTO } from '../../api/entity'
import { useLookupOptions } from './useLookupOptions'

const fields = [1, 2].map(id => ({
  id, entity_id: 3, field: 'lookup_' + id, type: 'lookup', label: '分类',
  default_source: '', sort: id, status: 1, is_system: false,
}))
const relations: EntityRelationDTO[] = fields.map(({ id }) => ({
  id, entity_id: 3, type: 'lookup', field_id: id, target_entity_id: 4,
  relation_name: '分类', inverse_relation_name: '', cascade_delete: false, title_field: 'name',
}))
const page = (name: string): RelationCandidatePageDTO => ({
  relation_id: 1, target_entity_id: 4, target_entity_name: '分类',
  title_field: 'name', title_field_label: '名称', filters: {},
  records: { total: 1, list: [{ id: 1, name }] },
})

it('另一字段的初次加载迟到时保留最新搜索结果和加载状态', async () => {
  let finish!: (value: RelationCandidatePageDTO) => void
  const pending = new Promise<RelationCandidatePageDTO>(resolve => { finish = resolve })
  const loadCandidates = vi.fn().mockResolvedValueOnce(page('旧')).mockReturnValueOnce(pending)
    .mockResolvedValueOnce(page('新'))
  const { result } = renderHook(() => useLookupOptions(fields, relations, { loadCandidates }))
  await act(async () => { await result.current.search(1, '新') })
  expect(result.current.options[1][0].label).toBe('新')
  await act(async () => { finish(page('其他')) })
  expect(result.current.options[1][0].label).toBe('新')
  expect(result.current.options[2][0].label).toBe('其他')
  expect(result.current.loading[1]).toBe(false)
})

it('仅请求当前查找字段的启用规则来源，空标题回退到记录编号', async () => {
  const loadCandidates = vi.fn().mockResolvedValue(page(''))
  const scope = { loadCandidates, rules: [{
    id: 'copy', name: '带出', priority: 1, enabled: true, when: {}, then: [],
    else: [{ target: 'memo', action: 'fill_lookup' as const, lookup_field: 'lookup_1', source_field: 'note' }],
  }] }
  const { result } = renderHook(() => useLookupOptions(fields, relations, scope))
  await act(async () => { await result.current.search(1, '') })
  expect(loadCandidates.mock.calls[0][2].sourceFields).toEqual(['note'])
  expect(loadCandidates.mock.calls[1][2].sourceFields).toBeUndefined()
  expect(result.current.options[1][0].label).toBe('1')
})

it('切换预览身份时清除以前的搜索词', async () => {
  const loadCandidates = vi.fn().mockResolvedValue(page('分类'))
  const { result, rerender } = renderHook((identityUID: number) =>
    useLookupOptions(fields, relations, { loadCandidates, identityUID }), { initialProps: 1 })
  await act(async () => { await result.current.search(1, '内部关键词') })
  await act(async () => { rerender(2) })
  expect(loadCandidates.mock.calls.slice(-2)[0][2]).toMatchObject({ identityUID: 2, keyword: undefined })
})
