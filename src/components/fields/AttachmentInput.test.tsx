import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, describe, expect, it, vi } from 'vitest'

import AttachmentInput from './AttachmentInput'
import { fetchAttachments, uploadAttachment } from '../../api/support'

vi.mock('../../api/support', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/support')>()
  return {
    ...actual,
    fetchAttachments: vi.fn(),
    uploadAttachment: vi.fn(),
  }
})

describe('AttachmentInput', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('试填文件仅保存在当前组件，不请求附件接口', async () => {
    function Preview() {
      const [value, setValue] = useState<number[]>([])
      return <AntdApp><AttachmentInput previewOnly value={value} onChange={setValue} accept="image/*" /></AntdApp>
    }
    const { container } = render(<Preview />)
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['image'], '试填.png', { type: 'image/png' })] } })
    expect(await screen.findByText('试填.png')).toBeTruthy()
    expect(uploadAttachment).not.toHaveBeenCalled()
    expect(fetchAttachments).not.toHaveBeenCalled()
  })

  it('展示已有附件名称，上传成功后追加附件 ID', async () => {
    vi.mocked(fetchAttachments).mockResolvedValue({
      list: [
        {
          id: 1,
          name: 'stored.txt',
          original_name: '合同.pdf',
          mime: 'application/pdf',
          ext: 'pdf',
          size: 10,
          entity_id: 1,
          record_id: 0,
          upload_uid: 1,
          create_time: '',
        },
      ],
    })
    vi.mocked(uploadAttachment).mockResolvedValue({
      id: 2,
      name: 'stored2.png',
      original_name: '图片.png',
      mime: 'image/png',
      ext: 'png',
      size: 20,
      entity_id: 1,
      record_id: 0,
      upload_uid: 1,
      create_time: '',
    })
    const onChange = vi.fn()

    const { container } = render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <AttachmentInput value={[1]} onChange={onChange} entityId={1} accept="image/*" />
        </AntdApp>
      </ConfigProvider>,
    )

    expect(await screen.findByText('合同.pdf')).toBeTruthy()
    expect(fetchAttachments).toHaveBeenCalledWith({ ids: [1] })

    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(input.accept).toBe('image/*')
    const file = new File(['hello'], '图片.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [file] } })

    await waitFor(() => expect(uploadAttachment).toHaveBeenCalled())
    expect(onChange).toHaveBeenCalledWith([1, 2])
  })
})
