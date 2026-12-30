import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Checkbox,
  ConfigProvider,
  Divider,
  Input,
  Modal,
  Select,
  Space,
  Spin,
} from 'antd'

import type {
  EntityDetailDTO,
  EntityRulesDTO,
  EntityViewDTO,
  UniqueRuleDTO,
} from '../../api/entity'
import {
  fetchAdminEntityDetail,
  fetchAdminEntityViews,
  fetchEntityRules,
  fetchUniqueRules,
  saveEntityTemplate,
} from '../../api/entity'
import { errorMessage } from '../../utils/error'

interface SaveEntityTemplateModalProps {
  open: boolean
  entityId: number
  entityName: string
  onClose: () => void
  onSaved: () => void
}

function optionValues(option: { value?: unknown; label?: unknown }): string {
  return String(option.value ?? option.label ?? '')
}

function fieldOptionValues(field: EntityDetailDTO['fields'][number]): string[] {
  return (field.options_json || [])
    .map((option) => optionValues(option))
    .filter(Boolean)
}

/** SaveEntityTemplateModal 选择实体元数据子集并保存为可复用模板。 */
export default function SaveEntityTemplateModal({
  open,
  entityId,
  entityName,
  onClose,
  onSaved,
}: SaveEntityTemplateModalProps) {
  const { message } = App.useApp()
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const loadRequestId = useRef(0)
  const saveRequestId = useRef(0)
  const savingRef = useRef(false)
  const [detail, setDetail] = useState<EntityDetailDTO | null>(null)
  const [rules, setRules] = useState<EntityRulesDTO | null>(null)
  const [uniqueRules, setUniqueRules] = useState<UniqueRuleDTO[]>([])
  const [views, setViews] = useState<EntityViewDTO[]>([])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [fieldIds, setFieldIds] = useState<number[]>([])
  const [relationIds, setRelationIds] = useState<number[]>([])
  const [layoutIds, setLayoutIds] = useState<number[]>([])
  const [ruleKeys, setRuleKeys] = useState<string[]>([])
  const [uniqueRuleIds, setUniqueRuleIds] = useState<number[]>([])
  const [viewIds, setViewIds] = useState<number[]>([])
  const [selectedOptions, setSelectedOptions] = useState<Record<number, string[]>>({})

  const loadSelection = useCallback(async () => {
    const requestId = loadRequestId.current + 1
    loadRequestId.current = requestId
    setLoading(true)
    setLoadError(null)
    setDetail(null)
    setRules(null)
    setUniqueRules([])
    setViews([])
    try {
      const [nextDetail, nextRules, nextUniqueRules, viewCatalog] =
        await Promise.all([
          fetchAdminEntityDetail(entityId),
          fetchEntityRules(entityId),
          fetchUniqueRules(entityId),
          fetchAdminEntityViews(entityId),
        ])
      if (loadRequestId.current !== requestId) return
      const sharedViews = viewCatalog.views.filter((view) => view.scope === 'shared')
      setDetail(nextDetail)
      setRules(nextRules)
      setUniqueRules(nextUniqueRules)
      setViews(sharedViews)
      setFieldIds(nextDetail.fields.map((field) => field.id))
      setRelationIds(nextDetail.relations.map((relation) => relation.id))
      setLayoutIds(nextDetail.layouts.map((layout) => layout.id))
      setRuleKeys(nextRules.rules.map((rule) => rule.id))
      setUniqueRuleIds(nextUniqueRules.map((rule) => rule.id))
      setViewIds(sharedViews.map((view) => view.id))
      setSelectedOptions(
        Object.fromEntries(
          nextDetail.fields.map((field) => [field.id, fieldOptionValues(field)]),
        ),
      )
    } catch (error) {
      if (loadRequestId.current === requestId) {
        setLoadError(errorMessage(error, '加载模板选择项失败'))
      }
    } finally {
      if (loadRequestId.current === requestId) {
        setLoading(false)
      }
    }
  }, [entityId])

  useEffect(() => {
    if (!open) return
    setName(`${entityName}模板`)
    setDescription('')
    void loadSelection()
    return () => {
      loadRequestId.current += 1
      saveRequestId.current += 1
      savingRef.current = false
    }
  }, [entityName, loadSelection, open])

  const selectedFields = useMemo(
    () => detail?.fields.filter((field) => fieldIds.includes(field.id)) || [],
    [detail, fieldIds],
  )

  const save = async () => {
    if (savingRef.current) return
    if (!name.trim()) {
      message.warning('请输入模板名称')
      return
    }
    if (
      fieldIds.length +
        relationIds.length +
        layoutIds.length +
        ruleKeys.length +
        uniqueRuleIds.length +
        viewIds.length ===
      0
    ) {
      message.warning('至少选择一项配置')
      return
    }
    const requestId = saveRequestId.current + 1
    saveRequestId.current = requestId
    savingRef.current = true
    setSaving(true)
    try {
      await saveEntityTemplate(entityId, {
        name: name.trim(),
        description: description.trim(),
        selection: {
          field_ids: fieldIds,
          options: selectedFields
            .filter((field) => fieldOptionValues(field).length > 0)
            .map((field) => ({
              field_id: field.id,
              values: selectedOptions[field.id] || [],
            })),
          relation_ids: relationIds,
          layout_ids: layoutIds,
          rule_keys: ruleKeys,
          unique_rule_ids: uniqueRuleIds,
          view_ids: viewIds,
        },
      })
      if (saveRequestId.current !== requestId) return
      savingRef.current = false
      message.success('实体模板已保存')
      onSaved()
      onClose()
    } catch (error) {
      if (saveRequestId.current === requestId) {
        savingRef.current = false
        message.error(errorMessage(error, '保存实体模板失败'))
      }
    } finally {
      if (saveRequestId.current === requestId) {
        savingRef.current = false
        setSaving(false)
      }
    }
  }

  const close = () => {
    loadRequestId.current += 1
    saveRequestId.current += 1
    savingRef.current = false
    setLoading(false)
    setSaving(false)
    onClose()
  }

  return (
    <Modal
      title="保存为实体模板"
      open={open}
      width={860}
      okText="保存模板"
      okButtonProps={{
        loading: saving,
        disabled: loading || saving || !detail,
      }}
      onOk={() => void save()}
      onCancel={close}
      destroyOnHidden
    >
      <Alert
        type="info"
        showIcon
        message="只保存所选设计元数据"
        description="不复制业务记录、发布状态、内部 ID、所有者或原角色授权；跨实体关系在实例化时重新绑定，新实体始终为草稿且默认不向应用开放。"
        style={{ marginBottom: 14 }}
      />
      <ConfigProvider componentDisabled={saving}>
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <label className="v-field">
          <span className="v-label">模板名称</span>
          <Input
            aria-label="模板名称"
            maxLength={128}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="v-field">
          <span className="v-label">模板说明</span>
          <Input.TextArea
            aria-label="模板说明"
            maxLength={500}
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        </Space>
        {loading ? (
        <div className="state-demo">
          <Spin />
          <p>正在加载可保存配置…</p>
        </div>
      ) : loadError ? (
        <Alert
          type="error"
          showIcon
          message="模板选择项加载失败"
          description={loadError}
          action={
            <Button size="small" onClick={() => void loadSelection()}>
              重试
            </Button>
          }
        />
      ) : detail ? (
        <div style={{ marginTop: 14 }}>
          <Divider orientation="left">字段与选项</Divider>
          {detail.fields.length === 0 ? (
            <span className="v-meta">暂无自定义字段</span>
          ) : (
            <Space direction="vertical" style={{ width: '100%' }}>
              <Checkbox.Group
                value={fieldIds}
                onChange={(values) => setFieldIds(values.map(Number))}
                options={detail.fields.map((field) => ({
                  value: field.id,
                  label: `${field.label}（${field.field}）`,
                }))}
              />
              {selectedFields
                .filter((field) => fieldOptionValues(field).length > 0)
                .map((field) => (
                  <label key={field.id} className="v-field">
                    <span className="v-label">{field.label} · 随模板复制的选项</span>
                    <Select
                      aria-label={`${field.label}模板选项`}
                      mode="multiple"
                      value={selectedOptions[field.id] || []}
                      options={fieldOptionValues(field).map((value) => ({
                        value,
                        label: value,
                      }))}
                      onChange={(values) =>
                        setSelectedOptions((current) => ({
                          ...current,
                          [field.id]: values,
                        }))
                      }
                    />
                  </label>
                ))}
            </Space>
          )}
          <Divider orientation="left">关系</Divider>
          {detail.relations.length === 0 ? (
            <span className="v-meta">暂无关系</span>
          ) : (
            <Checkbox.Group
              value={relationIds}
              onChange={(values) => setRelationIds(values.map(Number))}
              options={detail.relations.map((relation) => ({
                value: relation.id,
                label: `${relation.relation_name}（${relation.type === 'master_detail' ? '主从' : '查找'}）`,
              }))}
            />
          )}
          <Divider orientation="left">布局</Divider>
          {detail.layouts.length === 0 ? (
            <span className="v-meta">暂无已保存布局</span>
          ) : (
            <Checkbox.Group
              value={layoutIds}
              onChange={(values) => setLayoutIds(values.map(Number))}
              options={detail.layouts.map((layout) => ({
                value: layout.id,
                label: `${layout.name}（${layout.layout_type}）`,
              }))}
            />
          )}
          <Divider orientation="left">规则与唯一约束</Divider>
          <Space direction="vertical">
            <Checkbox.Group
              value={ruleKeys}
              onChange={(values) => setRuleKeys(values.map(String))}
              options={(rules?.rules || []).map((rule) => ({
                value: rule.id,
                label: rule.name || rule.id,
              }))}
            />
            <Checkbox.Group
              value={uniqueRuleIds}
              onChange={(values) => setUniqueRuleIds(values.map(Number))}
              options={uniqueRules.map((rule) => ({
                value: rule.id,
                label: `${rule.name}（${rule.fields_json.join(' + ')}）`,
              }))}
            />
          </Space>
          <Divider orientation="left">共享视图</Divider>
          {views.length === 0 ? (
            <span className="v-meta">暂无共享视图；个人视图不会进入共享模板</span>
          ) : (
            <Checkbox.Group
              value={viewIds}
              onChange={(values) => setViewIds(values.map(Number))}
              options={views.map((view) => ({
                value: view.id,
                label: `${view.name}（${view.view_type}）`,
              }))}
            />
          )}
          <p className="v-meta" style={{ marginTop: 12 }}>
            视图会以未授权共享视图进入新实体，原角色授权不会复制。
          </p>
        </div>
        ) : null}
      </ConfigProvider>
    </Modal>
  )
}
