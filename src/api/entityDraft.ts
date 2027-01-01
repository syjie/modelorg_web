import http from './http'
import type { DesignCheckResult } from './design'
import type { EntityDetailDTO } from './entity'

export type DraftDesign = EntityDetailDTO & {
  field_acls: { entity_id: number; role_id: number; field_id: number; access: string }[]
  unique_rules: Record<string, unknown>[]
  owned_subtables?: OwnedSubtableDraft[]
}
export interface OwnedSubtableDraft {
  field_id: number
  entity_id: number
  revision: number
  design: DraftDesign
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
  owned_subtables?: Array<{ entity_id: number; name: string; plan: DesignPlan }>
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

export const getEntityDraft = (id: number): Promise<EntityDraft | null> =>
  http.get('/admin/entities/' + id + '/draft')

export const deleteInitialEntity = (id: number, revision: number): Promise<{ deleted: boolean }> =>
  http.delete('/admin/entities/' + id + '/draft', { params: { expected_revision: revision } })

export const fetchDraftCandidates = (draft: EntityDraft, relationId: number, keyword: string, page = 1, ownedChildId?: number, identityUID?: number): Promise<import('./entity').RelationCandidatePageDTO> =>
  http.get('/admin/entities/' + draft.entity_id + '/draft/relations/' + relationId + '/candidates', {
    params: { expected_revision: draft.revision, keyword, page, limit: 50, owned_child_id: ownedChildId, identity_uid: identityUID },
  })

export interface DraftSimulationResult {
  values: Record<string, unknown>
  validation: DesignCheckResult
  fixed_time: string
  detail_field_access: Record<number, Record<string, 'hidden' | 'read' | 'edit'>>
  detail_can_create: Record<number, boolean>
  field_access: Record<string, 'hidden' | 'read' | 'edit'>
  can_create: boolean
  identity_uid: number
}

export const simulateEntityDraft = (
  draft: EntityDraft, sample: Record<string, unknown>, details: import('./entity').MasterDetailChange[], fixedTime?: string, identityUID?: number, permissionsOnly = false,
): Promise<DraftSimulationResult> => http.post('/admin/entities/' + draft.entity_id + '/draft/simulate', {
  expected_revision: draft.revision, sample, details, fixed_time: fixedTime, identity_uid: identityUID, permissions_only: permissionsOnly,
})

export const discardEntityRevision = (draft: EntityDraft): Promise<EntityDraft> =>
  http.post('/admin/entities/' + draft.entity_id + '/draft/discard', { expected_revision: draft.revision })

export const copySavedEntityDesign = (id: number, data: { name: string; api_name: string }): Promise<import('./entity').EntityDTO> =>
  http.post('/admin/entities/' + id + '/draft/copy', data)
