import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import LookupConfigEditor from './LookupConfigEditor'

afterEach(cleanup)

const note = {
  id: 1, field: 'note', label: '备注', type: 'input', entity_id: 2,
  status: 1, is_system: false, sort: 1, default_source: '',
}
const flag = { ...note, id: 2, field: 'active', label: '有效', type: 'switch' }

it('添加复制映射时仅提供兼容来源，修改覆盖策略后可以移除', async () => {
  const onChange = vi.fn()
  const props = { sources: [flag, note], targets: [{ ...note, field: 'copy', label: '历史备注' }], onChange }
  const { rerender } = render(<LookupConfigEditor {...props} />)
  fireEvent.mouseDown(screen.getByRole('combobox'))
  fireEvent.click(await screen.findByText('历史备注（copy · input）'))
  const value = { copy: { source: 'note', overwrite: false } }
  expect(onChange).toHaveBeenLastCalledWith(value)
  rerender(<LookupConfigEditor {...props} value={value} />)
  fireEvent.click(screen.getByLabelText('历史备注 覆盖已有值'))
  expect(onChange).toHaveBeenLastCalledWith({ copy: { source: 'note', overwrite: true } })
  fireEvent.click(screen.getByRole('button', { name: /移\s*除/ }))
  expect(onChange).toHaveBeenLastCalledWith({})
})

it('布尔条件保留 false，编辑文本时保留旧版多值过滤', () => {
  const onChange = vi.fn()
  const value = { active: true, note: '甲', legacy: ['A', 'B'] }
  render(<LookupConfigEditor sources={[flag, note]} onChange={onChange} value={value} />)
  fireEvent.click(screen.getByLabelText('有效 等于'))
  expect(onChange).toHaveBeenLastCalledWith({ ...value, active: false })
  fireEvent.change(screen.getByLabelText('备注 等于'), { target: { value: '乙' } })
  expect(onChange).toHaveBeenLastCalledWith({ ...value, note: '乙' })
})

it('包含服务端 lookupColumn 支持的文本与组织类单值字段', async () => {
  const extended = [
    { ...note, id: 3, field: 'detail_text', label: '详情', type: 'richtext' },
    { ...note, id: 4, field: 'assignee', label: '负责人', type: 'member' },
    { ...note, id: 5, field: 'department', label: '部门', type: 'department' },
    { ...note, id: 6, field: 'source_value', label: '数据源值', type: 'dataSource' },
  ]
  render(<LookupConfigEditor sources={extended} onChange={vi.fn()} />)
  fireEvent.mouseDown(screen.getByRole('combobox'))
  for (const label of [
    '详情（detail_text · richtext）',
    '负责人（assignee · member）',
    '部门（department · department）',
    '数据源值（source_value · dataSource）',
  ]) {
    expect(await screen.findByText(label)).toBeTruthy()
  }
})

it('与服务端 lookupColumn 的完整单值业务列集合一致', async () => {
  const supported = [
    'input', 'textarea', 'richtext', 'number', 'date', 'datetime', 'time',
    'select', 'radio', 'switch', 'serial', 'region', 'member', 'department', 'dataSource',
  ]
  const unsupported = [
    'datetimerange', 'checkbox', 'cascader', 'location', 'attachment',
    'lookup', 'masterDetail',
  ]
  const sources = [
    ...supported.map((type, index) => ({
      ...note, id: 20 + index, field: `supported_${index}`, label: `支持${index}`, type,
    })),
    ...unsupported.map((type, index) => ({
      ...note, id: 60 + index, field: `unsupported_${index}`, label: `不支持${index}`, type,
    })),
  ]
  render(<LookupConfigEditor sources={sources} onChange={vi.fn()} />)
  const combobox = screen.getByRole('combobox')
  fireEvent.mouseDown(combobox)
  for (let index = 0; index < supported.length; index += 1) {
    fireEvent.change(combobox, { target: { value: `支持${index}` } })
    expect(await screen.findByText(`支持${index}（supported_${index} · ${supported[index]}）`)).toBeTruthy()
  }
  for (let index = 0; index < unsupported.length; index += 1) {
    fireEvent.change(combobox, { target: { value: `不支持${index}` } })
    await waitFor(() => expect(
      screen.queryByText(`不支持${index}（unsupported_${index} · ${unsupported[index]}）`),
    ).toBeNull())
  }
})

it('查找带出来源排除系统字段且不提供无可写来源的目标', async () => {
  const system = { ...note, id: 8, field: 'system_code', label: '系统编码', is_system: true }
  const copied = { ...note, id: 9, field: 'copy', label: '历史编码' }
  render(
    <LookupConfigEditor
      sources={[system]}
      targets={[copied]}
      onChange={vi.fn()}
    />,
  )
  fireEvent.mouseDown(screen.getByRole('combobox'))
  expect(screen.queryByText('系统编码（system_code · input）')).toBeNull()
  expect(screen.queryByText('历史编码（copy · input）')).toBeNull()
})

it('组织类目标字段可选择同类型来源并设置覆盖策略', async () => {
  const assignee = { ...note, id: 4, field: 'assignee', label: '负责人', type: 'member' }
  const copied = { ...assignee, id: 7, field: 'assignee_copy', label: '历史负责人' }
  const onChange = vi.fn()
  const { rerender } = render(
    <LookupConfigEditor sources={[assignee]} targets={[copied]} onChange={onChange} />,
  )
  fireEvent.mouseDown(screen.getByRole('combobox'))
  fireEvent.click(await screen.findByText('历史负责人（assignee_copy · member）'))
  const value = { assignee_copy: { source: 'assignee', overwrite: false } }
  expect(onChange).toHaveBeenLastCalledWith(value)
  rerender(
    <LookupConfigEditor sources={[assignee]} targets={[copied]} value={value} onChange={onChange} />,
  )
  fireEvent.click(screen.getByLabelText('历史负责人 覆盖已有值'))
  expect(onChange).toHaveBeenLastCalledWith({
    assignee_copy: { source: 'assignee', overwrite: true },
  })
})

it('数值回写映射保留并允许配置运算符', async () => {
  const amount = { ...note, id: 10, field: 'amount', label: '金额', type: 'number' }
  const discounted = { ...amount, id: 11, field: 'discounted', label: '折后金额' }
  const paid = { ...amount, id: 12, field: 'paid', label: '已付' }
  const onChange = vi.fn()
  const props = {
    sources: [amount, discounted],
    targets: [paid],
    onChange,
  }
  const { rerender } = render(<LookupConfigEditor {...props} />)
  fireEvent.mouseDown(screen.getByRole('combobox'))
  fireEvent.click(await screen.findByText('已付（paid · number）'))
  expect(onChange).toHaveBeenLastCalledWith({
    paid: { source: 'amount', overwrite: false, operator: 'replace' },
  })

  const value = {
    paid: { source: 'amount', overwrite: false, operator: 'increase', future: 'keep' },
  }
  rerender(<LookupConfigEditor {...props} value={value} />)
  const sourceSelect = screen.getAllByLabelText('已付 来源').find(
    (element) => element.getAttribute('role') === 'combobox',
  )
  expect(sourceSelect).toBeTruthy()
  fireEvent.mouseDown(sourceSelect!)
  fireEvent.click(await screen.findByText('折后金额（discounted · number）'))
  expect(onChange).toHaveBeenLastCalledWith({
    paid: { source: 'discounted', overwrite: false, operator: 'increase', future: 'keep' },
  })
  fireEvent.click(screen.getByLabelText('已付 覆盖已有值'))
  expect(onChange).toHaveBeenLastCalledWith({
    paid: { source: 'amount', overwrite: true, operator: 'increase', future: 'keep' },
  })
  const operatorSelect = screen.getAllByLabelText('已付 写入方式').find(
    (element) => element.getAttribute('role') === 'combobox',
  )
  expect(operatorSelect).toBeTruthy()
  fireEvent.mouseDown(operatorSelect!)
  fireEvent.click(await screen.findByText('扣减（decrease）'))
  expect(onChange).toHaveBeenLastCalledWith({
    paid: { source: 'amount', overwrite: false, operator: 'decrease', future: 'keep' },
  })
})
