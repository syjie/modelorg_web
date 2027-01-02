import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Drawer,
  Input,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tag,
} from 'antd'

import type {
  EntityFieldDTO,
  EntityViewCatalogDTO,
  EntityViewConfigDTO,
  EntityViewDTO,
  EntityViewFilterDTO,
  EntityViewFilterGroupDTO,
  EntityViewInputDTO,
  EntityViewType,
} from '../../api/entity'
import {
  cloneAdminEntityView,
  cloneEntityView,
  createAdminEntityView,
  createEntityView,
  deleteAdminEntityView,
  deleteEntityView,
  fetchAdminEntityViews,
  fetchEntityViews,
  setDefaultAdminEntityView,
  setDefaultEntityView,
  updateAdminEntityView,
  updateEntityView,
} from '../../api/entity'
import { fetchRoles } from '../../api/system'
import { errorMessage } from '../../utils/error'
import { RECORD_SYSTEM_FIELDS } from '../../utils/recordSystemFields'

const FILTER_OPERATORS: Array<{ value: EntityViewFilterDTO['operator']; label: string }> = [
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'contains', label: '包含' },
  { value: 'not_contains', label: '不包含' },
  { value: 'in', label: '属于任一项' },
  { value: 'not_in', label: '不属于任一项' },
  { value: 'gt', label: '大于' },
  { value: 'gte', label: '大于等于' },
  { value: 'lt', label: '小于' },
  { value: 'lte', label: '小于等于' },
  { value: 'between', label: '介于' },
  { value: 'is_empty', label: '为空' },
  { value: 'is_not_empty', label: '不为空' },
]

const VIEW_TYPES: Array<{ value: EntityViewType; label: string }> = [
  { value: 'list', label: '列表' },
  { value: 'kanban', label: '看板' },
  { value: 'calendar', label: '日历' },
]

interface EntityViewDraft {
  name: string
  viewType: EntityViewType
  scope: 'personal' | 'shared'
  config: EntityViewConfigDTO
  roleIds: number[]
  isDefault: boolean
  expectedUpdateTime?: string
}

export interface EntityViewManagerProps {
  entityId: number
  fields: EntityFieldDTO[]
  mode: 'admin' | 'runtime'
  catalog: EntityViewCatalogDTO | null
  activeViewId?: number
  display?: 'toolbar' | 'panel'
  onCatalogChange: (catalog: EntityViewCatalogDTO) => void
  onActiveViewChange?: (viewId: number) => void
}

function cloneConfig(config?: EntityViewConfigDTO | null): EntityViewConfigDTO {
  return {
    fields: [...(config?.fields || [])],
    filter_logic: config?.filter_logic || 'and',
    filter_groups: (config?.filter_groups || []).map((group) => ({
      logic: group.logic || 'and',
      filters: group.filters.map((filter) => ({
        ...filter,
        values: filter.values ? [...filter.values] : undefined,
      })),
    })),
    sorts: (config?.sorts || []).map((item) => ({ ...item })),
    group_by: [...(config?.group_by || [])],
    kanban: config?.kanban ? { ...config.kanban } : null,
    calendar: config?.calendar ? { ...config.calendar } : null,
  }
}

function emptyConfig(fields: EntityFieldDTO[]): EntityViewConfigDTO {
  return {
    fields: [
      'title',
      ...fields
        .filter((field) => field.status === 1 && field.type !== 'masterDetail')
        .sort((left, right) => left.sort - right.sort)
        .map((field) => field.field),
    ],
    filter_logic: 'and',
    filter_groups: [],
    sorts: [],
    group_by: [],
    kanban: null,
    calendar: null,
  }
}

function draftFromView(
  view: EntityViewDTO,
  mode: 'admin' | 'runtime',
): EntityViewDraft {
  return {
    name: view.id > 0 ? `${view.name} 副本` : '',
    viewType: view.view_type,
    scope: mode === 'admin' ? 'shared' : 'personal',
    config: cloneConfig(view.config_json),
    roleIds: [],
    isDefault: false,
    expectedUpdateTime: view.id > 0 ? view.update_time : undefined,
  }
}

function stringValue(value: unknown): string {
  if (value == null) return ''
  if (Array.isArray(value)) return value.map(String).join(', ')
  return String(value)
}

/** 实体视图选择与管理器：设计端维护共享视图，应用端管理当前用户个人视图。 */
export default function EntityViewManager({
  entityId,
  fields,
  mode,
  catalog,
  activeViewId = 0,
  display = 'toolbar',
  onCatalogChange,
  onActiveViewChange,
}: EntityViewManagerProps) {
  const { message } = App.useApp()
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingId, setEditingId] = useState(0)
  const [draft, setDraft] = useState<EntityViewDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const [roles, setRoles] = useState<Array<{ value: number; label: string }>>([])

  const fieldOptions = useMemo(
    () => [
      { value: 'title', label: '标题（title）' },
      ...RECORD_SYSTEM_FIELDS.map(field => ({ value: field.field, label: `${field.label}（系统字段）` })),
      ...fields
        .filter((field) => field.status === 1 && field.type !== 'masterDetail')
        .sort((left, right) => left.sort - right.sort)
        .map((field) => ({ value: field.field, label: `${field.label}（${field.field}）` })),
    ],
    [fields],
  )
  const singleOptions = useMemo(
    () => fields.filter((field) => field.status === 1 && ['select', 'radio'].includes(field.type)),
    [fields],
  )
  const dateOptions = useMemo(
    () => fields.filter((field) => field.status === 1 && ['date', 'datetime'].includes(field.type)),
    [fields],
  )
  const views = catalog?.views || []
  const defaultView = catalog?.default_view
  const activeView =
    views.find((view) => view.id === activeViewId) || (activeViewId === 0 ? defaultView : undefined)

  useEffect(() => {
    if (mode !== 'admin') return
    void fetchRoles()
      .then((result) => {
        setRoles(
          (result.list || [])
            .filter((role) => role.status === 1)
            .map((role) => ({ value: role.id, label: `${role.name}（${role.code}）` })),
        )
      })
      .catch((error) => message.error(errorMessage(error, '加载角色失败')))
  }, [message, mode])

  useEffect(() => {
    if (!catalog || activeViewId === 0) return
    if (catalog.views.some((view) => view.id === activeViewId)) return
    onActiveViewChange?.(0)
  }, [activeViewId, catalog, onActiveViewChange])

  const reloadCatalog = async (selectViewId?: number) => {
    const next =
      mode === 'admin'
        ? await fetchAdminEntityViews(entityId)
        : await fetchEntityViews(entityId)
    onCatalogChange(next)
    if (selectViewId != null) {
      const resolved =
        selectViewId === 0 || next.views.some((view) => view.id === selectViewId)
          ? selectViewId
          : 0
      onActiveViewChange?.(resolved)
    }
  }

  const refreshCatalogAfterWrite = async (
    selectViewId?: number,
    warning = '视图目录刷新失败，请稍后重试',
  ) => {
    try {
      await reloadCatalog(selectViewId)
    } catch (error) {
      message.warning(errorMessage(error, warning))
    }
  }

  const openNew = () => {
    const source = activeView || defaultView
    setEditingId(0)
    setDraft(
      source
        ? draftFromView(source, mode)
        : {
            name: '',
            viewType: 'list',
            scope: mode === 'admin' ? 'shared' : 'personal',
            config: emptyConfig(fields),
            roleIds: [],
            isDefault: false,
          },
    )
    if (source) setDraft((current) => (current ? { ...current, name: '' } : current))
    setEditorOpen(true)
  }

  const openEdit = () => {
    if (!activeView || activeView.id === 0) return
    setEditingId(activeView.id)
    setDraft({
      name: activeView.name,
      viewType: activeView.view_type,
      scope: activeView.scope === 'shared' ? 'shared' : 'personal',
      config: cloneConfig(activeView.config_json),
      roleIds: [...(activeView.role_ids || [])],
      isDefault: activeView.is_default,
      expectedUpdateTime: activeView.update_time,
    })
    setEditorOpen(true)
  }

  const save = async () => {
    if (!draft || !draft.name.trim()) {
      message.warning('请输入视图名称')
      return
    }
    if (draft.viewType === 'kanban' && !draft.config.kanban?.field) {
      message.warning('请选择看板分列字段')
      return
    }
    if (draft.viewType === 'calendar' && !draft.config.calendar?.date_field) {
      message.warning('请选择日历日期字段')
      return
    }
    const payload: EntityViewInputDTO = {
      name: draft.name.trim(),
      scope: mode === 'admin' ? 'shared' : 'personal',
      view_type: draft.viewType,
      config_json: draft.config,
      role_ids: mode === 'admin' ? draft.roleIds : undefined,
      is_default: draft.isDefault,
      expected_update_time: editingId > 0 ? draft.expectedUpdateTime : undefined,
    }
    setSaving(true)
    let saved: EntityViewDTO
    try {
      saved =
        mode === 'admin'
          ? editingId > 0
            ? await updateAdminEntityView(entityId, editingId, payload)
            : await createAdminEntityView(entityId, payload)
          : editingId > 0
            ? await updateEntityView(entityId, editingId, payload)
            : await createEntityView(entityId, payload)
    } catch (error) {
      message.error(errorMessage(error, '保存视图失败'))
      setSaving(false)
      return
    }
    setEditorOpen(false)
    message.success(editingId > 0 ? '视图已更新' : '视图已创建')
    await refreshCatalogAfterWrite(saved.id, '视图已保存，但刷新视图目录失败')
    setSaving(false)
  }

  const cloneActive = async () => {
    if (!activeView || activeView.id === 0) return
    let saved: EntityViewDTO
    try {
      saved =
        mode === 'admin'
          ? await cloneAdminEntityView(entityId, activeView.id)
          : await cloneEntityView(entityId, activeView.id)
    } catch (error) {
      message.error(errorMessage(error, '复制视图失败'))
      return
    }
    await refreshCatalogAfterWrite(saved.id, '视图已复制，但刷新视图目录失败')
    message.success('视图已复制，原角色授权未继承')
  }

  const removeActive = async () => {
    if (!activeView || activeView.id === 0) return
    try {
      if (mode === 'admin') {
        await deleteAdminEntityView(entityId, activeView.id)
      } else {
        await deleteEntityView(entityId, activeView.id)
      }
    } catch (error) {
      message.error(errorMessage(error, '删除视图失败'))
      return
    }
    await refreshCatalogAfterWrite(0, '视图已删除，但刷新视图目录失败')
    message.success('视图已删除')
  }

  const makeDefault = async () => {
    if (!activeView || activeView.id === 0) return
    try {
      if (mode === 'admin') {
        await setDefaultAdminEntityView(entityId, activeView.id, activeView.update_time)
      } else {
        await setDefaultEntityView(entityId, activeView.id, activeView.update_time)
      }
    } catch (error) {
      message.error(errorMessage(error, '设置默认视图失败'))
      return
    }
    await refreshCatalogAfterWrite(activeView.id, '默认视图已更新，但刷新视图目录失败')
    message.success('已设为默认打开视图')
  }

  const updateConfig = (patch: Partial<EntityViewConfigDTO>) => {
    setDraft((current) =>
      current ? { ...current, config: { ...current.config, ...patch } } : current,
    )
  }

  const updateGroup = (groupIndex: number, patch: Partial<EntityViewFilterGroupDTO>) => {
    if (!draft) return
    updateConfig({
      filter_groups: (draft.config.filter_groups || []).map((group, index) =>
        index === groupIndex ? { ...group, ...patch } : group,
      ),
    })
  }

  const updateFilter = (
    groupIndex: number,
    filterIndex: number,
    patch: Partial<EntityViewFilterDTO>,
  ) => {
    if (!draft) return
    const groups = draft.config.filter_groups || []
    updateConfig({
      filter_groups: groups.map((group, index) =>
        index !== groupIndex
          ? group
          : {
              ...group,
              filters: group.filters.map((filter, itemIndex) =>
                itemIndex === filterIndex ? { ...filter, ...patch } : filter,
              ),
            },
      ),
    })
  }

  const addGroup = () => {
    if (!draft) return
    updateConfig({
      filter_groups: [
        ...(draft.config.filter_groups || []),
        {
          logic: 'and',
          filters: [{ field: fieldOptions[0]?.value || 'title', operator: 'eq', value: '' }],
        },
      ],
    })
  }

  const toolbar = (
    <Space wrap size={8}>
      {(display === 'toolbar' || display === 'panel') && (
        <Select
          aria-label="切换视图"
          style={{ minWidth: 160 }}
          value={activeView?.id ?? 0}
          options={[
            { value: 0, label: '默认视图' },
            ...views.map((view) => ({
              value: view.id,
              label: `${view.name}${view.is_default ? '（默认）' : ''}${
                view.available ? '' : '（不可用）'
              }`,
            })),
          ]}
          onChange={(value) => onActiveViewChange?.(value)}
        />
      )}
      <Button size={display === 'toolbar' ? 'small' : 'middle'} onClick={openNew}>
        新建视图
      </Button>
      {activeView?.id ? (
        <>
          {activeView.can_clone && (
            <Button size={display === 'toolbar' ? 'small' : 'middle'} onClick={() => void cloneActive()}>
              复制
            </Button>
          )}
          {activeView.can_edit && (
            <Button size={display === 'toolbar' ? 'small' : 'middle'} onClick={openEdit}>
              编辑
            </Button>
          )}
          {!activeView.is_default && (activeView.scope === 'personal' || mode === 'admin') && (
            <Button size={display === 'toolbar' ? 'small' : 'middle'} onClick={() => void makeDefault()}>
              设为默认
            </Button>
          )}
          {activeView.can_delete && (
            <Popconfirm title="确定删除该视图？" onConfirm={() => void removeActive()}>
              <Button size={display === 'toolbar' ? 'small' : 'middle'} danger>
                删除
              </Button>
            </Popconfirm>
          )}
        </>
      ) : null}
    </Space>
  )

  return (
    <>
      {display === 'panel' ? (
        <section className="v-panel" style={{ marginBottom: 12 }}>
          <div className="v-panel-head">
            <span>自定义视图</span>
            <span className="v-meta" style={{ fontWeight: 400 }}>
              列表布局作为默认视图；共享视图按角色授权，复制不继承原授权
            </span>
          </div>
          <Space direction="vertical" style={{ width: '100%' }} size={10}>
            {activeView && (
              <Space wrap>
                <strong>{activeView.name}</strong>
                <Tag>{activeView.view_type === 'list' ? '列表' : activeView.view_type === 'kanban' ? '看板' : '日历'}</Tag>
                {activeView.is_default && <Tag color="blue">默认打开</Tag>}
                {activeView.scope === 'shared' && (
                  <Tag color="purple">{activeView.role_ids.length > 0 ? `${activeView.role_ids.length} 个授权角色` : '尚未授权'}</Tag>
                )}
                {!activeView.available && <Tag color="red">不可用</Tag>}
              </Space>
            )}
            {activeView && !activeView.available && (
              <Alert
                type="warning"
                showIcon
                message="视图当前不可用"
                description={
                  <Space direction="vertical" size={4} style={{ width: '100%' }}>
                    {(activeView.issues.length > 0
                      ? activeView.issues
                      : ['视图引用已停用或无权限的字段，未自动取消配置。']
                    ).map((issue) => (
                      <span key={issue}>{issue}</span>
                    ))}
                    {activeView.scope === 'shared' && mode === 'runtime' && (
                      <span>请联系管理员修复该共享视图。</span>
                    )}
                  </Space>
                }
                action={
                  activeView.can_edit ? (
                    <Button size="small" onClick={openEdit}>
                      修复视图
                    </Button>
                  ) : undefined
                }
              />
            )}
            {toolbar}
          </Space>
        </section>
      ) : (
        toolbar
      )}

      <Drawer
        title={editingId > 0 ? '编辑视图' : '新建视图'}
        width={720}
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        destroyOnHidden
        extra={
          <Button type="primary" loading={saving} onClick={() => void save()}>
            保存视图
          </Button>
        }
      >
        {draft && (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <label className="v-field">
              <span className="v-label">视图名称</span>
              <Input
                aria-label="视图名称"
                maxLength={128}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <label className="v-field">
              <span className="v-label">展示与默认打开方式</span>
              <Select
                aria-label="视图类型"
                value={draft.viewType}
                options={VIEW_TYPES}
                onChange={(viewType: EntityViewType) => {
                  const config = { ...draft.config }
                  if (viewType === 'kanban' && !config.kanban?.field) {
                    config.kanban = { field: singleOptions[0]?.field || '' }
                  }
                  if (viewType === 'calendar' && !config.calendar?.date_field) {
                    config.calendar = { date_field: dateOptions[0]?.field || '' }
                  }
                  setDraft({ ...draft, viewType, config })
                }}
              />
            </label>
            {draft.viewType === 'kanban' && (
              <label className="v-field">
                <span className="v-label">看板分列字段</span>
                <Select
                  aria-label="看板分列字段"
                  value={draft.config.kanban?.field || undefined}
                  options={singleOptions.map((field) => ({
                    value: field.field,
                    label: `${field.label}（${field.field}）`,
                  }))}
                  onChange={(field) => updateConfig({ kanban: { field } })}
                />
              </label>
            )}
            {draft.viewType === 'calendar' && (
              <label className="v-field">
                <span className="v-label">日历日期字段</span>
                <Select
                  aria-label="日历日期字段"
                  value={draft.config.calendar?.date_field || undefined}
                  options={dateOptions.map((field) => ({
                    value: field.field,
                    label: `${field.label}（${field.field}）`,
                  }))}
                  onChange={(dateField) => updateConfig({ calendar: { date_field: dateField } })}
                />
              </label>
            )}
            <label className="v-field">
              <span className="v-label">显示字段</span>
              <Select
                aria-label="显示字段"
                mode="multiple"
                value={draft.config.fields}
                options={fieldOptions}
                onChange={(selected) => updateConfig({ fields: selected })}
              />
            </label>
            <label className="v-field">
              <span className="v-label">分组字段</span>
              <Select
                aria-label="分组字段"
                mode="multiple"
                value={draft.config.group_by || []}
                options={fieldOptions}
                onChange={(selected) => updateConfig({ group_by: selected })}
              />
            </label>

            <section>
              <div className="v-panel-head" style={{ padding: 0 }}>
                <strong>排序</strong>
                <Button
                  size="small"
                  onClick={() =>
                    updateConfig({
                      sorts: [
                        ...(draft.config.sorts || []),
                        { field: fieldOptions[0]?.value || 'title', direction: 'asc' },
                      ],
                    })
                  }
                >
                  添加排序
                </Button>
              </div>
              {(draft.config.sorts || []).map((item, index) => (
                <Space key={`${item.field}-${index}`} wrap style={{ marginTop: 8 }}>
                  <Select
                    aria-label={`排序字段${index + 1}`}
                    style={{ width: 240 }}
                    value={item.field}
                    options={fieldOptions}
                    onChange={(field) =>
                      updateConfig({
                        sorts: (draft.config.sorts || []).map((current, currentIndex) =>
                          currentIndex === index ? { ...current, field } : current,
                        ),
                      })
                    }
                  />
                  <Select
                    aria-label={`排序方向${index + 1}`}
                    style={{ width: 100 }}
                    value={item.direction}
                    options={[
                      { value: 'asc', label: '升序' },
                      { value: 'desc', label: '降序' },
                    ]}
                    onChange={(direction) =>
                      updateConfig({
                        sorts: (draft.config.sorts || []).map((current, currentIndex) =>
                          currentIndex === index ? { ...current, direction } : current,
                        ),
                      })
                    }
                  />
                  <Button
                    danger
                    size="small"
                    onClick={() =>
                      updateConfig({
                        sorts: (draft.config.sorts || []).filter((_, currentIndex) => currentIndex !== index),
                      })
                    }
                  >
                    移除
                  </Button>
                </Space>
              ))}
            </section>

            <section>
              <div className="v-panel-head" style={{ padding: 0 }}>
                <strong>筛选组</strong>
                <Button size="small" onClick={addGroup}>
                  添加筛选组
                </Button>
              </div>
              <p className="v-meta">筛选组之间取交集；组内所有条件或任一条件按组逻辑执行。</p>
              {(draft.config.filter_groups || []).map((group, groupIndex) => (
                <div
                  key={groupIndex}
                  style={{
                    border: '1px solid var(--c-border)',
                    borderRadius: 8,
                    padding: 12,
                    marginTop: 10,
                  }}
                >
                  <Space wrap>
                    <Select
                      aria-label={`筛选组${groupIndex + 1}逻辑`}
                      value={group.logic}
                      options={[
                        { value: 'and', label: '全部满足' },
                        { value: 'or', label: '任一满足' },
                      ]}
                      onChange={(logic) => updateGroup(groupIndex, { logic })}
                    />
                    <Button
                      size="small"
                      onClick={() =>
                        updateGroup(groupIndex, {
                          filters: [
                            ...group.filters,
                            { field: fieldOptions[0]?.value || 'title', operator: 'eq', value: '' },
                          ],
                        })
                      }
                    >
                      添加条件
                    </Button>
                    <Button
                      danger
                      size="small"
                      onClick={() =>
                        updateConfig({
                          filter_groups: (draft.config.filter_groups || []).filter(
                            (_, currentIndex) => currentIndex !== groupIndex,
                          ),
                        })
                      }
                    >
                      删除组
                    </Button>
                  </Space>
                  {group.filters.map((filter, filterIndex) => (
                    <Space key={filterIndex} wrap style={{ marginTop: 8 }}>
                      <Select
                        aria-label={`筛选字段${groupIndex + 1}-${filterIndex + 1}`}
                        style={{ width: 190 }}
                        value={filter.field}
                        options={fieldOptions}
                        onChange={(field) =>
                          updateFilter(groupIndex, filterIndex, { field })
                        }
                      />
                      <Select
                        aria-label={`筛选操作${groupIndex + 1}-${filterIndex + 1}`}
                        style={{ width: 130 }}
                        value={filter.operator}
                        options={FILTER_OPERATORS}
                        onChange={(operator) =>
                          updateFilter(groupIndex, filterIndex, {
                            operator,
                            value: undefined,
                            values: undefined,
                            from: undefined,
                            to: undefined,
                          })
                        }
                      />
                      {filter.operator === 'between' ? (
                        <>
                          <Input
                            aria-label={`筛选起始值${groupIndex + 1}-${filterIndex + 1}`}
                            placeholder="起始值"
                            style={{ width: 120 }}
                            value={stringValue(filter.from)}
                            onChange={(event) =>
                              updateFilter(groupIndex, filterIndex, { from: event.target.value })
                            }
                          />
                          <Input
                            aria-label={`筛选结束值${groupIndex + 1}-${filterIndex + 1}`}
                            placeholder="结束值"
                            style={{ width: 120 }}
                            value={stringValue(filter.to)}
                            onChange={(event) =>
                              updateFilter(groupIndex, filterIndex, { to: event.target.value })
                            }
                          />
                        </>
                      ) : filter.operator === 'in' || filter.operator === 'not_in' ? (
                        <Input
                          aria-label={`候选值${groupIndex + 1}-${filterIndex + 1}`}
                          placeholder="多个值用逗号分隔"
                          style={{ width: 190 }}
                          value={stringValue(filter.values)}
                          onChange={(event) =>
                            updateFilter(groupIndex, filterIndex, {
                              values: event.target.value
                                .split(',')
                                .map((value) => value.trim())
                                .filter(Boolean),
                            })
                          }
                        />
                      ) : !['is_empty', 'is_not_empty'].includes(filter.operator) ? (
                        <Input
                          aria-label={`筛选值${groupIndex + 1}-${filterIndex + 1}`}
                          placeholder="筛选值"
                          style={{ width: 150 }}
                          value={stringValue(filter.value)}
                          onChange={(event) =>
                            updateFilter(groupIndex, filterIndex, { value: event.target.value })
                          }
                        />
                      ) : null}
                      <Button
                        danger
                        size="small"
                        onClick={() =>
                          updateGroup(groupIndex, {
                            filters: group.filters.filter(
                              (_, currentIndex) => currentIndex !== filterIndex,
                            ),
                          })
                        }
                      >
                        移除
                      </Button>
                    </Space>
                  ))}
                </div>
              ))}
            </section>

            <Space direction="vertical">
              <Space>
                <Switch
                  aria-label="默认打开"
                  checked={draft.isDefault}
                  onChange={(isDefault) => setDraft({ ...draft, isDefault })}
                />
                <span>设为默认打开视图</span>
              </Space>
              {mode === 'admin' && (
                <label className="v-field">
                  <span className="v-label">授权角色</span>
                  <Select
                    aria-label="授权角色"
                    mode="multiple"
                    value={draft.roleIds}
                    options={roles}
                    placeholder="未选择时仅管理员可见"
                    onChange={(roleIds) => setDraft({ ...draft, roleIds })}
                  />
                  <span className="v-meta">
                    共享视图读取时仍会重新校验实体菜单、记录范围和字段权限。
                  </span>
                </label>
              )}
            </Space>
            {mode === 'admin' && draft.roleIds.length === 0 && (
              <Alert
                type="info"
                showIcon
                message="尚未授权普通角色，此共享视图目前仅管理员可见。"
              />
            )}
          </Space>
        )}
      </Drawer>
    </>
  )
}
