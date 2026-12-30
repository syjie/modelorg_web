import { useRef, useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Button, Form, Input } from 'antd'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ProcessFormJson } from '../../types/process'
import type { FormLayout } from '../../utils/process/formLayout'
import { resolveFormRuntimeLayout } from '../../utils/process/formRuntime'
import FormLayoutRenderer, {
  type FormLayoutRendererHandle,
} from './FormLayoutRenderer'

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView

describe('FormLayoutRenderer', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    if (originalScrollIntoView) {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    }
  })

  const settleMutations = () => act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

  it('keeps legacy flat forms in original field order', () => {
    render(
      <FormLayoutRenderer
        layout={null}
        fields={['amount', 'note']}
        renderField={(field) => <div key={field}>字段-{field}</div>}
      />,
    )
    expect(screen.getAllByText(/字段-/).map((item) => item.textContent)).toEqual([
      '字段-amount', '字段-note',
    ])
  })

  it('renders grids, groups, tables, tabs, collapse panels, and steps recursively', () => {
    const layout: FormLayout = {
      version: 1,
      nodes: [
        {
          id: 'group', type: 'group', title: '分组标题', children: [
            {
              id: 'grid', type: 'grid', children: [
                { id: 'amount', type: 'field', field: 'amount', span: 12 },
                { id: 'note', type: 'field', field: 'note', span: 12 },
              ],
            },
          ],
        },
        {
          id: 'table', type: 'table',
          columns: [
            { id: 'col_1', title: '金额列', width: 200, children: [
              { id: 'price', type: 'field', field: 'price' },
            ] },
            { id: 'col_2', title: '说明列', width: 240, children: [
              { id: 'remark', type: 'field', field: 'remark' },
            ] },
          ],
        },
        {
          id: 'tabs', type: 'tabs',
          sections: [
            { id: 'tab_a', title: '标签 A', children: [
              { id: 'customer', type: 'field', field: 'customer' },
            ] },
            { id: 'tab_b', title: '标签 B', children: [
              { id: 'owner', type: 'field', field: 'owner' },
            ] },
          ],
        },
        {
          id: 'collapse', type: 'collapse', title: '折叠区', defaultOpen: true, children: [
            { id: 'detail', type: 'field', field: 'detail' },
          ],
        },
        {
          id: 'steps', type: 'steps',
          sections: [
            { id: 'step_1', title: '第一步', children: [
              { id: 'first', type: 'field', field: 'first' },
            ] },
            { id: 'step_2', title: '第二步', children: [
              { id: 'second', type: 'field', field: 'second' },
            ] },
          ],
        },
      ],
    }
    render(
      <FormLayoutRenderer
        layout={layout}
        fields={[]}
        renderField={(field) => <div key={field}>字段-{field}</div>}
      />,
    )

    expect(screen.getByText('分组标题')).toBeTruthy()
    expect(screen.getByText('金额列')).toBeTruthy()
    expect(screen.getByText('说明列')).toBeTruthy()
    expect(screen.getByText('标签 A')).toBeTruthy()
    expect(screen.getByText('标签 B')).toBeTruthy()
    expect(screen.getByText('折叠区')).toBeTruthy()
    expect(screen.getByText('第一步')).toBeTruthy()
    expect(screen.getByText('字段-amount')).toBeTruthy()
    expect(screen.getByText('字段-price')).toBeTruthy()
    expect(screen.getByText('字段-detail')).toBeTruthy()
    expect(screen.getByText('字段-first')).toBeTruthy()
    expect(screen.getByText('字段-second')).toBeTruthy()
    expect(screen.getByText('字段-owner')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '下一步' }))
    expect(screen.getByText('字段-second')).toBeTruthy()
  })

  it('keeps fields in inactive steps registered for full-form validation', async () => {
    function Harness() {
      const [form] = Form.useForm<Record<string, unknown>>()
      const [result, setResult] = useState('pending')
      const layout: FormLayout = {
        version: 1,
        nodes: [{
          id: 'steps',
          type: 'steps',
          sections: [
            {
              id: 'step_1',
              title: '第一步',
              children: [{ id: 'first', type: 'field', field: 'first' }],
            },
            {
              id: 'step_2',
              title: '第二步',
              children: [{ id: 'second', type: 'field', field: 'second' }],
            },
          ],
        }],
      }
      return (
        <Form form={form} layout="vertical">
          <FormLayoutRenderer
            layout={layout}
            fields={['first', 'second']}
            renderField={(field) => (
              <Form.Item
                key={field}
                name={field}
                rules={[{ required: true, message: `required-${field}` }]}
              >
                <Input aria-label={field} />
              </Form.Item>
            )}
          />
          <Button
            onClick={() => {
              void form.validateFields()
                .then(() => setResult('valid'))
                .catch(() => setResult('invalid'))
            }}
          >
            校验
          </Button>
          <output>{result}</output>
        </Form>
      )
    }

    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '校 验' }))
    await waitFor(() => expect(screen.getByText('invalid')).toBeTruthy())
  })

  it('defaults mobile to one column and honors explicit mobile spans', () => {
    const layout: FormLayout = {
      version: 1,
      desktop: { gap: 20, labelPosition: 'top', labelWidth: 140 },
      mobile: { columns: 2, gap: 8, labelPosition: 'right', labelWidth: 100 },
      nodes: [{
        id: 'grid',
        type: 'grid',
        children: [
          { id: 'amount', type: 'field', field: 'amount', span: 8, mobileSpan: 1 },
          { id: 'note', type: 'field', field: 'note', span: 16, mobileSpan: 2 },
        ],
      }],
    }
    const { container, rerender } = render(
      <FormLayoutRenderer
        layout={layout}
        fields={['amount', 'note']}
        device="desktop"
        renderField={(field) => <div key={field}>字段-{field}</div>}
      />,
    )
    const desktopRoot = container.querySelector<HTMLElement>('.form-layout-root')
    expect(desktopRoot?.dataset.labelPosition).toBe('top')
    expect(desktopRoot?.style.gap).toBe('20px')
    expect(container.querySelector<HTMLElement>('[data-layout-child="amount"]')?.style.gridColumn)
      .toBe('span 8')

    rerender(
      <FormLayoutRenderer
        layout={layout}
        fields={['amount', 'note']}
        device="mobile"
        renderField={(field) => <div key={field}>字段-{field}</div>}
      />,
    )
    const mobileRoot = container.querySelector<HTMLElement>('.form-layout-root')
    expect(mobileRoot?.dataset.device).toBe('mobile')
    expect(mobileRoot?.dataset.labelPosition).toBe('right')
    expect(mobileRoot?.style.gap).toBe('8px')
    expect(container.querySelector<HTMLElement>('[data-layout-child="amount"]')?.style.gridColumn)
      .toBe('span 1')

    rerender(
      <FormLayoutRenderer
        layout={{ ...layout, mobile: undefined }}
        fields={['amount', 'note']}
        device="mobile"
        renderField={(field) => <div key={field}>字段-{field}</div>}
      />,
    )
    expect(container.querySelector<HTMLElement>('[data-layout-child="amount"]')?.style.gridColumn)
      .toBe('span 1')
    expect(container.querySelector<HTMLElement>('[data-layout-child="note"]')?.style.gridColumn)
      .toBe('span 1')
  })

  it('auto-detects mobile viewport changes and honors an explicit preview device', async () => {
    let matches = true
    let changeListener: ((event: MediaQueryListEvent) => void) | undefined
    const mediaQuery = {
      get matches() {
        return matches
      },
      media: '(max-width: 768px)',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (
        _type: string,
        listener: (event: MediaQueryListEvent) => void,
      ) => {
        changeListener = listener
      },
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    } as unknown as MediaQueryList
    vi.spyOn(window, 'matchMedia').mockReturnValue(mediaQuery)
    const layout: FormLayout = {
      version: 1,
      mobile: { columns: 2 },
      nodes: [{ id: 'amount', type: 'field', field: 'amount' }],
    }
    const { container, rerender } = render(
      <FormLayoutRenderer
        layout={layout}
        fields={['amount']}
        renderField={(field) => <div key={field}>字段-{field}</div>}
      />,
    )

    expect(container.querySelector<HTMLElement>('.form-layout-root')?.dataset.device)
      .toBe('mobile')
    expect(container.querySelector<HTMLElement>('[data-layout-child="amount"]')?.style.gridColumn)
      .toBe('span 2')

    matches = false
    act(() => changeListener?.({ matches: false } as MediaQueryListEvent))
    await waitFor(() => {
      expect(container.querySelector<HTMLElement>('.form-layout-root')?.dataset.device)
        .toBe('desktop')
    })

    matches = true
    act(() => changeListener?.({ matches: true } as MediaQueryListEvent))
    await waitFor(() => {
      expect(container.querySelector<HTMLElement>('.form-layout-root')?.dataset.device)
        .toBe('mobile')
    })
    rerender(
      <FormLayoutRenderer
        layout={layout}
        fields={['amount']}
        device="desktop"
        renderField={(field) => <div key={field}>字段-{field}</div>}
      />,
    )
    expect(container.querySelector<HTMLElement>('.form-layout-root')?.dataset.device)
      .toBe('desktop')
  })

  it('falls back to flat field order when designer layout metadata is invalid', () => {
    const form: ProcessFormJson = {
      options: {},
      rule: [
        { type: 'input', field: 'note', title: '备注', props: { formFieldType: 'input' } },
        { type: 'input', field: 'amount', title: '金额', props: { formFieldType: 'input' } },
      ],
      designer: {
        schemaVersion: 1,
        layout: {
          version: 1,
          nodes: [{
            id: 'unknown',
            type: 'unknown',
            children: [{ id: 'amount', type: 'field', field: 'amount' }],
          }],
        } as never,
      },
    }
    const { container } = render(
      <FormLayoutRenderer
        layout={resolveFormRuntimeLayout(form)}
        fields={['note', 'amount']}
        renderField={(field) => <div key={field} data-fallback-field={field}>字段-{field}</div>}
      />,
    )

    expect(container.querySelector('.form-layout-root')).toBeNull()
    expect(Array.from(container.querySelectorAll<HTMLElement>('[data-fallback-field]'))
      .map((item) => item.dataset.fallbackField)).toEqual(['note', 'amount'])
  })

  it('reveals every hidden container containing validation errors', async () => {
    function Harness() {
      const [form] = Form.useForm<Record<string, unknown>>()
      const layoutRef = useRef<FormLayoutRendererHandle>(null)
      const layout: FormLayout = {
        version: 1,
        nodes: [
          {
            id: 'collapse',
            type: 'collapse',
            title: '折叠校验区',
            defaultOpen: false,
            children: [{ id: 'collapsed', type: 'field', field: 'collapsed' }],
          },
          {
            id: 'tabs',
            type: 'tabs',
            sections: [
              {
                id: 'tab_a',
                title: '第一页',
                children: [{ id: 'optional', type: 'field', field: 'optional' }],
              },
              {
                id: 'tab_b',
                title: '第二页',
                children: [{ id: 'tabbed', type: 'field', field: 'tabbed' }],
              },
            ],
          },
          {
            id: 'steps',
            type: 'steps',
            sections: [
              {
                id: 'step_a',
                title: '第一步',
                children: [{ id: 'intro', type: 'field', field: 'intro' }],
              },
              {
                id: 'step_b',
                title: '第二步',
                children: [{ id: 'step_required', type: 'field', field: 'step_required' }],
              },
            ],
          },
        ],
      }
      const required = new Set(['collapsed', 'tabbed', 'step_required'])
      return (
        <Form form={form} layout="vertical">
          <FormLayoutRenderer
            ref={layoutRef}
            layout={layout}
            fields={['collapsed', 'optional', 'tabbed', 'intro', 'step_required']}
            renderField={(field) => (
              <Form.Item
                key={field}
                name={field}
                rules={required.has(field)
                  ? [{ required: true, message: `required-${field}` }]
                  : []}
              >
                <Input aria-label={field} />
              </Form.Item>
            )}
          />
          <Button
            onClick={() => void form.validateFields()
              .catch(() => layoutRef.current?.locateErrors())}
          >
            校验
          </Button>
        </Form>
      )
    }

    const { container } = render(<Harness />)
    const scrollIntoView = vi.fn()
    HTMLElement.prototype.scrollIntoView = scrollIntoView
    fireEvent.click(screen.getByRole('button', { name: '校 验' }))

    await waitFor(() => {
      expect(container.querySelector('.ant-collapse-item-active')?.textContent)
        .toContain('折叠校验区')
      expect(scrollIntoView).toHaveBeenCalled()
      expect(document.activeElement).toBe(screen.getByLabelText('collapsed'))
    })
    expect(screen.getByRole('tab', { name: '第二页' }).getAttribute('aria-selected'))
      .toBe('true')
    await waitFor(() => {
      expect(container.querySelector('.ant-steps-item-active')?.textContent)
        .toContain('第二步')
    })
  })

  it('re-opens an erroring collapse panel when validation is retried', async () => {
    function Harness() {
      const [form] = Form.useForm<Record<string, unknown>>()
      const layoutRef = useRef<FormLayoutRendererHandle>(null)
      const layout: FormLayout = {
        version: 1,
        nodes: [{
          id: 'collapse',
          type: 'collapse',
          title: '折叠校验区',
          defaultOpen: false,
          children: [{ id: 'required', type: 'field', field: 'required' }],
        }],
      }
      const validate = () => {
        void form.validateFields().catch(() => layoutRef.current?.locateErrors())
      }
      return (
        <Form form={form} layout="vertical">
          <FormLayoutRenderer
            ref={layoutRef}
            layout={layout}
            fields={['required']}
            renderField={(field) => (
              <Form.Item
                key={field}
                name={field}
                rules={[{ required: true, message: '必填' }]}
              >
                <Input aria-label={field} />
              </Form.Item>
            )}
          />
          <Button onClick={validate}>校验</Button>
        </Form>
      )
    }

    const { container } = render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '校 验' }))
    await waitFor(() => {
      expect(container.querySelector('.ant-collapse-item-active')?.textContent)
        .toContain('折叠校验区')
    })

    fireEvent.click(screen.getByText('折叠校验区'))
    await waitFor(() => {
      expect(container.querySelector('.ant-collapse-item-active')).toBeNull()
    })

    fireEvent.click(screen.getByRole('button', { name: '校 验' }))
    await waitFor(() => {
      expect(container.querySelector('.ant-collapse-item-active')?.textContent)
        .toContain('折叠校验区')
    })
  })

  it('keeps values when moving back to the previous step', async () => {
    const layout: FormLayout = {
      version: 1,
      nodes: [{
        id: 'steps',
        type: 'steps',
        sections: [
          {
            id: 'step_one',
            title: '第一步',
            children: [{ id: 'first', type: 'field', field: 'first' }],
          },
          {
            id: 'step_two',
            title: '第二步',
            children: [{ id: 'second', type: 'field', field: 'second' }],
          },
        ],
      }],
    }
    render(
      <Form layout="vertical">
        <FormLayoutRenderer
          layout={layout}
          fields={['first', 'second']}
          renderField={(field) => (
            <Form.Item key={field} name={field}>
              <Input aria-label={field} />
            </Form.Item>
          )}
        />
      </Form>,
    )

    fireEvent.click(screen.getByRole('button', { name: '下一步' }))
    fireEvent.change(screen.getByLabelText('second'), { target: { value: '保留值' } })
    fireEvent.click(screen.getByRole('button', { name: '上一步' }))
    expect((screen.getByLabelText('second') as HTMLInputElement).value).toBe('保留值')
  })

  it('locates already-rendered errors again after the user switches away', async () => {
    function Harness() {
      const [form] = Form.useForm<Record<string, unknown>>()
      const layoutRef = useRef<FormLayoutRendererHandle>(null)
      const layout: FormLayout = {
        version: 1,
        nodes: [{
          id: 'tabs',
          type: 'tabs',
          sections: [
            {
              id: 'tab_a',
              title: '第一页',
              children: [{ id: 'optional', type: 'field', field: 'optional' }],
            },
            {
              id: 'tab_b',
              title: '第二页',
              children: [{ id: 'required', type: 'field', field: 'required' }],
            },
          ],
        }],
      }
      return (
        <Form form={form} layout="vertical">
          <FormLayoutRenderer
            ref={layoutRef}
            layout={layout}
            fields={['optional', 'required']}
            renderField={(field) => (
              <Form.Item
                key={field}
                name={field}
                rules={field === 'required'
                  ? [{ required: true, message: '必填' }]
                  : []}
              >
                <Input aria-label={field} />
              </Form.Item>
            )}
          />
          <Button
            onClick={() => void form.validateFields()
              .catch(() => layoutRef.current?.locateErrors())}
          >
            校验
          </Button>
          <Button onClick={() => layoutRef.current?.locateErrors()}>重新定位</Button>
        </Form>
      )
    }

    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: /校\s*验/ }))
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: '第二页' }).getAttribute('aria-selected'))
        .toBe('true')
    })
    fireEvent.click(screen.getByRole('tab', { name: '第一页' }))
    expect(screen.getByRole('tab', { name: '第一页' }).getAttribute('aria-selected'))
      .toBe('true')
    await settleMutations()
    expect(screen.getByRole('tab', { name: '第一页' }).getAttribute('aria-selected'))
      .toBe('true')

    fireEvent.click(screen.getByRole('button', { name: '重新定位' }))
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: '第二页' }).getAttribute('aria-selected'))
        .toBe('true')
    })
  })

  it('does not pull the user back when another tab changes validation state', async () => {
    function Harness() {
      const [form] = Form.useForm<Record<string, unknown>>()
      const layoutRef = useRef<FormLayoutRendererHandle>(null)
      const layout: FormLayout = {
        version: 1,
        nodes: [{
          id: 'tabs',
          type: 'tabs',
          sections: [
            {
              id: 'tab_a',
              title: '第一页',
              children: [{ id: 'optional', type: 'field', field: 'optional' }],
            },
            {
              id: 'tab_b',
              title: '第二页',
              children: [{ id: 'required', type: 'field', field: 'required' }],
            },
            {
              id: 'tab_c',
              title: '第三页',
              children: [{ id: 'probe', type: 'field', field: 'probe' }],
            },
          ],
        }],
      }
      return (
        <Form form={form} layout="vertical">
          <FormLayoutRenderer
            ref={layoutRef}
            layout={layout}
            fields={['optional', 'required', 'probe']}
            renderField={(field) => (
              <Form.Item
                key={field}
                name={field}
                rules={field === 'required'
                  ? [{ required: true, message: '必填' }]
                  : field === 'probe'
                    ? [{ pattern: /^ok$/, message: '格式错误' }]
                    : []}
              >
                <Input aria-label={field} />
              </Form.Item>
            )}
          />
          <Button
            onClick={() => void form.validateFields()
              .catch(() => layoutRef.current?.locateErrors())}
          >
            校验
          </Button>
        </Form>
      )
    }

    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: /校\s*验/ }))
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: '第二页' }).getAttribute('aria-selected'))
        .toBe('true')
    })
    fireEvent.click(screen.getByRole('tab', { name: '第三页' }))
    fireEvent.change(screen.getByLabelText('probe'), { target: { value: 'bad' } })
    await waitFor(() => {
      expect(screen.getByLabelText('probe').closest('.ant-form-item')
        ?.classList.contains('ant-form-item-has-error')).toBe(true)
    })
    await settleMutations()
    expect(screen.getByRole('tab', { name: '第三页' }).getAttribute('aria-selected'))
      .toBe('true')

    fireEvent.change(screen.getByLabelText('probe'), { target: { value: 'ok' } })
    await waitFor(() => {
      expect(screen.getByLabelText('probe').closest('.ant-form-item')
        ?.classList.contains('ant-form-item-has-error')).toBe(false)
    })
    await settleMutations()
    expect(screen.getByRole('tab', { name: '第三页' }).getAttribute('aria-selected'))
      .toBe('true')
  })

  it('stays on the previous step when errors already exist', async () => {
    function Harness() {
      const [form] = Form.useForm<Record<string, unknown>>()
      const layoutRef = useRef<FormLayoutRendererHandle>(null)
      const layout: FormLayout = {
        version: 1,
        nodes: [{
          id: 'steps',
          type: 'steps',
          sections: [
            {
              id: 'step_a',
              title: '第一步',
              children: [{ id: 'intro', type: 'field', field: 'intro' }],
            },
            {
              id: 'step_b',
              title: '第二步',
              children: [{ id: 'required', type: 'field', field: 'required' }],
            },
          ],
        }],
      }
      return (
        <Form form={form} layout="vertical">
          <FormLayoutRenderer
            ref={layoutRef}
            layout={layout}
            fields={['intro', 'required']}
            renderField={(field) => (
              <Form.Item
                key={field}
                name={field}
                rules={field === 'required'
                  ? [{ required: true, message: '必填' }]
                  : field === 'intro'
                    ? [{ pattern: /^ok$/, message: '格式错误' }]
                    : []}
              >
                <Input aria-label={field} />
              </Form.Item>
            )}
          />
          <Button
            onClick={() => void form.validateFields()
              .catch(() => layoutRef.current?.locateErrors())}
          >
            校验
          </Button>
        </Form>
      )
    }

    const { container } = render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '校 验' }))
    await waitFor(() => {
      expect(container.querySelector('.ant-steps-item-active')?.textContent)
        .toContain('第二步')
    })

    fireEvent.click(screen.getByRole('button', { name: '上一步' }))
    fireEvent.change(screen.getByLabelText('intro'), { target: { value: 'bad' } })
    await waitFor(() => {
      expect(screen.getByLabelText('intro').closest('.ant-form-item')
        ?.classList.contains('ant-form-item-has-error')).toBe(true)
    })
    await settleMutations()
    expect(container.querySelector('.ant-steps-item-active')?.textContent)
      .toContain('第一步')

    fireEvent.change(screen.getByLabelText('intro'), { target: { value: 'ok' } })
    await waitFor(() => {
      expect(screen.getByLabelText('intro').closest('.ant-form-item')
        ?.classList.contains('ant-form-item-has-error')).toBe(false)
    })
    await settleMutations()
    expect(container.querySelector('.ant-steps-item-active')?.textContent)
      .toContain('第一步')
  })
})
