import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Alert,
  App,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type {
  EntityDetailDTO,
  EntityFieldDTO,
  EntityFieldOption,
  EntityListItem,
  EntityReferencesDTO,
  EntityReferenceDTO,
  EntityRelationDTO,
  FieldBatchPreviewDTO,
  FieldInputDTO,
  ConstraintCheckDTO,
} from '../../api/entity'
import {
  addField,
  batchAddFields,
  checkFieldConstraint,
  disableField,
  fetchEntityReferences,
  fetchAdminEntityDetail,
  fetchEntities,
  previewFields,
  updateField,
} from '../../api/entity'
import SubtableConfigEditor from '../../components/entity/SubtableConfigEditor'
import { FIELD_TYPES, FIELD_TYPE_LABEL } from '../../components/fields/types'
import Icon from '../../components/icons'
import { DEFAULT_SOURCE_OPTIONS, TEXT_FORMAT_OPTIONS, normalizeDefaultSource, normalizeTextFormat } from '../../utils/fieldConfig'
import { errorMessage } from '../../utils/error'
import { subtableConfigIssues } from '../../utils/subtableConfig'
import FormulaEditor from '../../components/design/FormulaEditor'
import type { FormulaConfig } from '../../utils/formula'
import LookupConfigEditor from './LookupConfigEditor'
import { useFieldEdits } from './useFieldEdits'
import { useDesignTranslation } from '../../hooks/useDesignTranslation'
import { uniqueTranslationCode } from '../../utils/designTranslation'
import { useAuthStore } from '../../store/auth'

const FIELD_STATE_TAG: Record<EntityReferenceDTO['state'], { color: string; text: string }> = {
  online: { color: 'red', text: '线上' },
  draft: { color: 'orange', text: '草稿' },
  history: { color: 'default', text: '历史' },
}

const REFERENCE_SOURCE_LABEL: Record<EntityReferenceDTO['source'], string> = {
  layout: '页面布局',
  title: '记录标题',
  relation: '实体关系',
  flow: '流程设计',
  formula: '计算公式',
  aggregate: '明细聚合',
  rule: '联动规则',
  unique_rule: '唯一规则',
  automation: '实体自动化',
  flow_instance: '流程实例',
  view: '自定义视图',
}

function defaultSourceLabel(field: EntityFieldDTO): string {
  const source = normalizeDefaultSource(field.default_source)
  if (!source) return '空'
  if (source === 'fixed') {
    const props = field.props_json || {}
    const value = props.default_value ?? props.customDefaultValue ?? props.defaultValue
    return value === undefined || value === '' ? '固定值（未填写）' : `固定值：${String(value)}`
  }
  return DEFAULT_SOURCE_OPTIONS.find((item) => item.value === source)?.label || source
}

function parsePastedFields(text: string): FieldInputDTO[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return []
  if (/^field\s*[,，\t]/i.test(lines[0])) lines.shift()
  return lines.map((line, index) => {
    const [rawField = '', rawLabel = '', rawType = '', rawRequired = ''] = line
      .split(/[,\t，]/)
      .map((item) => item.trim())
    return {
      field: rawField,
      label: rawLabel,
      type: FIELD_TYPES.find((item) => item.type === rawType || item.label === rawType)?.type || rawType,
      sort: index,
      validate_json: /^(1|true|是|必填)$/i.test(rawRequired) ? { required: true } : {},
      props_json: {},
      options_json: [],
    }
  })
}

/** EntityFieldsPanel 展示并维护实体的字段配置。 */
export function EntityFieldsPanel({
  readOnly = false,
  detail,
  onChanged,
  initialField,
}: {
  detail: EntityDetailDTO
  onChanged: () => void
  initialField?: string
  readOnly?: boolean
}) {
  const { message, modal } = App.useApp()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [editing, setEditing] = useState<EntityFieldDTO | null>(null)
  const [template, setTemplate] = useState<EntityFieldDTO | null>(null)
  const [open, setOpen] = useState(false)
  const [references, setReferences] = useState<EntityReferencesDTO | null>(null)
  const [referencesLoading, setReferencesLoading] = useState(false)
  const [referenceError, setReferenceError] = useState('')
  const request = useRef(0)
  const root = useRef<HTMLDivElement>(null)
  const [selectedField, setSelectedField] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerTab, setDrawerTab] = useState('basic')
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchText, setBatchText] = useState('field,label,type,required\n')
  const [batchPreview, setBatchPreview] = useState<FieldBatchPreviewDTO | null>(null)
  const [batchLoading, setBatchLoading] = useState(false)
  const batchRequest = useRef(0)
  const focusedOpenedRef = useRef('')

  const keyword = searchParams.get('fieldKeyword') || ''
  const typeFilter = searchParams.get('fieldType') || ''
  const statusFilter = searchParams.get('fieldStatus') || 'all'
  const kindFilter = searchParams.get('fieldKind') || 'all'
  const usage = searchParams.get('fieldUsage') || 'all'

  const updateFilter = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(searchParams)
      if (key !== 'fieldPage') next.delete('fieldPage')
      next.delete('fieldScroll')
      if (!value || value === 'all') next.delete(key)
      else next.set(key, value)
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  const loadReferences = useCallback(async () => {
    const index = ++request.current
    setReferencesLoading(true)
    setReferenceError('')
    try {
      const result = await fetchEntityReferences(detail.entity.id)
      if (index === request.current) setReferences(result)
    } catch (error) {
      if (index !== request.current) return
      setReferences(null)
      setReferenceError(errorMessage(error, '无法加载字段引用'))
    } finally {
      if (index === request.current) setReferencesLoading(false)
    }
  }, [detail.entity.id])

  useEffect(() => {
    void loadReferences()
  }, [detail.entity.id, detail.entity.update_time, loadReferences])

  const filteredFields = useMemo(() => {
    const normalized = keyword.trim().toLowerCase()
    return detail.fields.filter((item) => {
      if (
        normalized &&
        !item.field.toLowerCase().includes(normalized) &&
        !item.label.toLowerCase().includes(normalized)
      ) {
        return false
      }
      if (typeFilter && item.type !== typeFilter) return false
      if (statusFilter === 'enabled' && item.status !== 1) return false
      if (statusFilter === 'disabled' && item.status !== 0) return false
      if (kindFilter === 'system' && !item.is_system) return false
      if (kindFilter === 'custom' && item.is_system) return false
      if (usage !== 'all') {
        if (!references) return false
        const used = (references.counts[item.field] || 0) > 0
        if (usage === 'used' && !used || usage === 'unused' && used) return false
        if (usage === 'blocking' && !references.blocking[item.field]) return false
      }
      return true
    })
  }, [detail.fields, keyword, kindFilter, statusFilter, typeFilter, references, usage])

  useEffect(() => {
    const top = Number(searchParams.get('fieldScroll'))
    if (root.current && top > 0 && filteredFields.length) root.current.scrollTop = top
  }, [searchParams, filteredFields.length])

  const openFieldDrawer = useCallback(
    (field: string, tab = 'basic') => {
      setSelectedField(field)
      setDrawerTab(tab)
      setDrawerOpen(true)
      focusedOpenedRef.current = field
      const next = new URLSearchParams(searchParams)
      next.set('field', field)
      next.set('fieldScroll', String(root.current?.scrollTop || 0))
      next.delete('edit')
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  useEffect(() => {
    if (!initialField || focusedOpenedRef.current === initialField) return
    const targetField = detail.fields.find((item) => item.field === initialField)
    if (!targetField) return
    focusedOpenedRef.current = initialField
    setSelectedField(initialField)
    if (!readOnly && searchParams.get('edit') === '1') {
      setEditing(targetField)
      setTemplate(null)
      setDrawerOpen(false)
      setOpen(true)
    } else {
      setDrawerTab('dependencies')
      setDrawerOpen(true)
    }
  }, [detail.fields, initialField, searchParams, readOnly])

  useEffect(() => {
    if (!drawerOpen || !selectedField || selectedField !== initialField) return
    const frame = window.requestAnimationFrame(() => {
      const drawer = document.querySelector<HTMLElement>('.ant-drawer-open .ant-drawer-content')
      if (!drawer) return
      const target =
        drawer.querySelector<HTMLElement>('.ant-tabs-tab-active') ||
        drawer.querySelector<HTMLElement>(
          'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])',
        ) ||
        drawer
      target.classList.add('is-reference-focus')
      target.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      target.tabIndex = -1
      target.focus()
      window.setTimeout(() => target.classList.remove('is-reference-focus'), 1600)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [drawerOpen, initialField, selectedField])

  const refresh = () => {
    void loadReferences()
    onChanged()
  }

  const requestDisable = async (row: EntityFieldDTO) => {
    setReferencesLoading(true)
    let latest: EntityReferencesDTO
    try {
      latest = await fetchEntityReferences(detail.entity.id)
      setReferences(latest)
    } catch (error) {
      message.error(errorMessage(error, '加载字段引用失败，暂不能停用'))
      return
    } finally {
      setReferencesLoading(false)
    }
    if (latest.blocking[row.field] === true) {
      openFieldDrawer(row.field, 'dependencies')
      message.warning('该字段存在线上强依赖，请先处理引用列表中的阻断项')
      return
    }
    const affectedViews =
      (latest.references || []).filter(
        (reference) => reference.field === row.field && reference.source === 'view',
      )
    modal.confirm({
      title: `停用字段「${row.label}」？`,
      content: (
        <Space direction="vertical" size={10} style={{ width: '100%' }}>
          <span>字段将隐藏且不可写，物理列和历史数据保留；已提交的 DDL 不进入撤销栈。</span>
          {affectedViews.length > 0 && (
            <div>
              <strong>以下 {affectedViews.length} 个视图将不可用，修复前不会静默取消字段配置：</strong>
              <div className="field-reference-list" style={{ marginTop: 8 }}>
                {affectedViews.map((reference) => (
                  <div
                    className="field-reference-item"
                    key={`${reference.source_id}-${reference.path}`}
                  >
                    <div>
                      <strong>{reference.name}</strong>
                      <div className="v-meta">{reference.reason || '需修复视图配置'}</div>
                    </div>
                    {reference.jump_url && (
                      <Button
                        type="link"
                        onClick={() => {
                          Modal.destroyAll()
                          navigate(reference.jump_url)
                        }}
                      >
                        去修复
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Space>
      ),
      okText: '停用并保留列',
      cancelText: '取消',
      onOk: async () => {
        await disableField(row.id)
        message.success('已停用，物理列已保留')
        refresh()
      },
    })
  }

  const selected = detail.fields.find((item) => item.field === selectedField) || null
  const selectedReferences =
    references?.references?.filter((item) => item.field === selectedField) || []

  const columns: ColumnsType<EntityFieldDTO> = [
    {
      title: '字段名称 / 编码',
      dataIndex: 'field',
      width: 230,
      ellipsis: true,
      render: (value: string, row) => (
        <button type="button" className="field-name-link" onClick={() => openFieldDrawer(row.field)}>
          <strong>{row.label}</strong>
          <span style={{ fontFamily: "'Inter','Roboto',monospace" }}>{value}</span>
        </button>
      ),
    },
    {
      title: '类型',
      dataIndex: 'type',
      width: 130,
      render: (value: string, row) => (
        <Space size={4}>
          <Tag className="v-tag">{FIELD_TYPE_LABEL[value] || value}</Tag>
          {row.is_system && <Tag className="v-tag">系统</Tag>}
        </Space>
      ),
    },
    {
      title: '必填',
      dataIndex: 'validate_json',
      width: 70,
      render: (value: Record<string, unknown>) =>
        value?.required ? (
          <Tag className="v-tag v-tag-orange">必填</Tag>
        ) : (
          <span style={{ color: 'var(--c-text-3)' }}>—</span>
        ),
    },
    {
      title: '默认值',
      width: 150,
      ellipsis: true,
      render: (_, row) => defaultSourceLabel(row),
    },
    {
      title: '引用数',
      width: 100,
      align: 'center',
      render: (_, row) => {
        const count = references ? references.counts[row.field] || 0 : '—'
        const blocked = references?.blocking[row.field] === true
        return (
          <Button
            type="link"
            size="small"
            loading={referencesLoading}
            onClick={() => openFieldDrawer(row.field, 'dependencies')}
          >
            {count}
            {blocked ? '（阻断）' : ''}
          </Button>
        )
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (value: number) =>
        value === 1 ? <Tag className="v-tag v-tag-green">启用</Tag> : <Tag className="v-tag">停用</Tag>,
    },
    {
      title: '操作',
      width: 190,
      align: 'right',
      render: (_, row) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          <Button
            size="small"
            type="link"
            onClick={() => {
              setEditing(row)
              setTemplate(null)
              setOpen(true)
            }}
          >
            编辑
          </Button>
          <Button
            size="small"
            type="link"
            onClick={() => {
              setEditing(null)
              setTemplate({
                ...row,
                field: `${row.field}_copy`,
                label: `${row.label} 副本`,
              })
              setOpen(true)
            }}
          >
            复制
          </Button>
          {!row.is_system && row.status === 1 && (
            <Button
              size="small"
              type="link"
              danger
              disabled={referencesLoading}
              onClick={() => void requestDisable(row)}
            >
              停用
            </Button>
          )}
        </span>
      ),
    },
  ]

  return (
    <div ref={root} className="designer-body designer-simple">
      <section className="v-panel">
        <span className="v-meta">{detail.entity.name} / 字段管理</span>
        <div className="v-panel-head">
          字段信息（{detail.fields.length}）
          {!readOnly && <Space style={{ marginLeft: 'auto' }}>
            <Button
              size="small"
              disabled={detail.entity.status !== 0}
              onClick={() => {
                setBatchPreview(null)
                setBatchOpen(true)
              }}
            >
              批量粘贴
            </Button>
            <Button
              type="primary"
              size="small"
              icon={<Icon name="add" size={13} />}
              onClick={() => {
                setEditing(null)
                setTemplate(null)
                setOpen(true)
              }}
            >
              新增字段
            </Button>
          </Space>}
        </div>
        {referenceError && <Alert type="warning" message={referenceError} action={<Button onClick={loadReferences}>重试加载引用</Button>} />}
        {!readOnly && <p className="v-meta" style={{ marginBottom: 12 }}>
          已启用字段映射为真实列；草稿实体批量写入只改元数据，已发布实体新增字段立即加列，停用只隐藏并保留列。
        </p>}
        <div className="field-workbench-filters">
          <Input.Search
            allowClear
            aria-label="筛选字段名称或编码"
            placeholder="搜索名称或编码"
            value={keyword}
            onChange={(event) => updateFilter('fieldKeyword', event.target.value)}
            style={{ width: 220 }}
          />
          <Select
            aria-label="筛选字段类型"
            allowClear
            placeholder="全部类型"
            value={typeFilter || undefined}
            style={{ width: 150 }}
            options={FIELD_TYPES.map((item) => ({ value: item.type, label: item.label }))}
            onChange={(value) => updateFilter('fieldType', value || 'all')}
          />
          <Select
            aria-label="筛选启停状态"
            value={statusFilter}
            style={{ width: 130 }}
            options={[
              { value: 'all', label: '全部状态' },
              { value: 'enabled', label: '仅启用' },
              { value: 'disabled', label: '仅停用' },
            ]}
            onChange={(value) => updateFilter('fieldStatus', value)}
          />
          <Select
            aria-label="筛选字段来源"
            value={kindFilter}
            style={{ width: 140 }}
            options={[
              { value: 'all', label: '系统与自定义' },
              { value: 'system', label: '仅系统字段' },
              { value: 'custom', label: '仅自定义字段' },
            ]}
            onChange={(value) => updateFilter('fieldKind', value)}
          />
          <Select
            aria-label="筛选引用状态"
            value={usage}
            style={{ width: 140 }}
            loading={referencesLoading}
            options={[
              { value: 'all', label: '全部引用状态' },
              { value: 'used', label: '已被引用' },
              { value: 'unused', label: '未被引用' },
              { value: 'blocking', label: '阻断停用' },
            ]}
            onChange={(value) => updateFilter('fieldUsage', value)}
          />
          <span className="v-meta">
            显示 {filteredFields.length} / 全部 {detail.fields.length}
          </span>
          {(keyword || typeFilter || statusFilter !== 'all' || kindFilter !== 'all' || usage !== 'all') && (
            <Button
              type="link"
              size="small"
              onClick={() => {
                const next = new URLSearchParams(searchParams)
                ;['fieldKeyword', 'fieldType', 'fieldStatus', 'fieldKind', 'fieldUsage', 'fieldPage', 'fieldScroll'].forEach((key) =>
                  next.delete(key),
                )
                setSearchParams(next, { replace: true })
              }}
            >
              清除筛选
            </Button>
          )}
        </div>
        <Table
          rowKey="id"
          size="small"
          dataSource={filteredFields}
          columns={readOnly ? columns.filter((column) => column.title !== '操作') : columns}
          pagination={filteredFields.length > 100 ? {
            pageSize: 100, showSizeChanger: false,
            current: Math.min(Math.ceil(filteredFields.length / 100), Math.max(1, Number(searchParams.get('fieldPage')) || 1)),
            onChange: (page) => updateFilter('fieldPage', String(page)),
          } : false}
          scroll={{ x: 960 }}
        />
      </section>
      {open && (
        <FieldEditorModal
          detail={detail}
          editing={editing}
          template={template}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false)
            refresh()
          }}
        />
      )}
      <Drawer
        width={520}
        open={drawerOpen}
        title={selected ? `${selected.label} · ${selected.field}` : '字段详情'}
        onClose={() => setDrawerOpen(false)}
        destroyOnHidden
      >
        {selected && (
          <Tabs
            activeKey={drawerTab}
            onChange={setDrawerTab}
            items={[
              {
                key: 'basic',
                label: '基础',
                children: (
                  <div className="field-drawer-section">
                    <div><span>字段编码</span><code>{selected.field}</code></div>
                    <div><span>展示名称</span><strong>{selected.label}</strong></div>
                    <div><span>数据类型</span><Tag>{FIELD_TYPE_LABEL[selected.type] || selected.type}</Tag></div>
                    <div><span>来源</span>{selected.is_system ? '系统标准字段' : '自定义字段'}</div>
                    <div><span>状态</span>{selected.status === 1 ? '启用' : '停用（列保留）'}</div>
                    <div><span>排序</span>{selected.sort}</div>
                    {selected.is_system && (
                      <Alert type="info" showIcon message="系统字段的结构由平台维护，不可改名、改类型或停用。" />
                    )}
                  </div>
                ),
              },
              {
                key: 'constraints',
                label: '约束',
                children: (
                  <div className="field-drawer-section">
                    <div><span>必填</span>{selected.validate_json?.required ? '是' : '否'}</div>
                    <div><span>默认值</span>{defaultSourceLabel(selected)}</div>
                    <div><span>校验规则</span>{JSON.stringify(selected.validate_json || {}, null, 2)}</div>
                    <div><span>类型属性</span>{JSON.stringify(selected.props_json || {}, null, 2)}</div>
                  </div>
                ),
              },
              {
                key: 'dependencies',
                label: `依赖（${selectedReferences.length}）`,
                children: (
                  <div className="field-reference-list">
                    {referenceError ? <Alert type="warning" message={referenceError} /> : referencesLoading ? '正在加载引用…' : selectedReferences.length === 0 ? (
                      <div className="state-demo">
                        <Icon name="code" size={26} />
                        <p>暂无布局、关系、流程或视图引用</p>
                      </div>
                    ) : (
                      selectedReferences.map((reference) => (
                        <div
                          className="field-reference-item"
                          key={`${reference.source}-${reference.source_id}-${reference.state}-${reference.version}-${reference.path}`}
                        >
                          <div>
                            <Space wrap>
                              <Tag color={FIELD_STATE_TAG[reference.state].color}>
                                {FIELD_STATE_TAG[reference.state].text}
                              </Tag>
                              <Tag>{REFERENCE_SOURCE_LABEL[reference.source]}</Tag>
                              {reference.blocking && <Tag color="red">阻断停用</Tag>}
                              <strong>{reference.name}</strong>
                              {reference.version ? <span>v{reference.version}</span> : null}
                            </Space>
                            <div className="v-meta">{reference.reason || reference.path}</div>
                            <code>{reference.path}</code>
                          </div>
                          {reference.jump_url ? (
                            <Button
                              type="link"
                              onClick={() => {
                                navigate(reference.jump_url)
                                setDrawerOpen(false)
                              }}
                            >
                              跳转修复
                            </Button>
                          ) : (
                            <span className="v-meta">由视图所有者修复</span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </Drawer>
      <Modal
        title="批量粘贴字段"
        open={batchOpen}
        width={760}
        onCancel={() => {
          batchRequest.current += 1
          setBatchOpen(false)
        }}
        okText="用这些字段创建"
        okButtonProps={{ disabled: !batchPreview?.valid || !batchPreview.can_commit }}
        confirmLoading={batchLoading}
        onOk={async () => {
          if (!batchPreview?.valid) return
          const inputs = parsePastedFields(batchText).map((item, index) => ({
            ...item,
            sort: detail.fields.length + index,
          }))
          setBatchLoading(true)
          try {
            const result = await batchAddFields(detail.entity.id, inputs)
            message.success(`已创建 ${result.count} 个字段`)
            setBatchOpen(false)
            refresh()
          } catch (err) {
            message.error(err instanceof Error ? err.message : '批量创建失败')
          } finally {
            setBatchLoading(false)
          }
        }}
      >
        <Alert
          type="info"
          showIcon
          message="每行一个字段：field,label,type,required"
          description="仅草稿实体可批量落库；重复编码、保留列和类型不兼容会在写入前逐行报告。"
          style={{ marginBottom: 12 }}
        />
        <Input.TextArea
          aria-label="批量字段文本"
          rows={7}
          value={batchText}
          onChange={(event) => {
            batchRequest.current += 1
            setBatchText(event.target.value)
            setBatchPreview(null)
          }}
          placeholder="amount,金额,number,true\nnote,说明,textarea,false"
        />
        <Button
          style={{ marginTop: 10 }}
          onClick={async () => {
            const inputs = parsePastedFields(batchText)
            if (inputs.length === 0) {
              message.warning('请至少输入一行字段')
              return
            }
            const index = ++batchRequest.current
            setBatchPreview(null)
            try {
              const result = await previewFields(detail.entity.id, inputs)
              if (index === batchRequest.current) setBatchPreview(result)
            } catch (err) {
              if (index === batchRequest.current) message.error(err instanceof Error ? err.message : '预检失败')
            }
          }}
        >
          预检
        </Button>
        {batchPreview && (
          <div style={{ marginTop: 12 }}>
            <Alert
              type={batchPreview.valid ? 'success' : 'error'}
              showIcon
              message={
                batchPreview.valid
                  ? `预检通过：${batchPreview.rows.length} 个字段，${batchPreview.rows[0]?.warnings[0] || ''}`
                  : `发现 ${batchPreview.issues.filter((item) => item.severity === 'error').length} 个错误`
              }
            />
            {batchPreview.issues.length > 0 && (
              <Table
                style={{ marginTop: 8 }}
                size="small"
                rowKey={(row) => `${row.row}-${row.code}`}
                pagination={false}
                dataSource={batchPreview.issues}
                columns={[
                  { title: '行', dataIndex: 'row', width: 60 },
                  { title: '字段', dataIndex: 'field', width: 120 },
                  { title: '问题', dataIndex: 'message' },
                ]}
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}

/** 字段编辑器用于线上字段维护和草稿编辑。 */
export function FieldEditorModal({
  detail,
  editing,
  template,
  onClose,
  onSaved,
  onDraft,
}: {
  detail: EntityDetailDTO
  editing: EntityFieldDTO | null
  template?: EntityFieldDTO | null
  onDraft?: (field: EntityFieldDTO, relation?: EntityRelationDTO) => void
  onClose: () => void
  onSaved: () => void
}) {
  const { message, modal } = App.useApp()
  const [form] = Form.useForm()
  const translation = useDesignTranslation()
  const generatedFieldCode = useRef<string>()
  const generatedOptionCodes = useRef(new Map<number, string>())
  const uid = useAuthStore((state) => state.user?.uid)
  const slot = editing ? String(editing.id) : template ? `copy-${template.id}` : 'new'
  const backupKey = uid ? `modelorg:entity-field:${uid}:${detail.entity.id}:${onDraft ? 'draft' : 'live'}:${slot}` : ''
  const [entities, setEntities] = useState<EntityListItem[]>([])
  const [relationFields, setRelationFields] = useState<EntityFieldDTO[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [checkingConstraint, setCheckingConstraint] = useState(false)
  const [constraintCheck, setConstraintCheck] = useState<ConstraintCheckDTO | null>(null)
  const constraintRequest = useRef(0)
  const invalidateConstraintCheck = useCallback(() => {
    constraintRequest.current += 1
    setConstraintCheck(null)
    setCheckingConstraint(false)
  }, [])
  const {
    initialize,
    history,
    record,
    discard,
    warning,
    copy,
    staleCopy,
    values,
    recover,
    downloadStale,
  } = useFieldEdits(form, backupKey, invalidateConstraintCheck)
  const recordChange = useCallback(() => {
    invalidateConstraintCheck()
    record()
  }, [invalidateConstraintCheck, record])
  const setProperty = (name: string | string[], value: unknown) => {
    form.setFieldValue(name, value)
    recordChange()
  }
  const published = detail.entity.status === 1 && (!onDraft || (editing?.id ?? 0) > 0)
  const type = Form.useWatch('type', form)
  const watchingField = Form.useWatch('field', form)
  const formulaValue = Form.useWatch('formula_json', { form, preserve: true }) as FormulaConfig | undefined
  const aggregateFunction = Form.useWatch(['props_json', 'aggregate', 'function'], form)
  const aggregateRelation = Form.useWatch(['props_json', 'aggregate', 'relation_field'], form)
  const detailFields = detail.fields.filter((field) => field.status === 1 && field.type === 'masterDetail')
  const aggregateField = detailFields.find((field) => field.field === aggregateRelation)
  const aggregateTarget = detail.relations.find((relation) => relation.field_id === aggregateField?.id)?.target_entity_id
  const defaultSource = normalizeDefaultSource(Form.useWatch('default_source', form))
  const selectedTarget = Form.useWatch(['relation', 'target_entity_id'], form)
  const lookupColumns = relationFields.filter(field => !field.props_json?.multiple &&
    ['input', 'textarea', 'richtext', 'number', 'date', 'datetime', 'time', 'select', 'radio',
      'switch', 'serial', 'region', 'member', 'department', 'dataSource'].includes(field.type))
  const relationTarget = type === 'number' ? aggregateTarget : selectedTarget

  useEffect(() => {
    fetchEntities({ page: 1, limit: 500 })
      .then((r) => setEntities(r.list.filter((x) => x.id !== detail.entity.id && x.status === 1)))
      .catch(() => setEntities([]))
  }, [detail.entity.id])

  useEffect(() => {
    setRelationFields([])
    if (!relationTarget) return
    let active = true
    fetchAdminEntityDetail(Number(relationTarget))
      .then((target) => {
        if (active) setRelationFields(target.fields.filter((field) => field.status === 1))
      })
      .catch((error) => {
        if (active) message.error(error instanceof Error ? error.message : '加载来源字段失败')
      })
    return () => { active = false }
  }, [relationTarget, message])

  useEffect(() => {
    generatedFieldCode.current = undefined
    generatedOptionCodes.current.clear()
    const source = editing || template
    if (source) {
      const validateJSON: Record<string, unknown> = { ...(source.validate_json || {}) }
      const textFormat = normalizeTextFormat(validateJSON.format)
      if (textFormat) {
        validateJSON.format = textFormat
      } else if (!source.props_json?.designer_component) {
        delete validateJSON.format
      }
      const propsJSON: Record<string, unknown> = { ...(source.props_json || {}) }
      if (propsJSON.default_value === undefined) {
        const legacyFixedValue = propsJSON.customDefaultValue ?? propsJSON.defaultValue
        if (legacyFixedValue !== undefined) {
          propsJSON.default_value = legacyFixedValue
        }
      }
      form.setFieldsValue({
        field: source.field,
        type: source.type,
        label: source.label,
        validate_json: validateJSON,
        options_json: source.options_json || [],
        props_json: propsJSON,
        default_source: normalizeDefaultSource(source.default_source) || undefined,
        sort: source.sort,
        formula_json: source.formula_json?.expression
          ? { ...source.formula_json }
          : undefined,
      })
      if (editing || template) {
        const relation = relationOf((editing || template)!.id)
        if (relation) {
          form.setFieldsValue({
            relation: {
              ...relation,
              id: template ? undefined : relation.id,
              field_filters_json: relation.field_filters_json || {},
              sort_json: relation.sort_json || {},
              subtable_json: relation.subtable_json || {},
              writeback_json: relation.writeback_json || {},
            },
          })
        }
      }
    } else {
      form.resetFields()
      form.setFieldsValue({
        validate_json: {}, options_json: [], props_json: {}, formula_json: undefined,
      })
    }
    invalidateConstraintCheck()
    initialize()
  }, [detail.relations, editing, form, invalidateConstraintCheck, template, initialize])

  const relationOf = (fieldId: number) => detail.relations.find((r) => r.field_id === fieldId)

  const onSubmit = async () => {
    if (translation.pending) return
    const values = await form.validateFields()
    const validateJSON: Record<string, unknown> = { ...(values.validate_json || {}) }
    const textFormat = normalizeTextFormat(validateJSON.format)
    if (textFormat) {
      validateJSON.format = textFormat
    } else if (!editing?.props_json?.designer_component) {
      delete validateJSON.format
    }
    const propsJSON: Record<string, unknown> = { ...(values.props_json || {}) }
    if (type !== 'number' || !aggregateFunction) delete propsJSON.aggregate
    const defaultSourceCode = normalizeDefaultSource(values.default_source)
    if (defaultSourceCode === 'fixed' && propsJSON.default_value === undefined) {
      const legacyFixedValue = propsJSON.customDefaultValue ?? propsJSON.defaultValue
      if (legacyFixedValue !== undefined) {
        propsJSON.default_value = legacyFixedValue
      }
    }
    const payload: {
      label: string
      validate_json?: Record<string, unknown>
      options_json?: Array<{ label: string; value: string }>
      props_json?: Record<string, unknown>
      formula_json?: FormulaConfig | null
      default_source?: string
      sort?: number
      relation?: Partial<EntityRelationDTO>
    } = {
      label: values.label,
      validate_json: validateJSON,
      options_json: ((values.options_json || []) as Array<{ label: string; value: string }>).map(option => ({ ...editing?.options_json?.find(previous => previous.value === option.value), ...option })),
      props_json: propsJSON,
      formula_json: formulaSupported && !propsJSON.aggregate && formulaValue?.expression?.trim()
        ? {
            ...formulaValue,
            target: values.field,
            formula_version: 1,
          }
        : null,
      default_source: defaultSourceCode,
      sort: values.sort || 0,
    }
    const relType = values.type === 'lookup' || values.type === 'masterDetail'
    if (relType) {
      const rel: Partial<EntityRelationDTO> = { ...values.relation }
      if (rel.subtable_json) {
        rel.subtable_json = { ...rel.subtable_json }
        delete rel.subtable_json.columns_restricted
      }
      if (editing) {
        const old = relationOf(editing.id)
        rel.id = old?.id
      }
      payload.relation = rel
    }
    if (onDraft) {
      const id = editing?.id ?? Math.min(0, ...detail.fields.map((field) => field.id)) - 1
      if (detail.fields.some((field) => field.id !== id && field.field === values.field)) {
        message.error('字段编码重复')
        return
      }
      const { relation, ...config } = payload
      onDraft({
        ...editing, ...config, id, entity_id: detail.entity.id, type: values.type, field: values.field,
        sort: payload.sort ?? 0, default_source: defaultSourceCode, status: editing?.status ?? 1, is_system: false,
      }, relation ? {
        relation_name: values.label, inverse_relation_name: detail.entity.name, title_field: 'title',
        cascade_delete: false, ...relationOf(id), ...relation, id: relation.id ?? id,
        field_id: id, entity_id: detail.entity.id, target_entity_id: Number(relation.target_entity_id),
        type: values.type === 'lookup' ? 'lookup' : 'master_detail',
      } : undefined)
      discard()
      return
    }
    setSubmitting(true)
    try {
      if (editing) {
        await updateField(editing.id, payload)
      } else {
        const input = { field: String(values.field), type: String(values.type), ...payload }
        if (published) {
          const preview = await previewFields(detail.entity.id, [input])
          if (!preview.valid || preview.rows.length !== 1 || preview.mode !== 'immediate_add_column') {
            message.error(preview.issues.map((issue) => issue.message).join('、') || '实体状态已变化，请刷新字段列表')
            return
          }
          const row = preview.rows[0]
          const confirmed = await modal.confirm({
            title: row.will_add_column ? '确认立即加列' : '确认新增明细关系',
            content: <div>
              <p>{input.label}（{input.field}） · {FIELD_TYPE_LABEL[input.type] || input.type}</p>
              {row.warnings.map((item) => <p key={item}>{item}</p>)}
            </div>,
            okText: row.will_add_column ? '立即加列' : '确认新增',
            cancelText: '返回编辑',
          })
          if (!confirmed) return
        }
        await addField(detail.entity.id, input)
      }
      discard()
      message.success(editing ? '字段已更新' : '字段已新增')
      onSaved()
    } catch (err) {
      message.error(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSubmitting(false)
    }
  }

  const needsRelation = type === 'lookup' || type === 'masterDetail'
  const needsOptions = type === 'select' || type === 'radio' || type === 'checkbox'
  const formulaSupported = ['number', 'input', 'textarea', 'richtext', 'select', 'radio', 'switch', 'date', 'datetime']
    .includes(String(type || editing?.type || ''))
  const formulaResultType = type === 'number'
    ? 'number'
    : type === 'switch'
      ? 'boolean'
      : type === 'date'
        ? 'date'
        : type === 'datetime'
          ? 'datetime'
          : 'string'
  const formulaFieldOptions = useMemo(
    () => detail.fields
      .filter((field) => field.status === 1 && field.type !== 'masterDetail')
      .map((field) => ({
        field: field.field,
        label: field.label,
        type: field.type,
        disabled: field.field === (watchingField || editing?.field),
      })),
    [detail.fields, editing?.field, watchingField],
  )

  const runConstraintCheck = async () => {
    if (!editing) return
    const values = await form.validateFields([
      'validate_json',
      'options_json',
      'props_json',
    ])
    const request = ++constraintRequest.current
    setCheckingConstraint(true)
    try {
      const result = await checkFieldConstraint(detail.entity.id, editing.id, {
        validate_json: (values.validate_json || {}) as Record<string, unknown>,
        options_json: (values.options_json || []) as Array<Record<string, unknown>>,
        props_json: (values.props_json || {}) as Record<string, unknown>,
      })
      if (constraintRequest.current === request) setConstraintCheck(result)
    } catch (error) {
      if (constraintRequest.current === request) {
        message.error(error instanceof Error ? error.message : '约束收紧预检失败')
      }
    } finally {
      if (constraintRequest.current === request) setCheckingConstraint(false)
    }
  }

  return (
    <Modal
      title={editing ? '编辑字段' : template ? `复制为「${template.label}」` : '新增字段'}
      open
      onCancel={() => { if (!submitting) onClose() }}
      onOk={() => void onSubmit()}
      confirmLoading={submitting || translation.pending > 0}
      okButtonProps={{ disabled: translation.pending > 0 }}
      width={720}
      destroyOnHidden
    >
      <Space style={{ marginBottom: 12 }}>
        <Button disabled={submitting || !history.canUndo} onClick={history.undo}>撤销修改</Button>
        <Button disabled={submitting || !history.canRedo} onClick={history.redo}>重做修改</Button>
      </Space>
      {warning && <Alert type="warning" message={warning} />}
      {staleCopy && <Alert
        type="warning"
        message={`发现不同基线的字段副本 · ${new Date(staleCopy.savedAt).toLocaleString()}`}
        description={
          <details>
            <summary>查看差异</summary>
            {Object.keys({ ...values, ...staleCopy.values }).map((key) => {
              const original = staleCopy.values[key]
              const latest = values[key]
              return JSON.stringify(original) === JSON.stringify(latest) ? null : (
                <pre key={key} style={{ maxHeight: 220, overflow: 'auto' }}>
                  {JSON.stringify({ key, 本地: original, 当前: latest }, null, 2)}
                </pre>
              )
            })}
          </details>
        }
        action={<Space>
          <Button onClick={downloadStale}>下载副本</Button>
          <Button onClick={discard}>丢弃副本</Button>
        </Space>}
      />}
      {copy && <Alert type="info" message={`存在未保存的字段副本 · ${new Date(copy.savedAt).toLocaleString()}`}
        action={<Space>
          <Button onClick={recover}>恢复副本</Button>
          <Button onClick={discard}>丢弃副本</Button>
        </Space>} />}
      <Form form={form} layout="vertical" onValuesChange={recordChange} disabled={submitting}>
        <Alert
          type={published && !editing ? 'warning' : 'info'}
          showIcon
          message={
            onDraft ? '本次修改只进入当前设计草稿，保存草稿不会修改线上表。' : published && !editing
              ? type === 'masterDetail' ? '保存后建立主从关系，主表不新增列。' : '确认保存后将立即在物理表新增真实列，此 DDL 不可撤销。'
              : editing
                ? '本次仅修改字段配置，不改物理列签名；已提交的 DDL 不进入撤销栈。'
                : '当前实体未发布，保存仅更新字段元数据，发布时统一建列。'
          }
          style={{ marginBottom: 16 }}
        />
        <Space style={{ display: 'flex' }} align="start">
          <Form.Item
            name="field"
            label="字段名"
            style={{ width: 220 }}
            rules={[
              { required: true, message: '请输入字段名' },
              { pattern: /^[a-z][a-z0-9_]{1,63}$/, message: '字段名不合法：小写字母开头，仅允许小写字母/数字/下划线，2-64 位' },
            ]}
          >
            <Input disabled={!!editing && published} placeholder="如：customer_name" />
          </Form.Item>
          <Form.Item name="type" label="类型" style={{ width: 200 }} rules={[{ required: true, message: '请选择字段类型' }]}>
            <Select
              disabled={!!editing && published}
              options={FIELD_TYPES.map((t) => ({ value: t.type, label: `${t.label}（${t.type}）` }))}
              showSearch
              optionFilterProp="label"
              placeholder="选择字段类型"
            />
          </Form.Item>
          <Form.Item
            name="label"
            label="中文名"
            style={{ width: 220 }}
            rules={[{ required: true, message: '字段中文名（label）不能为空' }]}
          >
            <Input placeholder="如：客户名称" onBlur={event => {
              const source = event.target.value
              const currentCode = form.getFieldValue('field')
              if ((currentCode && currentCode !== generatedFieldCode.current) || (editing && published)) return
              void translation.run('field-name', source, result => {
                if (form.getFieldValue('label') !== source || form.getFieldValue('field') !== currentCode || !result.code) return
                const code = uniqueTranslationCode(result.code, [
                  ...detail.fields.filter(item => item.id !== editing?.id).map(item => item.field), 'id', 'title', 'owner', 'owner_dept', 'status', 'is_deleted', 'master_id', 'sort_no', 'create_uid', 'update_uid', 'create_time', 'update_time',
                ])
                generatedFieldCode.current = code
                form.setFieldValue('field', code)
                recordChange()
              })
            }} />
          </Form.Item>
        </Space>

        <Space style={{ display: 'flex' }} align="start">
          <Form.Item name="default_source" label="默认值来源" style={{ width: 200 }}>
            <Select
              allowClear
              aria-label="默认值来源"
              placeholder="无"
              options={[...DEFAULT_SOURCE_OPTIONS]}
            />
          </Form.Item>
          {defaultSource === 'fixed' && (
            <Form.Item name={['props_json', 'default_value']} label="固定值" style={{ width: 200 }}>
              <Input aria-label="固定默认值" />
            </Form.Item>
          )}
          <Form.Item name="sort" label="排序" style={{ width: 160 }}>
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>
        </Space>

        <Space style={{ display: 'flex' }} align="start" wrap>
          <Form.Item name={['validate_json', 'required']} label="必填" valuePropName="checked">
            <Switch />
          </Form.Item>
          {(type === 'input' || type === 'textarea' || type === 'richtext') && (
            <>
              <Form.Item
                name={['validate_json', 'format']}
                label="文本格式"
                style={{ width: 140 }}
                getValueProps={(value) => ({
                  value: normalizeTextFormat(value) || 'plain',
                })}
                normalize={(value) => (value === 'plain' ? undefined : value)}
              >
                <Select
                  aria-label="文本格式"
                  options={TEXT_FORMAT_OPTIONS.map((item) => ({ ...item }))}
                />
              </Form.Item>
              <Form.Item name={['validate_json', 'min_length']} label="最小长度">
                <InputNumber min={0} style={{ width: 120 }} placeholder="不限" />
              </Form.Item>
              <Form.Item name={['validate_json', 'max_length']} label="最大长度">
                <InputNumber min={0} style={{ width: 120 }} placeholder="不限" />
              </Form.Item>
              <Form.Item name={['validate_json', 'pattern']} label="格式正则">
                <Input style={{ width: 180 }} placeholder="如：^[A-Z]{2}\\d+$" />
              </Form.Item>
            </>
          )}
          {type === 'number' && (
            <>
              <Form.Item name={['validate_json', 'min_value']} label="最小值">
                <InputNumber<string> stringMode style={{ width: 120 }} placeholder="不限" />
              </Form.Item>
              <Form.Item name={['validate_json', 'max_value']} label="最大值">
                <InputNumber<string> stringMode style={{ width: 120 }} placeholder="不限" />
              </Form.Item>
            </>
          )}
          {(type === 'member' || type === 'department' || type === 'region') && (
            <Form.Item name={['props_json', 'multiple']} label="多选" valuePropName="checked">
              <Switch disabled={!!editing && published} />
            </Form.Item>
          )}
          {type === 'number' && (
            <>
              <Form.Item name={['props_json', 'precision']} label="整数位+小数位" tooltip="默认 16,2">
                <InputNumber disabled={!!editing && published} style={{ width: 110 }} placeholder="16" />
              </Form.Item>
              <Form.Item name={['props_json', 'scale']} label="小数位">
                <InputNumber disabled={!!editing && published} style={{ width: 110 }} placeholder="2" />
              </Form.Item>
            </>
          )}
          {type === 'serial' && (
            <>
              <Form.Item name={['props_json', 'prefix']} label="前缀">
                <Input style={{ width: 120 }} placeholder="如：KH" />
              </Form.Item>
              <Form.Item name={['props_json', 'date_format']} label="日期段">
                <Select
                  style={{ width: 130 }}
                  options={[
                    { value: 'Ymd', label: '年月日' },
                    { value: 'Ym', label: '年月' },
                    { value: 'Y', label: '年' },
                    { value: '', label: '无日期' },
                  ]}
                />
              </Form.Item>
              <Form.Item name={['props_json', 'digits']} label="位数">
                <InputNumber min={1} max={14} style={{ width: 100 }} placeholder="4" />
              </Form.Item>
              <Form.Item
                name={['props_json', 'autoFillDigits']}
                label="自动补零"
                getValueProps={(value) => ({ checked: value !== false })}
              >
                <Switch />
              </Form.Item>
            </>
          )}
        </Space>

        {type === 'number' && (detailFields.length > 0 || aggregateFunction) && (
          <Space align="start" wrap>
            <Form.Item name={['props_json', 'aggregate', 'function']} label="跨行统计"
              tooltip="保存时从全部有效明细重算，结果可用于公式、联动和审批分支。">
              <Select allowClear placeholder="不统计" style={{ width: 150 }}
                disabled={Boolean(formulaValue?.expression)}
                onChange={() => setProperty(['props_json', 'aggregate', 'source_field'], undefined)}
                options={[
                  { value: 'sum', label: '合计' }, { value: 'avg', label: '平均值' },
                  { value: 'min', label: '最小值' }, { value: 'max', label: '最大值' },
                  { value: 'count', label: '计数' },
                ]} />
            </Form.Item>
            {aggregateFunction && (
              <>
                <Form.Item name={['props_json', 'aggregate', 'relation_field']} label="来源子表"
                  rules={[{ required: true, message: '请选择来源子表' }]}>
                  <Select style={{ width: 170 }}
                    onChange={() => setProperty(['props_json', 'aggregate', 'source_field'], undefined)}
                    options={detailFields.map((field) => ({ value: field.field, label: field.label }))} />
                </Form.Item>
                <Form.Item name={['props_json', 'aggregate', 'source_field']} label="统计列"
                  rules={[{ required: aggregateFunction !== 'count', message: '请选择数值列' }]}>
                  <Select style={{ width: 180 }} disabled={!aggregateTarget}
                    allowClear={aggregateFunction === 'count'}
                    placeholder={aggregateFunction === 'count' ? '全部有效行' : '选择数值列'}
                    options={relationFields.filter((field) => !field.is_system && field.type !== 'masterDetail' &&
                      (aggregateFunction === 'count' || field.type === 'number'))
                      .map((field) => ({ value: field.field, label: field.label }))} />
                </Form.Item>
              </>
            )}
          </Space>
        )}

        {formulaSupported && !aggregateFunction && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600 }}>计算来源（实体公式）</span>
              {formulaValue?.expression && (
                <Button
                  size="small"
                  onClick={() => setProperty('formula_json', undefined)}
                >
                  移除公式
                </Button>
              )}
            </div>
            <div style={{ fontSize: 12, color: '#666', margin: '4px 0 8px' }}>
              计算字段由服务端统一求值并写入真实列；在所有录入入口只读，保存公式不会覆盖历史记录。
            </div>
            <FormulaEditor
              value={formulaValue || {
                expression: '',
                result_type: formulaResultType,
                scale: type === 'number'
                  ? (form.getFieldValue(['props_json', 'scale']) ?? 2)
                  : undefined,
                null_policy: 'propagate',
                formula_version: 1,
              }}
              fields={formulaFieldOptions}
              targetField={watchingField || editing?.field}
              onChange={(next) => setProperty('formula_json', next)}
            />
          </div>
        )}

        {editing && !onDraft && detail.entity.status !== 0 && (
          <div style={{ marginBottom: 16 }}>
            <Space wrap>
              <Button loading={checkingConstraint} onClick={() => void runConstraintCheck()}>
                约束收紧预检
              </Button>
              {constraintCheck && (
                <Space wrap size={4}>
                  <Tag color={constraintCheck.null_count > 0 ? 'orange' : 'default'}>
                    空值 {constraintCheck.null_count}
                  </Tag>
                  <Tag color={constraintCheck.over_length_count > 0 ? 'orange' : 'default'}>
                    超长 {constraintCheck.over_length_count}
                  </Tag>
                  <Tag color={constraintCheck.invalid_option_count > 0 ? 'orange' : 'default'}>
                    非法选项 {constraintCheck.invalid_option_count}
                  </Tag>
                  <Tag color={constraintCheck.precision_incompatible_count > 0 ? 'orange' : 'default'}>
                    精度不兼容 {constraintCheck.precision_incompatible_count}
                  </Tag>
                </Space>
              )}
            </Space>
            {constraintCheck && constraintCheck.samples.length > 0 && (
              <Alert
                style={{ marginTop: 8 }}
                type="warning"
                showIcon
                message={`存量数据会影响收紧后的约束（共 ${constraintCheck.total} 条记录），默认不改历史数据`}
                description={
                  <span>
                    样例：
                    {constraintCheck.samples.map((sample, index) => (
                      <code key={index} style={{ marginRight: 8 }}>
                        #{String(sample.id)} {String(sample.title ?? '')}
                      </code>
                    ))}
                    可在「规则与计算 → 唯一规则」或后续回填任务中分批处理。
                  </span>
                }
              />
            )}
          </div>
        )}

        {needsOptions && (
          <Form.Item label="选项（label 为展示名，value 为存储值）">
            <Form.List name="options_json">
              {(fields, { add, remove }) => (
                <div>
                  {fields.map((f) => (
                    <Space key={f.key} style={{ display: 'flex', marginBottom: 8 }}>
                      <Form.Item name={[f.name, 'label']} noStyle>
                        <Input placeholder="选项名" style={{ width: 220 }} onBlur={event => {
                          const source = event.target.value
                          const initial = form.getFieldValue(['options_json', f.name]) as EntityFieldOption | undefined
                          if (!initial || (initial.value && initial.value !== generatedOptionCodes.current.get(f.key))) return
                          void translation.run('option:' + f.key, source, result => {
                            const options = (form.getFieldValue('options_json') || []) as EntityFieldOption[]
                            const current = options[f.name]
                            if (!current || current.label !== source || current.value !== initial.value || !result.code) return
                            const code = uniqueTranslationCode(result.code, options.filter((_, index) => index !== f.name).map(item => item.value))
                            generatedOptionCodes.current.set(f.key, code)
                            form.setFieldValue(['options_json', f.name, 'value'], code)
                            const defaultValue: unknown = form.getFieldValue(['props_json', 'default_value'])
                            if (initial.value && defaultValue === initial.value) form.setFieldValue(['props_json', 'default_value'], code)
                            else if (initial.value && Array.isArray(defaultValue) && defaultValue.includes(initial.value)) {
                              form.setFieldValue(['props_json', 'default_value'], defaultValue.map(value => value === initial.value ? code : value))
                            }
                            recordChange()
                          })
                        }} />
                      </Form.Item>
                      <Form.Item name={[f.name, 'value']} noStyle>
                        <Input placeholder="选项值" style={{ width: 220 }} />
                      </Form.Item>
                      <Button type="text" danger onClick={() => { translation.cancel(); generatedOptionCodes.current.delete(f.key); remove(f.name) }}>
                        删除
                      </Button>
                    </Space>
                  ))}
                  <Button size="small" onClick={() => add({ label: '', value: '' })}>
                    + 添加选项
                  </Button>
                </div>
              )}
            </Form.List>
          </Form.Item>
        )}

        {needsRelation && (
          <Space style={{ display: 'flex' }} align="start">
            <Form.Item
              name={['relation', 'target_entity_id']}
              label={type === 'masterDetail' ? '子表实体' : '目标实体'}
              style={{ width: 260 }}
              rules={[{ required: true, message: '必选目标实体' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="选择已发布实体"
                options={entities.map((x) => ({ value: x.id, label: `${x.name}（${x.api_name}）` }))}
                value={relationTarget}
                onChange={() => {
                  if (type === 'lookup') {
                    for (const [key, empty] of Object.entries({
                      title_field: undefined, display_fields_json: [], field_filters_json: {}, sort_json: {}, writeback_json: {},
                    })) form.setFieldValue(['relation', key], empty)
                  }
                  setProperty(['relation', 'subtable_json'], {})
                }}
              />
            </Form.Item>
            {type === 'lookup' && (
              <>
                <Form.Item name={['relation', 'title_field']} label="展示字段" style={{ width: 180 }} tooltip="默认取目标实体的标题字段">
                  <Select
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    placeholder="默认标题字段"
                    options={lookupColumns.map((field) => ({
                      value: field.field,
                      label: `${field.label}（${field.field}）`,
                    }))}
                  />
                </Form.Item>
                <Form.Item name={['relation', 'display_fields_json']} label="候选列（实时展示）" tooltip="读取关联记录时按当前权限展示最新值，不复制到本实体" style={{ width: 300 }}>
                  <Select
                    mode="multiple"
                    optionFilterProp="label"
                    placeholder="选择候选中展示的列"
                    options={lookupColumns.map((field) => ({
                      value: field.field,
                      label: `${field.label}（${field.field}）`,
                    }))}
                  />
                </Form.Item>
              </>
            )}
            <Form.Item name={['relation', 'relation_name']} label="关系名称">
              <Input placeholder="如：所属分类" />
            </Form.Item>
            <Form.Item name={['relation', 'inverse_relation_name']} label="反向名称">
              <Input placeholder="如：关联记录" />
            </Form.Item>
            {type === 'masterDetail' && (
              <Form.Item name={['relation', 'cascade_delete']} label="主删从删" valuePropName="checked">
                <Switch />
              </Form.Item>
            )}
          </Space>
        )}
        {type === 'masterDetail' && (
          <Form.Item
            name={['relation', 'subtable_json']}
            label="子表运行配置"
            style={{ marginTop: 16 }}
            rules={[{
              validator: async (_, value) => {
                const issues = subtableConfigIssues(value, relationFields)
                if (issues.length > 0) throw new Error(issues[0])
              },
            }]}
          >
            <SubtableConfigEditor fields={relationFields} />
          </Form.Item>
        )}
        {(type === 'lookup' || type === 'masterDetail') && relationTarget && (
          <>
            {type === 'lookup' && (
              <Space wrap align="start" style={{ width: '100%' }}>
                <Form.Item name={['relation', 'sort_json', 'field']} label="默认排序字段" style={{ width: 220 }}>
                  <Select
                    allowClear
                    optionFilterProp="label"
                    options={lookupColumns.map((field) => ({
                      value: field.field,
                      label: `${field.label}（${field.field}）`,
                    }))}
                  />
                </Form.Item>
                <Form.Item name={['relation', 'sort_json', 'direction']} label="方向" style={{ width: 110 }}>
                  <Select
                    options={[
                      { value: 'asc', label: '升序' },
                      { value: 'desc', label: '降序' },
                    ]}
                  />
                </Form.Item>
                <Form.Item name={['relation', 'field_filters_json']} label="候选筛选（全部满足）">
                  <LookupConfigEditor sources={relationFields} />
                </Form.Item>
                <Form.Item name={['relation', 'writeback_json']} label="选择时复制到本实体"
                  tooltip="选择时写入真实字段，来源后续变化不修改历史值">
                  <LookupConfigEditor sources={relationFields} targets={detail.fields} />
                </Form.Item>
              </Space>
            )}
          </>
        )}
      </Form>
    </Modal>
  )
}
