import http from './http'
import type { EntityDraft } from './entityDraft'
import type { EntityFieldOption } from './entity'

export interface OrganizationFieldOption extends EntityFieldOption { group?: string }
export const fetchOrganizationFieldOptions = (entityID: number, fieldID: number): Promise<OrganizationFieldOption[]> =>
  http.get('/entity/' + entityID + '/fields/' + fieldID + '/organization-options')
export const fetchDraftOrganizationFieldOptions = (draft: EntityDraft, fieldID: number, identityUID?: number, childID?: number): Promise<OrganizationFieldOption[]> =>
  http.get('/admin/entities/' + draft.entity_id + '/draft/fields/' + fieldID + '/organization-options', {
    params: { expected_revision: draft.revision, identity_uid: identityUID, child_id: childID },
  })
