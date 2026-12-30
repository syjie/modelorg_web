import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { EntityDetailDTO, EntityFieldDTO } from '../../api/entity'
import { checkFieldConstraint, fetchEntities } from '../../api/entity'
import { useAuthStore } from '../../store/auth'
import { FieldEditorModal } from './EntityFieldsPanel'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    checkFieldConstraint: vi.fn(),
    fetchEntities: vi.fn(),
  }
})

const field: EntityFieldDTO = {
  id: 10,
  entity_id: 1,
  field: 'title_text',
  type: 'input',
  label: '标题文本',
  validate_json: { max_length: 20 },
  options_json: [],
  props_json: {},
  formula_json: null,
  default_source: '',
  sort: 1,
  status: 1,
  is_system: false,
}

const detail = {
  entity: {
    id: 1,
    name: '测试实体',
    api_name: 'test_entity',
    title_field: 'title',
    acl_mode: 'all',
    status: 1,
    version: 1,
    is_system: false,
    remark: '',
    create_uid: 1,
    update_uid: 1,
    create_time: '',
    update_time: '',
  },
  fields: [field],
  relations: [],
  layouts: [],
  acls: [],
  enabled_count: 1,
} as EntityDetailDTO

const preview = {
  field_id: 10,
  field: 'title_text',
  label: '标题文本',
  total: 3,
  null_count: 2,
  over_length_count: 1,
  invalid_option_count: 0,
  precision_incompatible_count: 0,
  samples: [{ id: 9, title: '超长记录' }],
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({
    token: 'test-token',
    user: { uid: 1, username: 'tester', nickname: '测试用户', is_super: false },
  })
  vi.mocked(fetchEntities).mockResolvedValue({ total: 0, list: [] })
  vi.mocked(checkFieldConstraint).mockResolvedValue(preview)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  useAuthStore.setState({ token: '', user: null })
})

it('修改约束输入后立即丢弃旧预检结果', async () => {
  render(
    <AntdApp>
      <FieldEditorModal detail={detail} editing={field} onClose={vi.fn()} onSaved={vi.fn()} />
    </AntdApp>,
  )
  await screen.findByText('约束收紧预检')
  fireEvent.click(screen.getByRole('button', { name: '约束收紧预检' }))
  expect(await screen.findByText('空值 2')).toBeTruthy()
  expect(screen.getByText(/存量数据会影响收紧后的约束/)).toBeTruthy()

  fireEvent.change(screen.getByLabelText('最大长度'), { target: { value: '10' } })
  await waitFor(() => expect(screen.queryByText('空值 2')).toBeNull())
  expect(screen.queryByText(/存量数据会影响收紧后的约束/)).toBeNull()
})

it('预检请求未返回时修改输入，迟到结果不会回填', async () => {
  let finish!: (value: typeof preview) => void
  vi.mocked(checkFieldConstraint).mockReturnValueOnce(new Promise((resolve) => {
    finish = resolve
  }))
  render(
    <AntdApp>
      <FieldEditorModal detail={detail} editing={field} onClose={vi.fn()} onSaved={vi.fn()} />
    </AntdApp>,
  )
  await screen.findByText('约束收紧预检')
  fireEvent.click(screen.getByRole('button', { name: '约束收紧预检' }))
  await waitFor(() => expect(checkFieldConstraint).toHaveBeenCalledTimes(1))
  fireEvent.change(screen.getByLabelText('最大长度'), { target: { value: '8' } })
  await act(async () => { finish(preview) })
  expect(screen.queryByText('空值 2')).toBeNull()
})

it('撤销和重做后清空预检，并丢弃在途请求的迟到结果', async () => {
  render(
    <AntdApp>
      <FieldEditorModal detail={detail} editing={field} onClose={vi.fn()} onSaved={vi.fn()} />
    </AntdApp>,
  )
  await screen.findByText('约束收紧预检')
  fireEvent.change(screen.getByLabelText('最大长度'), { target: { value: '10' } })
  fireEvent.click(screen.getByRole('button', { name: '撤销修改' }))
  expect((screen.getByLabelText('最大长度') as HTMLInputElement).value).toBe('20')

  fireEvent.click(screen.getByRole('button', { name: '约束收紧预检' }))
  expect(await screen.findByText('空值 2')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '重做修改' }))
  await waitFor(() => expect(screen.queryByText('空值 2')).toBeNull())
  expect((screen.getByLabelText('最大长度') as HTMLInputElement).value).toBe('10')

  let finish!: (value: typeof preview) => void
  vi.mocked(checkFieldConstraint).mockReturnValueOnce(new Promise((resolve) => {
    finish = resolve
  }))
  fireEvent.click(screen.getByRole('button', { name: '约束收紧预检' }))
  await waitFor(() => expect(checkFieldConstraint).toHaveBeenCalledTimes(2))
  fireEvent.click(screen.getByRole('button', { name: '撤销修改' }))
  await act(async () => { finish(preview) })
  expect(screen.queryByText('空值 2')).toBeNull()
})

it('恢复副本后清空预检，并丢弃在途请求的迟到结果', async () => {
  const first = render(
    <AntdApp>
      <FieldEditorModal detail={detail} editing={field} onClose={vi.fn()} onSaved={vi.fn()} />
    </AntdApp>,
  )
  await screen.findByText('约束收紧预检')
  fireEvent.change(screen.getByLabelText('最大长度'), { target: { value: '10' } })
  await waitFor(() => expect(localStorage.getItem(
    'modelorg:entity-field:1:1:live:10',
  )).toBeTruthy())
  first.unmount()

  render(
    <AntdApp>
      <FieldEditorModal detail={detail} editing={field} onClose={vi.fn()} onSaved={vi.fn()} />
    </AntdApp>,
  )
  await screen.findByRole('button', { name: '恢复副本' })
  let finish!: (value: typeof preview) => void
  vi.mocked(checkFieldConstraint).mockReturnValueOnce(new Promise((resolve) => {
    finish = resolve
  }))
  fireEvent.click(screen.getByRole('button', { name: '约束收紧预检' }))
  await waitFor(() => expect(checkFieldConstraint).toHaveBeenCalledTimes(1))
  fireEvent.click(screen.getByRole('button', { name: '恢复副本' }))
  expect((screen.getByLabelText('最大长度') as HTMLInputElement).value).toBe('10')
  await act(async () => { finish(preview) })
  expect(screen.queryByText('空值 2')).toBeNull()
})
