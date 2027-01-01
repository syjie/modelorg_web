import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EntityDetailDTO } from '../../../api/entity'
import { fetchAdminEntityDetail } from '../../../api/entity'
import type { ProcessFormJson } from '../../../types/process'
import { FORM_PALETTE } from '../../../utils/process/formJson'
import { collectLayoutFields, collectNodeIds } from '../../../utils/process/formLayout'
import FormDesigner from './FormDesigner'

vi.mock('../../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/entity')>()
  return {
    ...actual,
    fetchAdminEntityDetail: vi.fn(),
  }
})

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

  it('按引用链接选中指定字段且不改写表单', () => {
    const change = vi.fn()
    const { container } = render(<AntdApp><FormDesigner initialField="memo" value={{ rule: [
      { type: 'input', field: 'name', title: '名称' },
      { type: 'input', field: 'memo', title: '备注说明' },
    ], options: {} }} onChange={change} flowName="测试" entities={[]} flowNodes={[]} /></AntdApp>)
    expect(container.querySelector('.fd-field-row.is-active')?.textContent).toContain('备注说明')
    expect(change).not.toHaveBeenCalled()
  })

  it('按检查问题定位时滚动、聚焦并高亮字段节点', async () => {
    const { container } = render(
      <AntdApp>
        <FormDesigner
          initialField="memo"
          value={{
            rule: [
              { type: 'input', field: 'name', title: '名称' },
              { type: 'input', field: 'memo', title: '备注说明' },
            ],
            options: {},
          }}
          onChange={vi.fn()}
          flowName="测试"
          entities={[]}
          flowNodes={[]}
        />
      </AntdApp>,
    )
    const row = container.querySelector<HTMLElement>('[data-form-field="memo"]')
    await waitFor(() => {
      expect(row?.classList.contains('is-focus-target')).toBe(true)
      expect(document.activeElement).toBe(row)
    })
  })

  it('子流程映射未移除时阻止删除并可定位对应节点', async () => {
    const change = vi.fn()
    const locate = vi.fn()
    render(<AntdApp><FormDesigner value={{ rule: [
      { type: 'input', field: 'memo', title: '备注说明' },
    ], options: {} }} onChange={change} flowName="测试" entities={[]} onLocateReference={locate}
      flowNodes={[{
        nodeId: 'child', nodeName: '归档', nodeDisplayName: '归档', type: 'subflow',
        nodeType: 13, nodeFrom: 'start', nodeTo: ['end'], extra: {},
        nodeProperty: { subflowConfig: {
          flowId: 2, flowVersionId: 21,
          inputMapping: [{ source: { kind: 'field', field: 'memo' }, target: 'note', missing: 'error' }],
          outputMapping: [], rejectNextNodeId: '', closeNextNodeId: '', timeoutNextNodeId: '', timeoutSeconds: 0,
        } },
      }]} /></AntdApp>)
    fireEvent.click(screen.getByRole('button', { name: '删除备注说明' }))
    const dialog = within(await screen.findByRole('dialog'))
    const confirm = dialog.getByRole('button', { name: '删除并清理' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    fireEvent.click(dialog.getByRole('button', { name: '定位配置' }))
    expect(locate).toHaveBeenCalledWith(
      'child',
      'nodeProperty.subflowConfig.inputMapping[0].source.field',
      'memo',
      'mapping',
    )
    expect(change).not.toHaveBeenCalled()
  })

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

  it('启用容器布局后可添加、查看层级并移出容器', async () => {
    const changes: ProcessFormJson[] = []
    function Harness() {
      const [value, setValue] = useState<ProcessFormJson>({
        rule: [
          { type: 'input', field: 'amount', title: '金额', props: {} },
          { type: 'input', field: 'note', title: '说明', props: {} },
        ],
        options: {},
      })
      return (
        <FormDesigner
          value={value}
          onChange={(next) => {
            changes.push(next)
            setValue(next)
          }}
          flowName="测试流程"
          entities={[]}
          flowNodes={[]}
        />
      )
    }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <Harness />
        </AntdApp>
      </ConfigProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: '启用容器布局' }))
    expect(changes[changes.length - 1]?.designer?.layout).toMatchObject({
      version: 1,
      nodes: [
        { type: 'field', field: 'amount' },
        { type: 'field', field: 'note' },
      ],
    })

    const containerSelect = screen.getByRole('combobox', { name: '添加布局容器' })
    fireEvent.mouseDown(containerSelect)
    fireEvent.click(await screen.findByText('标签页', {
      selector: '.ant-select-item-option-content',
    }))
    const layout = changes[changes.length - 1]?.designer?.layout as {
      nodes: Array<{ type: string; sections?: unknown[] }>
    }
    expect(layout.nodes[layout.nodes.length - 1]?.type).toBe('tabs')
    expect(layout.nodes[layout.nodes.length - 1]?.sections).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: '层级树' }))
    const hierarchy = within(screen.getByLabelText('容器层级树'))
    expect(hierarchy.getByText('标签页')).toBeTruthy()
    fireEvent.click(hierarchy.getByRole('button', { name: '移出' }))
    const dissolved = changes[changes.length - 1]?.designer?.layout as {
      nodes: Array<{ type: string }>
    }
    expect(dissolved.nodes.some((node) => node.type === 'tabs')).toBe(false)
    expect(dissolved.nodes.map((node) => node.type)).toEqual(['field', 'field'])
  })

  it('画布使用递归子字段规则，并在删除或复制父字段时同步布局', async () => {
    const changes: ProcessFormJson[] = []
    const removedFields: string[] = []
    function Harness() {
      const [value, setValue] = useState<ProcessFormJson>({
        rule: [{
          type: 'subform',
          field: 'items',
          title: '明细',
          props: { formFieldType: 'subform' },
          children: [
            {
              type: 'input',
              field: 'item_name',
              title: '子字段',
              props: { formFieldType: 'input' },
            },
            {
              type: 'input',
              field: 'item_note',
              title: '子备注',
              props: { formFieldType: 'input' },
            },
          ],
        }],
        options: {},
        designer: {
          schemaVersion: 1,
          rules: [{
            id: 'child_rule',
            name: '子字段规则',
            enabled: true,
            priority: 1,
            trigger: 'field_change',
            when: { all: [{ field: 'item_name', op: 'not_empty' }] },
            then: [{ target: 'item_note', action: 'required', value: true }],
          }],
          formulas: [{
            id: 'child_formula',
            name: '子字段公式',
            target: 'item_note',
            expression: 'LEN(item_name)',
          }],
          layout: {
            version: 1,
            nodes: [
              { id: 'parent', type: 'field', field: 'items' },
              { id: 'child_one', type: 'field', field: 'item_name' },
              { id: 'child_two', type: 'field', field: 'item_note' },
            ],
          },
        },
      })
      return (
        <FormDesigner
          value={value}
          onChange={(next) => {
            changes.push(next)
            setValue(next)
          }}
          flowName="测试流程"
          entities={[]}
          flowNodes={[]}
          onFieldRemove={(field) => removedFields.push(field)}
        />
      )
    }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <Harness />
        </AntdApp>
      </ConfigProvider>,
    )

    expect(screen.getByText('子字段')).toBeTruthy()
    expect(screen.getByText('子备注')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '复制明细' }))
    const duplicated = changes[changes.length - 1]
    const duplicatedChildren = duplicated.rule[0].children || []
    expect(new Set(duplicatedChildren.map((child) => child.field)).size).toBe(2)
    expect(collectLayoutFields(duplicated.designer?.layout as any)).toHaveLength(6)

    fireEvent.click(screen.getByRole('button', { name: '删除明细' }))
    const confirm = await screen.findByRole('button', { name: '删除并清理' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    const dialog = within(screen.getByRole('dialog'))
    const impacts = dialog.getAllByRole('checkbox')
    expect(impacts.length).toBeGreaterThanOrEqual(2)
    fireEvent.click(impacts[0])
    expect(confirm.disabled).toBe(true)
    for (const item of impacts.slice(1)) fireEvent.click(item)
    expect(confirm.disabled).toBe(false)
    fireEvent.click(confirm)
    const deleted = changes[changes.length - 1]
    expect(deleted.rule).toHaveLength(1)
    expect(deleted.rule[0].title).toBe('明细 副本')
    expect(collectLayoutFields(deleted.designer?.layout as any)).toHaveLength(3)
    expect(deleted.designer?.rules).toEqual([])
    expect(deleted.designer?.formulas).toEqual([])
    expect(removedFields).toEqual(['items', 'item_name', 'item_note'])
  })

  it('编辑容器标题、展开状态、分区和表格列', () => {
    const changes: ProcessFormJson[] = []
    function Harness() {
      const [value, setValue] = useState<ProcessFormJson>({
        rule: [{ type: 'input', field: 'amount', title: '金额', props: {} }],
        options: {},
        designer: {
          schemaVersion: 1,
          layout: {
            version: 1,
            nodes: [
              {
                id: 'collapse',
                type: 'collapse',
                title: '基础',
                defaultOpen: false,
                children: [{ id: 'amount', type: 'field', field: 'amount' }],
              },
              {
                id: 'tabs',
                type: 'tabs',
                sections: [
                  { id: 'tab_1', title: '标签一', children: [] },
                  { id: 'tab_2', title: '标签二', children: [] },
                ],
              },
              {
                id: 'table',
                type: 'table',
                columns: [
                  { id: 'col_1', title: '列一', width: 240, children: [] },
                  { id: 'col_2', title: '列二', width: 240, children: [] },
                ],
              },
            ],
          },
        },
      })
      return (
        <FormDesigner
          value={value}
          onChange={(next) => {
            changes.push(next)
            setValue(next)
          }}
          flowName="测试流程"
          entities={[]}
          flowNodes={[]}
        />
      )
    }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <Harness />
        </AntdApp>
      </ConfigProvider>,
    )

    const collapseContainer = screen.getByText('折叠面板：基础')
      .closest('.fd-layout-container') as HTMLElement
    fireEvent.click(within(collapseContainer).getByRole('button', { name: '设为拖入目标' }))
    const containerTitle = screen.getByLabelText('容器标题')
    fireEvent.change(containerTitle, { target: { value: '更多信息' } })
    fireEvent.blur(containerTitle)
    fireEvent.click(screen.getByRole('switch'))
    let layout = changes[changes.length - 1].designer?.layout as any
    expect(layout.nodes[0]).toMatchObject({ title: '更多信息', defaultOpen: true })

    const tabsContainer = screen.getByText('标签页').closest('.fd-layout-container') as HTMLElement
    fireEvent.click(within(tabsContainer).getByRole('button', { name: '设为拖入目标' }))
    const firstTitleInput = screen.getAllByLabelText('标签标题')[0]
    fireEvent.change(firstTitleInput, { target: { value: '' } })
    expect(screen.getByText('标签页')).toBeTruthy()
    fireEvent.blur(firstTitleInput)
    expect((firstTitleInput as HTMLInputElement).value).toBe('标签一')
    fireEvent.change(firstTitleInput, { target: { value: '基础资料' } })
    fireEvent.blur(firstTitleInput)
    fireEvent.click(screen.getByRole('button', { name: '添加标签' }))
    layout = changes[changes.length - 1].designer?.layout as any
    expect(layout.nodes[1].sections).toHaveLength(3)
    expect(layout.nodes[1].sections[0].title).toBe('基础资料')
    const firstSectionRow = screen.getAllByLabelText('标签标题')[0]
      .closest('.fd-container-config-row') as HTMLElement
    fireEvent.click(within(firstSectionRow).getByRole('button', { name: /删\s*除/ }))
    layout = changes[changes.length - 1].designer?.layout as any
    expect(layout.nodes[1].sections).toHaveLength(2)

    const tableContainer = screen.getByText('表格布局').closest('.fd-layout-container') as HTMLElement
    fireEvent.click(within(tableContainer).getByRole('button', { name: '设为拖入目标' }))
    const widthInput = screen.getAllByLabelText('列宽')[0]
    fireEvent.change(widthInput, { target: { value: '240.5' } })
    expect(screen.getByText('表格布局')).toBeTruthy()
    fireEvent.blur(widthInput)
    layout = changes[changes.length - 1].designer?.layout as any
    expect(layout.nodes[2].columns[0].width).toBe(241)
    fireEvent.change(widthInput, { target: { value: '360' } })
    fireEvent.blur(widthInput)
    fireEvent.click(screen.getByRole('button', { name: '添加列' }))
    layout = changes[changes.length - 1].designer?.layout as any
    expect(layout.nodes[2].columns).toHaveLength(3)
    expect(layout.nodes[2].columns[0].width).toBe(360)
    const firstColumnRow = screen.getAllByLabelText('列标题')[0]
      .closest('.fd-container-config-row') as HTMLElement
    fireEvent.click(within(firstColumnRow).getByRole('button', { name: /删\s*除/ }))
    layout = changes[changes.length - 1].designer?.layout as any
    expect(layout.nodes[2].columns).toHaveLength(2)
  })

  it('accepts palette field drags inside the container canvas', () => {
    const changes: ProcessFormJson[] = []
    function Harness() {
      const [value, setValue] = useState<ProcessFormJson>({
        rule: [],
        options: {},
        designer: {
          schemaVersion: 1,
          layout: {
            version: 1,
            nodes: [{ id: 'grid', type: 'grid', children: [] }],
          },
        },
      })
      return (
        <FormDesigner
          value={value}
          onChange={(next) => {
            changes.push(next)
            setValue(next)
          }}
          flowName="测试流程"
          entities={[]}
          flowNodes={[]}
        />
      )
    }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <Harness />
        </AntdApp>
      </ConfigProvider>,
    )

    const target = screen.getByText(/拖动字段或其他节点到这里/)
      .closest('.fd-layout-container') as HTMLElement
    const dataTransfer = {
      types: ['application/x-form-field-type'],
      getData: (type: string) => type === 'application/x-form-field-type' ? 'input' : '',
    }
    fireEvent.dragOver(target, { dataTransfer })
    fireEvent.drop(target, { dataTransfer })

    const next = changes[changes.length - 1]
    expect(next.rule).toHaveLength(1)
    expect(next.rule[0].props?.formFieldType).toBe('input')
    const layout = next.designer?.layout as any
    expect(layout.nodes[0].children).toHaveLength(1)
    expect(layout.nodes[0].children[0]).toMatchObject({
      type: 'field',
      field: next.rule[0].field,
    })
  })

  it('accepts palette drags onto existing fields in every container kind', () => {
    const changes: ProcessFormJson[] = []
    function Harness() {
      const [value, setValue] = useState<ProcessFormJson>({
        rule: [
          { type: 'input', field: 'root_old', title: '根字段', props: {} },
          { type: 'input', field: 'grid_old', title: '栅格字段', props: {} },
          { type: 'input', field: 'tab_old', title: '标签字段', props: {} },
          { type: 'input', field: 'table_old', title: '表格字段', props: {} },
        ],
        options: {},
        designer: {
          schemaVersion: 1,
          layout: {
            version: 1,
            nodes: [
              { id: 'root_field', type: 'field', field: 'root_old' },
              {
                id: 'grid',
                type: 'grid',
                children: [{ id: 'grid_field', type: 'field', field: 'grid_old' }],
              },
              {
                id: 'tabs',
                type: 'tabs',
                sections: [{
                  id: 'tab_1',
                  title: '分区',
                  children: [{ id: 'tab_field', type: 'field', field: 'tab_old' }],
                }],
              },
              {
                id: 'table',
                type: 'table',
                columns: [{
                  id: 'column_1',
                  title: '列',
                  width: 240,
                  children: [{ id: 'table_field', type: 'field', field: 'table_old' }],
                }],
              },
            ],
          },
        },
      })
      return (
        <FormDesigner
          value={value}
          onChange={(next) => {
            changes.push(next)
            setValue(next)
          }}
          flowName="测试流程"
          entities={[]}
          flowNodes={[]}
        />
      )
    }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <Harness />
        </AntdApp>
      </ConfigProvider>,
    )

    const dataTransfer = {
      types: ['application/x-form-field-type'],
      getData: (type: string) => type === 'application/x-form-field-type' ? 'input' : '',
    }
    const dropOnField = (title: string) => {
      const target = screen.getAllByText(title)
        .map((element) => element.closest('.fd-layout-field'))
        .find((element): element is HTMLElement => element instanceof HTMLElement)
      if (!target) throw new Error(`未找到字段 ${title}`)
      fireEvent.drop(target, { dataTransfer })
    }

    dropOnField('根字段')
    dropOnField('栅格字段')
    dropOnField('标签字段')
    dropOnField('表格字段')

    const next = changes[changes.length - 1]
    const layout = next.designer?.layout as any
    expect(next.rule).toHaveLength(8)
    expect(collectLayoutFields(next.designer?.layout as any)).toHaveLength(8)
    expect(collectNodeIds(next.designer?.layout as any).size).toBe(13)
    expect(layout.nodes.find((node: any) => node.id === 'grid').children).toHaveLength(2)
    expect(layout.nodes.find((node: any) => node.id === 'tabs').sections[0].children)
      .toHaveLength(2)
    expect(layout.nodes.find((node: any) => node.id === 'table').columns[0].children)
      .toHaveLength(2)
  })

  it('previews divider and description fields without falling back to inputs', () => {
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <FormDesigner
            value={{
              rule: [
                {
                  type: 'divider',
                  field: 'section',
                  title: '分节标题',
                  props: { formFieldType: 'divider' },
                },
                {
                  type: 'desc',
                  field: 'guide',
                  title: '填写说明',
                  props: { formFieldType: 'desc', content: '请如实填写' },
                },
              ],
              options: {},
              designer: {
                schemaVersion: 1,
                layout: {
                  version: 1,
                  nodes: [
                    { id: 'section', type: 'field', field: 'section' },
                    { id: 'guide', type: 'field', field: 'guide' },
                  ],
                },
              },
            }}
            onChange={() => undefined}
            flowName="测试流程"
            entities={[]}
            flowNodes={[]}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    expect(document.querySelector('.fd-divider-preview')?.textContent).toContain('分节标题')
    expect(document.querySelector('.fd-desc-preview-body')?.textContent).toBe('请如实填写')
    expect(document.querySelector('.fd-layout-field-preview input')).toBeNull()
  })

  it('uses description as the same desc fallback in flat and container layouts', () => {
    const rule = {
      type: 'desc',
      field: 'guide',
      title: '填写说明',
      props: { formFieldType: 'desc', description: '仅配置描述' },
    }
    const renderValue = (designer?: ProcessFormJson['designer']) =>
      render(
        <ConfigProvider locale={zhCN}>
          <AntdApp>
            <FormDesigner
              value={{ rule: [rule], options: {}, ...(designer ? { designer } : {}) }}
              onChange={() => undefined}
              flowName="测试流程"
              entities={[]}
              flowNodes={[]}
            />
          </AntdApp>
        </ConfigProvider>,
      )

    renderValue()
    expect(document.querySelector('.fd-desc-preview-body')?.textContent).toBe('仅配置描述')

    cleanup()
    renderValue({
      schemaVersion: 1,
      layout: {
        version: 1,
        nodes: [{
          id: 'group',
          type: 'group',
          title: '分组',
          children: [{ id: 'guide', type: 'field', field: 'guide' }],
        }],
      },
    })
    expect(document.querySelector('.fd-desc-preview-body')?.textContent).toBe('仅配置描述')
  })

  it('shows description in the desc property editor and resizes containers inside a grid', () => {
    const changes: ProcessFormJson[] = []
    const rule = {
      type: 'desc',
      field: 'guide',
      title: '填写说明',
      props: { formFieldType: 'desc', description: '仅配置描述' },
    }
    const amountRule = {
      type: 'input',
      field: 'amount',
      title: '金额',
      props: { formFieldType: 'input' },
    }
    const { container } = render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <FormDesigner
            value={{
              rule: [rule, amountRule],
              options: {},
              designer: {
                schemaVersion: 1,
                layout: {
                  version: 1,
                  nodes: [
                    { id: 'guide', type: 'field', field: 'guide' },
                    {
                      id: 'grid',
                      type: 'grid',
                      children: [{
                        id: 'group',
                        type: 'group',
                        title: '分组',
                        span: 6,
                        children: [{ id: 'amount', type: 'field', field: 'amount' }],
                      }],
                    },
                  ],
                },
              },
            }}
            onChange={(next) => changes.push(next)}
            flowName="测试流程"
            entities={[]}
            flowNodes={[]}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    fireEvent.click(container.querySelector('.fd-layout-field')!)
    expect((screen.getByPlaceholderText('请输入说明文字') as HTMLTextAreaElement).value)
      .toBe('仅配置描述')

    expect(screen.getByText('6/24')).toBeTruthy()
    const resizeHandle = screen.getByRole('separator', { name: '调整分组：分组列宽' })
    fireEvent.mouseDown(resizeHandle, { clientX: 100 })
    fireEvent.mouseMove(window, { clientX: 316 })
    fireEvent.mouseUp(window)

    const layout = changes[changes.length - 1]?.designer?.layout as any
    expect(layout.nodes[1].children[0].span).toBe(12)
  })

  it('configures, saves, and restores complete desktop and mobile layout settings', async () => {
    const changes: ProcessFormJson[] = []
    function Harness() {
      const [value, setValue] = useState<ProcessFormJson>({
        rule: [
          { type: 'input', field: 'amount', title: '金额', props: { formFieldType: 'input' } },
          { type: 'input', field: 'note', title: '备注', props: { formFieldType: 'input' } },
        ],
        options: {},
        designer: {
          schemaVersion: 1,
          layout: {
            version: 1,
            mobile: { columns: 2 },
            nodes: [{
              id: 'grid',
              type: 'grid',
              children: [
                { id: 'amount', type: 'field', field: 'amount' },
                { id: 'note', type: 'field', field: 'note' },
              ],
            }],
          },
        },
      })
      return (
        <ConfigProvider locale={zhCN}>
          <AntdApp>
            <FormDesigner
              value={value}
              onChange={(next) => {
                changes.push(next)
                setValue(next)
              }}
              flowName="测试流程"
              entities={[]}
              flowNodes={[]}
            />
          </AntdApp>
        </ConfigProvider>
      )
    }

    const { container } = render(<Harness />)
    const controlByLabel = (root: HTMLElement, label: string) => {
      const title = Array.from(root.querySelectorAll('.fd-prop-label'))
        .find((item) => item.textContent?.trim() === label)
      const control = title?.parentElement
      if (!control) throw new Error(`missing control ${label}`)
      return control
    }
    const inputByLabel = (root: HTMLElement, label: string) => {
      const input = controlByLabel(root, label).querySelector('input')
      if (!input) throw new Error(`missing input ${label}`)
      return input
    }
    const selectByLabel = async (root: HTMLElement, label: string, option: string) => {
      const select = controlByLabel(root, label).querySelector<HTMLElement>('[role="combobox"]')
      if (!select) throw new Error(`missing select ${label}`)
      fireEvent.mouseDown(select)
      const options = await screen.findAllByText(option, {
        selector: '.ant-select-item-option-content',
      })
      fireEvent.click(options[options.length - 1])
    }

    fireEvent.change(inputByLabel(container, '标签宽度'), { target: { value: '200' } })
    await waitFor(() => {
      expect((changes[changes.length - 1]?.designer?.layout as any)?.desktop?.labelWidth)
        .toBe(200)
    })
    await selectByLabel(container, '标签位置', '顶部对齐')
    await waitFor(() => {
      expect((changes[changes.length - 1]?.designer?.layout as any)?.desktop?.labelPosition)
        .toBe('top')
    })
    fireEvent.change(inputByLabel(container, '桌面间距'), { target: { value: '20' } })
    await waitFor(() => {
      expect((changes[changes.length - 1]?.designer?.layout as any)?.desktop?.gap).toBe(20)
    })

    fireEvent.change(inputByLabel(container, '手机列数'), { target: { value: '3' } })
    await waitFor(() => {
      expect((changes[changes.length - 1]?.designer?.layout as any)?.mobile?.columns).toBe(3)
    })
    fireEvent.change(inputByLabel(container, '手机间距'), { target: { value: '16' } })
    await waitFor(() => {
      expect((changes[changes.length - 1]?.designer?.layout as any)?.mobile?.gap).toBe(16)
    })
    fireEvent.change(inputByLabel(container, '手机标题宽度'), { target: { value: '180' } })
    await waitFor(() => {
      expect((changes[changes.length - 1]?.designer?.layout as any)?.mobile?.labelWidth)
        .toBe(180)
    })
    await selectByLabel(container, '手机标题位置', '右对齐')
    await waitFor(() => {
      expect((changes[changes.length - 1]?.designer?.layout as any)?.mobile?.labelPosition)
        .toBe('right')
    })

    fireEvent.click(container.querySelector('.fd-layout-field')!)
    fireEvent.change(inputByLabel(container, '手机列宽'), { target: { value: '1' } })
    await waitFor(() => {
      const layout = changes[changes.length - 1]?.designer?.layout as any
      expect(layout?.nodes[0].children[0].mobileSpan).toBe(1)
    })
    fireEvent.click(within(container.querySelector<HTMLElement>('.fd-layout-grid')!)
      .getByRole('button', { name: '设为拖入目标' }))
    fireEvent.change(inputByLabel(container, '手机列宽'), { target: { value: '2' } })
    await waitFor(() => {
      const layout = changes[changes.length - 1]?.designer?.layout as any
      expect(layout?.nodes[0].mobileSpan).toBe(2)
    })

    const saved = JSON.parse(JSON.stringify(changes[changes.length - 1])) as ProcessFormJson
    expect(saved.designer?.layout).toEqual({
      version: 1,
      desktop: { gap: 20, labelPosition: 'top', labelWidth: 200 },
      mobile: { columns: 3, gap: 16, labelPosition: 'right', labelWidth: 180 },
      nodes: [{
        id: 'grid',
        type: 'grid',
        mobileSpan: 2,
        children: [
          { id: 'amount', type: 'field', field: 'amount', mobileSpan: 1 },
          { id: 'note', type: 'field', field: 'note' },
        ],
      }],
    })

    cleanup()
    const restoredChanges: ProcessFormJson[] = []
    const restored = render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <FormDesigner
            value={saved}
            onChange={(next) => restoredChanges.push(next)}
            flowName="测试流程"
            entities={[]}
            flowNodes={[]}
          />
        </AntdApp>
      </ConfigProvider>,
    )
    expect((inputByLabel(restored.container, '标签宽度') as HTMLInputElement).value).toBe('200')
    expect((inputByLabel(restored.container, '桌面间距') as HTMLInputElement).value).toBe('20')
    expect((inputByLabel(restored.container, '手机列数') as HTMLInputElement).value).toBe('3')
    expect((inputByLabel(restored.container, '手机间距') as HTMLInputElement).value).toBe('16')
    expect((inputByLabel(restored.container, '手机标题宽度') as HTMLInputElement).value).toBe('180')
    expect(controlByLabel(restored.container, '标签位置').textContent).toContain('顶部对齐')
    expect(controlByLabel(restored.container, '手机标题位置').textContent).toContain('右对齐')
    fireEvent.click(screen.getByTitle('手机'))
    fireEvent.click(within(restored.container.querySelector<HTMLElement>('.fd-layout-grid')!)
      .getByRole('button', { name: '设为拖入目标' }))
    expect((inputByLabel(restored.container, '手机列宽') as HTMLInputElement).value).toBe('2')
  })

  it('子表单节点将列权限和操作配置保存到 props.subtable_config', async () => {
    const childDetail = {
      entity: {
        id: 2,
        name: '采购明细',
        api_name: 'purchase_item',
        title_field: 'name',
        acl_mode: 'all',
        status: 1,
        version: 1,
        is_system: false,
        remark: '',
        create_uid: 1,
        update_uid: 1,
        create_time: '2026-12-24T09:00:00+08:00',
        update_time: '2026-12-24T09:00:00+08:00',
      },
      fields: [
        {
          id: 11,
          entity_id: 2,
          field: 'name',
          type: 'input',
          label: '名称',
          default_source: '',
          sort: 1,
          status: 1,
          is_system: false,
        },
        {
          id: 12,
          entity_id: 2,
          field: 'amount',
          type: 'number',
          label: '金额',
          default_source: '',
          sort: 2,
          status: 1,
          is_system: false,
        },
      ],
      relations: [],
      layouts: [],
      acls: [],
      enabled_count: 2,
    } as EntityDetailDTO
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(childDetail)
    const changes: ProcessFormJson[] = []
    function Harness() {
      const [value, setValue] = useState<ProcessFormJson>({
        rule: [{
          type: 'subform',
          field: 'items',
          title: '采购明细',
          props: {
            formFieldType: 'subform',
            related_entity_id: 2,
            subtable_config: {
              min_rows: 0,
              max_rows: 0,
              allow_add: true,
              allow_delete: true,
              allow_copy: true,
              allow_sort: true,
              columns: [],
              summary_position: 'bottom',
            },
          },
        }],
        options: {},
      })
      return (
        <FormDesigner
          value={value}
          onChange={(next) => {
            changes.push(next)
            setValue(next)
          }}
          flowName="测试流程"
          entities={[{
            id: 2,
            name: '采购明细',
            api_name: 'purchase_item',
            title_field: 'name',
            acl_mode: 'all',
            status: 1,
            version: 1,
            is_system: false,
            remark: '',
            create_uid: 1,
            update_uid: 1,
            create_time: '2026-12-24T09:00:00+08:00',
            update_time: '2026-12-24T09:00:00+08:00',
            field_count: 2,
          }]}
          flowNodes={[]}
        />
      )
    }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <Harness />
        </AntdApp>
      </ConfigProvider>,
    )

    fireEvent.click(screen.getByText('采购明细', { selector: '.fd-field-label' }))
    const maxRows = await screen.findByLabelText('子表最多行数')
    await waitFor(() => expect(fetchAdminEntityDetail).toHaveBeenCalledWith(2))
    const amountPermission = await screen.findByRole('combobox', {
      name: '子表列权限 amount',
    })
    fireEvent.change(maxRows, { target: { value: '3' } })
    fireEvent.click(screen.getByLabelText('允许复制明细'))
    fireEvent.mouseDown(amountPermission)
    fireEvent.click(await screen.findByText('只读', {
      selector: '.ant-select-item-option-content',
    }))

    await waitFor(() => {
      expect(changes[changes.length - 1]?.rule[0]?.props?.subtable_config).toMatchObject({
        max_rows: 3,
        allow_copy: false,
        columns: [
          { field: 'name', permission: 'edit' },
          { field: 'amount', permission: 'read' },
        ],
      })
    })
  })

  it('修改关联展示字段时保留历史带出操作', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue({
      entity: {
        id: 2,
        name: '分类字典',
        api_name: 'category',
        title_field: 'name',
        acl_mode: 'all',
        status: 1,
        version: 1,
        is_system: false,
        remark: '',
        create_uid: 1,
        update_uid: 1,
        create_time: '2026-12-24T09:00:00+08:00',
        update_time: '2026-12-24T09:00:00+08:00',
      },
      fields: [{
        id: 21,
        entity_id: 2,
        field: 'name',
        type: 'input',
        label: '名称',
        default_source: '',
        sort: 1,
        status: 1,
        is_system: false,
      }],
      relations: [],
      layouts: [],
      acls: [],
      enabled_count: 1,
    } as EntityDetailDTO)
    const changes: ProcessFormJson[] = []
    function Harness() {
      const [value, setValue] = useState<ProcessFormJson>({
        rule: [{
          type: 'formLink',
          field: 'category',
          title: '分类',
          props: {
            formFieldType: 'formLink',
            related_entity_id: 2,
            formLinkConfig: {
              relatedForm: { id: 2, name: '分类字典' },
              displayFields: [],
              operations: [{
                sourceField: 'name',
                targetField: 'memo',
                operator: 'replace',
              }],
            },
          },
        }],
        options: {},
      })
      return (
        <FormDesigner
          value={value}
          onChange={(next) => {
            changes.push(next)
            setValue(next)
          }}
          flowName="测试流程"
          entities={[{
            id: 2,
            name: '分类字典',
            api_name: 'category',
            title_field: 'name',
            acl_mode: 'all',
            status: 1,
            version: 1,
            is_system: false,
            remark: '',
            create_uid: 1,
            update_uid: 1,
            create_time: '2026-12-24T09:00:00+08:00',
            update_time: '2026-12-24T09:00:00+08:00',
            field_count: 1,
          }]}
          flowNodes={[]}
        />
      )
    }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <Harness />
        </AntdApp>
      </ConfigProvider>,
    )

    fireEvent.click(screen.getByText('分类', { selector: '.fd-field-label' }))
    await waitFor(() => expect(fetchAdminEntityDetail).toHaveBeenCalledWith(2))
    const label = screen.getByText('关联展示字段')
    const selector = label.parentElement?.querySelector('.ant-select-selector')
    expect(selector).toBeTruthy()
    fireEvent.mouseDown(selector!)
    fireEvent.click(await screen.findByText(/名称（name）/, {
      selector: '.ant-select-item-option-content',
    }))

    await waitFor(() => {
      expect(changes[changes.length - 1]?.rule[0]?.props?.formLinkConfig).toMatchObject({
        displayFields: [{ field: 'name', title: '名称' }],
        operations: [{
          sourceField: 'name',
          targetField: 'memo',
          operator: 'replace',
        }],
      })
    })
  })

  it('流程公式可选择关联、成员和部门字段作为数值来源', () => {
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <FormDesigner
            value={{
              rule: [
                {
                  type: 'lookup',
                  field: 'customer',
                  title: '客户',
                  props: { formFieldType: 'lookup' },
                },
                {
                  type: 'input',
                  field: 'owner',
                  title: '负责人',
                  props: { formFieldType: 'member' },
                },
                {
                  type: 'input',
                  field: 'department',
                  title: '部门',
                  props: { formFieldType: 'department' },
                },
                {
                  type: 'number',
                  field: 'total',
                  title: '合计',
                  props: { formFieldType: 'number' },
                },
              ],
              options: {},
              designer: {
                schemaVersion: 1,
                formulas: [{
                  id: 'lookup_total',
                  name: '关联合计',
                  target: 'total',
                  expression: 'customer + owner + department',
                  result_type: 'number',
                  formula_version: 1,
                }],
              },
            }}
            onChange={() => undefined}
            flowName="测试流程"
            entities={[]}
            flowNodes={[]}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: '表单公式' }))
    expect(screen.getByTitle('客户（customer）')).toBeTruthy()
    expect(screen.getByTitle('负责人（owner）')).toBeTruthy()
    expect(screen.getByTitle('部门（department）')).toBeTruthy()
    expect(screen.queryByText('公式存在问题')).toBeNull()
  })
})

it('lets a calculation control be a numeric formula target', () => {
  render(<AntdApp><FormDesigner value={{
    rule: [
      { type: 'number', field: 'qty', title: '数量', props: { formFieldType: 'number' } },
      { type: 'number', field: 'total', title: '合计', props: { formFieldType: 'calculate' } },
    ],
    options: {},
    designer: { schemaVersion: 1, formulas: [
      { target: 'total', expression: 'qty * 2', result_type: 'number', scale: 2 },
    ] },
  }} onChange={vi.fn()} flowName="计算式" entities={[]} flowNodes={[]} /></AntdApp>)
  fireEvent.click(screen.getByRole('button', { name: '表单公式' }))
  expect(screen.getByText('合计 (total)')).toBeTruthy()
  expect(screen.getByTitle('数量（qty）')).toBeTruthy()
  expect(screen.queryByText('公式存在问题')).toBeNull()
})
