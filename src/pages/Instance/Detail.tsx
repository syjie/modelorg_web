import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { App, Button, Tag } from 'antd'

import type { FlowInstanceDetailDTO } from '../../api/workflow'
import { fetchFlowInstanceDetail, readFlowCc } from '../../api/workflow'
import { useLookupOptions } from '../../components/fields/useLookupOptions'
import Icon from '../../components/icons'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'
import { FLOW_INSTANCE_STATUS_META } from '../../utils/flowStatus'
import { formatDateTime } from '../../utils/format'
import InstanceActionPanel from './InstanceActionPanel'
import InstanceNodeExecutions from './InstanceNodeExecutions'
import { ActivityTimeline, InstanceProgress } from './InstanceTimeline'
import RecordPanel from './RecordPanel'

export default function InstanceDetail() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const instanceId = Number(id)
  const referencedField = searchParams.get('field') || undefined
  const navigate = useNavigate()
  const { message } = App.useApp()
  const user = useAuthStore((state) => state.user)
  const [detail, setDetail] = useState<FlowInstanceDetailDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [readingCcId, setReadingCcId] = useState<number>()

  const loadDetail = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) {
        setLoading(true)
      }
      setLoadError('')
      try {
        setDetail(await fetchFlowInstanceDetail(instanceId))
      } catch (error) {
        if (showSpinner) {
          setLoadError(errorMessage(error, '加载实例失败'))
        } else {
          message.error(errorMessage(error, '刷新实例失败'))
        }
      } finally {
        if (showSpinner) {
          setLoading(false)
        }
      }
    },
    [instanceId, message],
  )

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  const lookupOptions = useLookupOptions(detail?.fields, detail?.relations, { rules: detail?.flow.form_json?.designer?.rules })
  const invalidId = !Number.isInteger(instanceId) || instanceId <= 0

  if (loadError || invalidId) {
    const notFound = /不存在/.test(loadError)
    return (
      <div>
        <Button type="text" icon={<Icon name="arrow_back" size={14} />} onClick={() => navigate('/app/tasks')}>
          返回任务
        </Button>
        <div className="state-demo is-error">
          <Icon name="error" size={36} />
          <p>{invalidId || notFound ? '流程实例不存在或无权查看' : '流程实例加载失败'}</p>
          <span className="v-meta">{invalidId ? '访问地址无效' : loadError}</span>
          <Button type="primary" style={{ marginTop: 8 }} onClick={() => navigate('/app/tasks')}>
            返回任务列表
          </Button>
        </div>
      </div>
    )
  }

  if (loading || !detail) {
    return (
      <div className="state-demo">
        <span style={{ color: 'var(--c-primary)', animation: 'v3-spin 0.9s linear infinite', display: 'inline-flex' }}>
          <Icon name="progress_activity" size={22} />
        </span>
        <p>正在加载实例…</p>
      </div>
    )
  }

  const { instance, flow } = detail
  const statusMeta = FLOW_INSTANCE_STATUS_META[instance.status] || FLOW_INSTANCE_STATUS_META[0]
  const activeNodeNames = (detail.active_node_keys ?? [])
    .map((nodeKey) => detail.nodes.find((node) => node.node_key === nodeKey)?.name)
    .filter((name): name is string => Boolean(name))
  const currentNodeName =
    activeNodeNames.length > 0
      ? activeNodeNames.join('、')
      : instance.current_node_name || instance.current_node_key || '—'

  const handleReadCc = async (ccId: number) => {
    setReadingCcId(ccId)
    try {
      await readFlowCc(instance.id, ccId)
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              ccs: prev.ccs.map((cc) =>
                cc.id === ccId
                  ? { ...cc, is_read: true, read_time: new Date().toISOString() }
                  : cc,
              ),
            }
          : prev,
      )
      message.success('已标记为已读')
    } catch (error) {
      message.error(errorMessage(error, '标记已读失败'))
    } finally {
      setReadingCcId(undefined)
    }
  }

  return (
    <div className="instance-page">
      <div className="view-line">
        <Button
          type="text"
          size="small"
          icon={<Icon name="arrow_back" size={14} />}
          onClick={() => navigate('/app/tasks')}
        >
          任务列表
        </Button>
        <span className="v-crumb">实例详情 / #{instance.id}</span>
        <div className="view-tabs">
          <Button
            size="small"
            icon={<Icon name="refresh" size={13} />}
            onClick={() => void loadDetail(false)}
          >
            刷新
          </Button>
        </div>
      </div>

      <section className="v-panel instance-summary">
        <div className="instance-title-row">
          <h2 className="instance-title">{instance.title || `流程实例 #${instance.id}`}</h2>
          <Tag className={`v-tag ${statusMeta.tagClass}`}>{statusMeta.text}</Tag>
          {instance.paused && <Tag className="v-tag v-tag-orange">已暂停</Tag>}
          <span className="v-meta">v{instance.version}</span>
        </div>
        <div className="instance-meta-grid">
          <div>
            <span className="instance-meta-label">流程</span>
            <span>{flow.name || instance.flow_name || `流程 #${instance.flow_id}`}</span>
          </div>
          {instance.flow_version_id ? (
            <div>
              <span className="instance-meta-label">固定版本</span>
              <span>#{instance.flow_version_id}</span>
            </div>
          ) : null}
          {instance.parent_instance_id ? (
            <div>
              <span className="instance-meta-label">父实例</span>
              <span>
                #{instance.parent_instance_id}
                {(instance.nesting_depth || 0) > 0
                  ? `（嵌套 ${instance.nesting_depth} 层）`
                  : ''}
              </span>
            </div>
          ) : null}
          <div>
            <span className="instance-meta-label">发起人</span>
            <span>{instance.applicant_name || `用户 #${instance.applicant_uid}`}</span>
          </div>
          <div>
            <span className="instance-meta-label">当前节点</span>
            <span>{currentNodeName}</span>
          </div>
          <div>
            <span className="instance-meta-label">发起时间</span>
            <span>{formatDateTime(instance.create_time)}</span>
          </div>
          <div>
            <span className="instance-meta-label">更新时间</span>
            <span>{formatDateTime(instance.update_time)}</span>
          </div>
          {instance.finish_time && (
            <div>
              <span className="instance-meta-label">结束时间</span>
              <span>{formatDateTime(instance.finish_time)}</span>
            </div>
          )}
        </div>
      </section>

      {instance.paused && (
        <div className="flow-paused-banner">
          <Icon name="pause" size={14} />
          <span>流程已暂停：{instance.pause_reason || '未填写暂停原因'}</span>
        </div>
      )}

      <div className="instance-layout">
        <div className="instance-main">
          <section className="v-panel">
            <div className="v-panel-head">
              表单记录
              <span className="v-meta" style={{ marginLeft: 'auto', fontWeight: 400 }}>
                {detail.entity.name}
              </span>
            </div>
            <RecordPanel
              instanceId={instance.id}
              entityId={detail.entity.id}
              fields={detail.fields}
              formJson={detail.flow.form_json}
              record={detail.record}
              focusField={referencedField}
            />
          </section>

          <section className="v-panel">
            <div className="v-panel-head">流程进度</div>
            <InstanceProgress
              instance={instance}
              nodes={detail.nodes}
              tasks={detail.tasks}
              ccs={detail.ccs}
              executions={detail.node_executions}
              activeNodeKeys={detail.active_node_keys}
              logs={detail.logs}
            />
          </section>

          <InstanceNodeExecutions detail={detail} onUpdated={setDetail} />
        </div>

        <div className="instance-side">
          <InstanceActionPanel
            detail={detail}
            lookupOptions={lookupOptions}
            onUpdated={setDetail}
            onReload={() => loadDetail(false)}
          />

          {detail.ccs.length > 0 && (
            <section className="v-panel">
              <div className="v-panel-head">抄送（{detail.ccs.length}）</div>
              <div className="flow-cc-list">
                {detail.ccs.map((cc) => {
                  const canRead = !user || cc.uid === user.uid
                  return (
                    <div key={cc.id} className="flow-cc-item">
                      <div>
                        <span className="flow-cc-user">{cc.user_name || `用户 #${cc.uid}`}</span>
                        <span className="v-meta" style={{ marginLeft: 8 }}>
                          {formatDateTime(cc.create_time)}
                        </span>
                      </div>
                      <div className="flow-cc-state">
                        {cc.is_read ? (
                          <Tag className="v-tag v-tag-green">已读</Tag>
                        ) : (
                          <Tag className="v-tag v-tag-orange">未读</Tag>
                        )}
                        {!cc.is_read && canRead && (
                          <Button
                            size="small"
                            type="link"
                            loading={readingCcId === cc.id}
                            onClick={() => void handleReadCc(cc.id)}
                          >
                            标记已读
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          <section className="v-panel">
            <div className="v-panel-head">评论与日志</div>
            <ActivityTimeline
              comments={detail.comments}
              logs={detail.logs}
              nodes={detail.nodes}
            />
          </section>
        </div>
      </div>
    </div>
  )
}
