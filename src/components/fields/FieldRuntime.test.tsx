import { useState, type ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, Button, ConfigProvider, Form } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EntityFieldDTO } from '../../api/entity'
import FieldFormItem from './FieldFormItem'
import FieldInput from './FieldInput'
import FieldValue from './FieldValue'
import {
  isFormEditableField,
  isFormVisibleField,
  isInlineEditableField,
  runtimeFieldType,
} from './types'

function makeField(overrides: Partial<EntityFieldDTO>): EntityFieldDTO {
  return {
    id: 1,
    entity_id: 1,
    field: 'value',
    type: 'input',
    label: '字段',
    default_source: '',
    sort: 1,
    status: 1,
    is_system: false,
    ...overrides,
  }
}

function wrap(node: ReactNode) {
  return (
    <ConfigProvider locale={zhCN}>
      <AntdApp>{node}</AntdApp>
    </ConfigProvider>
  )
}

describe('字段运行态控件', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('图片单选按 formFieldType 渲染图片选项并回传选项值', () => {
    const onChange = vi.fn()
    const field = makeField({
      type: 'radio',
      props_json: { formFieldType: 'imageRadio' },
      options_json: [
        { label: '甲', value: 'a', image: '/a.png' },
        { label: '乙', value: 'b', image: '/b.png' },
      ],
    })

    const { container } = render(wrap(<FieldInput field={field} onChange={onChange} />))

    expect(screen.getByAltText('甲')).toBeTruthy()
    const radios = container.querySelectorAll('input[type="radio"]')
    fireEvent.click(radios[1])
    expect(onChange).toHaveBeenCalledWith('b')
  })

  it('说明字段统一读取内容、描述和字段级占位文案', () => {
    render(wrap(
      <FieldInput
        field={makeField({
          type: 'desc',
          props_json: { formFieldType: 'desc', placeholder: '请阅读须知' },
        })}
      />,
    ))
    expect(screen.getByText('请阅读须知')).toBeTruthy()
  })

  it('未显式配置小数位的数字字段从整数继续输入小数时保留两位精度', () => {
    const field = makeField({ type: 'number', label: '单价' })
    const onChange = vi.fn()
    function Controlled() {
      const [value, setValue] = useState<unknown>('2500.0')
      return <FieldInput field={field} value={value} onChange={(next) => {
        onChange(next)
        setValue(next)
      }} />
    }
    render(wrap(<Controlled />))
    const input = screen.getByRole('spinbutton')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '2500.0' } })
    fireEvent.change(input, { target: { value: '2500.01' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith('2500.01')
    expect((input as HTMLInputElement).value).toBe('2500.01')
  })

  it('数值范围校验不经过 Number，超出精确最大值的值会被拦截', async () => {
    const onFinish = vi.fn()
    const field = makeField({
      field: 'amount',
      type: 'number',
      label: '金额',
      validate_json: { max_value: '9007199254740992' },
    })
    render(wrap(
      <Form onFinish={onFinish}>
        <FieldFormItem field={field} />
        <Button htmlType="submit">提交</Button>
      </Form>,
    ))
    fireEvent.change(screen.getByRole('spinbutton'), {
      target: { value: '9007199254740993' },
    })
    fireEvent.click(screen.getByRole('button', { name: /提\s*交/ }))
    expect(await screen.findByText('金额不能大于 9007199254740992')).toBeTruthy()
    expect(onFinish).not.toHaveBeenCalled()
  })

  it('级联、评分和日期范围使用对应控件', () => {
    const cascade = makeField({
      type: 'cascader',
      props_json: { formFieldType: 'cascader' },
      options_json: [
        {
          label: '一级选项',
          value: 'group',
          children: [{ label: '二级选项', value: 'item' }],
        },
      ],
    })
    const rate = makeField({
      type: 'number',
      props_json: { formFieldType: 'rate', max: 5 },
    })
    const range = makeField({
      type: 'datetimerange',
      props_json: { formFieldType: 'datetimerange' },
    })

    const { container } = render(
      wrap(
        <>
          <FieldInput field={cascade} />
          <FieldInput field={rate} />
          <FieldInput field={range} />
        </>,
      ),
    )

    expect(container.querySelector('.ant-cascader')).toBeTruthy()
    expect(container.querySelectorAll('.ant-rate-star')).toHaveLength(5)
    expect(container.querySelector('.ant-picker-range')).toBeTruthy()
  })

  it('数值输入使用字符串模式保留定点小数', () => {
    const field = makeField({ type: 'number' })
    render(wrap(
      <FieldInput
        field={field}
        value="99999999999999.99"
        onChange={() => undefined}
      />,
    ))
    const input = screen.getByRole('spinbutton') as HTMLInputElement
    expect(input.value).toBe('99999999999999.99')
  })

  it('签名字段沿用附件上传控件，并区分表单编辑与行内编辑', () => {
    const field = makeField({
      type: 'attachment',
      props_json: { formFieldType: 'signature' },
    })

    render(wrap(<FieldInput field={field} value={[]} />))

    expect(screen.getByRole('button', { name: /上传附件/ })).toBeTruthy()
    expect(runtimeFieldType(field)).toBe('signature')
    expect(isFormEditableField(field)).toBe(true)
    expect(isInlineEditableField(field)).toBe(false)
    expect(isFormEditableField(makeField({ props_json: { formFieldType: 'stat' } }))).toBe(false)
  })

  it('实体计算字段在流程表单中可见但不可编辑', () => {
    const computed = makeField({
      type: 'number',
      props_json: { formFieldType: 'calculate' },
      formula_json: { expression: 'price * quantity' },
    })
    expect(isFormVisibleField(computed)).toBe(true)
    expect(isFormEditableField(computed)).toBe(false)
  })

  it('FieldValue 展示日期范围、级联路径和图片选项名称', () => {
    const range = makeField({
      type: 'datetimerange',
      props_json: { formFieldType: 'datetimerange' },
    })
    const cascade = makeField({
      type: 'cascader',
      props_json: { formFieldType: 'cascader' },
      options_json: [
        {
          label: '一级选项',
          value: 'group',
          children: [{ label: '二级选项', value: 'item' }],
        },
      ],
    })
    const image = makeField({
      type: 'radio',
      props_json: { formFieldType: 'imageRadio' },
      options_json: [{ label: '图片甲', value: 'a' }],
    })

    render(
      wrap(
        <>
          <FieldValue field={range} value={['2026-12-17T09:00:00', '2026-12-18T18:00:00']} />
          <FieldValue field={cascade} value={['group', 'item']} />
          <FieldValue field={image} value="a" />
        </>,
      ),
    )

    expect(screen.getByText('2026-12-17 09:00:00 ~ 2026-12-18 18:00:00')).toBeTruthy()
    expect(screen.getByText('一级选项 / 二级选项')).toBeTruthy()
    expect(screen.getByText('图片甲')).toBeTruthy()
  })

  it('表单按字段配置校验手机号', async () => {
    const onFinish = vi.fn()
    const field = makeField({
      field: 'mobile',
      label: '手机号',
      validate_json: { format: 'phone' },
      props_json: { formFieldType: 'phone' },
    })

    render(
      wrap(
        <Form onFinish={onFinish}>
          <FieldFormItem field={field} />
          <Button htmlType="submit">提交</Button>
        </Form>,
      ),
    )

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '123' } })
    fireEvent.click(screen.getByRole('button', { name: /提\s*交/ }))

    expect(await screen.findByText('请输入正确的手机号')).toBeTruthy()
    await waitFor(() => expect(onFinish).not.toHaveBeenCalled())
  })

  it('网址字段使用 URL 输入并校验格式', async () => {
    const onFinish = vi.fn()
    const field = makeField({
      field: 'website',
      label: '网址',
      validate_json: { format: 'url' },
      props_json: { formFieldType: 'url' },
    })

    render(
      wrap(
        <Form onFinish={onFinish}>
          <FieldFormItem field={field} />
          <Button htmlType="submit">提交</Button>
        </Form>,
      ),
    )

    const input = screen.getByRole('textbox')
    expect(input.getAttribute('type')).toBe('url')
    fireEvent.change(input, { target: { value: 'not-a-url' } })
    fireEvent.click(screen.getByRole('button', { name: /提\s*交/ }))

    expect(await screen.findByText('请输入正确的网址')).toBeTruthy()
    await waitFor(() => expect(onFinish).not.toHaveBeenCalled())
  })

  it('字段规则提示以状态区域渲染并在规则撤销后消失', () => {
    const field = makeField({ field: 'amount', type: 'number', label: '金额' })
    const { rerender } = render(wrap(
      <Form>
        <FieldFormItem field={field} hint="超过限额需说明" />
      </Form>,
    ))
    expect(screen.getByRole('status').textContent).toBe('超过限额需说明')
    rerender(wrap(
      <Form>
        <FieldFormItem field={field} hint="" />
      </Form>,
    ))
    expect(screen.queryByRole('status')).toBeNull()
  })
})
