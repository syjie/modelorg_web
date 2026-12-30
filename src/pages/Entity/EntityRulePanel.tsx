import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, App, Button, Tabs, Tag } from 'antd'

import type { EntityFieldDTO, EntityRulesDTO } from '../../api/entity'
import { fetchEntityRules, saveEntityRules } from '../../api/entity'
import DesignIssuePanel from '../../components/design/DesignIssuePanel'
import { isFormEditableField } from '../../components/fields/types'
import RuleDesigner from '../../components/design/RuleDesigner'
import type { RuleFieldOption } from '../../components/design/RuleDesigner'
import type { DesignRule } from '../../types/rules'
import EntityFormulaPanel from './EntityFormulaPanel'
import EntityUniqueRulePanel from './EntityUniqueRulePanel'
import EntityDependencyPanel from './EntityDependencyPanel'
import EntityMaintenancePanel from './EntityMaintenancePanel'
import EntityAutomationPanel from './EntityAutomationPanel'

interface EntityRulePanelProps {
  automationId?: number
  entityId: number
  fields: EntityFieldDTO[]
  onChanged: () => void
  onLocate: (field: string) => void
}

/** 实体规则页：维护提交类硬规则，并通过修订号避免覆盖其他管理员的修改。 */
export default function EntityRulePanel({
  automationId,
  entityId,
  fields,
  onChanged,
  onLocate,
}: EntityRulePanelProps) {
  const { message } = App.useApp()
  const [data, setData] = useState<EntityRulesDTO | null>(null)
  const [rules, setRules] = useState<DesignRule[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const fieldOptions = useMemo<RuleFieldOption[]>(
    () =>
      fields
        .filter((field) => field.status === 1)
        .map((field) => ({
          value: field.field,
          label: `${field.label} (${field.field})`,
          type: field.type,
          writable: !field.is_system && isFormEditableField(field),
        })),
    [fields],
  )

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchEntityRules(entityId)
      setData(result)
      setRules(result.rules || [])
    } catch (error) {
      message.error(error instanceof Error ? error.message : '加载实体规则失败')
    } finally {
      setLoading(false)
    }
  }, [entityId, message])

  useEffect(() => {
    void load()
  }, [load])

  const save = async () => {
    if (!data) return
    setSaving(true)
    try {
      const result = await saveEntityRules(entityId, {
        expected_revision: data.design_revision,
        rules,
      })
      setData(result)
      setRules(result.rules || [])
      message.success('实体规则已保存')
      onChanged()
    } catch (error) {
      message.error(error instanceof Error ? error.message : '保存实体规则失败')
    } finally {
      setSaving(false)
    }
  }

  if (!data) {
    return <div className="state-demo">{loading ? '正在加载实体规则…' : '实体规则不可用'}</div>
  }

  return (
    <div className="entity-rule-panel">
      <Tabs
        defaultActiveKey={automationId ? 'automations' : 'rules'}
        items={[
          {
            key: 'rules',
            label: '联动规则',
            children: (
              <div className="entity-rule-panel">
                <Alert
                  type="info"
                  showIcon
                  message="实体规则由新增、修改、导入和流程回写共用"
                  description="提交类规则由服务端重新求值；提示、赋值和清空只能作用于当前账号允许写入的字段。页面显隐和只读提示仅作为交互补充。"
                />
                <RuleDesigner mode="entity" fields={fieldOptions} rules={rules} onChange={setRules} />
                {data.validation.issues.length > 0 && (
                  <DesignIssuePanel
                    title="规则检查"
                    issues={data.validation.issues}
                    onLocate={(issue) => issue.field && onLocate(issue.field)}
                  />
                )}
                <div className="entity-permission-actions">
                  <Tag>设计修订 {data.design_revision}</Tag>
                  <Button onClick={() => void load()}>重置</Button>
                  <Button type="primary" loading={saving} onClick={() => void save()}>
                    保存实体规则
                  </Button>
                </div>
              </div>
            ),
          },
          {
            key: 'automations',
            label: '自动化',
            children: <EntityAutomationPanel entityId={entityId} fields={fields} focusId={automationId} />,
          },
          {
            key: 'formulas',
            label: '计算字段',
            children: (
              <EntityFormulaPanel
                entityId={entityId}
                fields={fields}
                onChanged={onChanged}
                onLocate={onLocate}
              />
            ),
          },
          {
            key: 'unique',
            label: '唯一规则',
            children: <EntityUniqueRulePanel entityId={entityId} fields={fields} />,
          },
          {
            key: 'dependencies',
            label: '字段依赖',
            children: (
              <EntityDependencyPanel
                entityId={entityId}
                fields={fields}
                onLocate={onLocate}
              />
            ),
          },
          {
            key: 'maintenance',
            label: '数据回填',
            children: (
              <EntityMaintenancePanel
                entityId={entityId}
                fields={fields}
              />
            ),
          },
        ]}
      />
    </div>
  )
}
