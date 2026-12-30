import http from './http'
import type { DesignCheckResult } from './design'
import type { EntityDetailDTO } from './entity'

export type DraftDesign = EntityDetailDTO & {
  field_acls: { entity_id: number; role_id: number; field_id: number; access: string }[]
  unique_rules: Record<string, unknown>[]
}
export interface EntityDraft {
  entity_id: number
  base_version_id: number
  revision: number
  design_json: DraftDesign
  update_uid: number
  update_time: string
  source: string
  review_plan?: DesignPlan
}

export interface EntityVersion {
  id: number
  version_no: number
  source: string
  create_uid: number
  create_time: string
  design_json: DraftDesign
}

export const listEntityVersions = (id: number): Promise<EntityVersion[]> =>
  http.get('/admin/entities/' + id + '/versions')

export const restoreEntityVersion = (draft: EntityDraft, versionId: number): Promise<EntityDraft> =>
  http.post('/admin/entities/' + draft.entity_id + '/versions/' + versionId + '/restore',
    { expected_revision: draft.revision })

export interface DesignVersionRef {
  kind: 'version' | 'draft'
  version_id?: number
  version_no?: number
  revision?: number
  modified_uid: number
  modified_at: string
  source: string
  publish_result: 'draft' | 'baseline' | 'published'
}

export interface DesignCompareItem {
  category: string
  key: string
  label: string
  before: unknown
  after: unknown
  modified_uid: number
  modified_at: string
  source: string
  publish_result: 'draft' | 'baseline' | 'published'
}

export interface DesignComparison {
  left: DesignVersionRef
  right: DesignVersionRef
  items: DesignCompareItem[]
}

export const compareEntityVersions = (id: number, leftVersionId: number, rightVersionId = 0): Promise<DesignComparison> =>
  http.post('/admin/entities/' + id + '/compare', {
    left_version_id: leftVersionId, right_version_id: rightVersionId,
  })

export const openEntityDraft = (id: number): Promise<EntityDraft> => http.post('/admin/entities/' + id + '/draft')
export const saveEntityDraft = (draft: EntityDraft): Promise<EntityDraft> =>
  http.put('/admin/entities/' + draft.entity_id + '/draft', {
    expected_revision: draft.revision, design_json: draft.design_json,
  })

export interface DesignPlan {
  owner_flow_id?: number
  running?: number
  consumers?: Array<{ id: number; name: string; version: number; status: number }> | null
  revision: number
  fingerprint: string
  allowed: boolean
  rows: number
  validation: DesignCheckResult
  ddl: string[]
  changes: Array<{
    modified_uid?: number
    modified_at?: string
    source?: string
    kind: string
    field?: string
    message: string
    blocked: boolean
    impact?: { null_count: number; over_length_count: number; invalid_option_count: number; precision_incompatible_count: number }
  }>
  references: Array<{ field: string; name: string; version?: number; blocking: boolean; path: string }> | null
}

export const previewEntityDraft = (draft: EntityDraft): Promise<DesignPlan> =>
  http.post('/admin/entities/' + draft.entity_id + '/publish', { dry_run: true, expected_revision: draft.revision })

export const publishEntityDraft = (draft: EntityDraft, plan: DesignPlan): Promise<EntityDraft> =>
  http.post('/admin/entities/' + draft.entity_id + '/publish', {
    dry_run: false, expected_revision: plan.revision, fingerprint: plan.fingerprint,
  })

export const importEntityDraft = (draft: EntityDraft, file: File): Promise<EntityDraft> => {
  const body = new FormData()
  body.append('file', file)
  body.append('expected_revision', String(draft.revision))
  return http.post('/admin/entities/' + draft.entity_id + '/draft/import', body)
}
