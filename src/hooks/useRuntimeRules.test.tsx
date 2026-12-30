import { act, renderHook, waitFor } from '@testing-library/react'
import { Form } from 'antd'
import { describe, expect, it, vi } from 'vitest'

import type { DesignRule } from '../types/rules'
import { setBusinessClock } from '../utils/businessClock'
import { useRuntimeRules } from './useRuntimeRules'

const buttonRule: DesignRule = {
  id: 'apply_amount',
  name: '应用金额',
  enabled: true,
  priority: 1,
  trigger: 'button_click',
  when: { field: 'a', op: 'eq', value: 1 },
  then: [
    { target: 'b', action: 'set', value: 2 },
    { target: 'b', action: 'readonly', value: true },
  ],
}

describe('useRuntimeRules', () => {
  it('按钮规则只执行一次，重复点击会按当前值重新求值', async () => {
    const { result } = renderHook(() => {
      const [form] = Form.useForm()
      const runtime = useRuntimeRules(form, {
        fields: [{ field: 'a', type: 'number' }, { field: 'b', type: 'number' }],
        rules: [buttonRule],
        baseStates: {
          a: { visible: true, required: false, readonly: false },
          b: { visible: true, required: false, readonly: false },
        },
        triggers: ['field_change'],
      })
      return { form, runtime }
    })

    act(() => result.current.form.setFieldsValue({ a: 1, b: 0 }))
    act(() => result.current.runtime.runButtonClick(buttonRule.id))
    await waitFor(() => expect(result.current.form.getFieldValue('b')).toBe(2))
    expect(result.current.runtime.states.b.readonly).toBe(true)

    act(() => result.current.form.setFieldsValue({ b: 7 }))
    act(() => result.current.form.setFieldsValue({ a: 0 }))
    act(() => result.current.form.setFieldsValue({ a: 1 }))
    await waitFor(() => expect(result.current.form.getFieldValue('b')).toBe(7))

    act(() => result.current.runtime.runButtonClick(buttonRule.id))
    await waitFor(() => expect(result.current.form.getFieldValue('b')).toBe(2))

    act(() => result.current.runtime.resetButtonState())
    await waitFor(() => expect(result.current.runtime.states.b.readonly).toBe(false))
  })

  it('时间公式使用服务端提供的固定业务时钟', async () => {
    setBusinessClock('2026-03-01T16:30:00.123Z', 'Asia/Shanghai')
    const { result } = renderHook(() => {
      const [form] = Form.useForm()
      const runtime = useRuntimeRules(form, {
        fields: [{ field: 'submitted_at', type: 'string' }],
        rules: [],
        baseStates: {
          submitted_at: { visible: true, required: false, readonly: true },
        },
        triggers: ['page_load'],
        formulas: [{
          target: 'submitted_at',
          config: {
            expression: 'NOW()',
            result_type: 'string',
          },
        }],
      })
      return { form, runtime }
    })
    await waitFor(() => expect(result.current.form.getFieldValue('submitted_at'))
      .toBe('2026-03-02T00:30:00.123+08:00'))
  })

  it('页面加载、字段变更和提交规则按各自入口执行', async () => {
    const pageRule: DesignRule = {
      id: 'page_value', name: '页面值', enabled: true, priority: 1,
      trigger: 'page_load',
      when: { field: 'a', op: 'eq', value: 0 },
      then: [{ target: 'b', action: 'set', value: 10 }],
    }
    const fieldRule: DesignRule = {
      id: 'field_value', name: '字段值', enabled: true, priority: 2,
      trigger: 'field_change',
      when: { field: 'a', op: 'eq', value: 1 },
      then: [{ target: 'b', action: 'set', value: 20 }],
    }
    const submitRule: DesignRule = {
      id: 'submit_value', name: '提交值', enabled: true, priority: 3,
      trigger: 'submit',
      when: { field: 'a', op: 'eq', value: 1 },
      then: [{ target: 'b', action: 'set', value: 30 }],
    }
    const { result } = renderHook(() => {
      const [form] = Form.useForm()
      const runtime = useRuntimeRules(form, {
        fields: [{ field: 'a', type: 'number' }, { field: 'b', type: 'number' }],
        rules: [pageRule, fieldRule, submitRule],
        baseStates: {
          a: { visible: true, required: false, readonly: false },
          b: { visible: true, required: false, readonly: false },
        },
        triggers: ['page_load', 'field_change', 'submit'],
        initialValues: { a: 0, b: 0 },
        active: true,
        resetKey: 'entry-split',
      })
      return { form, runtime }
    })

    await waitFor(() => expect(result.current.form.getFieldValue('b')).toBe(10))
    expect(result.current.runtime.states.b.readonly).toBe(false)

    act(() => result.current.form.setFieldsValue({ a: 1 }))
    await waitFor(() => expect(result.current.form.getFieldValue('b')).toBe(20))
    expect(result.current.form.getFieldValue('b')).not.toBe(30)

    act(() => result.current.form.setFieldsValue({ a: 2 }))
    act(() => result.current.form.setFieldsValue({ a: 0 }))
    await waitFor(() => expect(result.current.form.getFieldValue('b')).toBe(20))
  })

  it('页面加载与字段变更跳转按入口生效且初始数据不误触发', async () => {
    const pageJump = vi.fn()
    const fieldJump = vi.fn()
    const pageRule: DesignRule = {
      id: 'page_jump', name: '加载后跳转', enabled: true, priority: 1,
      trigger: 'page_load',
      when: {
        left: { kind: 'variable', variable: 'current_user_id' },
        op: 'not_empty',
      },
      then: [{ target: '', action: 'jump', value: '/app/tasks' }],
    }
    const fieldRule: DesignRule = {
      id: 'field_jump', name: '选择后跳转', enabled: true, priority: 2,
      trigger: 'field_change',
      when: { field: 'a', op: 'eq', value: 1 },
      then: [{ target: '', action: 'jump', value: '/app/instances/9' }],
    }
    const { result, rerender } = renderHook(
      ({ active, page }) => {
        const [form] = Form.useForm()
        const runtime = useRuntimeRules(form, {
          fields: [{ field: 'a', type: 'number' }, { field: 'b', type: 'number' }],
          rules: page ? [pageRule, fieldRule] : [fieldRule],
          baseStates: {
            a: { visible: true, required: false, readonly: false },
            b: { visible: true, required: false, readonly: false },
          },
          triggers: ['page_load', 'field_change', 'submit'],
          variables: { current_user_id: 7 },
          active,
          resetKey: 'page-1',
          initialValues: { a: 0 },
          onJump: (target) => {
            if (target === '/app/tasks') pageJump(target)
            else fieldJump(target)
          },
        })
        return { form, runtime }
      },
      {
        initialProps: { active: false, page: true },
      },
    )
    await act(async () => { await Promise.resolve() })
    expect(pageJump).not.toHaveBeenCalled()
    expect(fieldJump).not.toHaveBeenCalled()

    rerender({ active: true, page: true })
    await waitFor(() => expect(pageJump).toHaveBeenCalledTimes(1))
    expect(pageJump).toHaveBeenCalledWith('/app/tasks')
    expect(fieldJump).not.toHaveBeenCalled()

    act(() => result.current.form.setFieldsValue({ a: 1 }))
    rerender({ active: true, page: true })
    await waitFor(() => expect(fieldJump).toHaveBeenCalledTimes(1))
    expect(fieldJump).toHaveBeenCalledWith('/app/instances/9')

    act(() => result.current.form.setFieldsValue({ a: 2 }))
    rerender({ active: true, page: true })
    act(() => result.current.form.setFieldsValue({ a: 1 }))
    rerender({ active: true, page: true })
    await waitFor(() => expect(fieldJump).toHaveBeenCalledTimes(2))
  })

  it('按钮跳转在点击时执行并返回目标地址', async () => {
    const onJump = vi.fn()
    const { result } = renderHook(() => {
      const [form] = Form.useForm()
      const runtime = useRuntimeRules(form, {
        fields: [{ field: 'a', type: 'number' }],
        rules: [{
          id: 'go', name: '去任务', enabled: true, priority: 1,
          trigger: 'button_click',
          when: { field: 'a', op: 'eq', value: 1 },
          then: [{ target: '', action: 'jump', value: '/app/tasks' }],
        }],
        baseStates: {
          a: { visible: true, required: false, readonly: false },
        },
        triggers: ['field_change'],
        onJump,
      })
      return { form, runtime }
    })
    act(() => result.current.form.setFieldsValue({ a: 1 }))
    let outcome: { jump?: string } = {}
    act(() => {
      outcome = result.current.runtime.runButtonClick('go')
    })
    expect(outcome.jump).toBe('/app/tasks')
    expect(onJump).toHaveBeenCalledTimes(1)
    expect(onJump).toHaveBeenCalledWith('/app/tasks')
  })
})
