import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App } from 'antd'
import { afterEach, expect, it, vi } from 'vitest'
import { checkUniqueRule, fetchUniqueRules, saveUniqueRule } from '../../api/entity'
import EntityUniqueRulePanel from './EntityUniqueRulePanel'

vi.mock('../../api/entity', () => ({
  checkUniqueRule: vi.fn(), fetchUniqueRules: vi.fn(), saveUniqueRule: vi.fn(),
}))

afterEach(cleanup)

it('预检与启用使用一致的空值、大小写和软删除口径', async () => {
  const rule = {
    id: 12, entity_id: 1, rule_key: 'uk_code', name: '编码唯一', fields_json: ['code'],
    ignore_empty: true, ignore_case: true, include_deleted: true, enabled: true,
  }
  vi.mocked(fetchUniqueRules).mockResolvedValue([rule])
  vi.mocked(checkUniqueRule).mockResolvedValue({
    entity_id: 1, rule_key: rule.rule_key, fields: ['code'], conflict_count: 0,
    record_count: 0, samples: [], normalized_fields: ['code'],
  })
  render(<App><EntityUniqueRulePanel entityId={1} fields={[{
    id: 1, entity_id: 1, field: 'code', label: '编码', type: 'input', status: 1,
    is_system: false, default_source: '', sort: 1,
  }]} /></App>)
  fireEvent.click(await screen.findByRole('button', { name: /编\s*辑/ }))
  const modal = within(await screen.findByRole('dialog'))
  fireEvent.click(modal.getByText('检查存量冲突'))
  await modal.findByText('检查通过，未发现存量冲突')
  const expected = {
    id: 12, rule_key: 'uk_code', name: '编码唯一', fields: ['code'],
    ignore_empty: true, ignore_case: true, include_deleted: true, enabled: true,
  }
  expect(checkUniqueRule).toHaveBeenCalledWith(1, { ...expected, sample_limit: 5 })
  fireEvent.click(modal.getByRole('button', { name: /保\s*存/ }))
  await waitFor(() => expect(saveUniqueRule).toHaveBeenCalledWith(1, expected))
})
