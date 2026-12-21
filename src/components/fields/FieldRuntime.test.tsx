import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, Button, ConfigProvider, Form } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EntityFieldDTO } from '../../api/entity'
import FieldFormItem from './FieldFormItem'
import FieldInput from './FieldInput'
import FieldValue from './FieldValue'
import { isFormEditableField, isInlineEditableField, runtimeFieldType } from './types'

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
})
