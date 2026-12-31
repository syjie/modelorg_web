import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Input,
  InputNumber,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd'
import {
  evaluateFormula,
  extractFormulaDependencies,
  FORMULA_FUNCTIONS,
  formulaFieldType,
  isValidFormulaDate,
  validateFormula,
  type FormulaConfig,
  type FormulaIssue,
  type FormulaResultType,
} from '../../utils/formula'
import { snapshotBusinessClock } from '../../utils/businessClock'
import { FORMULA_TIMEZONE } from '../../utils/ruleVariables'

export interface FormulaEditorField {
  field: string
  label: string
  type: string
  disabled?: boolean
}

export interface FormulaEditorProps {
  value: FormulaConfig
  fields: FormulaEditorField[]
  targetField?: string
  onChange: (next: FormulaConfig) => void
  readOnly?: boolean
  compact?: boolean
  now?: Date
  location?: string
}

const RESULT_TYPES: Array<{ value: FormulaResultType; label: string }> = [
  { value: 'number', label: '数值' },
  { value: 'string', label: '文本' },
  { value: 'boolean', label: '布尔' },
  { value: 'date', label: '日期' },
  { value: 'datetime', label: '日期时间' },
]

const SYSTEM_VARIABLES: Array<{ value: string; label: string }> = [
  { value: 'today', label: '当天日期' },
  { value: 'now', label: '当前时间' },
  { value: 'submit_time', label: '提交时间' },
  { value: 'current_user_id', label: '当前用户 ID' },
  { value: 'current_user', label: '当前用户' },
  { value: 'current_dept_id', label: '当前部门 ID' },
  { value: 'current_dept', label: '当前部门' },
]

export default function FormulaEditor({
  value,
  fields,
  targetField,
  onChange,
  readOnly = false,
  compact = false,
  now,
  location,
}: FormulaEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const fieldClockKey = fields.map((field) => `${field.field}:${field.type}`).join('|')
  const defaultClock = useMemo(() => snapshotBusinessClock(), [fieldClockKey])
  const previewNow = now || defaultClock.now
  const previewLocation = useMemo(
    () => location || defaultClock.location || FORMULA_TIMEZONE,
    [defaultClock.location, location],
  )
  const [selectedIssueIndex, setSelectedIssueIndex] = useState(0)
  const [keyword, setKeyword] = useState('')
  const [testValues, setTestValues] = useState<Record<string, string>>({})
  const expression = value.expression || ''
  const historyRef = useRef<{ past: string[]; future: string[]; last: string }>({
    past: [],
    future: [],
    last: expression,
  })
  const [, forceHistoryRender] = useState(0)

  const fieldTypes = useMemo(() => {
    const result: Record<string, string> = {}
    fields.forEach((field) => {
      result[field.field] = formulaFieldType(field.type)
    })
    return result
  }, [fields])

  const issues = useMemo<FormulaIssue[]>(() => {
    if (!expression.trim()) return []
    const next = validateFormula(value, fieldTypes)
    if (targetField) {
      const dependencies = (() => {
        try {
          return extractFormulaDependencies(expression)
        } catch {
          return []
        }
      })()
      if (dependencies.includes(targetField)) {
        next.push({ code: 'formula.self_reference', message: '公式不能引用目标字段自身' })
      }
    }
    if (value.result_type && targetField) {
      const target = fields.find((field) => field.field === targetField)
      if (target && formulaFieldType(target.type) !== value.result_type) {
        next.push({
          code: 'formula.result_type_mismatch',
          message: `公式结果类型与字段 ${target.label} 的类型不兼容`,
        })
      }
    }
    return next
  }, [expression, fieldTypes, fields, targetField, value])

  const dependencies = useMemo(() => {
    try {
      return extractFormulaDependencies(expression).filter((name) =>
        Object.prototype.hasOwnProperty.call(fieldTypes, name),
      )
    } catch {
      return []
    }
  }, [expression, fieldTypes])

  useEffect(() => {
    setSelectedIssueIndex((current) => issues.length === 0 ? 0 : Math.min(current, issues.length - 1))
  }, [issues.length])

  const filteredFields = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return fields
    return fields.filter((field) =>
      field.field.toLowerCase().includes(query) ||
      field.label.toLowerCase().includes(query),
    )
  }, [fields, keyword])
  const filteredVariables = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return SYSTEM_VARIABLES
    return SYSTEM_VARIABLES.filter((variable) =>
      variable.value.includes(query) || variable.label.toLowerCase().includes(query),
    )
  }, [keyword])

  const preview = useMemo(() => {
    if (!expression.trim() || issues.length > 0) {
      return null
    }
    try {
      const parsedValues: Record<string, unknown> = {}
      dependencies.forEach((dependency) => {
        const source = fields.find((field) => field.field === dependency)
        const raw = testValues[dependency] ?? ''
        const type = formulaFieldType(source?.type || '')
        const trimmed = raw.trim()
        if (!trimmed) {
          parsedValues[dependency] = null
        } else if (source?.type === 'datetimerange') {
          const range = trimmed.split(/\s*(?:～|~)\s*/)
          if (range.length !== 2 || range.some(value => !isValidFormulaDate(value, previewLocation))) {
            throw new Error(`${source.label} 的测试值须输入开始 ~ 结束`)
          }
          parsedValues[dependency] = range
        } else if (type === 'number') {
          const numeric = Number(trimmed)
          if (!Number.isFinite(numeric)) throw new Error(`${source?.label || dependency} 的测试值不是有效数值`)
          parsedValues[dependency] = trimmed
        } else if (type === 'boolean') {
          const normalized = trimmed.toLowerCase()
          if (!['true', 'false', '1', '0'].includes(normalized)) {
            throw new Error(`${source?.label || dependency} 的测试值必须是 true 或 false`)
          }
          parsedValues[dependency] = normalized === 'true' || normalized === '1'
        } else if (type === 'date' || type === 'datetime') {
          if (!isValidFormulaDate(trimmed, previewLocation)) {
            throw new Error(`${source?.label || dependency} 的测试值不是有效日期`)
          }
          parsedValues[dependency] = trimmed
        } else {
          parsedValues[dependency] = raw
        }
      })
      return evaluateFormula(
        { ...value, expression },
        {
          values: parsedValues,
          fieldTypes,
          now: previewNow,
          location: previewLocation,
          variables: {
            current_user: '预览用户',
            current_user_id: 1,
            current_dept: '预览部门',
            current_dept_id: 1,
          },
        },
      )
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  }, [
    dependencies,
    expression,
    fieldTypes,
    fields,
    issues.length,
    previewLocation,
    now,
    previewNow,
    testValues,
    value,
  ])

  const highlightedExpression = useMemo(() => {
    const issue = issues[selectedIssueIndex]
    if (!issue?.position) return null
    const chars = Array.from(expression)
    const start = Math.max(0, Math.min(chars.length, issue.position - 1))
    const end = Math.max(start, Math.min(chars.length, issue.end || issue.position))
    return {
      before: chars.slice(0, start).join(''),
      marked: chars.slice(start, end).join(''),
      after: chars.slice(end).join(''),
    }
  }, [expression, issues, selectedIssueIndex])

  const selectIssueRange = (issue: FormulaIssue) => {
    const index = issues.indexOf(issue)
    if (index >= 0) setSelectedIssueIndex(index)
    if (!issue.position || !textareaRef.current) return
    const start = Math.max(0, issue.position - 1)
    const end = Math.max(start + 1, issue.end || issue.position)
    requestAnimationFrame(() => {
      textareaRef.current?.focus()
      textareaRef.current?.setSelectionRange(start, end)
    })
  }

  const updateExpression = (next: string) => {
    historyRef.current.past = [...historyRef.current.past.slice(-49), expression]
    historyRef.current.future = []
    historyRef.current.last = next
    forceHistoryRender((count) => count + 1)
    onChange({ ...value, expression: next })
  }

  const undo = () => {
    const previous = historyRef.current.past.pop()
    if (previous == null) return
    historyRef.current.future.push(expression)
    onChange({ ...value, expression: previous })
    forceHistoryRender((count) => count + 1)
  }

  const redo = () => {
    const nextExpression = historyRef.current.future.pop()
    if (nextExpression == null) return
    historyRef.current.past.push(expression)
    onChange({ ...value, expression: nextExpression })
    forceHistoryRender((count) => count + 1)
  }

  const insertAtCursor = (text: string) => {
    if (readOnly) return
    const textarea = textareaRef.current
    const start = textarea?.selectionStart ?? expression.length
    const end = textarea?.selectionEnd ?? expression.length
    const next = expression.slice(0, start) + text + expression.slice(end)
    updateExpression(next)
    requestAnimationFrame(() => {
      const nextCursor = start + text.length
      textarea?.focus()
      textarea?.setSelectionRange(nextCursor, nextCursor)
    })
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: compact ? '1fr' : '200px 1fr 260px', gap: 12 }}>
      <div style={{ border: '1px solid #f0f0f0', borderRadius: 6, padding: 8, maxHeight: 460, overflow: 'auto' }}>
        <Typography.Text strong>可用字段</Typography.Text>
        <Input
          size="small"
          allowClear
          placeholder="搜索字段名称或编码"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          style={{ margin: '8px 0' }}
        />
        <Space direction="vertical" size={4} style={{ width: '100%' }}>
          {filteredFields.map((field) => (
            <Button
              key={field.field}
              size="small"
              type="text"
              disabled={readOnly || field.disabled || field.field === targetField}
              style={{ width: '100%', textAlign: 'left', height: 'auto', padding: '2px 4px' }}
              onClick={() => insertAtCursor(field.field)}
              title={`${field.label}（${field.field}）`}
            >
              <span>{field.label}</span>
              <Typography.Text type="secondary" style={{ marginLeft: 6, fontSize: 12 }}>
                {field.field}
              </Typography.Text>
            </Button>
          ))}
          {filteredFields.length === 0 && (
            <Typography.Text type="secondary">没有匹配字段</Typography.Text>
          )}
        </Space>
        {filteredVariables.length > 0 && (
          <>
            <Typography.Text strong style={{ display: 'block', marginTop: 10 }}>
              系统变量
            </Typography.Text>
            <Space direction="vertical" size={4} style={{ width: '100%', marginTop: 6 }}>
              {filteredVariables.map((variable) => (
                <Button
                  key={variable.value}
                  size="small"
                  type="text"
                  disabled={readOnly}
                  style={{ width: '100%', textAlign: 'left', height: 'auto', padding: '2px 4px' }}
                  onClick={() => insertAtCursor(variable.value)}
                  title={variable.label}
                >
                  <span>{variable.label}</span>
                  <Typography.Text type="secondary" style={{ marginLeft: 6, fontSize: 12 }}>
                    {variable.value}
                  </Typography.Text>
                </Button>
              ))}
            </Space>
          </>
        )}
      </div>

      <div>
        <Space wrap style={{ marginBottom: 8 }}>
          <Select
            size="small"
            style={{ width: 110 }}
            value={value.result_type || 'number'}
            disabled={readOnly}
            options={RESULT_TYPES}
            onChange={(result_type) => onChange({ ...value, result_type })}
          />
          <span style={{ fontSize: 12, color: '#666' }}>小数位</span>
          <InputNumber
            size="small"
            min={0}
            max={12}
            value={value.scale ?? 2}
            disabled={readOnly || (value.result_type || 'number') !== 'number'}
            onChange={(scale) => onChange({ ...value, scale: scale ?? 0 })}
          />
          <Select
            size="small"
            style={{ width: 150 }}
            value={value.null_policy || 'propagate'}
            disabled={readOnly}
            options={[
              { value: 'propagate', label: '空值传播（结果为空）' },
              { value: 'zero', label: '空值按 0 处理' },
            ]}
            onChange={(null_policy) => onChange({ ...value, null_policy })}
          />
          <Button size="small" disabled={readOnly || historyRef.current.past.length === 0} onClick={undo}>
            撤销
          </Button>
          <Button size="small" disabled={readOnly || historyRef.current.future.length === 0} onClick={redo}>
            重做
          </Button>
        </Space>
        <Input.TextArea
          ref={(instance) => {
            textareaRef.current = instance?.resizableTextArea?.textArea ?? null
          }}
          value={expression}
          readOnly={readOnly}
          autoSize={{ minRows: compact ? 3 : 6, maxRows: 12 }}
          placeholder="例如：ROUND(price * qty * (1 - discount), 2)"
          onChange={(event) => updateExpression(event.target.value)}
          spellCheck={false}
          style={{ fontFamily: 'monospace' }}
        />
        {highlightedExpression && (
          <pre
            aria-label="公式错误位置"
            style={{
              margin: '6px 0 0',
              padding: '6px 8px',
              borderRadius: 4,
              background: '#fff7f6',
              fontFamily: 'monospace',
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
            }}
          >
            {highlightedExpression.before}
            <mark>{highlightedExpression.marked}</mark>
            {highlightedExpression.after}
          </pre>
        )}
        <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {dependencies.map((dependency) => {
            const field = fields.find((item) => item.field === dependency)
            return (
              <Tag key={dependency} color="blue">
                {field?.label || dependency}
                <span style={{ opacity: 0.65, marginLeft: 4 }}>{dependency}</span>
              </Tag>
            )
          })}
        </div>
        {issues.length > 0 && (
          <Alert
            style={{ marginTop: 8 }}
            type="error"
            showIcon
            message="公式存在问题"
            description={
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {issues.map((issue, index) => (
                  <li
                    key={`${issue.code}-${index}`}
                    style={{ cursor: issue.position ? 'pointer' : 'default' }}
                    onClick={() => selectIssueRange(issue)}
                  >
                    {issue.message}
                    {issue.position
                      ? `（位置 ${issue.position}${issue.end && issue.end > issue.position ? `-${issue.end}` : ''}）`
                      : ''}
                    <Typography.Text type="secondary" style={{ marginLeft: 6 }}>
                      {issue.code}
                    </Typography.Text>
                  </li>
                ))}
              </ul>
            }
          />
        )}
        {dependencies.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <Typography.Text strong>测试值</Typography.Text>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
              {dependencies.map((dependency) => {
                const field = fields.find((item) => item.field === dependency)
                return (
                  <Input
                    key={dependency}
                    size="small"
                    style={{ width: 150 }}
                    placeholder={field?.type === 'datetimerange' ? '开始 ~ 结束' : `${field?.label || dependency} 测试值`}
                    value={testValues[dependency] ?? ''}
                    onChange={(event) => setTestValues({
                      ...testValues,
                      [dependency]: event.target.value,
                    })}
                  />
                )
              })}
            </div>
            {preview && (
              <Typography.Paragraph style={{ marginTop: 6, marginBottom: 0 }}>
                试算结果：
                {'error' in preview
                  ? <Typography.Text type="danger">{preview.error}</Typography.Text>
                  : <Typography.Text strong>{String(preview.value ?? '（空）')}</Typography.Text>}
              </Typography.Paragraph>
            )}
          </div>
        )}
      </div>

      {!compact && (
        <div style={{ border: '1px solid #f0f0f0', borderRadius: 6, padding: 8, maxHeight: 460, overflow: 'auto' }}>
          <Typography.Text strong>函数与示例</Typography.Text>
          <Space direction="vertical" size={8} style={{ width: '100%', marginTop: 8 }}>
            {FORMULA_FUNCTIONS.map((item) => (
              <div key={item.name}>
                <Button
                  size="small"
                  type="link"
                  style={{ padding: 0, height: 'auto' }}
                  disabled={readOnly}
                  onClick={() => insertAtCursor(`${item.name}(`)}
                >
                  {item.signature}
                </Button>
                <div style={{ fontSize: 12, color: '#666' }}>{item.description}</div>
                <Typography.Text
                  type="secondary"
                  style={{ fontSize: 12, fontFamily: 'monospace', cursor: readOnly ? 'default' : 'pointer' }}
                  onClick={() => !readOnly && insertAtCursor(item.example)}
                >
                  {item.example}
                </Typography.Text>
              </div>
            ))}
          </Space>
        </div>
      )}
    </div>
  )
}
