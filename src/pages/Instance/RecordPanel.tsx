import type { EntityFieldDTO, RecordRow } from '../../api/entity'
import FieldValue from '../../components/fields/FieldValue'
import Icon from '../../components/icons'
import { formatDateTime } from '../../utils/format'

export interface RecordPanelProps {
  fields: EntityFieldDTO[]
  record: RecordRow | null
}

// RecordPanel 以 FieldValue 统一渲染流程实例绑定的业务记录。
export default function RecordPanel({ fields, record }: RecordPanelProps) {
  if (!record) {
    return (
      <div className="state-demo">
        <Icon name="inbox" size={32} />
        <p>暂无业务记录</p>
        <span className="v-meta">流程提交后会自动生成或绑定实体记录。</span>
      </div>
    )
  }
  const enabledFields = fields.filter((field) => field.status === 1)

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
        <div className="flow-field-grid">
          {enabledFields.map((field) => {
            const rawValue =
              field.type === 'lookup'
                ? record[`${field.field}_title`] ?? record[`${field.field}_id`] ?? record[field.field]
                : record[field.field]
            return (
              <div key={field.id} className="flow-field-item">
                <label>{field.label}</label>
                <div>
                  <FieldValue field={field} value={rawValue} />
                </div>
              </div>
            )
          })}
        </div>
      )}
      <div className="flow-system-meta">
        <span>创建时间：{formatDateTime(record.create_time)}</span>
        <span>更新时间：{formatDateTime(record.update_time)}</span>
      </div>
    </div>
  )
}
