import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { FORM_PALETTE } from '../../../utils/process/formJson'
import FormDesigner from './FormDesigner'

const renderDesigner = (onChange = vi.fn()) =>
  render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <FormDesigner
          value={{ rule: [], options: {} }}
          onChange={onChange}
          flowName="测试流程"
          entities={[]}
          flowNodes={[]}
        />
      </AntdApp>
    </ConfigProvider>,
  )

describe('FormDesigner 字段组件库', () => {
  afterEach(cleanup)

  it('左侧面板显示全部参考控件', () => {
    renderDesigner()
    const labels = FORM_PALETTE.flatMap((group) => group.items.map((item) => item.label))
    expect(labels).toContain('图片单选')
    expect(labels).toContain('日期时间范围')
    expect(labels).toContain('计算式')
    expect(labels).toContain('手写签名')
    expect(labels).toContain('子表单')
    expect(labels).toContain('电子签署')
    FORM_PALETTE.flatMap((group) => group.items).forEach((item) => {
      expect(screen.getByRole('button', { name: `添加${item.label}` })).toBeTruthy()
    })
  })

  it('点击新增控件时写入对应 formFieldType', () => {
    const onChange = vi.fn()
    renderDesigner(onChange)
    fireEvent.click(screen.getByRole('button', { name: '添加日期时间范围' }))
    expect(onChange).toHaveBeenCalledTimes(1)
    const next = onChange.mock.calls[0]?.[0]
    expect(next.rule[0].props.formFieldType).toBe('datetimerange')
    expect(next.rule[0].props.type).toBe('datetimerange')
  })
})
