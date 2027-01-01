import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  downloadEntityDefinitionTemplate,
  importEntityDefinition,
  previewEntityDefinition,
} from '../../api/entity'
import type { EntityDefinitionPreview } from '../../api/entity'
import { saveBlob } from '../../utils/download'
import DefinitionImport from './DefinitionImport'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    downloadEntityDefinitionTemplate: vi.fn(),
    previewEntityDefinition: vi.fn(),
    importEntityDefinition: vi.fn(),
  }
})

vi.mock('../../utils/download', () => ({
  saveBlob: vi.fn(),
}))

function DesignDestination() {
  const { pathname, search } = useLocation()
  return <div>{pathname}{search}</div>
}

function renderPage(initialEntry = '/admin/entities/import') {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/admin/entities/import" element={<DefinitionImport />} />
            <Route path="/admin/entities/:id" element={<DesignDestination />} />
            <Route path="/admin/entities" element={<div>实体管理页</div>} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('从表格新建实体', () => {
  beforeEach(() => {
    vi.mocked(downloadEntityDefinitionTemplate).mockResolvedValue(new Blob(['template']))
    vi.mocked(previewEntityDefinition).mockResolvedValue({
      entity_name: '客户实体',
      entity_api_name: 'account_c',
      fields: [
        {
          row: 5,
          field: 'name',
          label: '客户名称',
          type: 'input',
          type_label: '单行文本',
          required: true,
          options: [],
          target_api_name: '',
          hint: '请输入客户名称',
          errors: [],
        },
        {
          row: 6,
          field: 'department',
          label: '归属部门',
          type: 'department',
          type_label: '部门多选',
          required: false,
          options: [],
          target_api_name: '',
          hint: '',
          errors: [],
        },
      ],
      issues: [],
    })
    vi.mocked(importEntityDefinition).mockResolvedValue({
      entity_id: 9,
      entity_name: '客户实体',
      entity_api_name: 'account_c',
      field_count: 2,
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('上传文件后先预览，再确认创建实体', async () => {
    const { container } = renderPage()

    expect(screen.getByRole('heading', { name: '从表格新建' })).toBeTruthy()
    expect(screen.getByText('导入本地文件')).toBeTruthy()
    expect(screen.getByText('预览数据')).toBeTruthy()
    expect(screen.getByText(/文件类型仅支持 xls、xlsx、csv；文件大小不超过 5MB/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '点击此处' }))
    await waitFor(() => expect(downloadEntityDefinitionTemplate).toHaveBeenCalled())
    expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), '实体导入模板.xlsx')

    const input = container.querySelector('input[type="file"]') as HTMLInputElement | null
    expect(input).toBeTruthy()
    const file = new File(['definition'], '客户实体.xlsx')
    fireEvent.change(input!, { target: { files: [file] } })
    expect(await screen.findByText('客户实体.xlsx')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '下一步' }))
    await waitFor(() =>
      expect(previewEntityDefinition).toHaveBeenCalledWith(expect.any(File)),
    )

    expect(await screen.findByText('account_c')).toBeTruthy()
    expect(screen.getByText('客户名称')).toBeTruthy()
    expect(screen.getByText('部门多选')).toBeTruthy()

    fireEvent.click(screen.getByText('客户名称'))
    const labelEditor = screen.getByDisplayValue('客户名称')
    fireEvent.change(labelEditor, { target: { value: '客户全称' } })
    vi.mocked(previewEntityDefinition).mockResolvedValueOnce({
      entity_name: '客户实体',
      entity_api_name: 'account_c',
      fields: [
        {
          row: 5,
          field: 'name',
          label: '客户全称',
          type: 'input',
          type_label: '单行文本',
          required: true,
          options: [],
          target_api_name: '',
          hint: '请输入客户名称',
          errors: [],
        },
        {
          row: 6,
          field: 'department',
          label: '归属部门',
          type: 'department',
          type_label: '部门多选',
          required: false,
          options: [],
          target_api_name: '',
          hint: '',
          errors: [],
        },
      ],
      issues: [],
    })
    fireEvent.keyDown(labelEditor, { key: 'Enter', code: 'Enter' })
    expect(await screen.findByText('客户全称')).toBeTruthy()
    await waitFor(() =>
      expect(previewEntityDefinition).toHaveBeenLastCalledWith(
        expect.any(File),
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({ row: 5, label: '客户全称' }),
          ]),
        }),
      ),
    )

    const importButton = await screen.findByRole('button', { name: /开始导入/ })
    await waitFor(() => expect((importButton as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(importButton)
    await waitFor(() =>
      expect(importEntityDefinition).toHaveBeenCalledWith(
        expect.any(File),
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({ row: 5, label: '客户全称' }),
          ]),
        }),
      ),
    )
    expect(await screen.findByText('/admin/entities/9?tab=fields')).toBeTruthy()
  })

  it('拒绝超过 5MB 的文件', async () => {
    const { container } = renderPage()
    const input = container.querySelector('input[type="file"]') as HTMLInputElement | null
    expect(input).toBeTruthy()
    const file = new File(['large'], 'large.xlsx')
    Object.defineProperty(file, 'size', { value: 5 * 1024 * 1024 + 1 })

    fireEvent.change(input!, { target: { files: [file] } })

    expect(await screen.findByText('文件大小不能超过 5MB')).toBeTruthy()
    expect(screen.queryByText('large.xlsx')).toBeNull()
  })

  it('从目录进入导入时保留模块和目录归属', async () => {
    const { container } = renderPage('/admin/entities/import?module_id=21&directory_id=22')
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['definition'], '客户实体.xlsx')
    fireEvent.change(input, { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: '下一步' }))
    const importButton = await screen.findByRole('button', { name: /开始导入/ })
    await waitFor(() => expect((importButton as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(importButton)
    await waitFor(() => expect(importEntityDefinition).toHaveBeenCalledWith(file, expect.any(Object), 21, 22))
    expect(await screen.findByText('/admin/entities/9?tab=fields&module_id=21&directory_id=22')).toBeTruthy()
  })

  it('展示关系匹配结果，并允许修正有问题的行后导入', async () => {
    const initialPreview: EntityDefinitionPreview = {
      entity_name: '商机实体',
      entity_api_name: 'opportunity_c',
      fields: [
        {
          row: 5,
          field: 'customer',
          label: '客户',
          type: 'lookup',
          type_label: '查找关联',
          required: false,
          options: [],
          target_api_name: 'account_target',
          hint: '',
          errors: [],
          relation_match: {
            target_api_name: 'account_target',
            entity_id: 7,
            entity_name: '客户',
            status: 'matched',
            message: '已匹配实体“客户”',
          },
        },
        {
          row: 6,
          field: 'owner',
          label: '负责人',
          type: 'lookup',
          type_label: '查找关联',
          required: false,
          options: [],
          target_api_name: 'missing_target',
          hint: '',
          errors: ['关联实体不存在：missing_target'],
          relation_match: {
            target_api_name: 'missing_target',
            status: 'missing',
            message: '关联实体不存在：missing_target',
          },
        },
      ],
      issues: [
        {
          row: 6,
          field: 'owner',
          message: '关联实体不存在：missing_target',
        },
      ],
    }
    vi.mocked(previewEntityDefinition).mockResolvedValue(initialPreview)
    const { container } = renderPage()
    const input = container.querySelector('input[type="file"]') as HTMLInputElement | null
    expect(input).toBeTruthy()
    fireEvent.change(input!, {
      target: { files: [new File(['definition'], '商机实体.xlsx')] },
    })
    fireEvent.click(screen.getByRole('button', { name: '下一步' }))

    expect(await screen.findByText('已匹配')).toBeTruthy()
    expect(screen.getByText('客户（ID 7）')).toBeTruthy()
    expect(screen.getByText('缺失')).toBeTruthy()
    expect(
      screen.getByText('发现 1 个问题，请修正表格中标红的单元格后再导入'),
    ).toBeTruthy()

    fireEvent.click(screen.getByText('missing_target'))
    const relationEditor = screen.getByDisplayValue('missing_target')
    fireEvent.change(relationEditor, { target: { value: 'account_target' } })
    vi.mocked(previewEntityDefinition).mockResolvedValueOnce({
      ...initialPreview,
      fields: initialPreview.fields.map((field) =>
        field.row === 6
          ? {
              ...field,
              target_api_name: 'account_target',
              errors: [],
              relation_match: {
                target_api_name: 'account_target',
                entity_id: 7,
                entity_name: '客户',
                status: 'matched',
                message: '已匹配实体“客户”',
              },
            }
          : field,
      ),
      issues: [],
    })
    fireEvent.keyDown(relationEditor, { key: 'Enter', code: 'Enter' })

    await waitFor(() => {
      expect(screen.queryAllByText('关联实体不存在：missing_target')).toHaveLength(0)
      expect(previewEntityDefinition).toHaveBeenLastCalledWith(
        expect.any(File),
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({ row: 6, target_api_name: 'account_target' }),
          ]),
        }),
      )
    })
    expect(
      screen.queryByText('发现 1 个问题，请修正表格中标红的单元格后再导入'),
    ).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /开始导入/ }))
    await waitFor(() =>
      expect(importEntityDefinition).toHaveBeenCalledWith(
        expect.any(File),
        expect.objectContaining({
          fields: expect.arrayContaining([
            expect.objectContaining({
              row: 6,
              target_api_name: 'account_target',
            }),
          ]),
        }),
      ),
    )
  })
})
