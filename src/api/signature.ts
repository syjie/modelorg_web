import http from './http'

export interface SignaturePoint { x: number; y: number }
export type SignatureStrokes = SignaturePoint[][]
export type SignatureIntent = { request_id: string; source: 'drawn'; strokes: SignatureStrokes }
  | { request_id: string; source: 'stored'; stored_revision: number }
export interface PersonalSignature { revision: number; active: boolean; image?: string; update_time: string }
export interface RecordSignature { id: number; signer_uid: number; source: string; signed_at: string; image: string }

export const fetchPersonalSignature = () => http.get('/auth/signature') as Promise<PersonalSignature>
export const savePersonalSignature = (expected_revision: number, strokes: SignatureStrokes) =>
  http.put('/auth/signature', { expected_revision, strokes }) as Promise<PersonalSignature>
export const deletePersonalSignature = (expected_revision: number) =>
  http.delete('/auth/signature', { params: { expected_revision } }) as Promise<PersonalSignature>
export const fetchRecordSignature = (id: number, instanceId?: number) => http.get('/signatures/' + id, { params: { instance_id: instanceId } }) as Promise<RecordSignature>
