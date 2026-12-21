import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { downloadUserImportTemplate, importUsers } from '../../api/system'
import { saveBlob } from '../../utils/download'
import UserImportModal from './UserImportModal'

vi.mock('../../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/system')>()
  return {
    ...actual,
    downloadUserImportTemplate: vi.fn(),
    importUsers: vi.fn(),
  }
})

vi.mock('../../utils/download', () => ({
  saveBlob: vi.fn(),
}))

function renderModal(open = true) {
  const onCancel = vi.fn()
  const onImported = vi.fn()
  const view = render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <UserImportModal
          open={open}
          onCancel={onCancel}
          onImported={onImported}
        />
      </AntdApp>
    </ConfigProvider>,
  )
  return { ...view, onCancel, onImported }
}

describe('用户批量导入弹窗', () => {
  beforeEach(() => {
    vi.mocked(downloadUserImportTemplate).mockResolvedValue(new Blob(['template']))
    vi.mocked(importUsers).mockResolvedValue({
      total: 2,
      success: 1,
      failed: [{ row: 3, error: '用户名已存在' }],
      user_ids: [10],
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('下载用户导入模板', async () => {
    renderModal()
    fireEvent.click(screen.getByRole('button', { name: /下载导入模板/ }))

    await waitFor(() => expect(downloadUserImportTemplate).toHaveBeenCalled())
    expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), '用户导入模板.xlsx')
    expect(await screen.findByText('导入模板已下载')).toBeTruthy()
  })

  it('校验默认密码并提交文件，展示结果与失败行', async () => {
    const { onImported } = renderModal()
    const file = new File(['username,nickname'], 'users.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    expect(fileInput).toBeTruthy()
    fireEvent.change(fileInput, { target: { files: [file] } })
    expect(await screen.findByText('users.xlsx')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('至少 6 位'), {
      target: { value: '123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /开始导入/ }))
    expect(await screen.findByText('默认密码至少 6 位')).toBeTruthy()
    expect(importUsers).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('至少 6 位'), {
      target: { value: 'secret1' },
    })
    fireEvent.click(screen.getByRole('button', { name: /开始导入/ }))

    await waitFor(() => expect(importUsers).toHaveBeenCalled())
    const [calledFile, calledPassword] = vi.mocked(importUsers).mock.calls[0]
    expect(calledFile.name).toBe('users.xlsx')
    expect(calledPassword).toBe('secret1')
    expect(await screen.findByText('共处理 2 行，成功 1 行，失败 1 行')).toBeTruthy()
    expect(screen.getByText('用户名已存在')).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()
    expect(onImported).toHaveBeenCalledTimes(1)
  })

  it('关闭后再次打开时重置文件、结果与表单', async () => {
    const { onCancel, rerender } = renderModal()
    const file = new File(['username,nickname'], 'users.csv', { type: 'text/csv' })
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(fileInput, { target: { files: [file] } })
    expect(await screen.findByText('users.csv')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('至少 6 位'), {
      target: { value: 'secret1' },
    })
    fireEvent.click(screen.getByRole('button', { name: /开始导入/ }))
    expect(await screen.findByText('共处理 2 行，成功 1 行，失败 1 行')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /关\s*闭/ }))
    expect(onCancel).toHaveBeenCalledTimes(1)

    rerender(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <UserImportModal open={false} onCancel={onCancel} />
        </AntdApp>
      </ConfigProvider>,
    )
    rerender(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <UserImportModal open onCancel={onCancel} />
        </AntdApp>
      </ConfigProvider>,
    )
    expect(screen.queryByText('用户导入模板.xlsx')).toBeNull()
    expect(screen.queryByText('users.csv')).toBeNull()
    expect(screen.queryByText('共处理 2 行，成功 1 行，失败 1 行')).toBeNull()
    expect((screen.getByPlaceholderText('至少 6 位') as HTMLInputElement).value).toBe('')
  })
})
