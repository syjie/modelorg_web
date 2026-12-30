import { Alert, Tag } from 'antd'

import type { EntityFieldDTO } from '../../api/entity'
import {
  mapLegacyPageEvents,
  type LegacyPageEventInput,
} from '../../utils/rules/legacyPageEvents'

interface LegacyPageEventMappingListProps {
  fields: EntityFieldDTO[]
  events: LegacyPageEventInput[]
}

/** 展示旧页面事件到规则入口/动作的映射结果，无法转换的项明确保留原配置。 */
export default function LegacyPageEventMappingList({
  fields,
  events,
}: LegacyPageEventMappingListProps) {
  const mappings = mapLegacyPageEvents(events, fields)
  const mappedCount = mappings.filter((item) => item.status === 'mapped').length
  const preservedCount = mappings.length - mappedCount

  return (
    <section
      className="legacy-event-mapping"
      aria-label="旧页面事件到实体规则映射清单"
    >
      <div className="legacy-event-mapping-head">
        <strong>旧页面事件映射清单</strong>
        <span className="v-meta">
          可转换 {mappedCount} · 保留原配置 {preservedCount}
        </span>
      </div>
      <p className="v-meta">
        映射仅说明旧事件对应的规则入口与动作；原始事件仍随布局保存，确认转换前不会覆盖。
      </p>
      {mappings.length === 0 ? (
        <div className="v-meta">暂无旧页面事件。</div>
      ) : (
        <div className="legacy-event-mapping-list">
          {mappings.map((mapping, index) => (
            <article
              key={mapping.event.id}
              className={`legacy-event-mapping-row is-${mapping.status}`}
              data-legacy-event-id={mapping.event.id}
            >
              <div className="legacy-event-mapping-title">
                <strong>旧事件 {index + 1}</strong>
                <Tag color={mapping.status === 'mapped' ? 'green' : 'warning'}>
                  {mapping.status === 'mapped'
                    ? `可映射到：${mapping.targetTriggerLabel}`
                    : '无法转换'}
                </Tag>
              </div>
              <div className="v-meta">
                原配置：{mapping.event.category || '未分类'} /{' '}
                {mapping.event.trigger || '未指定触发'} /{' '}
                {mapping.event.action || '未填写动作'}
              </div>
              {mapping.status === 'mapped' ? (
                <div className="legacy-event-mapping-target">
                  <span>目标入口：{mapping.targetTriggerLabel}</span>
                  <ul>
                    {mapping.summaries.map((summary, summaryIndex) => (
                      <li key={summaryIndex}>{summary}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <Alert
                  type="warning"
                  showIcon
                  message="无法转换，已保留原页面事件配置"
                  description={mapping.reason}
                />
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
