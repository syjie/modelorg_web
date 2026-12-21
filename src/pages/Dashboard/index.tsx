import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { App, Button, Empty, Spin, Tag } from 'antd'

import { fetchDashboardSummary, type DashboardSummary } from '../../api/dashboard'
import Icon, { type IconName } from '../../components/icons'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'
import { FLOW_INSTANCE_STATUS_META } from '../../utils/flowStatus'
import { formatDateTime } from '../../utils/format'

interface StatCard {
  key: keyof DashboardSummary['stats']
  label: string
  sub: string
  icon: IconName
  path: string
}

const STAT_CARDS: StatCard[] = [
  { key: 'pending_tasks', label: '待我审批', sub: '需处理任务', icon: 'check_circle', path: '/app/tasks' },
  { key: 'unread_messages', label: '未读消息', sub: '站内消息', icon: 'notifications', path: '/app/messages' },
]

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) {
    return '早上好'
  }
  if (hour < 18) {
    return '下午好'
  }
  return '晚上好'
}

export default function Dashboard() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const nickname = user?.nickname || user?.username || ''
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      const data = await fetchDashboardSummary()
      setSummary(data)
    } catch (error) {
      setFailed(true)
      message.error(errorMessage(error, '加载工作台数据失败'))
    } finally {
      setLoading(false)
    }
  }, [message])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <>
      <div className="page-head">
        <h2 className="page-title">工作台</h2>
        <span className="v-meta">
          {nickname}
          {nickname ? '，' : ''}
          {greeting()}
        </span>
        <div className="page-head-btns">
          <Button icon={<Icon name="refresh" size={14} />} loading={loading} onClick={() => void load()}>
            刷新
          </Button>
        </div>
      </div>
      {loading && !summary ? (
        <div style={{ padding: 48, textAlign: 'center' }}>
          <Spin />
        </div>
      ) : failed && !summary ? (
        <div className="v-panel" style={{ padding: 32, textAlign: 'center' }}>
          <Empty description="工作台数据加载失败">
            <Button type="primary" onClick={() => void load()}>
              重新加载
            </Button>
          </Empty>
        </div>
      ) : summary ? (
        <>
          <div className="stat-grid">
            {STAT_CARDS.map((card) => (
              <button
                key={card.key}
                type="button"
                className="stat-card stat-card-btn"
                onClick={() => navigate(card.path)}
              >
                <span className="stat-ico">
                  <Icon name={card.icon} size={17} />
                </span>
                <div>
                  <div className="stat-value">{summary.stats[card.key] ?? 0}</div>
                  <div className="stat-label">{card.label}</div>
                  <div className="stat-sub">{card.sub}</div>
                </div>
              </button>
            ))}
          </div>
          <div className="dash-cols">
            <section className="v-panel">
              <div className="v-panel-head">
                待我审批
                <span
                  className="v-link"
                  style={{ marginLeft: 'auto', fontSize: 12 }}
                  onClick={() => navigate('/app/tasks')}
                >
                  全部
                </span>
              </div>
              {summary.todos.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无待办审批" />
              ) : (
                summary.todos.map((todo) => (
                  <div key={todo.task_id} className="todo-row">
                    <Tag className="v-tag v-tag-orange" style={{ marginInlineEnd: 0 }}>
                      {todo.node_name || '审批'}
                    </Tag>
                    <span
                      className="todo-title v-link"
                      onClick={() => navigate(`/app/instances/${todo.instance_id}`)}
                    >
                      {todo.title || `实例 #${todo.instance_id}`}
                    </span>
                    <span className="todo-time">{formatDateTime(todo.create_time)}</span>
                  </div>
                ))
              )}
            </section>
            <section className="v-panel">
              <div className="v-panel-head">
                我发起的流程
                <span
                  className="v-link"
                  style={{ marginLeft: 'auto', fontSize: 12 }}
                  onClick={() => navigate('/app/tasks')}
                >
                  全部
                </span>
              </div>
              {summary.recents.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无发起记录" />
              ) : (
                summary.recents.map((recent) => {
                  const statusMeta = FLOW_INSTANCE_STATUS_META[recent.status] || FLOW_INSTANCE_STATUS_META[0]
                  return (
                    <div key={recent.instance_id} className="todo-row">
                      <span
                        className="todo-title v-link"
                        onClick={() => navigate(`/app/instances/${recent.instance_id}`)}
                      >
                        {recent.title || `实例 #${recent.instance_id}`}
                      </span>
                      <Tag className={`v-tag ${statusMeta.tagClass}`} style={{ marginInlineEnd: 0 }}>
                        {statusMeta.text}
                      </Tag>
                      <span className="todo-time">{formatDateTime(recent.update_time)}</span>
                    </div>
                  )
                })
              )}
            </section>
          </div>
        </>
      ) : null}
    </>
  )
}
