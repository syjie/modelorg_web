import { describe, expect, it } from 'vitest'

import type { ProcessFormJson } from '../../types/process'
import { PROCESS_NODE_TYPE } from '../../types/process'
import type { FlowGraphNode } from './flowDesign'
import {
  FLOW_NODE_PALETTE,
  addFlowNode,
  arrangeFlowNodesByDirection,
  createDefaultFlowNodes,
  duplicateFlowNode,
  deleteFlowEdge,
  deleteFlowNode,
  getAvailableNextTargets,
  getOperatorsForFieldType,
  getFlowEdges,
  getFlowFieldReferences,
  getFlowNodeSize,
  getNodeSummary,
  getFlowLayoutDirection,
  getFlowReferenceProperty,
  inspectFillConfig,
  getSecondFlowNodeId,
  layoutFlowNodes,
  normalizeFlowJson,
  nodeSupportsFieldPermissions,
  reconcileFieldPermissions,
  removeFieldFromFlowNodes,
  renameFieldInFlowNodes,
  setConditionBranchLineShape,
  setConditionBranchTarget,
  setConditionDefaultLineShape,
  setConditionDefaultTarget,
  setNodeLineShape,
  setNodeNextTarget,
  toProcessFlowJson,
  validateFlowNodes,
} from './flowDesign'
import { getFormFieldDescriptors } from './formJson'

const makeNode = (
  nodeId: string,
  type: FlowGraphNode['type'],
  nodeTo: string[] = [],
): FlowGraphNode => ({
  nodeId,
  nodeType: PROCESS_NODE_TYPE[type],
  type,
  nodeName: nodeId,
  nodeDisplayName: nodeId,
  nodeFrom: '',
  nodeTo,
  nodeProperty: type === 'condition' ? { groupConditions: [], defaultTransitionNodeId: '' } : {},
  extra: {},
})

describe('数值型条件运算符', () => {
  it.each(['calculate', 'stat', 'rate'])('%s 可使用数值比较', (type) => {
    expect(getOperatorsForFieldType(type)).toEqual(getOperatorsForFieldType('number'))
    expect(getOperatorsForFieldType(type)).toContain('gt')
  })
})

describe('流程节点抄送条件字段引用', () => {
  it('实体引用路径归类到节点属性区', () => {
    expect(getFlowReferenceProperty('flow_json[1].nodeProperty.fieldPrems[0]')).toBe(
      'permissions',
    )
    expect(
      getFlowReferenceProperty(
        'flow_json[2].nodeProperty.groupConditions[0].conditionList[0].field',
      ),
    ).toBe('condition')
    expect(getFlowReferenceProperty('flow_json[3].nodeProperty.formDeptFieldId')).toBe(
      'approver',
    )
    expect(
      getFlowReferenceProperty('flow_json[3].nodeProperty.assigneeList'),
    ).toBe('approver')
    expect(getFlowReferenceProperty('flow_json[4].nodeProperty.requiredFields[0]')).toBe(
      'required',
    )
    expect(
      getFlowReferenceProperty(
        'flow_json[5].nodeProperty.updateConfig.mapping[0].source.field',
      ),
    ).toBe('mapping')
  })

  it('字段权限规范化保留显式 allowCreate 且不主动补写 fieldName', () => {
    const nodes = normalizeFlowJson([
      {
        nodeId: 'approval',
        nodeType: PROCESS_NODE_TYPE.approval,
        nodeName: '初审',
        nodeTo: ['end'],
        nodeProperty: {
          fieldPrems: [
            { fieldId: 'target', perm: 'E', allowCreate: true },
            { fieldId: 'memo', perm: 'R', allow_create: false },
            { fieldId: 'amount', perm: 'H' },
          ],
        },
      },
    ])
    expect(nodes[0].nodeProperty.fieldPrems).toEqual([
      { fieldId: 'target', perm: 'E', allowCreate: true },
      { fieldId: 'memo', perm: 'R', allowCreate: false },
      { fieldId: 'amount', perm: 'H' },
    ])
    const serialized = toProcessFlowJson(nodes, {
      rule: [],
      options: {},
    })
    expect(serialized[0].nodeProperty?.fieldPrems).toEqual(
      nodes[0].nodeProperty.fieldPrems,
    )
    expect(serialized[0].nodeProperty?.fieldPrems?.[0]).not.toHaveProperty(
      'fieldName',
    )
  })

  it('单节点复制不保留子流程、并行配对与外部失败出口', () => {
    const child = makeNode('child', 'subflow', ['end'])
    child.nodeProperty.subflowConfig = {
      flowId: 8, inputMapping: [], outputMapping: [], rejectNextNodeId: 'reject',
      closeNextNodeId: 'closed', timeoutNextNodeId: 'timeout', timeoutSeconds: 10,
    }
    child.extra.edgeRoutes = { next: [1, 2] }
    const external = makeNode('external', 'external_request', ['end'])
    external.nodeProperty.externalRequestConfig = {
      connectionId: 3, operationId: 4, requestMapping: [], responseMapping: [],
      timeoutSeconds: 9, failureMode: 'route', failureNextNodeId: 'failure',
    }
    const fork = makeNode('fork', 'parallel_fork', ['left', 'right'])
    fork.nodeProperty.joinNodeId = 'join'
    const join = makeNode('join', 'parallel_join', ['end'])
    join.nodeProperty.forkNodeId = 'fork'
    const nodes = [child, external, fork, join]
    const copies = nodes.map((node) => duplicateFlowNode(node, nodes))
    expect(copies.every((node) => !node.nodeTo.length && !node.nodeFrom)).toBe(true)
    expect(copies[0].extra.edgeRoutes).toBeUndefined()
    expect(copies[0].nodeProperty.subflowConfig).toMatchObject({
      flowId: 8, rejectNextNodeId: '', closeNextNodeId: '', timeoutNextNodeId: '',
    })
    expect(copies[1].nodeProperty.externalRequestConfig?.failureNextNodeId).toBe('')
    expect(copies[2].nodeProperty.joinNodeId).toBeFalsy()
    expect(copies[3].nodeProperty.forkNodeId).toBeFalsy()
    expect(child.nodeProperty.subflowConfig.rejectNextNodeId).toBe('reject')
    expect(external.nodeProperty.externalRequestConfig.failureNextNodeId).toBe('failure')
  })

  it('统一参与查找、改名和删除', () => {
    const nodes = [{
      ...makeNode('cc', 'cc'),
      nodeProperty: {
        copyerConditionConfig: {
          fields: ['a', 'b'],
          values: { a: 'x', b: 'y' },
        },
      },
    }]
    expect(getFlowFieldReferences(nodes, 'a').map((item) => item.path)).toContain(
      'nodeProperty.copyerConditionConfig.fields[0]',
    )
    const renamed = renameFieldInFlowNodes(nodes, 'a', 'a2')
    expect(renamed[0].nodeProperty.copyerConditionConfig).toEqual({
      fields: ['a2', 'b'],
      values: { a2: 'x', b: 'y' },
    })
    const removed = removeFieldFromFlowNodes(renamed, 'a2')
    expect(removed[0].nodeProperty.copyerConditionConfig).toEqual({
      fields: ['b'],
      values: { b: 'y' },
    })
  })

  it('兼容只有 values 的历史抄送条件配置', () => {
    const nodes = [{
      ...makeNode('cc', 'cc'),
      nodeProperty: {
        copyerConditionConfig: {
          values: { a: 'x', b: 'y' },
        },
      },
    }]
    expect(getFlowFieldReferences(nodes, 'a').map((item) => item.path)).toContain(
      'nodeProperty.copyerConditionConfig.values.a',
    )
    const renamed = renameFieldInFlowNodes(nodes, 'a', 'a2')
    expect(renamed[0].nodeProperty.copyerConditionConfig).toEqual({
      values: { a2: 'x', b: 'y' },
    })
    expect(
      removeFieldFromFlowNodes(renamed, 'a2')[0]
        .nodeProperty.copyerConditionConfig,
    ).toEqual({
      values: { b: 'y' },
    })
  })

  it('删除字段时清理所有节点条件、人员来源和遗留条件', () => {
    const node = makeNode('approval', 'approval')
    node.nodeProperty = {
      ...node.nodeProperty,
      groupConditions: [{
        groupId: 'g1',
        weight: 1,
        condRelation: false,
        conditionList: [{
          id: 'c1',
          field: 'child',
          op: 'not_empty',
        }],
      }],
      formDeptFieldId: 'child',
      formMemberFieldIds: ['child', 'other'],
    }
    node.extra = { condition_json: { field: 'child', op: 'not_empty' } }
    const removed = removeFieldFromFlowNodes([node], 'child')[0]
    expect(removed.nodeProperty.groupConditions?.[0].conditionList).toEqual([])
    expect(removed.nodeProperty.formDeptFieldId).toBe('')
    expect(removed.nodeProperty.formMemberFieldIds).toEqual(['other'])
    expect(removed.extra.condition_json).toBeUndefined()
  })
})

describe('延时与子流程节点', () => {
  const formJson: ProcessFormJson = {
    rule: [
      {
        type: 'input',
        field: 'memo',
        title: '说明',
        props: { formFieldType: 'input' },
      },
    ],
    options: {},
  }

  it('归一化旧键、序列化配置并移除其他节点上的无关配置', () => {
    const restored = normalizeFlowJson([
      {
        nodeId: 'delay',
        nodeType: PROCESS_NODE_TYPE.delay,
        nodeName: '等待',
        nodeTo: ['subflow'],
        nodeProperty: {
          delay_config: {
            timing_mode: 'absolute',
            due_at: '2027-01-01T09:00:00+08:00',
          },
        },
      },
      {
        nodeId: 'subflow',
        nodeType: PROCESS_NODE_TYPE.subflow,
        nodeName: '子流程',
        nodeTo: ['end'],
        nodeProperty: {
          subflow_config: {
            flow_id: 22,
            flow_version_id: 201,
            input_mapping: [
              {
                target: 'memo',
                source: { kind: 'field', field: 'memo' },
                missing: 'error',
              },
            ],
            output_mapping: [
              { source: 'result', target: 'memo', missing: 'skip' },
            ],
            reject_next_node_id: 'end',
            timeout_seconds: 90,
          },
        },
      },
      makeNode('end', 'end'),
    ])
    const delay = restored.find((node) => node.nodeId === 'delay')
    const subflow = restored.find((node) => node.nodeId === 'subflow')
    expect(delay?.nodeProperty.delayConfig).toEqual({
      timingMode: 'absolute',
      durationSeconds: 0,
      dueAt: '2027-01-01T09:00:00+08:00',
    })
    expect(subflow?.nodeProperty.subflowConfig).toMatchObject({
      flowId: 22,
      flowVersionId: 201,
      rejectNextNodeId: 'end',
      timeoutSeconds: 90,
    })
    const serialized = toProcessFlowJson(restored, formJson)
    const delayProperty = serialized.find((node) => node.nodeId === 'delay')
      ?.nodeProperty as Record<string, unknown>
    const subflowProperty = serialized.find((node) => node.nodeId === 'subflow')
      ?.nodeProperty as Record<string, unknown>
    expect(delayProperty.delayConfig).toBeTruthy()
    expect(delayProperty.subflowConfig).toBeUndefined()
    expect(subflowProperty.subflowConfig).toBeTruthy()
    expect(subflowProperty.delayConfig).toBeUndefined()
    expect(Object.keys(subflowProperty)).not.toContain('subflow_config')
  })

  it('发布检查阻断非法延时、自调用和无效版本字段', () => {
    const delay = makeNode('delay', 'delay', ['subflow'])
    delay.nodeProperty = {
      delayConfig: { timingMode: 'duration', durationSeconds: 0, dueAt: '' },
    }
    const subflow = makeNode('subflow', 'subflow', ['end'])
    subflow.nodeProperty = {
      subflowConfig: {
        flowId: 9,
        flowVersionId: 0,
        inputMapping: [],
        outputMapping: [],
        rejectNextNodeId: '',
        closeNextNodeId: '',
        timeoutNextNodeId: 'start',
        timeoutSeconds: -1,
      },
    }
    const issues = validateFlowNodes(
      [
        makeNode('start', 'start', ['delay']),
        delay,
        subflow,
        makeNode('end', 'end'),
      ],
      formJson,
      'publish',
      { currentFlowId: 9 },
    ).join('\n')
    expect(issues).toContain('等待时长必须大于 0 秒')
    expect(issues).toContain('不能直接调用当前流程')
    expect(issues).toContain('未选择固定发布版本')
    expect(issues).toContain('超时时间不能小于 0')
    expect(issues).toContain('不存在、指向自身或开始节点')
  })

  it('绝对延时严格校验带时区的 RFC3339 和真实日期', () => {
    const validateDueAt = (dueAt: string) => {
      const delay = makeNode('delay', 'delay', ['end'])
      delay.nodeProperty = {
        delayConfig: { timingMode: 'absolute', durationSeconds: 0, dueAt },
      }
      return validateFlowNodes(
        [
          makeNode('start', 'start', ['delay']),
          delay,
          makeNode('end', 'end'),
        ],
        formJson,
        'publish',
      ).join('\n')
    }

    expect(validateDueAt('2027-01-01T09:00:00')).toContain('未配置合法的指定时刻')
    expect(validateDueAt('2027-02-30T09:00:00+08:00')).toContain('未配置合法的指定时刻')
    expect(validateDueAt('2027-01-01T09:00:00+08:00')).not.toContain('未配置合法的指定时刻')
    expect(validateDueAt('2027-01-01T09:00:00Z')).not.toContain('未配置合法的指定时刻')
  })

  it('子流程输入输出映射统一参与字段引用、改名和删除', () => {
    const subflow = makeNode('subflow', 'subflow', ['end'])
    subflow.nodeProperty = {
      subflowConfig: {
        flowId: 22,
        flowVersionId: 201,
        inputMapping: [{
          target: 'child_memo',
          source: { kind: 'field', field: 'memo' },
          missing: 'error',
        }],
        outputMapping: [{
          source: 'result',
          target: 'memo',
          missing: 'skip',
        }],
        rejectNextNodeId: '',
        closeNextNodeId: '',
        timeoutNextNodeId: '',
        timeoutSeconds: 0,
      },
    }

    expect(getFlowFieldReferences([subflow], 'memo').map((item) => item.path)).toEqual([
      'nodeProperty.subflowConfig.inputMapping[0].source.field',
      'nodeProperty.subflowConfig.outputMapping[0].target',
    ])
    const renamed = renameFieldInFlowNodes([subflow], 'memo', 'remark')[0]
    expect(renamed.nodeProperty.subflowConfig?.inputMapping[0].source.field).toBe('remark')
    expect(renamed.nodeProperty.subflowConfig?.outputMapping[0].target).toBe('remark')

    const removed = removeFieldFromFlowNodes([renamed], 'remark')[0]
    expect(removed.nodeProperty.subflowConfig?.inputMapping[0].source.field).toBe('')
    expect(removed.nodeProperty.subflowConfig?.outputMapping[0].target).toBe('')
  })

  it('子流程异常走向纳入可达性和环路校验', () => {
    const validNodes: FlowGraphNode[] = [
      makeNode('start', 'start', ['subflow']),
      {
        ...makeNode('subflow', 'subflow', ['end']),
        nodeProperty: {
          subflowConfig: {
            flowId: 20,
            flowVersionId: 201,
            inputMapping: [],
            outputMapping: [],
            rejectNextNodeId: '',
            closeNextNodeId: 'recovery',
            timeoutNextNodeId: '',
            timeoutSeconds: 0,
          },
        },
      },
      {
        ...makeNode('recovery', 'approval', ['end']),
        nodeProperty: { handlerType: 1 },
      },
      makeNode('end', 'end'),
    ]
    const validIssues = validateFlowNodes(
      validNodes,
      formJson,
      'publish',
      { currentFlowId: 19 },
    )
    expect(validIssues.join('\n')).not.toContain('无法从发起节点到达')
    expect(validIssues.join('\n')).not.toContain('流程连线存在循环')
    const closeEdge = getFlowEdges(validNodes).find(
      (edge) => edge.kind === 'subflow-close',
    )
    expect(closeEdge).toMatchObject({
      id: 'subflow-subflow-close',
      source: 'subflow',
      target: 'recovery',
      label: '关闭走向',
    })
    const deletedTarget = deleteFlowNode(validNodes, 'recovery')
    expect(
      deletedTarget.find((node) => node.nodeId === 'subflow')?.nodeProperty
        .subflowConfig?.closeNextNodeId,
    ).toBe('')
    const deletedEdge = deleteFlowEdge(validNodes, closeEdge!)
    expect(
      deletedEdge.find((node) => node.nodeId === 'subflow')?.nodeProperty
        .subflowConfig?.closeNextNodeId,
    ).toBe('')
    expect(
      getFlowEdges(deletedEdge).some(
        (edge) => edge.source === 'subflow' && edge.target === 'end',
      ),
    ).toBe(true)

    const cyclicNodes = validNodes.map((node) =>
      node.nodeId === 'recovery'
        ? { ...node, nodeTo: ['subflow'], edgeJson: { nodeTo: ['subflow'] } }
        : node,
    )
    expect(
      validateFlowNodes(cyclicNodes, formJson, 'publish', {
        currentFlowId: 19,
      }).join('\n'),
    ).toContain('流程连线存在循环')
  })
})

describe('外部请求节点', () => {
  const formJson: ProcessFormJson = {
    rule: [
      {
        type: 'input',
        field: 'memo',
        title: '说明',
        props: { formFieldType: 'input' },
      },
      {
        type: 'input',
        field: 'invoice_no',
        title: '发票号',
        props: { formFieldType: 'input' },
      },
    ],
    options: {},
  }

  it('归一化旧键、序列化配置并参与字段引用、改名和删除', () => {
    const restored = normalizeFlowJson([
      {
        nodeId: 'external',
        nodeType: PROCESS_NODE_TYPE.external_request,
        nodeName: '外部请求',
        nodeTo: ['end'],
        nodeProperty: {
          external_request_config: {
            connection_id: 3,
            operation_id: 31,
            timeout_seconds: 12,
            request_mapping: [
              {
                target: 'invoice_no',
                source: { kind: 'field', field: 'memo' },
                missing: 'error',
              },
            ],
            response_mapping: [
              { source: 'result.invoice_no', target: 'invoice_no', missing: 'skip' },
            ],
            failure_mode: 'route',
            failure_next_node_id: 'end',
          },
        },
      },
      makeNode('end', 'end'),
    ])
    const external = restored.find((node) => node.nodeId === 'external')
    expect(external?.nodeProperty.externalRequestConfig).toMatchObject({
      connectionId: 3,
      operationId: 31,
      timeoutSeconds: 12,
      failureMode: 'route',
      failureNextNodeId: 'end',
      requestMapping: [
        {
          target: 'invoice_no',
          source: { kind: 'field', field: 'memo' },
          missing: 'error',
        },
      ],
      responseMapping: [
        { source: 'result.invoice_no', target: 'invoice_no', missing: 'skip' },
      ],
    })
    expect(getNodeSummary(external!, new Map())).toContain(
      '连接 #3 · 操作 #31 · 超时 12 秒',
    )

    const serialized = toProcessFlowJson(restored, formJson)
    const serializedProperty = serialized.find(
      (node) => node.nodeId === 'external',
    )?.nodeProperty as Record<string, unknown>
    expect(serializedProperty.externalRequestConfig).toBeTruthy()
    expect(serializedProperty.external_request_config).toBeUndefined()

    expect(
      getFlowFieldReferences([external!], 'memo').map((item) => item.path),
    ).toEqual([
      'nodeProperty.externalRequestConfig.requestMapping[0].source.field',
    ])
    expect(
      getFlowFieldReferences([external!], 'invoice_no').map((item) => item.path),
    ).toEqual([
      'nodeProperty.externalRequestConfig.responseMapping[0].target',
    ])

    const renamed = renameFieldInFlowNodes([external!], 'memo', 'remark')[0]
    expect(
      renamed.nodeProperty.externalRequestConfig?.requestMapping[0].source.field,
    ).toBe('remark')
    const renamedTarget = renameFieldInFlowNodes(
      [renamed],
      'invoice_no',
      'bill_no',
    )[0]
    expect(
      renamedTarget.nodeProperty.externalRequestConfig?.responseMapping[0].target,
    ).toBe('bill_no')

    const removedSource = removeFieldFromFlowNodes([renamedTarget], 'remark')[0]
    expect(
      removedSource.nodeProperty.externalRequestConfig?.requestMapping[0].source.field,
    ).toBe('')
    const removedTarget = removeFieldFromFlowNodes(
      [removedSource],
      'bill_no',
    )[0]
    expect(
      removedTarget.nodeProperty.externalRequestConfig?.responseMapping[0].target,
    ).toBe('')
  })

  it('发布检查阻断缺少连接、非法映射和无效失败走向', () => {
    const external = makeNode('external', 'external_request', ['end'])
    external.nodeProperty = {
      externalRequestConfig: {
        timeoutSeconds: 0,
        requestMapping: [
          {
            target: '',
            source: { kind: 'field', field: 'missing_source' },
            missing: 'invalid' as never,
          },
          {
            target: 'payload',
            source: { kind: 'literal', value: 'x' },
            missing: 'default',
          },
        ],
        responseMapping: [
          {
            source: '',
            target: 'missing_target',
            missing: 'invalid' as never,
          },
          { source: 'result.memo', target: 'memo', missing: 'default' },
        ],
        failureMode: 'route',
        failureNextNodeId: 'start',
      },
    }
    const issues = validateFlowNodes(
      [
        makeNode('start', 'start', ['external']),
        external,
        makeNode('end', 'end'),
      ],
      formJson,
      'publish',
    ).join('\n')
    expect(issues).toContain('未选择连接')
    expect(issues).toContain('未选择操作')
    expect(issues).toContain('超时时间必须在 1 到 60 秒之间')
    expect(issues).toContain('第 1 条请求映射未选择目标字段')
    expect(issues).toContain('第 1 条请求映射来源字段不存在')
    expect(issues).toContain('缺值策略不合法')
    expect(issues).toContain('第 1 条响应映射未填写来源字段')
    expect(issues).toContain('第 1 条响应映射目标字段不存在')
    expect(issues).toContain('第 2 条请求映射缺少默认值')
    expect(issues).toContain('第 2 条响应映射缺少默认值')
    expect(issues).toContain('失败走向节点「start」不存在、指向自身或开始节点')

    const emptyMapping = makeNode('external', 'external_request', ['end'])
    emptyMapping.nodeProperty = {
      externalRequestConfig: {
        connectionId: 3,
        operationId: 31,
        timeoutSeconds: 5,
        requestMapping: [],
        responseMapping: [],
        failureMode: 'invalid',
        failureNextNodeId: '',
      },
    }
    const mappingIssues = validateFlowNodes(
      [
        makeNode('start', 'start', ['external']),
        emptyMapping,
        makeNode('end', 'end'),
      ],
      formJson,
      'publish',
    ).join('\n')
    expect(mappingIssues).toContain('至少需要一条请求字段映射')
    expect(mappingIssues).toContain('失败处理方式不合法')
  })

  it('失败走向纳入可达性、环路和画布边清理', () => {
    const validNodes: FlowGraphNode[] = [
      makeNode('start', 'start', ['external']),
      {
        ...makeNode('external', 'external_request', ['end']),
        nodeProperty: {
          externalRequestConfig: {
            connectionId: 3,
            operationId: 31,
            timeoutSeconds: 5,
            requestMapping: [
              {
                target: 'invoice_no',
                source: { kind: 'field', field: 'memo' },
                missing: 'error',
              },
            ],
            responseMapping: [],
            failureMode: 'route',
            failureNextNodeId: 'recovery',
          },
        },
      },
      {
        ...makeNode('recovery', 'approval', ['end']),
        nodeProperty: { handlerType: 1 },
      },
      makeNode('end', 'end'),
    ]
    const validIssues = validateFlowNodes(validNodes, formJson, 'publish').join(
      '\n',
    )
    expect(validIssues).not.toContain('无法从发起节点到达')
    expect(validIssues).not.toContain('流程连线存在循环')

    const failureEdge = getFlowEdges(validNodes).find(
      (edge) => edge.kind === 'external-failure',
    )
    expect(failureEdge).toMatchObject({
      id: 'external-external-failure',
      source: 'external',
      target: 'recovery',
      label: '失败走向',
    })
    const deletedTarget = deleteFlowNode(validNodes, 'recovery')
    expect(
      deletedTarget.find((node) => node.nodeId === 'external')?.nodeProperty
        .externalRequestConfig?.failureNextNodeId,
    ).toBe('')
    const deletedEdge = deleteFlowEdge(validNodes, failureEdge!)
    expect(
      deletedEdge.find((node) => node.nodeId === 'external')?.nodeProperty
        .externalRequestConfig?.failureNextNodeId,
    ).toBe('')
    expect(
      getFlowEdges(deletedEdge).some(
        (edge) => edge.source === 'external' && edge.target === 'end',
      ),
    ).toBe(true)

    const cyclicNodes = validNodes.map((node) =>
      node.nodeId === 'recovery'
        ? { ...node, nodeTo: ['external'], edgeJson: { nodeTo: ['external'] } }
        : node,
    )
    expect(
      validateFlowNodes(cyclicNodes, formJson, 'publish').join('\n'),
    ).toContain('流程连线存在循环')
  })

  it('在外部请求节点后插入时只迁移正常出口，不复制失败边', () => {
    const nodes = [
      makeNode('start', 'start', ['external']),
      {
        ...makeNode('external', 'external_request', ['review']),
        nodeProperty: {
          externalRequestConfig: {
            connectionId: 1,
            operationId: 2,
            timeoutSeconds: 5,
            requestMapping: [],
            responseMapping: [],
            failureMode: 'route',
            failureNextNodeId: 'recovery',
          },
        },
      },
      makeNode('review', 'approval', ['end']),
      makeNode('recovery', 'approval', ['end']),
      makeNode('end', 'end'),
    ]
    const result = addFlowNode(nodes, 'approval', {
      afterNodeId: 'external',
    })
    const external = result.nodes.find((node) => node.nodeId === 'external')
    const inserted = result.nodes.find(
      (node) => node.nodeId === result.addedNodeId,
    )
    expect(external?.nodeTo).toEqual([result.addedNodeId])
    expect(external?.nodeProperty.externalRequestConfig?.failureNextNodeId).toBe(
      'recovery',
    )
    expect(inserted?.nodeTo).toEqual(['review'])
  })
})

describe('流程自动布局', () => {
  it('发起、审批、办理和抄送节点支持独立字段权限', () => {
    expect(nodeSupportsFieldPermissions('start')).toBe(true)
    expect(nodeSupportsFieldPermissions('approval')).toBe(true)
    expect(nodeSupportsFieldPermissions('handle')).toBe(true)
    expect(nodeSupportsFieldPermissions('cc')).toBe(true)
    expect(nodeSupportsFieldPermissions('condition')).toBe(false)
    expect(nodeSupportsFieldPermissions('end')).toBe(false)
  })

  it('子表单父子字段权限按参考规则聚合', () => {
    const formJson: ProcessFormJson = {
      rule: [
        {
          type: 'subform',
          field: 'items',
          title: '明细',
          props: { formFieldType: 'subform' },
          children: [
            {
              type: 'input',
              field: 'item_name',
              title: '名称',
              props: { formFieldType: 'input' },
            },
            {
              type: 'number',
              field: 'item_amount',
              title: '金额',
              props: { formFieldType: 'number' },
            },
          ],
        },
      ],
      options: {},
    }
    const descriptors = getFormFieldDescriptors(formJson)

    const readonlyParent = reconcileFieldPermissions(
      descriptors,
      [
        { fieldId: 'items', perm: 'R' },
        { fieldId: 'item_name', perm: 'R' },
        { fieldId: 'item_amount', perm: 'H' },
      ],
      'R',
    )
    expect(readonlyParent.find((item) => item.fieldId === 'items')?.perm).toBe('R')

    const editableParent = reconcileFieldPermissions(
      descriptors,
      [
        { fieldId: 'items', perm: 'R' },
        { fieldId: 'item_name', perm: 'E' },
        { fieldId: 'item_amount', perm: 'H' },
      ],
      'R',
    )
    expect(editableParent.find((item) => item.fieldId === 'items')?.perm).toBe('E')

    const hiddenParent = reconcileFieldPermissions(
      descriptors,
      [
        { fieldId: 'items', perm: 'E' },
        { fieldId: 'item_name', perm: 'H' },
        { fieldId: 'item_amount', perm: 'H' },
      ],
      'R',
    )
    expect(hiddenParent.find((item) => item.fieldId === 'items')?.perm).toBe('H')
  })

  it('默认节点按从左到右横向排布并保持连线', () => {
    const nodes = createDefaultFlowNodes()
    const start = nodes.find((node) => node.type === 'start') as FlowGraphNode
    const approval = nodes.find((node) => node.type === 'approval') as FlowGraphNode
    const end = nodes.find((node) => node.type === 'end') as FlowGraphNode

    expect(start.nodeX).toBeLessThan(approval.nodeX as number)
    expect(approval.nodeX).toBeLessThan(end.nodeX as number)
    expect(Math.abs((start.nodeY as number) - (approval.nodeY as number))).toBeLessThan(20)
    expect(getFlowEdges(nodes)).toHaveLength(2)
  })

  it('缺少坐标的历史节点默认转为横向布局', () => {
    const nodes = layoutFlowNodes([
      makeNode('start', 'start', ['approve']),
      makeNode('approve', 'approval', ['end']),
      makeNode('end', 'end'),
    ])
    const start = nodes.find((node) => node.nodeId === 'start') as FlowGraphNode
    const approve = nodes.find((node) => node.nodeId === 'approve') as FlowGraphNode
    const end = nodes.find((node) => node.nodeId === 'end') as FlowGraphNode

    expect(start.nodeX).toBeLessThan(approve.nodeX as number)
    expect(approve.nodeX).toBeLessThan(end.nodeX as number)
    expect(Math.abs((start.nodeY as number) - (end.nodeY as number))).toBeLessThan(20)
  })

  it('第二个节点位于发起节点下方时切换为纵向布局', () => {
    const vertical = layoutFlowNodes([
      { ...makeNode('start', 'start', ['approve']), nodeX: 56, nodeY: 56 },
      { ...makeNode('approve', 'approval', ['end']), nodeX: 56, nodeY: 188 },
      makeNode('end', 'end'),
    ])
    const start = vertical.find((node) => node.nodeId === 'start') as FlowGraphNode
    const approve = vertical.find((node) => node.nodeId === 'approve') as FlowGraphNode
    const end = vertical.find((node) => node.nodeId === 'end') as FlowGraphNode
    const centerX = (node: FlowGraphNode) =>
      (node.nodeX ?? 0) + getFlowNodeSize(node.type).width / 2

    expect(getFlowLayoutDirection(vertical)).toBe('vertical')
    expect(centerX(start)).toBe(centerX(approve))
    expect(centerX(approve)).toBe(centerX(end))
    expect(start.nodeY).toBeLessThan(approve.nodeY as number)
    expect(approve.nodeY).toBeLessThan(end.nodeY as number)
  })

  it('横向布局下条件分支同列上下排布，结束节点位于分支右侧', () => {
    const condition = makeNode('condition', 'condition', ['approval_a', 'approval_b', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
        {
          groupId: 'g2',
          groupName: '条件组2',
          weight: 2,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_b',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = layoutFlowNodes([
      makeNode('start', 'start', ['condition']),
      condition,
      makeNode('approval_a', 'approval', ['end']),
      makeNode('approval_b', 'approval', ['end']),
      makeNode('end', 'end'),
    ])
    const byId = new Map(nodes.map((node) => [node.nodeId, node]))
    const start = byId.get('start') as FlowGraphNode
    const approvalA = byId.get('approval_a') as FlowGraphNode
    const approvalB = byId.get('approval_b') as FlowGraphNode
    const end = byId.get('end') as FlowGraphNode

    expect(approvalA.nodeX).toBe(approvalB.nodeX)
    expect(Math.abs((approvalA.nodeY as number) - (approvalB.nodeY as number))).toBeGreaterThan(0)
    expect(start.nodeX).toBeLessThan(byId.get('condition')?.nodeX as number)
    expect((byId.get('condition')?.nodeX as number)).toBeLessThan(approvalA.nodeX as number)
    expect(approvalA.nodeX).toBeLessThan(end.nodeX as number)
  })

  it('已有显式坐标的节点保持用户拖拽位置', () => {
    const nodes = [
      { ...makeNode('start', 'start', ['end']), nodeX: 120, nodeY: 80 },
      { ...makeNode('end', 'end'), nodeX: 420, nodeY: 310 },
    ]
    expect(layoutFlowNodes(nodes)).toEqual(nodes)
  })

  it('第二个节点拖到发起节点下方后，后续节点自动切换为纵向排布', () => {
    const nodes = createDefaultFlowNodes().map((node) =>
      node.nodeId === 'approval' ? { ...node, nodeX: 40, nodeY: 260 } : node,
    )
    const arranged = arrangeFlowNodesByDirection(nodes, 'vertical', {
      nodeId: 'approval',
      position: { x: 40, y: 260 },
    })
    const start = arranged.find((node) => node.type === 'start') as FlowGraphNode
    const approval = arranged.find((node) => node.type === 'approval') as FlowGraphNode
    const end = arranged.find((node) => node.type === 'end') as FlowGraphNode
    const centerX = (node: FlowGraphNode) =>
      (node.nodeX ?? 0) + getFlowNodeSize(node.type).width / 2

    expect(start.nodeX).toBe(56)
    expect(start.nodeY).toBe(56)
    expect(centerX(start)).toBe(centerX(approval))
    expect(centerX(approval)).toBe(centerX(end))
    expect(approval.nodeY).toBe(260)
    expect(end.nodeY).toBe(392)
    expect(getSecondFlowNodeId(arranged)).toBe('approval')
  })

  it('第二个节点拖到发起节点右侧后，后续节点自动切换回横向排布', () => {
    const nodes = createDefaultFlowNodes().map((node) => {
      if (node.nodeId === 'approval') return { ...node, nodeX: 350, nodeY: 400 }
      if (node.nodeId === 'end') return { ...node, nodeX: 56, nodeY: 392 }
      return node
    })
    const arranged = arrangeFlowNodesByDirection(nodes, 'horizontal', {
      nodeId: 'approval',
      position: { x: 350, y: 400 },
    })
    const start = arranged.find((node) => node.type === 'start') as FlowGraphNode
    const approval = arranged.find((node) => node.type === 'approval') as FlowGraphNode
    const end = arranged.find((node) => node.type === 'end') as FlowGraphNode
    const centerY = (node: FlowGraphNode) =>
      (node.nodeY ?? 0) + getFlowNodeSize(node.type).height / 2

    expect(start.nodeX).toBe(56)
    expect(approval.nodeX).toBe(350)
    expect(end.nodeX).toBe(562)
    expect(centerY(start)).toBe(centerY(approval))
    expect(centerY(approval)).toBe(centerY(end))
  })

  it('纵向布局下条件分支左右排布在同一行并避开画布左边界', () => {
    const condition = makeNode('condition', 'condition', ['approval_a', 'approval_b', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
        {
          groupId: 'g2',
          groupName: '条件组2',
          weight: 2,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_b',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = [
      { ...makeNode('start', 'start', ['condition']), nodeX: 56, nodeY: 56 },
      { ...condition, nodeX: 42, nodeY: 200 },
      { ...makeNode('approval_a', 'approval', ['end']), nodeX: 20, nodeY: 340 },
      { ...makeNode('approval_b', 'approval', ['end']), nodeX: 240, nodeY: 340 },
      { ...makeNode('end', 'end'), nodeX: 120, nodeY: 470 },
    ]
    const arranged = arrangeFlowNodesByDirection(nodes, 'vertical', {
      nodeId: 'condition',
      position: { x: 42, y: 200 },
    })
    const byId = new Map(arranged.map((node) => [node.nodeId, node]))
    const approvalA = byId.get('approval_a') as FlowGraphNode
    const approvalB = byId.get('approval_b') as FlowGraphNode
    const end = byId.get('end') as FlowGraphNode

    expect(Math.min(...arranged.map((node) => node.nodeX ?? 0))).toBeGreaterThanOrEqual(12)
    expect(approvalA.nodeY).toBe(approvalB.nodeY)
    expect(approvalA.nodeX).not.toBe(approvalB.nodeX)
    expect(end.nodeY).toBeGreaterThan(approvalA.nodeY as number)
  })

  it('连线拖拽折点随 flow_json 保存并回显', () => {
    const nodes = createDefaultFlowNodes().map((node) =>
      node.nodeId === 'start'
        ? {
            ...node,
            extra: {
              ...node.extra,
              edgeRoutes: {
                'start-to-approval': { bend: { x: 210, y: 128 } },
              },
            },
          }
        : node,
    )
    const edge = getFlowEdges(nodes).find((item) => item.id === 'start-to-approval')
    expect(edge?.route?.bend).toEqual({ x: 210, y: 128 })

    const saved = toProcessFlowJson(nodes, { rule: [], options: {} })
    const restored = normalizeFlowJson(saved)
    expect(
      getFlowEdges(restored).find((item) => item.id === 'start-to-approval')?.route?.bend,
    ).toEqual({ x: 210, y: 128 })
  })

  it('删除线性连线会移除流转关系并清理折点配置', () => {
    const nodes = createDefaultFlowNodes().map((node) =>
      node.nodeId === 'start'
        ? {
            ...node,
            extra: {
              ...node.extra,
              edgeRoutes: {
                'start-to-approval': { bend: { x: 210, y: 128 } },
              },
            },
          }
        : node,
    )
    const edge = getFlowEdges(nodes).find((item) => item.id === 'start-to-approval')
    expect(edge).toBeTruthy()
    const next = deleteFlowEdge(nodes, edge as NonNullable<typeof edge>)
    const start = next.find((node) => node.nodeId === 'start') as FlowGraphNode

    expect(start.nodeTo).toEqual([])
    expect(start.extra.edgeRoutes).toBeUndefined()
    expect(getFlowEdges(next).some((item) => item.id === 'start-to-approval')).toBe(false)
  })

  it('删除中间节点会同时移除前后连线，不自动桥接下一节点', () => {
    const nodes = createDefaultFlowNodes().map((node) =>
      node.nodeId === 'start'
        ? {
            ...node,
            extra: {
              ...node.extra,
              edgeRoutes: {
                'start-to-approval': { bend: { x: 180, y: 120 } },
              },
            },
          }
        : node,
    )
    const next = deleteFlowNode(nodes, 'approval')
    const start = next.find((node) => node.nodeId === 'start') as FlowGraphNode
    const end = next.find((node) => node.nodeId === 'end') as FlowGraphNode

    expect(next.map((node) => node.nodeId)).toEqual(['start', 'end'])
    expect(start.nodeTo).toEqual([])
    expect(start.extra.edgeRoutes).toBeUndefined()
    expect(end.nodeFrom).toBe('')
    expect(getFlowEdges(next)).toHaveLength(0)
  })

  it('删除条件分支目标节点会清空对应分支和默认分支，不自动改接其他节点', () => {
    const condition = makeNode('condition', 'condition', ['approval_a', 'approval_b', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
        {
          groupId: 'g2',
          groupName: '条件组2',
          weight: 2,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_b',
        },
      ],
      defaultTransitionNodeId: 'approval_a',
    }
    const nodes = [
      makeNode('start', 'start', ['condition']),
      condition,
      makeNode('approval_a', 'approval', ['end']),
      makeNode('approval_b', 'approval', ['end']),
      makeNode('end', 'end'),
    ]

    const next = deleteFlowNode(nodes, 'approval_a')
    const updatedCondition = next.find(
      (node) => node.nodeId === 'condition',
    ) as FlowGraphNode

    expect(updatedCondition.nodeProperty.groupConditions?.[0]?.targetNodeId).toBe('')
    expect(updatedCondition.nodeProperty.groupConditions?.[1]?.targetNodeId).toBe(
      'approval_b',
    )
    expect(updatedCondition.nodeProperty.defaultTransitionNodeId).toBe('')
    expect(updatedCondition.nodeTo).toEqual(['approval_b'])
    expect(getFlowEdges(next).some((edge) => edge.target === 'approval_a')).toBe(false)
  })

  it('删除条件连线会清空对应分支目标并保留其他分支', () => {
    const condition = makeNode('condition', 'condition', ['approval_a', 'approval_b', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
        {
          groupId: 'g2',
          groupName: '条件组2',
          weight: 2,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_b',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = [
      makeNode('start', 'start', ['condition']),
      condition,
      makeNode('approval_a', 'approval', ['end']),
      makeNode('approval_b', 'approval', ['end']),
      makeNode('end', 'end'),
    ]
    const groupEdge = getFlowEdges(nodes).find((item) => item.id === 'condition-group-g1')
    expect(groupEdge).toBeTruthy()
    const afterGroupDelete = deleteFlowEdge(nodes, groupEdge as NonNullable<typeof groupEdge>)
    const conditionAfterGroupDelete = afterGroupDelete.find(
      (node) => node.nodeId === 'condition',
    ) as FlowGraphNode
    expect(
      conditionAfterGroupDelete.nodeProperty.groupConditions?.[0]?.targetNodeId,
    ).toBe('')
    expect(
      conditionAfterGroupDelete.nodeProperty.groupConditions?.[1]?.targetNodeId,
    ).toBe('approval_b')
    expect(
      getFlowEdges(afterGroupDelete).some((item) => item.id === 'condition-group-g1'),
    ).toBe(false)

    const defaultEdge = getFlowEdges(afterGroupDelete).find(
      (item) => item.id === 'condition-default',
    )
    expect(defaultEdge).toBeTruthy()
    const afterDefaultDelete = deleteFlowEdge(
      afterGroupDelete,
      defaultEdge as NonNullable<typeof defaultEdge>,
    )
    const conditionAfterDefaultDelete = afterDefaultDelete.find(
      (node) => node.nodeId === 'condition',
    ) as FlowGraphNode
    expect(conditionAfterDefaultDelete.nodeProperty.defaultTransitionNodeId).toBe('')
  })

  it('新增节点后坐标不重叠', () => {
    const base = createDefaultFlowNodes()
    const result = addFlowNode(base, 'approval', { afterNodeId: 'start' })
    const positions = new Set(
      result.nodes.map((node) => `${String(node.nodeX)}:${String(node.nodeY)}`),
    )
    expect(result.nodes).toHaveLength(4)
    expect(positions.size).toBe(4)
    expect(result.nodes.some((node) => node.nodeId === 'end')).toBe(true)
    expect(getFlowEdges(result.nodes)).toHaveLength(3)
  })

  it('新增节点不会重置用户已拖拽的节点位置', () => {
    const nodes = [
      makeNode('start', 'start', ['approval_a']),
      makeNode('approval_a', 'approval', ['approval_b']),
      makeNode('approval_b', 'approval', ['end']),
      makeNode('end', 'end'),
    ].map((node, index) => ({
      ...node,
      nodeX: 120 + index * 280,
      nodeY: 90 + index * 70,
    }))
    const result = addFlowNode(nodes, 'approval', { afterNodeId: 'approval_a' })

    expect(result.nodes.find((node) => node.nodeId === 'start')).toMatchObject({
      nodeX: 120,
      nodeY: 90,
    })
    expect(result.nodes.find((node) => node.nodeId === 'approval_a')).toMatchObject({
      nodeX: 400,
      nodeY: 160,
    })
    expect(result.nodes.find((node) => node.nodeId === 'end')).toMatchObject({
      nodeX: 960,
      nodeY: 300,
    })
  })
})

describe('节点自由关联', () => {
  const makeLinearNodes = () => [
    makeNode('start', 'start', ['approval_a']),
    makeNode('approval_a', 'approval', ['approval_b']),
    makeNode('approval_b', 'approval', ['end']),
    makeNode('end', 'end'),
  ]

  it('候选目标排除当前节点与开始节点，可包含任意其他节点', () => {
    const nodes = makeLinearNodes()
    expect(getAvailableNextTargets(nodes, 'approval_a').map((node) => node.nodeId)).toEqual([
      'approval_b',
      'end',
    ])
    expect(getAvailableNextTargets(nodes, 'start').map((node) => node.nodeId)).toEqual([
      'approval_a',
      'approval_b',
      'end',
    ])
  })

  it('普通节点可跳过中间节点关联到任意目标，画布连线同步更新', () => {
    const next = setNodeNextTarget(makeLinearNodes(), 'approval_a', 'end')
    const edges = getFlowEdges(next)

    expect(next.find((node) => node.nodeId === 'approval_a')?.nodeTo).toEqual(['end'])
    expect(edges).toContainEqual({
      id: 'approval_a-to-end',
      source: 'approval_a',
      target: 'end',
      kind: 'linear',
      lineShape: 'straight',
    })
    expect(edges.some((edge) => edge.source === 'approval_a' && edge.target === 'approval_b')).toBe(
      false,
    )
  })

  it('条件组与默认分支都可自由关联任意其他节点', () => {
    const condition = makeNode('condition', 'condition', ['end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = [
      makeNode('start', 'start', ['condition']),
      condition,
      makeNode('approval_a', 'approval', ['end']),
      makeNode('approval_b', 'approval', ['end']),
      makeNode('end', 'end'),
    ]
    const withBranch = setConditionBranchTarget(nodes, 'condition', 'g1', 'approval_b')
    const withDefault = setConditionDefaultTarget(withBranch, 'condition', 'approval_a')
    const updatedCondition = withDefault.find((node) => node.nodeId === 'condition')

    expect(updatedCondition?.nodeProperty.groupConditions?.[0].targetNodeId).toBe('approval_b')
    expect(updatedCondition?.nodeProperty.defaultTransitionNodeId).toBe('approval_a')
    expect(getFlowEdges(withDefault).filter((edge) => edge.source === 'condition')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ target: 'approval_b', kind: 'condition' }),
        expect.objectContaining({ target: 'approval_a', kind: 'default' }),
      ]),
    )
  })

  it('普通节点和条件分支可分别切换直线或曲线', () => {
    const linear = setNodeLineShape(makeLinearNodes(), 'approval_a', 'straight')
    expect(
      getFlowEdges(linear).find(
        (edge) => edge.source === 'approval_a' && edge.target === 'approval_b',
      )?.lineShape,
    ).toBe('straight')

    const condition = makeNode('condition', 'condition', ['approval_a', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = [
      makeNode('start', 'start', ['condition']),
      condition,
      makeNode('approval_a', 'approval', ['end']),
      makeNode('end', 'end'),
    ]
    const withBranchShape = setConditionBranchLineShape(
      nodes,
      'condition',
      'g1',
      'straight',
    )
    const withDefaultShape = setConditionDefaultLineShape(
      withBranchShape,
      'condition',
      'straight',
    )
    const edges = getFlowEdges(withDefaultShape).filter((edge) => edge.source === 'condition')
    expect(edges.find((edge) => edge.kind === 'condition')?.lineShape).toBe('straight')
    expect(edges.find((edge) => edge.kind === 'default')?.lineShape).toBe('straight')
  })

  it('普通节点与条件分支的连线形状可保存并回显', () => {
    const condition = makeNode('condition', 'condition', ['approval_a', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = setNodeLineShape(
      setConditionDefaultLineShape(
        setConditionBranchLineShape(
          [
            makeNode('start', 'start', ['condition']),
            condition,
            makeNode('approval_a', 'approval', ['end']),
            makeNode('end', 'end'),
          ],
          'condition',
          'g1',
          'straight',
        ),
        'condition',
        'straight',
      ),
      'approval_a',
      'straight',
    )

    const serialized = toProcessFlowJson(nodes, { rule: [], options: {} })
    const restored = normalizeFlowJson(serialized)
    const restoredApproval = restored.find((node) => node.nodeId === 'approval_a')
    const restoredCondition = restored.find((node) => node.nodeId === 'condition')

    expect(restoredApproval?.nodeProperty.transitionLineShape).toBe('straight')
    expect(restoredCondition?.nodeProperty.defaultTransitionLineShape).toBe('straight')
    expect(restoredCondition?.nodeProperty.groupConditions?.[0].lineShape).toBe('straight')
    expect(
      getFlowEdges(restored).find(
        (edge) => edge.source === 'condition' && edge.kind === 'condition',
      )?.lineShape,
    ).toBe('straight')
    expect(
      getFlowEdges(restored).find(
        (edge) => edge.source === 'condition' && edge.kind === 'default',
      )?.lineShape,
    ).toBe('straight')
  })

  it('节点面板不再提供抄送人节点', () => {
    expect(FLOW_NODE_PALETTE.map((item) => item.type)).toEqual([
      'approval',
      'handle',
      'update_data',
      'parallel_fork',
      'parallel_join',
      'delay',
      'subflow',
      'external_request',
      'condition',
      'start',
      'end',
    ])
  })
})

describe('并行分叉与汇合', () => {
  const formJson: ProcessFormJson = {
    rule: [
      { type: 'input', field: 'memo', title: '说明', props: { formFieldType: 'input' } },
      { type: 'lookup', field: 'target_id', title: '目标', props: { formFieldType: 'lookup' } },
    ],
    options: {},
  }
  const parallelNodes = (): FlowGraphNode[] => {
    const fork = makeNode('fork', 'parallel_fork', ['branch_a', 'branch_b'])
    fork.nodeProperty = {
      joinMode: 'all',
      requiredCount: 2,
      joinNodeId: 'join',
    }
    const branchA = makeNode('branch_a', 'approval', ['join'])
    branchA.nodeProperty = {
      handlerType: 1,
      fieldPrems: [{ fieldId: 'memo', perm: 'E' }],
    }
    const branchB = makeNode('branch_b', 'approval', ['join'])
    branchB.nodeProperty = {
      handlerType: 1,
      fieldPrems: [{ fieldId: 'memo', perm: 'R' }],
    }
    const join = makeNode('join', 'parallel_join', ['after'])
    join.nodeProperty = {
      joinMode: 'all',
      requiredCount: 2,
      forkNodeId: 'fork',
    }
    const after = makeNode('after', 'approval', ['end'])
    after.nodeProperty = { handlerType: 1 }
    return [
      makeNode('start', 'start', ['fork']),
      fork,
      branchA,
      branchB,
      join,
      after,
      makeNode('end', 'end'),
    ]
  }

  it('接受成对全部分支汇合，并在序列化时保留多分支入口', () => {
    const nodes = parallelNodes()
    expect(
      validateFlowNodes(nodes, formJson, 'publish', { sourceEntityId: 12 }),
    ).toEqual([])

    const serialized = toProcessFlowJson(nodes, formJson)
    expect(
      serialized.find((node) => node.nodeId === 'fork')?.nodeTo,
    ).toEqual(['branch_a', 'branch_b'])
    const restored = normalizeFlowJson(serialized)
    expect(
      restored.find((node) => node.nodeId === 'fork')?.nodeProperty,
    ).toMatchObject({
      joinMode: 'all',
      requiredCount: 2,
      joinNodeId: 'join',
    })
  })

  it('禁止通过通用后添加操作覆盖分叉的多分支入口', () => {
    const nodes = parallelNodes()
    const before = JSON.stringify(nodes.find((node) => node.nodeId === 'fork'))
    const result = addFlowNode(nodes, 'approval', { afterNodeId: 'fork' })
    expect(result.addedNodeId).toBe('')
    expect(JSON.stringify(result.nodes.find((node) => node.nodeId === 'fork'))).toBe(before)
    expect(result.nodes).toHaveLength(nodes.length)
  })

  it('阻断未闭合、孤立汇合、嵌套、提前合并和区外跳入', () => {
    const cases: Array<{
      name: string
      mutate: (nodes: FlowGraphNode[]) => FlowGraphNode[]
      expected: string
    }> = [
      {
        name: 'unclosed branch',
        mutate: (nodes) => {
          nodes[2].nodeTo = ['end']
          return nodes
        },
        expected: '提前结束或未闭合',
      },
      {
        name: 'orphan join',
        mutate: (nodes) => nodes.filter((node) => node.nodeId !== 'fork'),
        expected: '没有唯一的成对分叉',
      },
      {
        name: 'nested fork',
        mutate: (nodes) => {
          nodes[2].type = 'parallel_fork'
          nodes[2].nodeType = PROCESS_NODE_TYPE.parallel_fork
          return nodes
        },
        expected: '不支持并行区内嵌套分叉',
      },
      {
        name: 'early merge',
        mutate: (nodes) => {
          const shared = makeNode('shared', 'approval', ['join'])
          shared.nodeProperty = { handlerType: 1 }
          nodes[2].nodeTo = ['shared']
          nodes[3].nodeTo = ['shared']
          nodes.splice(4, 0, shared)
          return nodes
        },
        expected: '提前合并',
      },
      {
        name: 'outside into branch',
        mutate: (nodes) => {
          nodes[0].nodeTo = ['fork', 'branch_a']
          return nodes
        },
        expected: '从并行区外跳入分支节点',
      },
      {
        name: 'outside into join',
        mutate: (nodes) => {
          nodes[0].nodeTo = ['fork', 'join']
          return nodes
        },
        expected: '从并行区外跳入汇合节点',
      },
      {
        name: 'cycle',
        mutate: (nodes) => {
          nodes[2].nodeTo = ['branch_b']
          nodes[3].nodeTo = ['branch_a']
          return nodes
        },
        expected: '流程连线存在循环',
      },
    ]

    cases.forEach(({ name, mutate, expected }) => {
      const issues = validateFlowNodes(mutate(parallelNodes()), formJson, 'publish')
      expect(issues.join('\n'), name).toContain(expected)
    })
  })

  it('保留并阻断非 all 汇合模式和非法完成数量', () => {
    const nodes = parallelNodes()
    nodes[1].nodeProperty = {
      ...nodes[1].nodeProperty,
      joinMode: 'any',
      requiredCount: -1,
    }
    const imported = normalizeFlowJson(toProcessFlowJson(nodes, formJson))
    const fork = imported.find((node) => node.nodeId === 'fork')
    expect(fork?.nodeProperty.joinMode).toBe('any')
    expect(fork?.nodeProperty.requiredCount).toBe(-1)

    const issues = validateFlowNodes(imported, formJson, 'publish')
    expect(issues.join('\n')).toContain('当前仅支持全部分支完成')
    expect(issues.join('\n')).toContain('requiredCount 必须是非负整数')
  })

  it('阻断多个分支修改同一来源实体字段', () => {
    const nodes = parallelNodes()
    nodes[2].nodeProperty.fieldPrems = [{ fieldId: 'memo', perm: 'E' }]
    nodes[3].nodeProperty.fieldPrems = [{ fieldId: 'memo', perm: 'E' }]
    expect(
      validateFlowNodes(nodes, formJson, 'publish', { sourceEntityId: 12 }).join(
        '\n',
      ),
    ).toContain('多个分支都会写字段「memo」')

    const updateNodes = parallelNodes()
    const update = makeNode('branch_a', 'update_data', ['join'])
    update.nodeProperty = {
      updateConfig: {
        target_entity_id: 12,
        record_ref: 'current',
        mapping: [{
          target: 'memo',
          source: { kind: 'field', field: 'memo' },
          missing: 'error',
        }],
      },
    }
    updateNodes[2] = update
    updateNodes[3].nodeProperty.fieldPrems = [{ fieldId: 'memo', perm: 'E' }]
    expect(
      validateFlowNodes(updateNodes, formJson, 'publish', {
        sourceEntityId: 12,
      }).join('\n'),
    ).toContain('多个分支都会写字段「memo」')

    update.nodeProperty.updateConfig!.target_entity_id = 99
    expect(
      validateFlowNodes(updateNodes, formJson, 'publish', {
        sourceEntityId: 12,
      }).join('\n'),
    ).not.toContain('多个分支都会写字段「memo」')
  })

  it('阻断外部请求响应映射与并行其他分支写同一字段', () => {
    const nodes = parallelNodes()
    const external = makeNode('branch_a', 'external_request', ['join'])
    external.nodeProperty = {
      externalRequestConfig: {
        connectionId: 3,
        operationId: 31,
        timeoutSeconds: 5,
        requestMapping: [
          {
            target: 'payload',
            source: { kind: 'field', field: 'memo' },
            missing: 'error',
          },
        ],
        responseMapping: [
          { source: 'result.memo', target: 'memo', missing: 'skip' },
        ],
        failureMode: 'pause',
        failureNextNodeId: '',
      },
    }
    nodes[2] = external
    nodes[3].nodeProperty.fieldPrems = [{ fieldId: 'memo', perm: 'E' }]
    expect(
      validateFlowNodes(nodes, formJson, 'publish', {
        sourceEntityId: 12,
      }).join('\n'),
    ).toContain('多个分支都会写字段「memo」')
  })

  it('未配置字段权限时按历史默认放行集合检查并行写冲突', () => {
    const nodes = parallelNodes()
    nodes[2].nodeProperty = { handlerType: 1 }
    nodes[3].nodeProperty = { handlerType: 1 }
    const issues = validateFlowNodes(nodes, formJson, 'publish', {
      sourceEntityId: 12,
    }).join('\n')
    expect(issues).toContain('多个分支都会写字段「memo」')
    expect(issues).toContain('多个分支都会写字段「target_id」')
  })
})

describe('办理与数据更新节点', () => {
  const formJson: ProcessFormJson = {
    rule: [
      { type: 'input', field: 'memo', title: '说明', props: { formFieldType: 'input' } },
      { type: 'lookup', field: 'target_id', title: '目标', props: { formFieldType: 'lookup' } },
    ],
    options: {},
  }

  it('配置可序列化并从 flow_json 完整恢复', () => {
    const handle = makeNode('handle', 'handle', ['end'])
    handle.nodeProperty = {
      handlerType: 4,
      assigneeList: [{ type: 1, targetId: 7, name: '办理人' }],
      requiredFields: ['memo'],
      timeoutHours: 4,
      fieldPrems: [{ fieldId: 'memo', perm: 'E' }],
    }
    const update = makeNode('update', 'update_data', ['handle'])
    update.nodeProperty = {
      updateConfig: {
        target_entity_id: 12,
        record_ref: 'field:target_id',
        mapping: [
          {
            target: 'memo',
            type: 'input',
            source: { kind: 'field', field: 'memo' },
            missing: 'error',
          },
          {
            target: 'status',
            source: { kind: 'literal', value: 'done' },
            missing: 'skip',
          },
        ],
      },
    }
    const nodes = [
      makeNode('start', 'start', ['update']),
      update,
      handle,
      makeNode('end', 'end'),
    ]

    expect(validateFlowNodes(nodes, formJson, 'publish')).toEqual([])
    expect(getNodeSummary(handle, new Map())).toContain('必填 1 项')
    expect(getNodeSummary(update, new Map())).toContain('2 条字段映射')

    const restored = normalizeFlowJson(toProcessFlowJson(nodes, formJson))
    const restoredUpdate = restored.find((node) => node.type === 'update_data')
    const restoredHandle = restored.find((node) => node.type === 'handle')
    expect(restoredUpdate?.nodeProperty.updateConfig).toEqual(update.nodeProperty.updateConfig)
    expect(restoredHandle?.nodeProperty.requiredFields).toEqual(['memo'])
    expect(restoredHandle?.nodeProperty.timeoutHours).toBe(4)
  })

  it('字段引用支持查找、改名和删除', () => {
    const update = makeNode('update', 'update_data', ['end'])
    update.nodeProperty = {
      updateConfig: {
        target_entity_id: 12,
        record_ref: 'field:memo',
        mapping: [
          {
            target: 'memo',
            source: { kind: 'field', field: 'memo' },
            missing: 'error',
          },
        ],
      },
    }
    const handle = makeNode('handle', 'handle', ['update'])
    handle.nodeProperty = { requiredFields: ['memo'] }
    const nodes = [handle, update]

    expect(getFlowFieldReferences(nodes, 'memo').map((item) => item.property)).toEqual([
      'required',
      'mapping',
      'mapping',
    ])
    const renamed = renameFieldInFlowNodes(nodes, 'memo', 'remark')
    expect(renamed[0].nodeProperty.requiredFields).toEqual(['remark'])
    expect(renamed[1].nodeProperty.updateConfig?.record_ref).toBe('field:remark')
    expect(renamed[1].nodeProperty.updateConfig?.mapping[0].source.field).toBe('remark')

    const removed = removeFieldFromFlowNodes(renamed, 'remark')
    expect(removed[0].nodeProperty.requiredFields).toEqual([])
    expect(removed[1].nodeProperty.updateConfig?.record_ref).toBe('field:')
    expect(removed[1].nodeProperty.updateConfig?.mapping[0].source.field).toBe('')
  })

  it('办理节点可以只配置处理人而不要求必填字段', () => {
    const handle = makeNode('handle', 'handle', ['end'])
    handle.nodeProperty = {
      handlerType: 1,
      requiredFields: [],
    }
    const issues = validateFlowNodes(
      [
        makeNode('start', 'start', ['handle']),
        handle,
        makeNode('end', 'end'),
      ],
      formJson,
      'publish',
    )
    expect(issues.join('\n')).not.toContain('办理节点「handle」未配置必填字段')
  })

  it('发布检查阻止缺少处理人、目标实体和来源字段的配置', () => {
    const handle = makeNode('handle', 'handle', ['end'])
    handle.nodeProperty = { requiredFields: ['missing'] }
    const update = makeNode('update', 'update_data', ['handle'])
    update.nodeProperty = {
      updateConfig: {
        record_ref: 'current',
        mapping: [
          {
            target: '',
            source: { kind: 'field', field: 'missing_source' },
            missing: 'error',
          },
        ],
      },
    }
    const issues = validateFlowNodes(
      [makeNode('start', 'start', ['update']), update, handle, makeNode('end', 'end')],
      formJson,
      'publish',
    )
    expect(issues.join('\n')).toContain('办理节点「handle」未配置处理人')
    expect(issues.join('\n')).toContain('不存在的必填字段')
    expect(issues.join('\n')).toContain('未选择目标实体')
    expect(issues.join('\n')).toContain('不存在的来源字段')
  })

  it('本地填单检查定位到具体数量限制和跳转地址', () => {
    const findings = inspectFillConfig({
      personnel: {
        scope: 'specific',
        scopeUserIds: [],
        scopeDepartmentIds: [],
        detailView: 'specific',
        detailViewUserIds: [],
        detailViewDepartmentIds: [],
        appDetailDownload: true,
        appDetailDownloadScope: 'specific',
        appDetailDownloadUserIds: [],
        appDetailDownloadDepartmentIds: [],
      },
      fillSettings: { totalCount: -1, perUserLimit: -1, dailyLimit: -1 },
      submitSettings: { redirectType: 'url', redirectUrl: '' },
    } as never)
    expect(findings.map((finding) => finding.path)).toEqual(expect.arrayContaining([
      'fill_json.personnel.scopeAssigneeList',
      'fill_json.personnel.detailViewAssigneeList',
      'fill_json.personnel.appDetailDownloadAssigneeList',
      'fill_json.fillSettings.totalCount',
      'fill_json.fillSettings.perUserLimit',
      'fill_json.fillSettings.dailyLimit',
      'fill_json.submitSettings.redirectUrl',
    ]))
  })
})
