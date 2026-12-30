import { App } from 'antd'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { copyTemplate, getTemplate, listTemplates, saveTemplate, type FlowTemplate } from '../../../api/flowTemplates'
import type { ProcessFormJson } from '../../../types/process'
import TemplateLibrary from './TemplateLibrary'

vi.mock('../../../api/flowTemplates', () => ({
  getTemplate: vi.fn(), listTemplates: vi.fn(), saveTemplate: vi.fn(), copyTemplate: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('绑定外部字段后允许插入，并支持修订、停用及复制', async () => {
  const item: FlowTemplate = {
    id: 5, name: '核算', kind: 'fields', revision: 3, disabled: false, role_ids_json: [], create_uid: 10,
  }
  vi.mocked(listTemplates).mockResolvedValue([item])
  vi.mocked(getTemplate).mockImplementation(async () => ({
    ...item, revisions: [3, 1], version: { revision: 3, definition_json: { items: [{
      field: 'total', fields: [{ field: 'total', type: 'number', title: '总额' }], rules: [],
      formulas: [{ target: 'total', expression: 'price * 2' }],
    }] } },
  }))
  vi.mocked(saveTemplate).mockResolvedValue(item)
  vi.mocked(copyTemplate).mockResolvedValue(item)
  render(<App><TemplateLibrary form={{ rule: [{ field: 'amount', title: '金额', type: 'number' }], options: {} }}
    nodes={[]} uid={10} users={[]} roles={[]} depts={[]} disabled={false} onForm={vi.fn()} onNodes={vi.fn()} /></App>)
  fireEvent.click(screen.getByText('片段模板'))
  const choose = async (index: number, label: RegExp) => {
    const input = screen.getAllByRole('combobox')[index] as HTMLInputElement
    await waitFor(() => expect(input.disabled).toBe(false))
    fireEvent.mouseDown(input.closest('.ant-select-selector')!)
    fireEvent.click(await screen.findByText(label, { selector: '.ant-select-item-option-content' }))
  }
  await choose(0, /字段组 · 核算/)
  const insert = (await screen.findByText('插入独立副本')).closest('button')!
  expect(insert.disabled).toBe(true)
  await choose(2, /^金额$/)
  await waitFor(() => expect(insert.disabled).toBe(false))
  for (const action of ['保存新版本', '停用模板', '复制为个人模板']) {
    const button = (await screen.findByText(action)).closest('button')!
    await waitFor(() => expect(button.disabled).toBe(false))
    fireEvent.click(button)
    if (action === '复制为个人模板') {
      await waitFor(() => expect(copyTemplate).toHaveBeenCalledWith(5, 3, '核算 副本'))
    } else {
      await waitFor(() => expect(saveTemplate).toHaveBeenCalledWith(5, expect.objectContaining({
        disabled: action === '停用模板', revision: 3,
      })))
    }
  }
})

it('从共享目录预览历史版本并插入独立字段', async () => {
  const template: FlowTemplate = {
    id: 2, name: '订单', kind: 'fields', revision: 2, disabled: false, role_ids_json: [4], create_uid: 9,
  }
  vi.mocked(listTemplates).mockResolvedValue([template])
  vi.mocked(getTemplate).mockImplementation(async (_id, revision) => ({
    ...template, revisions: [2, 1], version: { revision: revision || template.revision, definition_json: { items: [{
      field: 'price', fields: [{ field: 'price', type: 'number', title: '单价 v' + (revision || template.revision) }],
      formulas: [], rules: [],
    }] } },
  }))
  const onForm = vi.fn<(form: ProcessFormJson) => void>()
  render(<App><TemplateLibrary form={{ rule: [], options: {} }} nodes={[]} uid={10}
    users={[]} roles={[]} depts={[]} disabled={false} onForm={onForm} onNodes={vi.fn()} /></App>)
  fireEvent.click(screen.getByText('片段模板'))
  const openSelect = async (index: number) => {
    await waitFor(() => {
      const input = screen.getAllByRole('combobox')[index] as HTMLInputElement
      expect(input.disabled).toBe(false)
    })
    fireEvent.mouseDown(screen.getAllByRole('combobox')[index].closest('.ant-select-selector')!)
  }
  await openSelect(0)
  fireEvent.click(await screen.findByText(/字段组 · 订单/, { selector: '.ant-select-item-option-content' }))
  expect(await screen.findByText(/单价 v2/)).toBeTruthy()
  expect(screen.queryByText('保存新版本')).toBeNull()
  await openSelect(1)
  fireEvent.click(await screen.findByText('v1', { selector: '.ant-select-item-option-content' }))
  expect(await screen.findByText(/单价 v1/)).toBeTruthy()
  fireEvent.click(screen.getByText('插入独立副本'))
  await waitFor(() => expect(onForm).toHaveBeenCalledTimes(1))
  const field = onForm.mock.calls[0][0].rule[0]
  expect(field.title).toBe('单价 v1')
  expect(field.field).not.toBe('price')
})
