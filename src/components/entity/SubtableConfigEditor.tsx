import { Button, InputNumber, Select, Space, Switch, Typography } from 'antd'

import type {
  EntityFieldDTO,
  MasterDetailColumnPermission,
  MasterDetailSubtableConfigDTO,
} from '../../api/entity'
import {
  effectiveSubtableColumns,
  moveSubtableColumn,
  normalizeMasterDetailSubtableConfig,
} from '../../utils/subtableConfig'

export interface SubtableConfigEditorProps {
  value?: unknown
  fields?: EntityFieldDTO[]
  disabled?: boolean
  onChange?: (value: MasterDetailSubtableConfigDTO) => void
}

/** 可复用的子表关系配置面板，供实体字段设计和流程表单设计共用。 */
export default function SubtableConfigEditor({
  value,
  fields = [],
  disabled = false,
  onChange,
}: SubtableConfigEditorProps) {
  const config = normalizeMasterDetailSubtableConfig(value)
  const columns = effectiveSubtableColumns(config, fields)
  const emit = (patch: Partial<MasterDetailSubtableConfigDTO>) => {
    const next = { ...config, ...patch }
    delete next.columns_restricted
    onChange?.(next)
  }
  const emitColumns = (next: typeof columns) => {
    emit({
      columns: next.map(({ field, permission }) => ({ field, permission })),
    })
  }
  const changePermission = (
    field: string,
    permission: MasterDetailColumnPermission,
  ) => {
    emitColumns(columns.map((column) => (
      column.field === field ? { ...column, permission } : column
    )))
  }

  return (
    <div className="subtable-config-editor">
      <Space wrap size={[16, 10]} align="start">
        <label className="subtable-config-field">
          <span>最少行数</span>
          <InputNumber
            aria-label="子表最少行数"
            min={0}
            max={2000}
            precision={0}
            disabled={disabled}
            value={config.min_rows}
            onChange={(next) => emit({ min_rows: Number(next) || 0 })}
          />
        </label>
        <label className="subtable-config-field">
          <span>最多行数（0 不限）</span>
          <InputNumber
            aria-label="子表最多行数"
            min={0}
            max={2000}
            precision={0}
            disabled={disabled}
            value={config.max_rows}
            onChange={(next) => emit({ max_rows: Number(next) || 0 })}
          />
        </label>
        <label className="subtable-config-field">
          <span>汇总位置</span>
          <Select
            aria-label="子表汇总位置"
            style={{ width: 130 }}
            disabled={disabled}
            value={config.summary_position}
            options={[
              { value: 'none', label: '不显示' },
              { value: 'top', label: '表格上方' },
              { value: 'bottom', label: '表格下方' },
            ]}
            onChange={(next) => emit({ summary_position: next })}
          />
        </label>
      </Space>
      <Space wrap size={[20, 8]} style={{ marginTop: 12 }}>
        <label className="subtable-config-switch">
          <Switch
            aria-label="允许新增明细"
            size="small"
            disabled={disabled}
            checked={config.allow_add}
            onChange={(checked) => emit({ allow_add: checked })}
          />
          <span>允许新增</span>
        </label>
        <label className="subtable-config-switch">
          <Switch
            aria-label="允许删除明细"
            size="small"
            disabled={disabled}
            checked={config.allow_delete}
            onChange={(checked) => emit({ allow_delete: checked })}
          />
          <span>允许删除</span>
        </label>
        <label className="subtable-config-switch">
          <Switch
            aria-label="允许复制明细"
            size="small"
            disabled={disabled}
            checked={config.allow_copy}
            onChange={(checked) => emit({ allow_copy: checked })}
          />
          <span>允许复制</span>
        </label>
        <label className="subtable-config-switch">
          <Switch
            aria-label="允许调整明细顺序"
            size="small"
            disabled={disabled}
            checked={config.allow_sort}
            onChange={(checked) => emit({ allow_sort: checked })}
          />
          <span>允许排序</span>
        </label>
      </Space>
      <Typography.Paragraph type="secondary" style={{ margin: '12px 0 6px' }}>
        列配置非空时按下列顺序展示，未改成“可编辑/只读”的列保持隐藏；运行端仍会与实体字段权限取较严值。
      </Typography.Paragraph>
      {columns.length === 0 ? (
        <Typography.Text type="secondary">选择已有启用字段的子表实体后可配置列权限。</Typography.Text>
      ) : (
        <div className="subtable-config-columns">
          {columns.map((column, index) => (
            <div className="subtable-config-column" key={column.field}>
              <div>
                <strong>{column.label}</strong>
                <code>{column.field}</code>
              </div>
              <Space size={6}>
                <Select
                  aria-label={`子表列权限 ${column.field}`}
                  style={{ width: 110 }}
                  disabled={disabled}
                  value={column.permission}
                  options={[
                    { value: 'edit', label: '可编辑' },
                    { value: 'read', label: '只读' },
                    { value: 'hidden', label: '隐藏' },
                  ]}
                  onChange={(permission) => changePermission(column.field, permission)}
                />
                <Button
                  size="small"
                  aria-label="上移"
                  disabled={disabled || index === 0}
                  onClick={() => emitColumns(moveSubtableColumn(columns, column.field, -1))}
                >
                  上移
                </Button>
                <Button
                  size="small"
                  aria-label="下移"
                  disabled={disabled || index === columns.length - 1}
                  onClick={() => emitColumns(moveSubtableColumn(columns, column.field, 1))}
                >
                  下移
                </Button>
              </Space>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
