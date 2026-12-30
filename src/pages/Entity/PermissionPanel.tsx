import { useCallback, useEffect, useState } from 'react'
import { Alert, App, Button, Checkbox, Select, Space, Switch, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type {
  EffectiveEntityPermission,
  EntityFieldPermission,
  EntityPermissionImpact,
  EntityPermissionsDTO,
  EntityRolePermission,
  SaveEntityPermissionsPayload,
} from '../../api/entity'
import {
  fetchEffectiveEntityPermission,
  fetchEntityPermissions,
  saveEntityPermissions,
} from '../../api/entity'
import { fetchUsers } from '../../api/system'
import type { UserOption } from '../../api/system'
import Icon from '../../components/icons'

interface PermissionPanelProps {
  entityId: number
  onChanged: () => void
  onDraftChange?: (draft: EntityPermissionDraft) => void
  focusRoleId?: number
  focusField?: string
  focusFieldId?: number
}

export type EntityPermissionDraft = Pick<
  SaveEntityPermissionsPayload,
  'field_acl_enabled' | 'acls' | 'field_permissions'
>

const ACCESS_OPTIONS: Array<{
  value: EntityFieldPermission['access']
  label: string
}> = [
  { value: 'hidden', label: '隐藏' },
  { value: 'read', label: '只读' },
  { value: 'edit', label: '可编辑' },
]

const accessKey = (roleId: number, fieldId: number) => `${roleId}:${fieldId}`

function buildPermissionDraft(
  permissions: EntityPermissionsDTO,
  acls: EntityRolePermission[],
  fieldEnabled: boolean,
  fieldAccess: Record<string, EntityFieldPermission['access']>,
): EntityPermissionDraft {
  const enabled = fieldEnabled && acls.length > 0
  return {
    field_acl_enabled: enabled,
    acls,
    field_permissions: permissions.fields.flatMap((field) =>
      acls.map((acl) => ({
        role_id: acl.role_id,
        field_id: field.field_id,
        field: field.field,
        access: fieldAccess[accessKey(acl.role_id, field.field_id)] || 'hidden',
      })),
    ),
  }
}

/** 实体权限页：配置角色操作授权、记录范围沿用实体模式，并管理字段访问上限。 */
export default function PermissionPanel({
  entityId,
  onChanged,
  onDraftChange,
  focusRoleId,
  focusField,
  focusFieldId,
}: PermissionPanelProps) {
  const { message, modal } = App.useApp()
  const [permissions, setPermissions] = useState<EntityPermissionsDTO | null>(null)
  const [acls, setAcls] = useState<EntityRolePermission[]>([])
  const [fieldEnabled, setFieldEnabled] = useState(false)
  const [fieldAccess, setFieldAccess] = useState<Record<string, EntityFieldPermission['access']>>({})
  const [fieldPage, setFieldPage] = useState(1)
  const [impact, setImpact] = useState<EntityPermissionImpact[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [users, setUsers] = useState<UserOption[]>([])
  const [effectiveTargetType, setEffectiveTargetType] = useState<'user' | 'role'>('user')
  const [effectiveUserId, setEffectiveUserId] = useState<number>()
  const [effectiveRoleId, setEffectiveRoleId] = useState<number>()
  const [effectiveOperation, setEffectiveOperation] = useState<EffectiveEntityPermission['operation']>('can_view')
  const [effectiveScope, setEffectiveScope] = useState('all')
  const [effective, setEffective] = useState<EffectiveEntityPermission | null>(null)
  const [effectiveLoading, setEffectiveLoading] = useState(false)

  const applyPermissions = useCallback((result: EntityPermissionsDTO) => {
    setPermissions(result)
    setAcls(result.acls.map((item) => ({ ...item })))
    setFieldEnabled(result.field_acl_enabled && result.acls.length > 0)
    setImpact(result.impact || [])
    const next: Record<string, EntityFieldPermission['access']> = {}
    result.field_permissions.forEach((item) => {
      next[accessKey(item.role_id, item.field_id)] = item.access
    })
    setFieldAccess(next)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      applyPermissions(await fetchEntityPermissions(entityId))
    } catch (error) {
      message.error(error instanceof Error ? error.message : '加载权限配置失败')
    } finally {
      setLoading(false)
    }
  }, [applyPermissions, entityId, message])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!permissions) return
    onDraftChange?.(
      buildPermissionDraft(permissions, acls, fieldEnabled, fieldAccess),
    )
  }, [acls, fieldAccess, fieldEnabled, onDraftChange, permissions])

  const targetFieldId = focusFieldId || permissions?.fields.find(field => field.field === focusField)?.field_id
  useEffect(() => {
    if (!permissions || !targetFieldId) return
    const index = permissions.fields.findIndex(field => field.field_id === targetFieldId)
    if (index >= 0) setFieldPage(Math.floor(index / 20) + 1)
  }, [permissions, targetFieldId, focusRoleId])

  useEffect(() => {
    if (!permissions || (!focusRoleId && !targetFieldId)) return
    const frame = window.requestAnimationFrame(() => {
      const roleRow = focusRoleId
        ? document.querySelector<HTMLElement>(
            `.permission-role-table tr[data-row-key="${focusRoleId}"]`,
          )
        : undefined
      const fieldRow = targetFieldId
        ? document.querySelector<HTMLElement>(
            `.permission-field-table tr[data-row-key="${targetFieldId}"]`,
          )
        : undefined
      if (targetFieldId && !fieldRow) return
      const cell = fieldRow && focusRoleId
        ? fieldRow.querySelector<HTMLElement>(`[data-role-id="${focusRoleId}"]`)
        : undefined
      for (const target of [roleRow, fieldRow, cell]) {
        if (!target) continue
        target.classList.add('is-reference-focus')
        window.setTimeout(() => target.classList.remove('is-reference-focus'), 1600)
      }
      const target = cell || fieldRow || roleRow
      if (!target) return
      target.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      target.tabIndex = -1
      const focusable = fieldRow && focusRoleId && !cell ? null : target.querySelector<HTMLElement>(
        'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (focusable) focusable.focus()
      else target.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [fieldPage, targetFieldId, focusRoleId, loading, permissions])

  if (!permissions) {
    return (
      <div className="state-demo">
        <Icon name="progress_activity" size={22} />
        <p>{loading ? '正在加载权限配置…' : '权限配置不可用'}</p>
      </div>
    )
  }

  const roleIds = new Set(acls.map((item) => item.role_id))
  const roleColumns: ColumnsType<EntityRolePermission> = [
    {
      title: '角色',
      dataIndex: 'role_name',
      width: 180,
      render: (_, row) => (
        <span>
          {row.role_name || `角色 #${row.role_id}`}
          {!roleIds.has(row.role_id) && <Tag style={{ marginLeft: 8 }}>未配置</Tag>}
        </span>
      ),
    },
    ...(['can_view', 'can_create', 'can_edit', 'can_delete'] as const).map((key) => ({
      title: {
        can_view: '查看',
        can_create: '新增',
        can_edit: '修改',
        can_delete: '删除',
      }[key],
      dataIndex: key,
      width: 96,
      render: (value: boolean, row: EntityRolePermission) => (
        <Checkbox
          checked={value}
          onChange={(event) => {
            const exists = acls.some((item) => item.role_id === row.role_id)
            if (!exists) {
              setAcls((current) => [
                ...current,
                {
                  role_id: row.role_id,
                  role_name: row.role_name,
                  can_view: key === 'can_view',
                  can_create: false,
                  can_edit: false,
                  can_delete: false,
                  [key]: event.target.checked,
                },
              ])
              return
            }
            setAcls((current) =>
              current.map((item) =>
                item.role_id === row.role_id
                  ? { ...item, [key]: event.target.checked }
                  : item,
              ),
            )
          }}
        />
      ),
    })),
    {
      title: '操作',
      width: 110,
      render: (_, row) =>
        roleIds.has(row.role_id) ? (
          <Button
            type="link"
            size="small"
            onClick={() => {
              const removesLastAcl =
                acls.length === 1 && acls[0].role_id === row.role_id
              setAcls((current) => current.filter((item) => item.role_id !== row.role_id))
              setFieldAccess((current) => {
                const next = { ...current }
                Object.keys(next)
                  .filter((key) => key.startsWith(`${row.role_id}:`))
                  .forEach((key) => delete next[key])
                return next
              })
              if (removesLastAcl) setFieldEnabled(false)
            }}
          >
            移除限制
          </Button>
        ) : (
          <span className="v-meta">使用全局口径</span>
        ),
    },
  ]

  const fieldRows = permissions.fields.length
    ? permissions.fields
    : []
  const fieldColumns: ColumnsType<EntityFieldPermission> = [
    {
      title: '字段',
      dataIndex: 'field',
      fixed: 'left',
      width: 180,
      render: (_, row) => (
        <div>
          <strong>{row.field}</strong>
          <div className="v-meta">ID {row.field_id}</div>
        </div>
      ),
    },
    ...acls.map((acl) => ({
      title: acl.role_name || `角色 #${acl.role_id}`,
      width: 130,
      render: (_: unknown, row: EntityFieldPermission) => (
        <Select
          data-role-id={acl.role_id}
          size="small"
          style={{ width: 100 }}
          value={fieldAccess[accessKey(acl.role_id, row.field_id)] || 'hidden'}
          options={ACCESS_OPTIONS}
          disabled={!fieldEnabled}
          onChange={(value) =>
            setFieldAccess((current) => ({
              ...current,
              [accessKey(acl.role_id, row.field_id)]: value,
            }))
          }
        />
      ),
    })),
  ]

  const buildPayload = (dryRun = false) => ({
    expected_revision: permissions.design_revision,
    ...buildPermissionDraft(permissions, acls, fieldEnabled, fieldAccess),
    dry_run: dryRun,
  })

  const commit = async () => {
    setSaving(true)
    try {
      const result = await saveEntityPermissions(entityId, buildPayload(false))
      applyPermissions(result)
      message.success('权限配置已保存')
      onChanged()
    } catch (error) {
      message.error(error instanceof Error ? error.message : '保存权限配置失败')
    } finally {
      setSaving(false)
    }
  }

  const save = async () => {
    if (permissions.acls.length > 0 && acls.length === 0) {
      const disablesFieldPolicy =
        permissions.field_acl_enabled && !fieldEnabled
      modal.confirm({
        title: disablesFieldPolicy ? '移除最后一条角色限制并停用字段策略？' : '移除最后一条角色限制？',
        content: disablesFieldPolicy
          ? '无角色 ACL 行表示所有角色沿用不限角色口径。字段策略依赖角色授权，将在同一次保存中停用，避免未授权字段全部默认隐藏。'
          : '无角色 ACL 行表示所有角色沿用不限角色口径，实际访问范围会扩大。',
        okText: disablesFieldPolicy ? '确认移除并停用' : '确认扩大范围',
        cancelText: '返回检查',
        onOk: () => {
          if (fieldEnabled && !permissions.field_acl_enabled) {
            void previewImpactAndSave()
            return
          }
          void commit()
        },
      })
      return
    }
    if (fieldEnabled && !permissions.field_acl_enabled) {
      await previewImpactAndSave()
      return
    }
    await commit()
  }

  const previewImpactAndSave = async () => {
    setSaving(true)
    try {
      const preview = await saveEntityPermissions(entityId, buildPayload(true))
      setImpact(preview.impact || [])
      modal.confirm({
        title: `启用字段策略将影响 ${preview.impact.length} 项`,
        width: 680,
        content: (
          <ImpactList impact={preview.impact} />
        ),
        okText: '确认启用并保存',
        cancelText: '暂不启用',
        onOk: () => commit(),
      })
    } catch (error) {
      message.error(error instanceof Error ? error.message : '生成权限影响预览失败')
    } finally {
      setSaving(false)
    }
  }

  const loadUserOptions = async () => {
    try {
      const result = await fetchUsers()
      setUsers(Array.isArray(result.list) ? result.list : [])
    } catch (error) {
      message.error(error instanceof Error ? error.message : '加载用户失败')
    }
  }

  const loadEffective = async (scope = effectiveScope) => {
    const targetId = effectiveTargetType === 'user' ? effectiveUserId : effectiveRoleId
    if (!targetId) {
      message.warning(effectiveTargetType === 'user' ? '请先选择用户' : '请先选择角色')
      return
    }
    setEffectiveLoading(true)
    try {
      const result = await fetchEffectiveEntityPermission(
        entityId,
        { type: effectiveTargetType, id: targetId },
        effectiveOperation,
        scope,
      )
      setEffective(result)
      setEffectiveScope(result.requested_scope)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '读取有效权限失败')
    } finally {
      setEffectiveLoading(false)
    }
  }

  return (
    <div className="entity-permission-panel">
      <Alert
        type="info"
        showIcon
        message="角色操作权限为空时沿用不限角色口径；删除最后一条 ACL 会扩大访问范围。"
        description="记录范围继续使用实体级本人、本部门或全部，字段策略则取节点权限与实体字段权限的交集。"
      />
      <section className="v-panel">
        <div className="v-panel-head">
          角色操作权限
          <Button type="link" icon={<Icon name="refresh" size={14} />} onClick={() => void load()}>
            重新读取
          </Button>
        </div>
        <Table
          className="permission-role-table"
          rowKey="role_id"
          size="small"
          pagination={false}
          loading={loading}
          dataSource={permissions.roles}
          columns={roleColumns}
        />
      </section>
      <section className="v-panel">
        <div className="v-panel-head">
          <span>
            字段访问上限
            <Tag color={fieldEnabled ? 'orange' : 'default'} style={{ marginLeft: 10 }}>
              {fieldEnabled ? '已启用' : '沿用旧口径'}
            </Tag>
          </span>
          <Switch
            aria-label="启用字段权限策略"
            checked={fieldEnabled}
            disabled={acls.length === 0}
            onChange={(checked) => setFieldEnabled(checked && acls.length > 0)}
          />
        </div>
        {acls.length === 0 && (
          <div className="v-meta" style={{ marginBottom: 10, color: '#b45309' }}>
            字段策略需要至少一条角色操作权限，请先配置角色后再启用。
          </div>
        )}
        {!fieldEnabled && (
          <div className="v-meta" style={{ marginBottom: 10 }}>
            未启用时所有字段沿用旧权限；启用后仅汇总角色授权，未授权字段默认隐藏。
          </div>
        )}
        <Table
          className="permission-field-table"
          rowKey="field_id"
          size="small"
          pagination={{
            pageSize: 20,
            hideOnSinglePage: true,
            current: fieldPage,
            onChange: setFieldPage,
          }}
          dataSource={fieldRows}
          columns={fieldColumns}
          scroll={{ x: Math.max(520, 180 + acls.length * 130) }}
        />
      </section>
      <section className="v-panel">
        <div className="v-panel-head">
          <span>用户权限视角与来源</span>
          <Button size="small" onClick={() => void loadUserOptions()}>
            加载用户
          </Button>
        </div>
        <Space wrap style={{ marginBottom: 12 }}>
          <Select
            style={{ width: 100 }}
            value={effectiveTargetType}
            options={[
              { value: 'user', label: '用户' },
              { value: 'role', label: '角色' },
            ]}
            onChange={(value) => {
              setEffectiveTargetType(value)
              setEffective(null)
            }}
          />
          {effectiveTargetType === 'user' ? (
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="选择用户"
            style={{ width: 220 }}
            value={effectiveUserId}
            options={users.map((user) => ({
              value: user.id,
              label: user.nickname || user.username,
            }))}
            onChange={setEffectiveUserId}
          />
          ) : (
            <Select
              placeholder="选择角色"
              style={{ width: 220 }}
              value={effectiveRoleId}
              options={permissions.roles.map((role) => ({
                value: role.role_id,
                label: role.role_name || `角色 #${role.role_id}`,
              }))}
              onChange={setEffectiveRoleId}
            />
          )}
          <Select
            style={{ width: 130 }}
            value={effectiveOperation}
            options={[
              { value: 'can_view', label: '查看' },
              { value: 'can_create', label: '新增' },
              { value: 'can_edit', label: '修改' },
            ]}
            onChange={(value) => setEffectiveOperation(value)}
          />
          <Button type="primary" loading={effectiveLoading} onClick={() => void loadEffective()}>
            查看最终权限
          </Button>
        </Space>
        {effective && (
          <>
            <Alert
              type={effective.allowed ? 'success' : 'warning'}
              showIcon
              message={`${effective.target_type === 'role' ? effective.role_name : effective.user_name} · ${effective.allowed ? '允许操作' : '不允许操作'}`}
              description={`记录范围：${scopeLabel(effective.record_scope)}；${effective.target_type === 'role' ? '角色无固定用户归属，请切换用户验证实际条数' : `所选归属范围实际可见 ${effective.visible_records} / ${effective.total_records} 条`}。字段权限由实体操作、字段策略和节点权限继续取交集。`}
            />
            <Space wrap style={{ margin: '10px 0' }}>
              <span className="v-meta">验证归属范围</span>
              <Select
                size="small"
                style={{ width: 130 }}
                value={effectiveScope}
                options={[
                  { value: 'own', label: '本人' },
                  { value: 'dept', label: '本部门' },
                  { value: 'all', label: '全部' },
                ]}
                onChange={(value) => {
                  setEffectiveScope(value)
                  void loadEffective(value)
                }}
              />
              <Tag color={effective.scope_allowed ? 'success' : 'error'}>
                {effective.scope_allowed ? '当前实体模式下允许' : '当前实体模式下拒绝'}
              </Tag>
            </Space>
            <Table
              rowKey="field_id"
              size="small"
              pagination={{ pageSize: 20, hideOnSinglePage: true }}
              dataSource={effective.fields}
              columns={[
                {
                  title: '字段',
                  render: (_, row) => (
                    <span>
                      {row.label}
                      <code style={{ marginLeft: 6 }}>{row.field}</code>
                    </span>
                  ),
                },
                {
                  title: '最终状态',
                  dataIndex: 'state',
                  width: 100,
                  render: (value: string) => accessLabel(value),
                },
                {
                  title: '权限来源',
                  dataIndex: 'sources',
                  render: (value: string[]) => value.join('；'),
                },
              ]}
            />
          </>
        )}
      </section>
      <div className="entity-permission-actions">
        <span className="v-meta">
          修订号 {permissions.design_revision}
          {impact.length > 0 ? ` · 上次预演影响 ${impact.length} 项` : ''}
        </span>
        <Button onClick={() => void load()}>重置</Button>
        <Button type="primary" loading={saving} onClick={() => void save()}>
          保存权限
        </Button>
      </div>
    </div>
  )
}

function scopeLabel(scope: string) {
  if (scope === 'private') return '本人'
  if (scope === 'dept') return '本部门'
  return '全部'
}

function accessLabel(access: string) {
  if (access === 'edit') return '可编辑'
  if (access === 'read') return '只读'
  return '隐藏'
}

function ImpactList({ impact }: { impact: EntityPermissionImpact[] }) {
  if (impact.length === 0) {
    return <div>当前角色没有字段权限差异，可安全启用。</div>
  }
  return (
    <div style={{ maxHeight: 320, overflow: 'auto' }}>
      {impact.map((item) => (
        <div key={`${item.role_id}:${item.field_id}`}>
          {item.role_name || `角色 #${item.role_id}`} / {item.field}：
          {item.before} → {item.after}
        </div>
      ))}
    </div>
  )
}
