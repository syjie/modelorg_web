import { Form, Typography, type FormInstance } from 'antd'
import type { EntityFieldDTO, EntityFieldOption } from '../../api/entity'
import type { FormLayoutReference } from '../../utils/process/formLayout'

export function referenceValue(record: Record<string, unknown> | null | undefined, reference: FormLayoutReference) {
  const references = record?.__lookup_references as Record<string, Record<string, unknown>> | undefined
  return references?.[reference.lookup_field]?.[reference.source_field]
}

export function LookupReferenceDisplay({ title, value }: { title: string; value: unknown }) {
  return <div className="lookup-live-reference">
    <Typography.Text type="secondary">{title} · 实时引用</Typography.Text>
    <div>{value == null || value === '' ? '—' : String(value)}</div>
  </div>
}

/** The displayed value comes from the server's current authorized lookup projection. */
export default function LookupLiveReference({ reference, title, form, fields, candidates, record }: {
  reference: FormLayoutReference; title: string; form: FormInstance; fields: EntityFieldDTO[]
  candidates: Record<number, EntityFieldOption[]>; record?: Record<string, unknown> | null
}) {
  const selected = Form.useWatch(reference.lookup_field, form)
  const field = fields.find(item => item.field === reference.lookup_field)
  if (!field || !field.props_json?.reference_fields?.includes(reference.source_field)) return null
  const id = selected ?? form.getFieldValue(reference.lookup_field)
  const matching = candidates[field.id]?.find(option => String(option.value) === String(id))
  const initialID = record?.[reference.lookup_field + '_id'] ?? record?.[reference.lookup_field]
  const value = matching ? matching.record?.[reference.source_field] :
    String(initialID) === String(id) ? referenceValue(record, reference) : undefined
  return <LookupReferenceDisplay title={title} value={value} />
}
