import { isComputedField } from '../../components/fields/types'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Input,
  InputNumber,
  Progress,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'

import {
  createMaintenanceTask,
  fetchMaintenanceTasks,
  previewMaintenanceTask,
  runMaintenanceTask,
  type EntityFieldDTO,
  type MaintenanceTaskDTO,
  type MaintenanceTaskInputDTO,
  type MaintenanceTaskPreviewDTO,
} from '../../api/entity'

export interface EntityMaintenancePanelProps {
  entityId: number
  fields: EntityFieldDTO[]
}

const TASK_LABELS: Record<string, string> = {
  map_column: '从旧列回填空值',
  fill_empty: '补齐空值',
  truncate_text: '截断超长文本',
  fix_precision: '修正小数精度',
  recalculate_formula: '重算历史公式',
}

const TASK_COLORS: Record<string, string> = {
  pending: 'default',
  running: 'processing',
  completed: 'success',
  failed: 'error',
}

const textFieldTypes = new Set(['input', 'textarea', 'richtext'])

function taskTypesForField(field?: EntityFieldDTO): string[] {
  if (!field) return []
  if (isComputedField(field)) return ['recalculate_formula']
  const result = ['fill_empty']
  if (['number', 'input', 'textarea'].includes(field.type) && !field.props_json?.multiple) result.push('map_column')
  if (textFieldTypes.has(field.type)) result.push('truncate_text')
  if (field.type === 'number') result.push('fix_precision')
  return result
}

function sameNumberFormat(a: EntityFieldDTO, b: EntityFieldDTO) {
  return a.type === 'number' && Number(a.props_json?.precision ?? 16) === Number(b.props_json?.precision ?? 16)
    && Number(a.props_json?.scale ?? 2) === Number(b.props_json?.scale ?? 2)
}

function taskInputKey(input: MaintenanceTaskInputDTO): string {
  return JSON.stringify([input.field_id, input.task_type, input.config_json])
}

export default function EntityMaintenancePanel({
  entityId,
  fields,
}: EntityMaintenancePanelProps) {
  const { message } = App.useApp()
  const enabledFields = useMemo(
    () =>
      fields.filter((field) =>
        field.status === 1 &&
        !field.is_system &&
        field.type !== 'masterDetail',
      ),
    [fields],
  )
  const fieldById = useMemo(
    () => new Map(fields.map((field) => [field.id, field])),
    [fields],
  )
  const [fieldId, setFieldId] = useState<number | undefined>(enabledFields[0]?.id)
  const selectedField = enabledFields.find((field) => field.id === fieldId)
  const taskTypes = taskTypesForField(selectedField)
  const [taskType, setTaskType] = useState(taskTypes[0] || 'fill_empty')
  const [source, setSource] = useState<string>()
  const [fillValue, setFillValue] = useState<string | null>('')
  const [maxLength, setMaxLength] = useState<number | null>(null)
  const [scale, setScale] = useState<number | null>(0)
  const [preview, setPreview] = useState<MaintenanceTaskPreviewDTO | null>(null)
  const [previewedKey, setPreviewedKey] = useState('')
  const [tasks, setTasks] = useState<MaintenanceTaskDTO[]>([])
  const [loading, setLoading] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [creating, setCreating] = useState(false)
  const [runningId, setRunningId] = useState<number | null>(null)

  const loadTasks = useCallback(async () => {
    setLoading(true)
    try {
      setTasks(await fetchMaintenanceTasks(entityId))
    } catch (error) {
      message.error(error instanceof Error ? error.message : '加载回填任务失败')
    } finally {
      setLoading(false)
    }
  }, [entityId, message])

  useEffect(() => {
    void loadTasks()
  }, [loadTasks])

  const config = useMemo<Record<string, unknown>>(() => {
    if (taskType === 'map_column') return { source_field: source }
    if (taskType === 'fill_empty') return { value: fillValue }
    if (taskType === 'truncate_text') return { max_length: maxLength }
    if (taskType === 'fix_precision') return { scale }
    if (taskType === 'recalculate_formula') return {}
    return {}
  }, [fillValue, maxLength, scale, taskType, source])

  const input = useMemo<MaintenanceTaskInputDTO | null>(
    () => fieldId
      ? { field_id: fieldId, task_type: taskType, config_json: config }
      : null,
    [config, fieldId, taskType],
  )
  const inputKey = input ? taskInputKey(input) : ''
  const previewIsCurrent = Boolean(preview) && previewedKey === inputKey

  useEffect(() => {
    setPreview(null)
    setPreviewedKey('')
  }, [inputKey])

  const selectField = (nextID: number) => {
    const nextField = enabledFields.find((field) => field.id === nextID)
    const nextTypes = taskTypesForField(nextField)
    setFieldId(nextID)
    setSource(undefined)
    setTaskType(nextTypes[0] || 'fill_empty')
    setFillValue(nextField?.type === 'number' ? null : '')
    setMaxLength(
      Number(nextField?.validate_json?.max_length) > 0
        ? Number(nextField?.validate_json?.max_length)
        : null,
    )
    setScale(
      Number.isFinite(Number(nextField?.props_json?.scale))
        ? Number(nextField?.props_json?.scale)
        : 0,
    )
  }

  const runPreview = async () => {
    if (!input) return
    if (taskType === 'map_column' && !source) {
      message.warning('请选择来源列')
      return
    }
    if (taskType === 'fill_empty' && (fillValue === '' || fillValue === null)) {
      message.warning('请填写回填值')
      return
    }
    if (taskType === 'truncate_text' && (!maxLength || maxLength <= 0)) {
      message.warning('请填写正数最大长度')
      return
    }
    if (taskType === 'fix_precision' && (scale == null || scale < 0)) {
      message.warning('请填写非负小数位数')
      return
    }
    setPreviewing(true)
    try {
      const result = await previewMaintenanceTask(entityId, input)
      setPreview(result)
      setPreviewedKey(inputKey)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '回填预览失败')
    } finally {
      setPreviewing(false)
    }
  }

  const createTask = async () => {
    if (!input || !previewIsCurrent) return
    setCreating(true)
    try {
      await createMaintenanceTask(entityId, input)
      message.success('回填任务已创建，执行前请确认预览范围')
      setPreview(null)
      setPreviewedKey('')
      await loadTasks()
    } catch (error) {
      message.error(error instanceof Error ? error.message : '创建回填任务失败')
    } finally {
      setCreating(false)
    }
  }

  const runTask = async (task: MaintenanceTaskDTO) => {
    setRunningId(task.id)
    try {
      const result = await runMaintenanceTask(entityId, task.id)
      setTasks((current) =>
        current.map((item) => item.id === result.id ? result : item),
      )
      message.success(result.status === 'completed' ? '回填任务已完成' : '已执行一批，可继续运行')
    } catch (error) {
      message.error(error instanceof Error ? error.message : '执行回填任务失败')
      await loadTasks()
    } finally {
      setRunningId(null)
    }
  }

  const sampleRows = preview?.samples || []
  const sampleColumns = useMemo(() => {
    const keys = new Set<string>()
    sampleRows.forEach((row) => Object.keys(row).forEach((key) => keys.add(key)))
    if (keys.size === 0) return []
    return Array.from(keys).map((key) => ({
      title: key === 'value' ? '当前值' : key === 'title' ? '记录标题' : key,
      dataIndex: key,
      key,
      ellipsis: true,
    }))
  }, [sampleRows])

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="约束收紧默认不改历史数据"
        description="执行前先只读预览范围与样例；确认后创建回填任务。任务按批提交并记录断点，中断后可继续运行，每条数据变更写入字段级审计。"
      />
      <Card size="small" title="创建回填任务">
        {enabledFields.length === 0 ? (
          <Empty description="没有可回填的普通字段" />
        ) : (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Space wrap>
              <span>字段</span>
              <Select
                style={{ width: 300 }}
                value={fieldId}
                options={enabledFields.map((field) => ({
                  value: field.id,
                  label: `${field.label} (${field.field})${isComputedField(field) ? ' · 计算字段' : ''}`,
                }))}
                onChange={selectField}
              />
              <span>任务</span>
              <Select
                style={{ width: 180 }}
                value={taskType}
                options={taskTypes.map((type) => ({
                  value: type,
                  label: TASK_LABELS[type] || type,
                }))}
                onChange={setTaskType}
              />
            </Space>
            {taskType === 'map_column' && <Space wrap>
              来源列
              <Select style={{ width: 220 }} value={source} onChange={setSource} placeholder="选择来源列"
                options={enabledFields.filter(field => field.id !== fieldId && taskTypesForField(field).includes('map_column')
                  && (selectedField?.type === 'number' ? sameNumberFormat(field, selectedField) : field.type !== 'number'))
                  .map(field => ({ value: field.field, label: field.label + ' · ' + field.field }))} />
              仅支持文本互转或相同精度的数字，已有值不会覆盖。
            </Space>}
            {taskType === 'fill_empty' && (
              <Space>
                <span>回填值</span>
                {selectedField?.type === 'number' ? (
                  <InputNumber<string>
                    stringMode
                    style={{ width: 240 }}
                    value={fillValue}
                    onChange={setFillValue}
                  />
                ) : (
                  <Input
                    style={{ width: 360 }}
                    value={String(fillValue ?? '')}
                    maxLength={Number(selectedField?.validate_json?.max_length) || undefined}
                    onChange={(event) => setFillValue(event.target.value)}
                  />
                )}
              </Space>
            )}
            {taskType === 'truncate_text' && (
              <Space>
                <span>保留字符数</span>
                <InputNumber min={1} value={maxLength} onChange={setMaxLength} />
              </Space>
            )}
            {taskType === 'fix_precision' && (
              <Space>
                <span>保留小数位</span>
                <InputNumber min={0} max={12} value={scale} onChange={setScale} />
              </Space>
            )}
            <Space>
              <Button loading={previewing} onClick={() => void runPreview()}>
                只读预览
              </Button>
              <Button
                type="primary"
                disabled={!previewIsCurrent}
                loading={creating}
                onClick={() => void createTask()}
              >
                创建任务
              </Button>
              <Typography.Text type="secondary">
                预览后才可创建，创建任务不会立即修改记录
              </Typography.Text>
            </Space>
            {previewIsCurrent && preview && (
              <Card
                size="small"
                title={`预计影响 ${preview.total} 条记录`}
                extra={<Tag color={preview.total > 0 ? 'orange' : 'green'}>只读预览</Tag>}
              >
                {taskType === 'map_column' && <Alert type={preview.mismatched ? 'warning' : 'info'}
                  message={'两列均有值但不一致的记录共 ' + preview.mismatched + ' 条，请核对后再切换引用。'} />}
                {sampleRows.length > 0 ? (
                  <Table
                    size="small"
                    pagination={false}
                    rowKey="id"
                    columns={sampleColumns}
                    dataSource={sampleRows}
                    scroll={{ x: 'max-content' }}
                  />
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有命中记录" />
                )}
              </Card>
            )}
          </Space>
        )}
      </Card>
      <Card
        size="small"
        title="维护任务"
        extra={<Button size="small" onClick={() => void loadTasks()}>刷新</Button>}
      >
        <Table<MaintenanceTaskDTO>
          size="small"
          rowKey="id"
          loading={loading}
          dataSource={tasks}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          columns={[
            {
              title: '字段',
              key: 'field',
              render: (_, task) => {
                const field = fieldById.get(task.field_id)
                return field ? `${field.label} (${field.field})` : `#${task.field_id}`
              },
            },
            {
              title: '任务',
              dataIndex: 'task_type',
              key: 'task_type',
              render: (value: string) => TASK_LABELS[value] || value,
            },
            {
              title: '状态',
              dataIndex: 'status',
              key: 'status',
              render: (value: string) => (
                <Tag color={TASK_COLORS[value] || 'default'}>{value}</Tag>
              ),
            },
            {
              title: '进度',
              key: 'progress',
              width: 190,
              render: (_, task) => (
                <Space direction="vertical" size={2}>
                  <Progress
                    size="small"
                    percent={task.total > 0
                      ? Math.min(100, Math.round(task.processed / task.total * 100))
                      : task.status === 'completed' ? 100 : 0}
                  />
                  <Typography.Text type="secondary">
                    {task.processed}/{task.total}
                    {task.failed > 0 ? `，失败 ${task.failed}` : ''}
                  </Typography.Text>
                  {task.message && (
                    <Typography.Text type="danger">{task.message}</Typography.Text>
                  )}
                </Space>
              ),
            },
            {
              title: '操作',
              key: 'action',
              width: 110,
              render: (_, task) => (
                <Button
                  size="small"
                  type={task.status === 'completed' ? 'default' : 'primary'}
                  disabled={task.status === 'completed'}
                  loading={runningId === task.id}
                  onClick={() => void runTask(task)}
                >
                  {task.status === 'pending' ? '开始执行'
                    : task.status === 'completed' ? '已完成'
                      : task.status === 'failed' ? '继续执行' : '继续运行'}
                </Button>
              ),
            },
          ]}
        />
      </Card>
    </Space>
  )
}
