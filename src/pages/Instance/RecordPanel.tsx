import { LookupReferenceDisplay, referenceValue } from '../../components/fields/LookupLiveReference'
import { useEffect, useMemo } from 'react'

import type { EntityFieldDTO, RecordRow } from '../../api/entity'
import MasterDetailEditor from '../../components/entity/MasterDetailEditor'
import FieldValue from '../../components/fields/FieldValue'
import { runtimeFieldType } from '../../components/fields/types'
import FormLayoutRenderer from '../../components/forms/FormLayoutRenderer'
import Icon from '../../components/icons'
import { useMasterDetailLists } from '../../hooks/useMasterDetailLists'
import type { ProcessFormJson } from '../../types/process'
import { formatDateTime } from '../../utils/format'
import {
  mergeFormRuntimeFields,
  resolveFormRuntimeLayout,
} from '../../utils/process/formRuntime'
import { getDescriptionContent } from '../../utils/process/formJson'

export interface RecordPanelProps {
  entityId?: number
  instanceId?: number
  fields: EntityFieldDTO[]
  formJson?: ProcessFormJson
  record: RecordRow | null
  focusField?: string
}

// RecordPanel 以 FieldValue 统一渲染流程实例绑定的业务记录。
export default function RecordPanel({
  entityId,
  instanceId,
  fields,
  formJson,
  record,
  focusField,
}: RecordPanelProps) {
  const runtimeFields = useMemo(
    () => mergeFormRuntimeFields(fields, formJson),
    [fields, formJson],
  )
  const layout = useMemo(() => resolveFormRuntimeLayout(formJson), [formJson])
  const recordId = record?.id == null ? null : Number(record.id)
  const hasMasterDetails = fields.some(
    (field) => runtimeFieldType(field) === 'masterDetail',
  )
  const masterDetails = useMasterDetailLists(
    entityId,
    recordId,
    Boolean(record) && hasMasterDetails,
    record?.update_time,
  )
  useEffect(() => {
    if (!focusField) return
    const target = Array.from(
      document.querySelectorAll<HTMLElement>('.flow-field-item[data-field]'),
    ).find((element) => element.dataset.field === focusField)
    target?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  }, [fields, focusField, record])

  if (!record) {
    return (
      <div className="state-demo">
        <Icon name="inbox" size={32} />
        <p>暂无业务记录</p>
        <span className="v-meta">流程提交后会自动生成或绑定实体记录。</span>
      </div>
    )
  }
  const enabledFields = runtimeFields.filter((field) => field.status === 1)

  return (
    <div className="flow-record-panel">
      <div className="flow-record-head">
        <div>
          <div className="flow-record-title">{String(record.title || '未命名记录')}</div>
          <div className="v-meta">记录 ID：{String(record.id ?? '—')}</div>
        </div>
      </div>
      {enabledFields.length === 0 ? (
        <div className="v-meta">该实体暂无启用字段。</div>
      ) : (
        <FormLayoutRenderer
          layout={layout}
          renderReference={(reference, title) => enabledFields.some(field => field.field === reference.lookup_field) &&
            <LookupReferenceDisplay title={title} value={referenceValue(record, reference)} />}
          fields={enabledFields.map((field) => field.field)}
          fallbackClassName="flow-field-grid"
          renderField={(fieldCode) => {
            const field = enabledFields.find((item) => item.field === fieldCode)
            if (!field) return null
            const fieldType = runtimeFieldType(field)
            if (fieldType === 'divider') {
              return (
                <div
                  key={field.id}
                  className={`flow-field-item${field.field === focusField ? ' is-referenced' : ''}`}
                  data-field={field.field}
                >
                  <div className="flow-field-display-divider">{field.label}</div>
                </div>
              )
            }
            if (fieldType === 'desc') {
              const content = getDescriptionContent(field.props_json)
              return (
                <div
                  key={field.id}
                  className={`flow-field-item${field.field === focusField ? ' is-referenced' : ''}`}
                  data-field={field.field}
                >
                  <div className="flow-field-display-desc">
                    <strong>{field.label}</strong>
                    <span>{content || field.label}</span>
                  </div>
                </div>
              )
            }
            const rawValue =
              fieldType === 'lookup'
                ? record[`${field.field}_title`] ?? record[`${field.field}_id`] ?? record[field.field]
                : record[field.field]
            return (
              <div
                key={field.id}
                className={`flow-field-item${field.field === focusField ? ' is-referenced' : ''}`}
                data-field={field.field}
              >
                <label>{field.label}</label>
                <div>
                  <FieldValue field={field} value={rawValue} instanceId={instanceId} organizationLabels={record.__organization_labels} />
                </div>
              </div>
            )
          }}
        />
      )}
      {hasMasterDetails &&
        (masterDetails.loading || masterDetails.details.length > 0 || masterDetails.error) && (
        <div className="flow-master-details">
          <div className="flow-record-section-title">相关明细</div>
          {masterDetails.loading && (
            <div className="v-meta">正在加载明细…</div>
          )}
          {masterDetails.error && (
            <div className="v-meta">{masterDetails.error}</div>
          )}
          {masterDetails.details.map((list) => (
            <MasterDetailEditor
              instanceId={instanceId}
              key={list.relation_id}
              relationId={list.relation_id}
              targetEntityId={list.target_entity_id}
              targetEntityName={list.target_entity_name}
              list={list}
              mode="readonly"
            />
          ))}
        </div>
      )}
      <div className="flow-system-meta">
        <span>创建时间：{formatDateTime(record.create_time)}</span>
        <span>更新时间：{formatDateTime(record.update_time)}</span>
      </div>
    </div>
  )
}
