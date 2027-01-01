import { afterEach, describe, expect, it, vi } from 'vitest'
import http from '../api/http'
import { translateDesignText } from './designTranslation'

describe('设计元数据翻译', () => {
  afterEach(() => vi.restoreAllMocks())

  it('已知业务词及英文名称直接在本地生成编码', async () => {
    const post = vi.spyOn(http, 'post')
    await expect(translateDesignText('销售合同')).resolves.toEqual({ code: 'sales_contract' })
    await expect(translateDesignText('Tooling Record')).resolves.toEqual({ code: 'tooling_record' })
    expect(post).not.toHaveBeenCalled()
  })

  it('相同文本复用进行中的请求和成功结果', async () => {
    const result = { code: 'tooling_receipt' }
    const post = vi.spyOn(http, 'post').mockResolvedValue(result)
    await expect(Promise.all([
      translateDesignText('工装签收凭证'),
      translateDesignText(' 工装签收凭证 '),
    ])).resolves.toEqual([result, result])
    await expect(translateDesignText('工装签收凭证')).resolves.toEqual(result)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/admin/entity-translation', { text: '工装签收凭证' })
  })

  it('翻译失败后允许再次请求', async () => {
    const post = vi.spyOn(http, 'post')
      .mockRejectedValueOnce(new Error('翻译失败'))
      .mockResolvedValueOnce({ code: '' })
      .mockResolvedValueOnce({ code: 'tooling_repair_receipt' })
    await expect(translateDesignText('工装修理凭证')).rejects.toThrow('翻译失败')
    await expect(translateDesignText('工装修理凭证')).resolves.toEqual({ code: '' })
    await expect(translateDesignText('工装修理凭证')).resolves.toEqual({ code: 'tooling_repair_receipt' })
    expect(post).toHaveBeenCalledTimes(3)
  })
})
