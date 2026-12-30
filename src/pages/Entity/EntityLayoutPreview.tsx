import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Descriptions, Form, Modal, Select, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type {
  EntityDetailDTO,
  EntityFieldDTO,
  EntityLayoutType,
  LayoutFieldDTO,
} from '../../api/entity'
import FieldFormItem from '../../components/fields/FieldFormItem'
import Icon from '../../components/icons'
import { mapLegacyPageEvents } from '../../utils/rules/legacyPageEvents'

export interface EntityLayoutPreviewProps {
  open: boolean
  detail: EntityDetailDTO
  layoutType: EntityLayoutType
  configured: boolean
  name: string
  fields: LayoutFieldDTO[]
  components: Array<{ id: string; type: string; label: string }>
  events: Array<{ id: string; category: string; trigger?: string; action: string }>
  onClose: () => void
  onCopy: (target: EntityLayoutType) => { skipped: string[] }
  onReset: () => void
}

const LAYOUT_TYPES: Array<{ value: EntityLayoutType; label: string }> = [
  { value: 'new', label: '新建布局' },
  { value: 'detail', label: '详情布局' },
  { value: 'list', label: '列表布局' },
  { value: 'mobile', label: '移动布局' },
]

/** 四类实体布局的只读/交互预览，直接消费当前未保存副本。 */
export default function EntityLayoutPreview({
  open,
  detail,
  layoutType,
  configured,
  name,
  fields,
  components,
  events,
  onClose,
  onCopy,
  onReset,
}: EntityLayoutPreviewProps) {
  const [copyTarget, setCopyTarget] = useState<EntityLayoutType>()
  const [lastCopy, setLastCopy] = useState<{
    target: EntityLayoutType
    skipped: string[]
  }>()
  const fieldMap = useMemo(
    () => new Map(detail.fields.map((field) => [field.field, field])),
    [detail.fields],
  )
  const visibleFields = fields.filter((item) => item.visible)
  const eventMappings = useMemo(
    () => mapLegacyPageEvents(
      events.map((event) => ({
        id: event.id,
        category: event.category,
        trigger: event.trigger || '',
        action: event.action,
      })),
      detail.fields,
    ),
    [detail.fields, events],
  )
  const unusedFields = configured ? detail.fields.filter(
    (field) =>
      field.status === 1 &&
      !fields.some((item) => item.field === field.field && item.visible),
  ) : []
  useEffect(() => {
    if (!open) {
      setCopyTarget(undefined)
      setLastCopy(undefined)
    }
  }, [open, layoutType])
  return (
    <Modal
      open={open}
      width={layoutType === 'mobile' ? 760 : 1080}
      title={`${name || LAYOUT_TYPES.find((item) => item.value === layoutType)?.label} · 预览`}
      onCancel={onClose}
      footer={[
        <Button key="reset" onClick={onReset}>
          恢复默认
        </Button>,
        <Select
          key="copy-target"
          aria-label="复制到布局"
          placeholder="复制到布局"
          style={{ width: 150, marginRight: 8 }}
          value={copyTarget}
          options={LAYOUT_TYPES.filter((item) => item.value !== layoutType)}
          onChange={setCopyTarget}
        />,
        <Button
          key="copy"
          disabled={!copyTarget}
          onClick={() => {
            if (!copyTarget) return
            const result = onCopy(copyTarget)
            setLastCopy({ target: copyTarget, skipped: result.skipped })
            setCopyTarget(undefined)
          }}
        >
          复制布局
        </Button>,
        <Button key="close" type="primary" onClick={onClose}>
          关闭预览
        </Button>,
      ]}
    >
      <Alert
        type="info"
        showIcon
        message={
          configured
            ? visibleFields.length === 0
              ? '当前布局已主动隐藏全部字段；预览不会创建记录、上传附件、占用流水号或生成版本。'
              : '预览读取当前未保存副本，不会创建记录、上传附件、占用流水号或生成版本。'
            : '当前布局从未配置，运行时将沿用全部启用字段的默认顺序。'
        }
      />
      {lastCopy && (
        <Alert
          style={{ marginTop: 12 }}
          type={lastCopy.skipped.length > 0 ? 'warning' : 'success'}
          showIcon
          message={
            lastCopy.skipped.length > 0
              ? `已复制到${LAYOUT_TYPES.find((item) => item.value === lastCopy.target)?.label}，跳过 ${lastCopy.skipped.length} 项`
              : `已复制到${LAYOUT_TYPES.find((item) => item.value === lastCopy.target)?.label}`
          }
          description={
            lastCopy.skipped.length > 0 ? (
              <ul className="layout-copy-skipped">
                {lastCopy.skipped.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : undefined
          }
        />
      )}
      {unusedFields.length > 0 && (
        <div className="layout-preview-unused">
          <span>未使用字段：</span>
          {unusedFields.map((field) => (
            <Tag key={field.id}>{field.label}</Tag>
          ))}
        </div>
      )}
      <div className={`entity-layout-preview is-${layoutType}`}>
        {layoutType === 'list' ? (
          <ListLayoutPreview fields={visibleFields} fieldMap={fieldMap} />
        ) : layoutType === 'detail' ? (
          <DetailLayoutPreview
            titleField={detail.entity.title_field}
            fields={visibleFields}
            fieldMap={fieldMap}
          />
        ) : (
          <NewLayoutPreview
            mobile={layoutType === 'mobile'}
            fields={visibleFields}
            fieldMap={fieldMap}
          />
        )}
      </div>
      {(components.length > 0 || events.length > 0) && (
        <div className="layout-preview-runtime">
          {components.map((component) => (
            <Tag key={component.id}>
              组件元数据（运行时未启用）：{component.label}
            </Tag>
          ))}
          {eventMappings.map((mapping) => (
            <Tag
              key={mapping.event.id}
              color={mapping.status === 'mapped' ? 'blue' : 'warning'}
            >
              {mapping.status === 'mapped'
                ? `旧事件可映射到${mapping.targetTriggerLabel}：${mapping.summaries.join('；')}`
                : `无法转换，已保留原页面事件配置：${mapping.reason}`}
            </Tag>
          ))}
        </div>
      )}
    </Modal>
  )
}

function NewLayoutPreview({
  mobile,
  fields,
  fieldMap,
}: {
  mobile: boolean
  fields: LayoutFieldDTO[]
  fieldMap: Map<string, EntityFieldDTO>
}) {
  if (mobile) {
    const summary = fields.filter((item) => item.summary)
    const shown = summary.length > 0 ? summary : fields.slice(0, 2)
    return (
      <div className="layout-phone-frame">
        <div className="layout-mobile-card-preview">
          <strong>示例记录</strong>
          <div>
            {shown.map((item) => {
              const field = fieldMap.get(item.field)
              return field ? <span key={field.id}>{field.label}：—</span> : null
            })}
          </div>
        </div>
        <Form layout="vertical">
          <div className="layout-new-grid is-mobile">
            {fields.map((item) => {
              const field = fieldMap.get(item.field)
              if (!field) return null
              return (
                <div key={field.id}>
                  <FieldFormItem
                    field={{
                      ...field,
                      props_json: {
                        ...(field.props_json || {}),
                        placeholder: item.placeholder || field.props_json?.placeholder,
                      },
                    }}
                  />
                </div>
              )
            })}
          </div>
        </Form>
      </div>
    )
  }
  return (
    <div className={mobile ? 'layout-phone-frame' : ''}>
      <Form layout="vertical">
        <div className={`layout-new-grid${mobile ? ' is-mobile' : ''}`}>
          {fields.map((item) => {
            const field = fieldMap.get(item.field)
            if (!field) return null
            const span =
              mobile || item.width === 'full' ? 6 : item.width === 'half' ? 3 : 2
            return (
              <div key={field.id} style={{ gridColumn: `span ${span}` }}>
                <FieldFormItem
                  field={{
                    ...field,
                    props_json: {
                      ...(field.props_json || {}),
                      placeholder: item.placeholder || field.props_json?.placeholder,
                    },
                  }}
                />
              </div>
            )
          })}
        </div>
      </Form>
    </div>
  )
}

function DetailLayoutPreview({
  titleField,
  fields,
  fieldMap,
}: {
  titleField: string
  fields: LayoutFieldDTO[]
  fieldMap: Map<string, EntityFieldDTO>
}) {
  const groups = new Map<string, LayoutFieldDTO[]>()
  fields.forEach((item) => {
    const group = item.group || '详细信息'
    groups.set(group, [...(groups.get(group) || []), item])
  })
  return (
    <div className="layout-detail-card">
      <div className="layout-detail-title">
        <Icon name="description" size={18} />
        示例记录 · {titleField}
      </div>
      {fields.some((item) => item.summary) && (
        <div className="layout-detail-summary">
          <strong>摘要</strong>
          <div>
            {fields.filter((item) => item.summary).map((item) => (
              <Tag key={item.field}>{fieldMap.get(item.field)?.label || item.field}</Tag>
            ))}
          </div>
        </div>
      )}
      {Array.from(groups.entries()).map(([group, items]) => (
        <section key={group} className="layout-detail-group">
          <strong>{group}</strong>
          <Descriptions column={2} bordered size="small">
            {items.map((item) => {
              const field = fieldMap.get(item.field)
              if (!field) return null
              return (
                <Descriptions.Item
                  key={field.id}
                  label={field.label}
                  span={item.width === 'full' ? 2 : 1}
                >
                  {field.type === 'lookup' ? '查看关联记录 →' : '—'}
                </Descriptions.Item>
              )
            })}
          </Descriptions>
        </section>
      ))}
    </div>
  )
}

function ListLayoutPreview({
  fields,
  fieldMap,
}: {
  fields: LayoutFieldDTO[]
  fieldMap: Map<string, EntityFieldDTO>
}) {
  const columns: ColumnsType<LayoutFieldDTO> = fields.map((item) => {
    const field = fieldMap.get(item.field)
    return {
      title: field?.label || item.field,
      key: item.field,
      width: item.columnWidth || 140,
      fixed: item.fixed === 'left' ? 'left' : item.fixed === 'right' ? 'right' : undefined,
      sorter: item.defaultSort ? true : undefined,
      render: () => <span>—</span>,
    }
  })
  return (
    <Table
      rowKey="field"
      size="small"
      pagination={false}
      dataSource={fields.slice(0, 3)}
      columns={columns}
      scroll={{ x: Math.max(480, fields.length * 140) }}
    />
  )
}
