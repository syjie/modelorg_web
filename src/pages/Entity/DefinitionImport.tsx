import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Alert, App, Button, Input, Select, Table, Tag, Tooltip, Upload } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type {
  EntityDefinitionPreview,
  EntityDefinitionPreviewField,
} from '../../api/entity'
import {
  downloadEntityDefinitionTemplate,
  importEntityDefinition,
  previewEntityDefinition,
} from '../../api/entity'
import Icon from '../../components/icons'
import { saveBlob } from '../../utils/download'
import { errorMessage } from '../../utils/error'

const MAX_FILE_SIZE = 5 * 1024 * 1024
const ALLOWED_EXTENSIONS = ['.xls', '.xlsx', '.csv']
const HELP_TEXT = '按模板填写后上传文件，预览时可点击单元格修改，确认无误后再导入。导入会新建一个草稿实体及其全部字段；关联字段必须引用系统中已存在的实体。'
const DEFINITION_FIELD_TYPES = [
  '单行文本', '多行文本', '富文本', '单选', '多选', '数字', '金额',
  '日期', '时间', '日期时间', '手机', '图片', '附件', '邮箱', '布尔值',
  '查找关联', '百分比', '网址', '自动编号', '部门', '部门多选', '人员',
  '人员多选', '定位', '主从关系', '下拉选择', '日期时间范围', '区域', '数据源',
]
const OPTION_FIELD_TYPES = new Set(['单选', '多选', '下拉选择'])
const RELATION_FIELD_TYPES = new Set(['查找关联', '主从关系'])

type EditableColumn =
  | 'label'
  | 'field'
  | 'type_label'
  | 'required'
  | 'options'
  | 'target_api_name'
  | 'hint'

function fieldEditValue(field: EntityDefinitionPreviewField, column: EditableColumn) {
  switch (column) {
    case 'label':
      return field.label
    case 'field':
      return field.field
    case 'type_label':
      return field.type_label
    case 'required':
      return field.required ? '是' : '否'
    case 'options':
      return field.options.join(',')
    case 'target_api_name':
      return field.target_api_name
    case 'hint':
      return field.hint
  }
  return ''
}

function applyFieldEdit(
  field: EntityDefinitionPreviewField,
  column: EditableColumn,
  value: string,
) {
  const trimmed = value.trim()
  switch (column) {
    case 'label':
      return { ...field, label: trimmed }
    case 'field':
      return { ...field, field: trimmed }
    case 'type_label':
      return {
        ...field,
        type_label: trimmed,
        options: OPTION_FIELD_TYPES.has(trimmed) ? field.options : [],
        target_api_name: RELATION_FIELD_TYPES.has(trimmed) ? field.target_api_name : '',
      }
    case 'required':
      return { ...field, required: trimmed === '是' }
    case 'options':
      return {
        ...field,
        options: value
          .split(/[,，;；\r\n]+/)
          .map((option) => option.trim())
          .filter(Boolean),
      }
    case 'target_api_name':
      return { ...field, target_api_name: trimmed }
    case 'hint':
      return { ...field, hint: trimmed }
  }
  return field
}

// DefinitionImport 从表格新建实体的两步导入页：上传文件并预览后原子创建实体与字段。
export default function DefinitionImport() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const moduleId = Number(params.get('module_id')) || undefined
  const directoryId = moduleId ? Number(params.get('directory_id')) || undefined : undefined
  const groupQuery = moduleId ? `module_id=${moduleId}${directoryId ? `&directory_id=${directoryId}` : ''}`
    : params.get('module_id') === '0' ? 'module_id=0' : ''
  const { message } = App.useApp()
  const [step, setStep] = useState<1 | 2>(1)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<EntityDefinitionPreview | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [validating, setValidating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const [editingCell, setEditingCell] = useState<{ row: number; column: EditableColumn } | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const validationSequence = useRef(0)
  const editActive = useRef(false)

  const handleTemplate = async () => {
    setDownloading(true)
    try {
      const blob = await downloadEntityDefinitionTemplate()
      saveBlob(blob, '实体导入模板.xlsx')
      message.success('实体导入模板已下载')
    } catch (err) {
      message.error(errorMessage(err, '下载模板失败'))
    } finally {
      setDownloading(false)
    }
  }

  const handlePreview = async () => {
    if (!file) {
      message.warning('请先选择要导入的表格文件')
      return
    }
    const sequence = ++validationSequence.current
    setPreviewing(true)
    setError('')
    try {
      const result = await previewEntityDefinition(file)
      if (sequence !== validationSequence.current) return
      setPreview(result)
      setStep(2)
    } catch (err) {
      if (sequence !== validationSequence.current) return
      setError(errorMessage(err, '文件解析失败'))
    } finally {
      if (sequence === validationSequence.current) setPreviewing(false)
    }
  }

  const handleImport = async () => {
    if (!file || !preview) {
      return
    }
    setImporting(true)
    setError('')
    try {
      const result = directoryId ? await importEntityDefinition(file, preview, moduleId, directoryId)
        : moduleId ? await importEntityDefinition(file, preview, moduleId) : await importEntityDefinition(file, preview)
      message.success(`已创建实体“${result.entity_name}”，共 ${result.field_count} 个字段`)
      navigate(`/admin/entities/${result.entity_id}?tab=fields${groupQuery ? `&${groupQuery}` : ''}`, { replace: true })
    } catch (err) {
      setError(errorMessage(err, '导入实体失败'))
    } finally {
      setImporting(false)
    }
  }

  const handlePrimary = () => {
    if (step === 1) {
      void handlePreview()
      return
    }
    void handleImport()
  }

  const startEdit = (field: EntityDefinitionPreviewField, column: EditableColumn) => {
    editActive.current = true
    setEditingCell({ row: field.row, column })
    setEditDraft(fieldEditValue(field, column))
  }

  const cancelEdit = () => {
    editActive.current = false
    setEditingCell(null)
    setEditDraft('')
  }

  const commitEdit = (nextValue?: string) => {
    if (!editActive.current || !editingCell || !preview || !file) {
      return
    }
    editActive.current = false
    const { row, column } = editingCell
    const value = nextValue ?? editDraft
    const optimistic: EntityDefinitionPreview = {
      ...preview,
      fields: preview.fields.map((field) =>
        field.row === row ? applyFieldEdit(field, column, value) : field,
      ),
    }
    setPreview(optimistic)
    cancelEdit()
    const sequence = ++validationSequence.current
    setValidating(true)
    setError('')
    void previewEntityDefinition(file, optimistic)
      .then((result) => {
        if (sequence !== validationSequence.current) return
        setPreview(result)
      })
      .catch((err) => {
        if (sequence !== validationSequence.current) return
        setError(errorMessage(err, '字段修改校验失败'))
      })
      .finally(() => {
        if (sequence === validationSequence.current) setValidating(false)
      })
  }

  const isEditing = (field: EntityDefinitionPreviewField, column: EditableColumn) =>
    editingCell?.row === field.row && editingCell.column === column

  const renderTextField = (
    field: EntityDefinitionPreviewField,
    column: Exclude<EditableColumn, 'type_label' | 'required'>,
    content: ReactNode,
    className = '',
  ) => {
    if (isEditing(field, column)) {
      return (
        <Input
          autoFocus
          size="small"
          className="definition-preview-edit-control"
          value={editDraft}
          onChange={(event) => setEditDraft(event.target.value)}
          onBlur={() => commitEdit()}
          onPressEnter={() => commitEdit()}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              cancelEdit()
            }
          }}
        />
      )
    }
    return (
      <div
        className={`definition-preview-editable ${className}`.trim()}
        title="点击修改"
        onClick={() => startEdit(field, column)}
      >
        {content}
      </div>
    )
  }

  const renderSelectField = (
    field: EntityDefinitionPreviewField,
    column: 'type_label' | 'required',
    content: ReactNode,
    options: string[],
  ) => {
    if (isEditing(field, column)) {
      return (
        <Select
          autoFocus
          size="small"
          className="definition-preview-edit-control"
          value={editDraft}
          options={options.map((option) => ({ label: option, value: option }))}
          onChange={(value) => commitEdit(value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              cancelEdit()
            }
          }}
        />
      )
    }
    return (
      <div
        className="definition-preview-editable"
        title="点击修改"
        onClick={() => startEdit(field, column)}
      >
        {content}
      </div>
    )
  }

  const columns: ColumnsType<EntityDefinitionPreviewField> = [
    {
      title: 'No',
      dataIndex: 'row',
      width: 64,
      align: 'right',
      render: (_row: number, _field, index: number) => index + 1,
    },
    {
      title: '字段名称',
      dataIndex: 'label',
      width: 150,
      render: (value: string, field) => renderTextField(field, 'label', value || '—'),
    },
    {
      title: '字段 API 名称',
      dataIndex: 'field',
      width: 160,
      render: (value: string, field) =>
        renderTextField(
          field,
          'field',
          <span className="definition-preview-code">{value || '—'}</span>,
        ),
    },
    {
      title: '字段类型',
      dataIndex: 'type_label',
      width: 110,
      render: (value: string, field) =>
        renderSelectField(
          field,
          'type_label',
          <Tag className="v-tag">{value}</Tag>,
          DEFINITION_FIELD_TYPES,
        ),
    },
    {
      title: '是否必填',
      dataIndex: 'required',
      width: 90,
      render: (value: boolean, field) =>
        renderSelectField(field, 'required', value ? '是' : '否', ['是', '否']),
    },
    {
      title: '选项值',
      dataIndex: 'options',
      width: 220,
      render: (value: string[], field) =>
        renderTextField(field, 'options', value.length ? value.join('、') : '—', 'is-text'),
    },
    {
      title: '关联实体 API 名称',
      dataIndex: 'target_api_name',
      width: 260,
      render: (value: string, field) =>
        renderTextField(
          field,
          'target_api_name',
          value ? (
            <div className="definition-preview-relation">
              <span className="definition-preview-code">{value}</span>
              {field.relation_match && (
                <span className="definition-preview-relation-status">
                  <Tag
                    color={
                      field.relation_match.status === 'matched'
                        ? 'success'
                        : field.relation_match.status === 'self'
                          ? 'warning'
                          : 'error'
                    }
                  >
                    {field.relation_match.status === 'matched'
                      ? '已匹配'
                      : field.relation_match.status === 'self'
                        ? '自关联'
                        : '缺失'}
                  </Tag>
                  <span>
                    {field.relation_match.status === 'matched'
                      ? `${field.relation_match.entity_name || '未知实体'}（ID ${field.relation_match.entity_id ?? '—'}）`
                      : field.relation_match.message}
                  </span>
                </span>
              )}
            </div>
          ) : (
            '—'
          ),
        ),
    },
    {
      title: '字段提示信息',
      dataIndex: 'hint',
      width: 180,
      ellipsis: true,
      render: (value: string, field) => renderTextField(field, 'hint', value || '—'),
    },
    {
      title: '校验结果',
      key: 'errors',
      width: 260,
      render: (_value: unknown, field) =>
        field.errors.length > 0 ? (
          <ul className="definition-preview-errors">
            {field.errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        ) : (
          <Tag color="success">通过</Tag>
        ),
    },
  ]

  const primaryText = step === 1 ? '下一步' : '开始导入'
  const primaryDisabled = step === 1 ? !file : !preview || validating

  return (
    <div className="definition-import-page">
      <header className="definition-import-header">
        <h1>从表格新建</h1>
        <div className="definition-import-steps" aria-label="导入步骤">
          <div className={`definition-import-step${step === 1 ? ' is-active' : ' is-done'}`}>
            <span className="definition-import-step-index">{step === 1 ? '1' : '✓'}</span>
            <span>导入本地文件</span>
          </div>
          <span className="definition-import-step-line" aria-hidden="true">···</span>
          <div className={`definition-import-step${step === 2 ? ' is-active' : ''}`}>
            <span className="definition-import-step-index">2</span>
            <span>预览数据</span>
          </div>
        </div>
        <div className="definition-import-actions">
          <Tooltip title={HELP_TEXT}>
            <Button
              type="text"
              shape="circle"
              icon={<Icon name="help" size={18} />}
              aria-label="导入帮助"
            />
          </Tooltip>
          {step === 2 && (
            <Button
              disabled={importing}
              onClick={() => {
                setStep(1)
                setError('')
              }}
            >
              上一步
            </Button>
          )}
          <Button
            type="primary"
            loading={previewing || importing || validating}
            disabled={primaryDisabled}
            onClick={handlePrimary}
          >
            {primaryText}
          </Button>
          <Button disabled={importing} onClick={() => navigate('/admin/entities' + (groupQuery ? `?${groupQuery}` : ''))}>
            取消
          </Button>
        </div>
      </header>

      {step === 1 ? (
        <main className="definition-import-content">
          <div className="definition-import-upload-box">
            <Upload.Dragger
              accept={ALLOWED_EXTENSIONS.join(',')}
              maxCount={1}
              showUploadList={false}
              disabled={previewing}
              beforeUpload={(selected) => {
                const lowerName = selected.name.toLowerCase()
                if (!ALLOWED_EXTENSIONS.some((extension) => lowerName.endsWith(extension))) {
                  message.error('文件类型仅支持 xls、xlsx、csv')
                  return Upload.LIST_IGNORE
                }
                if (selected.size > MAX_FILE_SIZE) {
                  message.error('文件大小不能超过 5MB')
                  return Upload.LIST_IGNORE
                }
                setFile(selected)
                setPreview(null)
                setError('')
                return false
              }}
            >
              <div className="definition-import-drop-icon">
                <Icon name="cloud_upload" size={48} />
              </div>
              <p className="definition-import-drop-title">
                将文件拖到此处，或<span>点击上传</span>
              </p>
            </Upload.Dragger>

            {file && (
              <div className="definition-import-file">
                <span>
                  <Icon name="description" size={16} />
                  {file.name}
                </span>
                <span className="definition-import-file-size">{formatFileSize(file.size)}</span>
                <Button
                  size="small"
                  type="link"
                  disabled={previewing}
                  onClick={() => {
                    setFile(null)
                    setPreview(null)
                    setError('')
                  }}
                >
                  移除
                </Button>
              </div>
            )}
          </div>
          <div className="definition-import-help">
            <p>不能存在合并的单元格；文件类型仅支持 xls、xlsx、csv；文件大小不超过 5MB</p>
            <p>
              下载模板请
              <Button
                type="link"
                size="small"
                loading={downloading}
                onClick={() => void handleTemplate()}
              >
                点击此处
              </Button>
            </p>
          </div>
          {error && (
            <Alert
              className="definition-import-alert"
              type="error"
              showIcon
              message="文件校验未通过"
              description={error}
            />
          )}
        </main>
      ) : (
        <main className="definition-import-preview">
          <div className="definition-import-summary">
            <div>
              <span className="definition-import-summary-label">实体名称</span>
              <strong>{preview?.entity_name}</strong>
            </div>
            <div>
              <span className="definition-import-summary-label">API 名称</span>
              <code>{preview?.entity_api_name}</code>
            </div>
            <div>
              <span className="definition-import-summary-label">字段数量</span>
              <strong>{preview?.fields.length ?? 0}</strong>
            </div>
          </div>
          <div className="definition-import-edit-tip">
            点击表格中的内容可直接修改，修改结果会用于最终导入。
          </div>
          {(preview?.issues.length ?? 0) > 0 && (
            <Alert
              className="definition-import-alert definition-import-issue-summary"
              type="warning"
              showIcon
              message={`发现 ${preview?.issues.length ?? 0} 个问题，请修正表格中标红的单元格后再导入`}
              description={
                <ul className="definition-preview-issues">
                  {(preview?.issues ?? []).slice(0, 8).map((issue, index) => (
                    <li key={`${issue.row ?? 0}-${issue.field ?? ''}-${index}`}>
                      {issue.row ? `第 ${issue.row} 行：` : ''}
                      {issue.message}
                    </li>
                  ))}
                </ul>
              }
            />
          )}
          {error && (
            <Alert
              className="definition-import-alert"
              type="error"
              showIcon
              message="导入失败"
              description={error}
            />
          )}
          <Table
            className="definition-import-table"
            rowKey="row"
            size="small"
            pagination={false}
            dataSource={preview?.fields ?? []}
            columns={columns}
            scroll={{ x: 1680 }}
          />
        </main>
      )}
    </div>
  )
}

function formatFileSize(size: number) {
  if (size < 1024) {
    return `${size} B`
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`
  }
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}
