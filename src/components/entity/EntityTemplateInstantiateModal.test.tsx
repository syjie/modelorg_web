import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EntityTemplateSummaryDTO } from '../../api/entity'
import {
  instantiateEntityTemplate,
  previewEntityTemplateInstantiation,
} from '../../api/entity'
import EntityTemplateInstantiateModal from './EntityTemplateInstantiateModal'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    instantiateEntityTemplate: vi.fn(),
    previewEntityTemplateInstantiation: vi.fn(),
    previewEntityStructureCopy: vi.fn(),
    copyEntityStructure: vi.fn(),
  }
})

const TEMPLATE: EntityTemplateSummaryDTO = {
  id: 7,
  name: '费用模板',
  description: '',
  source_entity_id: 1,
  source_entity_name: '费用',
  source_entity_api_name: 'expense',
  revision: 1,
  counts: {
    fields: 2,
    relations: 1,
    layouts: 1,
    rules: 0,
    unique_rules: 0,
    views: 0,
  },
  create_uid: 1,
  update_uid: 1,
  create_time: '2026-12-16T10:00:00+08:00',
  update_time: '2026-12-16T10:00:00+08:00',
}

describe('EntityTemplateInstantiateModal', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('未绑定关系时阻断，重新绑定并预览通过后才生成草稿', async () => {
    vi.mocked(previewEntityTemplateInstantiation).mockImplementation(
      async (_templateId, input) => {
        const mapped = Boolean(input.relation_targets.category)
        return {
          name: input.name,
          api_name: input.api_name,
          valid: mapped,
          issues: mapped
            ? []
            : [
                {
                  code: 'relation.target_unmapped',
                  section: 'relations',
                  path: 'relation_targets.category',
                  message: '关系目标 category 尚未重新绑定',
                },
              ],
          counts: TEMPLATE.counts,
          relation_targets: [
            {
              source_api_name: 'category',
              source_name: '分类',
              mapped_api_name: input.relation_targets.category || '',
              mapped_name: mapped ? '分类表' : '',
            },
          ],
        }
      },
    )
    vi.mocked(instantiateEntityTemplate).mockResolvedValue({
      entity_id: 88,
      entity_name: '费用副本',
      entity_api_name: 'expense_copy',
      status: 0,
      field_count: 2,
      relation_count: 0,
      layout_count: 1,
      rule_count: 0,
      unique_rule_count: 0,
      view_count: 0,
    })

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <MemoryRouter initialEntries={['/admin/entities']}>
            <Routes>
              <Route
                path="/admin/entities"
                element={
                  <EntityTemplateInstantiateModal
                    open
                    mode="template"
                    template={TEMPLATE}
                    onClose={vi.fn()}
                  />
                }
              />
              <Route path="/admin/entities/:id" element={<div>新实体设计页</div>} />
            </Routes>
          </MemoryRouter>
        </AntdApp>
      </ConfigProvider>,
    )

    expect(await screen.findByText('关系目标 category 尚未重新绑定')).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: '生成草稿实体' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    fireEvent.change(screen.getByLabelText('绑定category'), {
      target: { value: 'category_current' },
    })
    fireEvent.click(screen.getByRole('button', { name: /重新预览/ }))
    await waitFor(() =>
      expect(previewEntityTemplateInstantiation).toHaveBeenLastCalledWith(
        7,
        expect.objectContaining({
          relation_targets: { category: 'category_current' },
        }),
      ),
    )
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: '生成草稿实体' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    )
    fireEvent.click(screen.getByRole('button', { name: '生成草稿实体' }))
    await waitFor(() =>
      expect(instantiateEntityTemplate).toHaveBeenCalledWith(
        7,
        expect.objectContaining({
          relation_targets: { category: 'category_current' },
        }),
      ),
    )
    expect(await screen.findByText('新实体设计页')).toBeTruthy()
  })

  it('输入变化后忽略迟到的旧预览，不重新放行生成', async () => {
    let resolveInitialPreview:
      | ((value: Awaited<ReturnType<typeof previewEntityTemplateInstantiation>>) => void)
      | undefined
    vi.mocked(previewEntityTemplateInstantiation).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInitialPreview = resolve
        }),
    )
    vi.mocked(previewEntityTemplateInstantiation).mockImplementationOnce(
      async (_templateId, input) => ({
        name: input.name,
        api_name: input.api_name,
        valid: true,
        issues: [],
        counts: TEMPLATE.counts,
        relation_targets: [],
      }),
    )
    vi.mocked(instantiateEntityTemplate).mockResolvedValue({
      entity_id: 89,
      entity_name: '新名称',
      entity_api_name: 'expense_copy_v2',
      status: 0,
      field_count: 2,
      relation_count: 0,
      layout_count: 1,
      rule_count: 0,
      unique_rule_count: 0,
      view_count: 0,
    })

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <MemoryRouter initialEntries={['/admin/entities']}>
            <Routes>
              <Route
                path="/admin/entities"
                element={
                  <EntityTemplateInstantiateModal
                    open
                    mode="template"
                    template={TEMPLATE}
                    onClose={vi.fn()}
                  />
                }
              />
            </Routes>
          </MemoryRouter>
        </AntdApp>
      </ConfigProvider>,
    )

    await waitFor(() =>
      expect(previewEntityTemplateInstantiation).toHaveBeenCalledTimes(1),
    )
    expect(resolveInitialPreview).toBeTypeOf('function')
    fireEvent.change(screen.getByLabelText('新实体名称'), {
      target: { value: '新名称' },
    })
    fireEvent.change(screen.getByLabelText('新实体 API 名称'), {
      target: { value: 'expense_copy_v2' },
    })
    await act(async () => {
      resolveInitialPreview?.({
        name: '费用副本',
        api_name: 'expense_copy',
        valid: true,
        issues: [],
        counts: TEMPLATE.counts,
        relation_targets: [],
      })
    })

    expect(screen.queryByText('依赖检查通过，可生成新草稿')).toBeNull()
    expect(
      (screen.getByRole('button', { name: '生成草稿实体' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /重新预览/ }))
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: '生成草稿实体' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    )
    expect(previewEntityTemplateInstantiation).toHaveBeenLastCalledWith(
      7,
      expect.objectContaining({
        name: '新名称',
        api_name: 'expense_copy_v2',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: '生成草稿实体' }))
    await waitFor(() =>
      expect(instantiateEntityTemplate).toHaveBeenCalledWith(
        7,
        expect.objectContaining({
          name: '新名称',
          api_name: 'expense_copy_v2',
        }),
      ),
    )
  })

  it('创建请求返回前关闭弹窗时不再跳转或污染后续弹窗', async () => {
    let resolveCreate:
      | ((value: Awaited<ReturnType<typeof instantiateEntityTemplate>>) => void)
      | undefined
    vi.mocked(previewEntityTemplateInstantiation).mockResolvedValue({
      name: '费用副本',
      api_name: 'expense_copy',
      valid: true,
      issues: [],
      counts: TEMPLATE.counts,
      relation_targets: [],
    })
    vi.mocked(instantiateEntityTemplate).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve
        }),
    )
    const onClose = vi.fn()

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <MemoryRouter initialEntries={['/admin/entities']}>
            <Routes>
              <Route
                path="/admin/entities"
                element={
                  <EntityTemplateInstantiateModal
                    open
                    mode="template"
                    template={TEMPLATE}
                    onClose={onClose}
                  />
                }
              />
              <Route path="/admin/entities/:id" element={<div>不应跳转的新实体页</div>} />
            </Routes>
          </MemoryRouter>
        </AntdApp>
      </ConfigProvider>,
    )

    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: '生成草稿实体' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    )
    fireEvent.click(screen.getByRole('button', { name: '生成草稿实体' }))
    await waitFor(() => expect(instantiateEntityTemplate).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }))
    expect(onClose).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolveCreate?.({
        entity_id: 90,
        entity_name: '费用副本',
        entity_api_name: 'expense_copy',
        status: 0,
        field_count: 2,
        relation_count: 0,
        layout_count: 1,
        rule_count: 0,
        unique_rule_count: 0,
        view_count: 0,
      })
    })

    expect(screen.queryByText('不应跳转的新实体页')).toBeNull()
  })
})
