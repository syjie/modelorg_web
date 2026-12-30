import type { EntityLayoutDTO, LayoutFieldDTO } from '../api/entity'

/** 仅将显式 fields 数组视为已配置，空对象或 null 表示沿用运行时默认字段。 */
export function configuredLayoutFields(
  layout?: Pick<EntityLayoutDTO, 'schema_json'> | null,
): LayoutFieldDTO[] | null {
  const fields = layout?.schema_json?.fields
  return Array.isArray(fields) ? fields : null
}

/** 布局是否有人工配置过字段；主动隐藏全部与从未配置必须分开。 */
export function isEntityLayoutConfigured(
  layout?: Pick<EntityLayoutDTO, 'schema_json'> | null,
): boolean {
  return configuredLayoutFields(layout) !== null
}
