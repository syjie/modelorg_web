import type {
  EntityDetailDTO,
  EntityFieldPermission,
  EntityLayoutDTO,
  EntityRolePermission,
} from '../api/entity'
import type { DesignIssue } from '../api/design'

interface EntityLocalPermissionDraft {
  field_acl_enabled: boolean
  acls: EntityRolePermission[]
  field_permissions: EntityFieldPermission[]
}

/** 前端编辑期的轻量实体检查；只报告无需服务端数据即可证明的问题。 */
export function collectEntityLocalIssues(
  detail: EntityDetailDTO,
  layouts: EntityLayoutDTO[],
  permissions?: EntityLocalPermissionDraft,
): DesignIssue[] {
  const issues: DesignIssue[] = []
  const entityName = detail.entity.name.trim()
  if (!entityName) {
    issues.push({
      rule: 'local.entity.name_required',
      severity: 'error',
      step: 'base',
      entity_id: detail.entity.id,
      path: 'entity.name',
      message: '实体名称不能为空',
    })
  }
  const enabled = new Set(
    detail.fields.filter((field) => field.status === 1).map((field) => field.field),
  )
  enabled.add('title')
  if (
    detail.entity.title_field &&
    detail.entity.title_field !== 'title' &&
    !enabled.has(detail.entity.title_field)
  ) {
    issues.push({
      rule: 'local.entity.title_field_invalid',
      severity: 'error',
      step: 'base',
      entity_id: detail.entity.id,
      field: detail.entity.title_field,
      path: 'entity.title_field',
      message: '标题字段不存在或已停用',
    })
  }
  const fieldCodes = new Map<string, number>()
  for (const field of detail.fields) {
    const code = field.field.trim()
    const label = field.label.trim()
    if (!code || !label) {
      issues.push({
        rule: 'local.field.metadata_required',
        severity: 'error',
        step: 'fields',
        entity_id: detail.entity.id,
        field_id: field.id,
        field: code,
        path: `fields.${code || field.id}`,
        message: '字段编码和名称均不能为空',
      })
    }
    if (code) fieldCodes.set(code, (fieldCodes.get(code) || 0) + 1)
  }
  for (const [field, count] of fieldCodes) {
    if (count > 1) {
      issues.push({
        rule: 'local.field.code_duplicate',
        severity: 'error',
        step: 'fields',
        entity_id: detail.entity.id,
        field,
        path: `fields.${field}`,
        message: `字段编码 ${field} 重复`,
      })
    }
  }
  for (const layout of layouts) {
    const fields = layout.schema_json?.fields
    if (!Array.isArray(fields)) continue
    const seen = new Set<string>()
    const duplicateReported = new Set<string>()
    for (const item of fields) {
      if (seen.has(item.field) && !duplicateReported.has(item.field)) {
        issues.push({
          rule: 'local.layout.field_duplicate',
          severity: 'error',
          step: 'layout',
          entity_id: detail.entity.id,
          layout_type: layout.layout_type,
          field: item.field,
          path: `layouts.${layout.layout_type}.fields.${item.field}`,
          message: `布局重复绑定字段 ${item.field}`,
        })
        duplicateReported.add(item.field)
      }
      seen.add(item.field)
      if (!enabled.has(item.field)) {
        issues.push({
          rule: 'local.layout.field_unavailable',
          severity: 'error',
          step: 'layout',
          entity_id: detail.entity.id,
          layout_type: layout.layout_type,
          field: item.field,
          path: `layouts.${layout.layout_type}.fields.${item.field}`,
          message: `布局绑定了不存在或已停用的字段 ${item.field}`,
        })
      }
    }
  }
  if (permissions?.field_acl_enabled) {
    const operation = new Map(
      permissions.acls.map((item) => [
        item.role_id,
        item.can_view || item.can_create || item.can_edit,
      ]),
    )
    for (const permission of permissions.field_permissions) {
      if (
        permission.access !== 'hidden' &&
        operation.get(permission.role_id) === false
      ) {
        issues.push({
          rule: 'local.permission.contradiction',
          severity: 'error',
          step: 'permissions',
          entity_id: detail.entity.id,
          field: permission.field,
          path: `field_permissions.${permission.role_id}:${permission.field_id}`,
          message: '角色没有实体操作权限，不能授予字段访问权限',
        })
      }
    }
  }
  return issues
}
