import { App } from 'antd'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { compareEntityVersions, listEntityVersions, type EntityDraft, type EntityVersion } from '../../api/entityDraft'
import EntityHistory from './EntityHistory'

vi.mock('../../api/entityDraft', () => ({ listEntityVersions: vi.fn(), compareEntityVersions: vi.fn() }))

afterEach(() => { cleanup(); vi.clearAllMocks() })

const draft: EntityDraft = {
  entity_id: 3, base_version_id: 30, revision: 4, update_uid: 9, update_time: '2026-12-24T10:00:00Z', source: 'restore:1',
  design_json: {
    entity: { id: 3, name: '草稿名称', api_name: 'invoice', title_field: 'title', acl_mode: 'all',
      status: 1, version: 2, published_version_id: 30, is_system: false, remark: '',
      create_uid: 1, update_uid: 1, create_time: '', update_time: '' },
    enabled_count: 0, fields: [], layouts: [], relations: [], acls: [], field_acls: [], unique_rules: [],
  },
}

it('逐项展示修改信息并确认后仅提交历史版本 ID', async () => {
  const history: EntityVersion[] = [{
    id: 30, version_no: 2, source: 'publish', create_uid: 8, create_time: '2026-12-23T09:00:00Z',
    design_json: { ...draft.design_json, entity: { ...draft.design_json.entity, name: '线上名称' } },
  }, {
    id: 20, version_no: 1, source: 'baseline', create_uid: 7, create_time: '2026-12-20T09:00:00Z',
    design_json: { ...draft.design_json, entity: { ...draft.design_json.entity, name: '历史名称' } },
  }]
  vi.mocked(listEntityVersions).mockResolvedValue(history)
  vi.mocked(compareEntityVersions).mockResolvedValue({
    left: { kind: 'version', version_id: 30, version_no: 2, modified_uid: 8, modified_at: '2026-12-23T09:00:00Z', source: 'publish', publish_result: 'published' },
    right: { kind: 'draft', revision: 4, modified_uid: 9, modified_at: '2026-12-24T10:00:00Z', source: 'restore:1', publish_result: 'draft' },
    items: [{ category: 'settings', key: 'settings.name', label: '基础设置 · name', before: '线上名称', after: '草稿名称',
      modified_uid: 9, modified_at: '2026-12-24T10:00:00Z', source: 'restore:1', publish_result: 'draft' }],
  })
  const restore = vi.fn().mockResolvedValue(undefined)
  render(<App><EntityHistory draft={draft} disabled={false} restore={restore} /></App>)
  fireEvent.click(screen.getByRole('button', { name: '版本比较' }))
  expect(await screen.findByText('基础设置 · name')).toBeTruthy()
  expect(screen.getByText('#9')).toBeTruthy()
  expect(screen.getByText('2026-12-24T10:00:00Z')).toBeTruthy()
  expect(screen.getByText('恢复自 v1')).toBeTruthy()
  expect(screen.getByText('草稿未发布')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '将左侧版本恢复为草稿' }))
  fireEvent.click(await screen.findByRole('button', { name: 'OK' }))
  await waitFor(() => expect(restore).toHaveBeenCalledWith(30))
})
