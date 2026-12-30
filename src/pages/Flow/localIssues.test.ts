import { describe, expect, it } from 'vitest'

import { defaultFillConfig, PROCESS_NODE_TYPE } from '../../types/process'
import { createDefaultFlowNodes } from '../../utils/process/flowDesign'
import { collectLocalFlowIssues, formJsonFromEntityFields } from './Design'

describe('流程本地轻量检查定位', () => {
  it('保留表单字段、填单输入和流程节点属性路径', () => {
    const form = formJsonFromEntityFields([
      { field: 'same', label: '字段一', type: 'input', status: 1 },
      { field: 'same', label: '字段二', type: 'input', status: 1 },
    ])
    const fill = defaultFillConfig()
    fill.personnel.scope = 'specific'
    const nodes = createDefaultFlowNodes()
    const approval = nodes.find(
      (node) => node.nodeType === PROCESS_NODE_TYPE.approval,
    )!
    approval.nodeProperty.fieldPrems = [{ fieldId: 'missing', perm: 'X' as never }]

    const issues = collectLocalFlowIssues(form, fill, 2, nodes)
    expect(issues).toEqual(expect.arrayContaining([
      expect.objectContaining({
        rule: 'local.form.invalid',
        field: 'same',
        path: 'form_json.rule[1]',
      }),
      expect.objectContaining({
        rule: 'local.fill.invalid',
        path: 'fill_json.personnel.scopeAssigneeList',
      }),
      expect.objectContaining({
        rule: 'local.flow.invalid',
        node_id: approval.nodeId,
        field: 'missing',
        path: expect.stringContaining('.nodeProperty.fieldPrems'),
      }),
    ]))
  })
})
