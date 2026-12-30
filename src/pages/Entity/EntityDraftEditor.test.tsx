import { App } from 'antd'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { openEntityDraft, saveEntityDraft, previewEntityDraft, publishEntityDraft, type EntityDraft } from '../../api/entityDraft'
import { ApiError } from '../../api/http'
import EntityDraftEditor from './EntityDraftEditor'
import { compareEntityDesigns } from './EntityHistory'

vi.mock('../../api/entityDraft', () => ({
  openEntityDraft: vi.fn(), saveEntityDraft: vi.fn(), previewEntityDraft: vi.fn(), publishEntityDraft: vi.fn(), restoreEntityVersion: vi.fn(),
}))
vi.mock('../../api/system', () => ({ fetchRoles: async () => ({ list: [] }) }))

afterEach(() => { cleanup(); vi.clearAllMocks() })

function makeDraft() {
  const draft: EntityDraft = {
    entity_id: 3, base_version_id: 30, revision: 1, update_uid: 5, update_time: '2026-12-24', source: 'online',
    design_json: {
      entity: { id: 3, name: '线上名称', api_name: 'invoice', title_field: 'title', acl_mode: 'all',
        status: 1, version: 2, published_version_id: 30, is_system: false, remark: '',
        create_uid: 1, update_uid: 1, create_time: '', update_time: '' },
      enabled_count: 0, fields: [], layouts: [], relations: [], acls: [], field_acls: [], unique_rules: [],
    },
  }
  return draft
}

it('比较布局顺序与权限，忽略更新时间', () => {
  const design = makeDraft().design_json
  design.layouts = [{ id: 1, layout_type: 'new', schema_json: { fields: ['x', 'y'] } }]
  design.acls = [{ role_id: 8, can_edit: true }]
  const changed = structuredClone(design)
  changed.layouts[0].schema_json.fields.reverse()
  changed.acls[0].can_edit = false
  changed.entity.update_time = '2026-01-01'
  expect(compareEntityDesigns(design, changed).map(item => item.key)).toEqual(['布局 new #1 · schema_json', '角色 8 · can_edit'])
})

it('首次确认启用后预览并携带依赖指纹发布', async () => {
  const draft = makeDraft()
  vi.mocked(openEntityDraft).mockResolvedValue(draft)
  const plan = {
    revision: 1, allowed: true, fingerprint: 'preview-1', rows: 10, ddl: ['ALTER TABLE demo ADD COLUMN fee numeric'],
    validation: { valid: true, issues: [], counts: { error: 0, warning: 0, suggestion: 0 } },
    changes: [{ kind: 'add', field: 'fee', message: '兼容加列', blocked: false }], references: [],
    consumers: [{ id: 1, name: '报销', version: 4, status: 1 }],
  }
  vi.mocked(previewEntityDraft).mockResolvedValue(plan)
  vi.mocked(publishEntityDraft).mockRejectedValueOnce(new ApiError(409, '依赖已变化', null)).mockResolvedValue({ ...draft, revision: 2 })
  render(<App><EntityDraftEditor entity={{ ...draft.design_json.entity, published_version_id: undefined }}
    onOpened={async () => undefined} FieldEditor={() => null} /></App>)
  fireEvent.click(screen.getByText('编辑新草稿'))
  expect(openEntityDraft).not.toHaveBeenCalled()
  fireEvent.click(await screen.findByText('启用并打开草稿'))
  fireEvent.click(await screen.findByText('发布预览'))
  expect(await screen.findByText(/兼容加列/)).toBeTruthy()
  expect(screen.getByText('流程 报销 v4')).toBeTruthy()
  expect(screen.getByText(/仅发布共享实体/)).toBeTruthy()
  fireEvent.click(screen.getByText('确认发布'))
  await waitFor(() => expect(publishEntityDraft).toHaveBeenCalledWith(draft, plan))
  expect(await screen.findByText(/请重新预览后再发布/)).toBeTruthy()
  await waitFor(() => expect(screen.queryByText('确认发布')).toBeNull())
  expect(screen.queryByText('已切换线上版本')).toBeNull()
  fireEvent.click(screen.getByText('发布预览'))
  fireEvent.click(await screen.findByText('确认发布'))
  await waitFor(() => expect(publishEntityDraft).toHaveBeenCalledTimes(2))
  expect(await screen.findByText('已切换线上版本')).toBeTruthy()
})

it('只提交当前修订并在冲突时保留本地设计', async () => {
  const draft = makeDraft()
  vi.mocked(openEntityDraft).mockResolvedValue(draft)
  vi.mocked(saveEntityDraft).mockRejectedValue(new ApiError(409, '冲突', { ...draft, revision: 2, update_uid: 6 }))
  render(<App><EntityDraftEditor entity={draft.design_json.entity} onOpened={async () => undefined}
    FieldEditor={() => null} /></App>)
  fireEvent.click(screen.getByText('打开设计草稿'))
  const name = await screen.findByDisplayValue('线上名称')
  fireEvent.change(name, { target: { value: '本地名称' } })
  fireEvent.click(screen.getByText('保存草稿'))
  await waitFor(() => expect(saveEntityDraft).toHaveBeenCalledWith(expect.objectContaining({ revision: 1 })))
  expect(await screen.findByText(/最新修订 2/)).toBeTruthy()
  expect(screen.getByDisplayValue('本地名称')).toBeTruthy()
  expect(screen.getByText('保存草稿').closest('button')?.disabled).toBe(true)
  expect(draft.design_json.entity.name).toBe('线上名称')
  fireEvent.click(screen.getByText('加载最新草稿'))
  expect(screen.getByDisplayValue('线上名称')).toBeTruthy()
})

it('发布遇到草稿冲突时同时保留冲突草稿并提示线上未变化', async () => {
  const draft = makeDraft()
  vi.mocked(openEntityDraft).mockResolvedValue(draft)
  vi.mocked(previewEntityDraft).mockResolvedValue({
    revision: 1, allowed: true, fingerprint: 'preview-conflict', rows: 0,
    validation: { valid: true, issues: [], counts: { error: 0, warning: 0, suggestion: 0 } },
    ddl: [], changes: [{ kind: 'display', message: '改名', blocked: false }], references: [],
  })
  vi.mocked(publishEntityDraft).mockRejectedValue(new ApiError(409, '草稿冲突', { ...draft, revision: 2, update_uid: 6 }))
  render(<App><EntityDraftEditor entity={draft.design_json.entity} onOpened={async () => undefined}
    FieldEditor={() => null} /></App>)
  fireEvent.click(screen.getByText('打开设计草稿'))
  fireEvent.click(await screen.findByText('发布预览'))
  fireEvent.click(await screen.findByText('确认发布'))
  expect(await screen.findByText(/线上版本及当前草稿保持不变/)).toBeTruthy()
  expect(await screen.findByText(/最新修订 2/)).toBeTruthy()
  expect(screen.queryByText('确认发布')).toBeNull()
  expect(screen.getByText('发布预览').closest('button')?.disabled).toBe(true)
  fireEvent.click(screen.getByText('加载最新草稿'))
  fireEvent.click(screen.getByText('发布预览'))
  expect(await screen.findByText('确认发布')).toBeTruthy()
})
