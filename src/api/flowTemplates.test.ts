import { expect, it, vi } from 'vitest'
import http from './http'
import { copyTemplate, getTemplate, listTemplates, saveTemplate, type TemplateInput } from './flowTemplates'

vi.mock('./http', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }))

it('模板目录、指定版本、创建、修订停用和个人复制使用管理端契约', async () => {
  const path = '/admin/flows/templates'
  const input: TemplateInput = {
    name: '费用', kind: 'fields', role_ids_json: [4], revision: 0, disabled: false,
    definition_json: { items: [{ field: 'cost', fields: [{ field: 'cost' }], rules: [], formulas: [] }] },
  }
  await listTemplates()
  await getTemplate(9, 4)
  await saveTemplate(0, input)
  await saveTemplate(9, { ...input, disabled: true, revision: 5 })
  await copyTemplate(9, 4, '个人费用')
  expect(http.get).toHaveBeenCalledWith(path)
  expect(http.get).toHaveBeenCalledWith(path + '/9', { params: { revision: 4 } })
  expect(http.post).toHaveBeenCalledWith(path, input)
  expect(http.put).toHaveBeenCalledWith(path + '/9', { ...input, disabled: true, revision: 5 })
  expect(http.post).toHaveBeenCalledWith(path + '/9/copy', { name: '个人费用', revision: 4 })
})
