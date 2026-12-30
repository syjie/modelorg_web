import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { compareFlowDesigns, fetchFlowDefinitionVersions, type FlowDraft } from '../../../api/workflow'
import VersionHistoryDrawer from './VersionHistoryDrawer'

vi.mock('../../../api/workflow', () => ({
  compareFlowDesigns: vi.fn(), fetchFlowDefinitionVersions: vi.fn(), fetchFlowDefinitionVersion: vi.fn(),
}))

const draft: FlowDraft = {
  flow_id: 12, base_version_id: 81, revision: 1, source_version_id: 81, update_uid: 5, update_time: '', design: {},
}
const props = { open: true, flowId: 12, hasLive: true, readOnly: false, onClose: vi.fn(), onRollback: vi.fn() }

beforeEach(() => {
  vi.mocked(fetchFlowDefinitionVersions).mockResolvedValue({ total: 1, list: [{
    id: 77, version_no: 5, flow_id: 12, source: 'publish', source_version_no: 0, name: '历史设计',
    icon: '', description: '', group_id: 0, type: 1, bg_color: '', create_uid: 1, create_time: '',
  }] })
  vi.mocked(compareFlowDesigns).mockResolvedValue([])
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('发布页无需新建草稿即可比较线上和历史', async () => {
  render(<VersionHistoryDrawer {...props} readOnly />)
  fireEvent.click(await screen.findByRole('button', { name: /比\s*较$/ }))
  expect(compareFlowDesigns).toHaveBeenCalledWith(12, { source: 'live' }, { source: 'history', version_id: 77 })
})

it('草稿与线上比较绑定基线版本和修订号', async () => {
  render(<VersionHistoryDrawer {...props} draft={draft} />)
  fireEvent.click(await screen.findByText('比较线上与草稿'))
  expect(compareFlowDesigns).toHaveBeenCalledWith(12, { source: 'live' }, { source: 'draft', base_version_id: 81, revision: 1 })
})

it('未发布草稿不伪装线上版本，只允许与历史版本比较', async () => {
  render(<VersionHistoryDrawer {...props} hasLive={false} draft={draft} readOnly />)
  expect(await screen.findByText('历史设计')).toBeTruthy()
  expect(screen.queryByText('比较线上与草稿')).toBeNull()
  const compareButtons = screen.getAllByRole('button', { name: /比\s*较$/ })
  fireEvent.click(compareButtons[compareButtons.length - 1])
  expect(compareFlowDesigns).toHaveBeenCalledWith(12,
    { source: 'draft', base_version_id: 81, revision: 1 },
    { source: 'history', version_id: 77 })
})

it('较早基线的恢复比较迟到时不能覆盖新草稿', async () => {
  let finish!: () => void
  vi.mocked(compareFlowDesigns).mockReturnValueOnce(new Promise(resolve => { finish = () => resolve([]) }))
  const { rerender } = render(<VersionHistoryDrawer {...props} draft={draft} />)
  fireEvent.click(await screen.findByText('恢复为草稿'))
  expect(compareFlowDesigns).toHaveBeenCalledTimes(1)
  rerender(<VersionHistoryDrawer {...props} draft={{ ...draft, base_version_id: 82 }} />)
  await act(async () => { finish() })
  expect(screen.queryByText('保留当前副本并恢复为草稿')).toBeNull()
  expect(props.onRollback).not.toHaveBeenCalled()
})
