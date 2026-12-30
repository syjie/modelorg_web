import { useEffect, useState } from 'react'
import { Alert } from 'antd'
import { fetchEntityDetail, type EntityDetailDTO, type MasterDetailChange } from '../../../api/entity'
import MasterDetailEditor from '../../../components/entity/MasterDetailEditor'
import { masterDetailRelationOf } from '../../../utils/masterDetail'
import { errorMessage } from '../../../utils/error'
import { effectiveNodeFieldPermission, nodeFieldPermissions } from '../../../utils/rules/evaluate'
import type { ProcessFlowNode } from '../../../types/process'

export function useDetailSamples() {
  const [samples, setSamples] = useState<Record<number, MasterDetailChange>>({})
  const [revision, setRevision] = useState(0)
  const reset = () => {
    setSamples({})
    setRevision((value) => value + 1)
  }
  const update = (id: number, change: MasterDetailChange | null) => {
    setSamples((current) => {
      if (!change && !current[id]) return current
      const next = { ...current }
      if (change) next[id] = change
      else delete next[id]
      return next
    })
  }
  return { samples, revision, reset, update }
}

export default function DetailSampleEditor({
  entityId, fields, start, onChange,
}: {
  entityId: number
  fields: string[]
  start?: ProcessFlowNode
  onChange: (id: number, change: MasterDetailChange | null) => void
}) {
  const [metadata, setMetadata] = useState<EntityDetailDTO>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    fetchEntityDetail(entityId)
      .then((value) => { if (active) setMetadata(value) })
      .catch((reason) => { if (active) setError(errorMessage(reason, '无法加载明细配置')) })
    return () => { active = false }
  }, [entityId])
  if (error) return <Alert type="error" message={error} />
  if (!metadata) return null
  const permissions = nodeFieldPermissions(start?.nodeProperty ?? undefined)
  return fields.map((code) => {
    const permission = effectiveNodeFieldPermission(permissions, code)
    if (permission === 'H') return null
    const field = metadata.fields.find((item) => item.field === code)
    const relation = field && masterDetailRelationOf(field, metadata.relations)
    if (!relation) return <Alert key={code} type="warning" message={`明细 ${code} 尚未绑定可用关系`} />
    return (
      <MasterDetailEditor
        previewOnly
        key={relation.id}
        relationId={relation.id}
        targetEntityId={relation.target_entity_id}
        targetEntityName={relation.relation_name || field.label}
        subtable={relation.subtable_json}
        mode="create"
        disabled={permission === 'R'}
        onChange={(change) => onChange(relation.id, change)}
      />
    )
  })
}
