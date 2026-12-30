import { useEffect, useMemo, useState } from 'react'
import { App, Alert, Button, Card, Empty, Space, Tag, Typography } from 'antd'
import FormulaEditor, {
  type FormulaEditorField,
} from '../../components/design/FormulaEditor'
import {
  updateField,
  type EntityFieldDTO,
} from '../../api/entity'
import type { FormulaConfig } from '../../utils/formula'

export interface EntityFormulaPanelProps {
  entityId: number
  fields: EntityFieldDTO[]
  onChanged: () => void
  onLocate: (field: string) => void
}

function defaultFormula(field: EntityFieldDTO): FormulaConfig {
  const scale = typeof field.props_json?.scale === 'number' ? field.props_json.scale : 2
  const resultType = field.type === 'number'
    ? 'number'
    : field.type === 'switch'
      ? 'boolean'
      : field.type === 'date'
        ? 'date'
        : field.type === 'datetime'
          ? 'datetime'
          : 'string'
  return {
    target: field.field,
    expression: '',
    result_type: resultType,
    scale: resultType === 'number' ? scale : undefined,
    null_policy: 'propagate',
    formula_version: 1,
  }
}

export default function EntityFormulaPanel({
  fields,
  onChanged,
  onLocate,
}: EntityFormulaPanelProps) {
  const { message } = App.useApp()
  const enabledFields = useMemo(
    () => fields.filter((field) => field.status === 1 && field.type !== 'masterDetail'),
    [fields],
  )
  const editorFields = useMemo<FormulaEditorField[]>(
    () => enabledFields.map((field) => ({
      field: field.field,
      label: field.label,
      type: field.type,
    })),
    [enabledFields],
  )
  const computedFields = useMemo(
    () => fields.filter((field) => Boolean(field.formula_json?.expression)),
    [fields],
  )
  const editableFields = useMemo(
    () => enabledFields.filter((field) =>
      ['number', 'input', 'textarea', 'richtext', 'select', 'radio', 'switch', 'date', 'datetime']
        .includes(field.type),
    ),
    [enabledFields],
  )
  const [drafts, setDrafts] = useState<Record<number, FormulaConfig>>({})
  const [savingField, setSavingField] = useState<number | null>(null)

  useEffect(() => {
    const next: Record<number, FormulaConfig> = {}
    computedFields.forEach((field) => {
      if (field.formula_json) next[field.id] = { ...field.formula_json }
    })
    setDrafts(next)
  }, [computedFields])

  const saveFormula = async (field: EntityFieldDTO, config: FormulaConfig | null) => {
    setSavingField(field.id)
    try {
      await updateField(field.id, {
        label: field.label,
        validate_json: field.validate_json || {},
        options_json: (field.options_json || []).map((option) => ({
          label: option.label,
          value: option.value,
        })),
        props_json: field.props_json || {},
        formula_json: config && config.expression.trim()
          ? { ...config, target: field.field, formula_version: 1 }
          : null,
        default_source: field.default_source,
        sort: field.sort,
      })
      message.success(config?.expression.trim() ? '计算公式已保存' : '已移除计算公式')
      onChanged()
    } catch (error) {
      message.error(error instanceof Error ? error.message : '保存计算公式失败')
    } finally {
      setSavingField(null)
    }
  }

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="实体级计算公式只有一个写入者"
        description="计算字段在新增、编辑、导入与流程回写时由服务端统一重算并写入真实列；表单只能调整显示格式，不能再为同一列配置公式。保存公式不会批量覆盖历史记录。"
      />
      {computedFields.length === 0 && (
        <Card>
          <Empty description="还没有计算字段。可在下方选择字段创建第一条公式。" />
        </Card>
      )}
      {computedFields.map((field) => {
        const config = drafts[field.id] || defaultFormula(field)
        return (
          <Card
            key={field.id}
            size="small"
            title={(
              <Space>
                <span>{field.label}</span>
                <Tag color="purple">计算字段</Tag>
                <Typography.Text type="secondary" code>{field.field}</Typography.Text>
              </Space>
            )}
            extra={(
              <Space>
                <Button size="small" onClick={() => onLocate(field.field)}>字段属性</Button>
                <Button
                  size="small"
                  loading={savingField === field.id}
                  type="primary"
                  onClick={() => void saveFormula(field, config)}
                >
                  保存公式
                </Button>
                <Button
                  size="small"
                  danger
                  loading={savingField === field.id}
                  onClick={() => void saveFormula(field, null)}
                >
                  移除公式
                </Button>
              </Space>
            )}
          >
            <FormulaEditor
              value={config}
              fields={editorFields}
              targetField={field.field}
              onChange={(next) => setDrafts((previous) => ({
                ...previous,
                [field.id]: next,
              }))}
            />
          </Card>
        )
      })}

      <Card size="small" title="为其他字段添加计算公式">
        {editableFields.filter((field) => !field.formula_json?.expression).length === 0 ? (
          <Empty description="所有支持计算的字段均已配置公式" />
        ) : (
          <Space wrap>
            {editableFields
              .filter((field) => !field.formula_json?.expression)
              .map((field) => (
                <Button
                  key={field.id}
                  onClick={() => {
                    setDrafts((previous) => ({
                      ...previous,
                      [field.id]: defaultFormula(field),
                    }))
                    onLocate(field.field)
                  }}
                >
                  为「{field.label}」配置公式
                </Button>
              ))}
          </Space>
        )}
        <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
          配置入口位于「字段管理 → 编辑字段 → 计算来源」；点击上方按钮会定位到该字段的字段属性抽屉。
        </Typography.Paragraph>
      </Card>
    </Space>
  )
}
