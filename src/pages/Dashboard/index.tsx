import { Button } from 'antd'
import { useNavigate } from 'react-router-dom'

import { useAuthStore } from '../../store/auth'
import Icon, { type IconName } from '../../components/icons'

// 工作台演示口径与 design/v3 原型一致；统计/待办数据待后端阶段接口接入后替换。
interface DashStat {
  label: string
  value: string
  sub: string
  icon: IconName
}

interface DashTodo {
  title: string
  tag: string
  time: string
}

interface DashRecent {
  code: string
  name: string
  user: string
  time: string
}

const DASH_STATS: DashStat[] = [
  { label: '进行中项目', value: '31', sub: '较上周 +4', icon: 'folder_open' },
  { label: '本年新增客户', value: '128', sub: '较上周 +12', icon: 'sell' },
  { label: '待办审批', value: '9', sub: '其中 3 条已超期', icon: 'check_circle' },
  { label: '本月合同额(万元)', value: '8,400', sub: '完成率 72%', icon: 'payments' },
]

const DASH_TODOS: DashTodo[] = [
  { title: 'XH-2026-095 项目结题审批', tag: '审批', time: '10 分钟前' },
  { title: '动物采购单 AP-2026-118 待派工', tag: '派工', time: '1 小时前' },
  { title: '笼位信息变更申请待审核', tag: '审核', time: '3 小时前' },
  { title: '小鼠订单 MO-2026-076 待确认', tag: '订单', time: '昨天 17:40' },
]

const DASH_RECENTS: DashRecent[] = [
  { code: 'N4-009249', name: 'XH-2026-118', user: '张伟', time: '10:24' },
  { code: 'N4-009248', name: 'XH-2026-117', user: '王芳', time: '09:12' },
  { code: 'N4-009247', name: 'XH-2026-116', user: '李静', time: '昨天 18:40' },
]

export default function Dashboard() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const nickname = user?.nickname || user?.username || ''

  return (
    <>
      <div className="page-head">
        <h2 className="page-title">工作台</h2>
        <span className="v-meta">{nickname}，早上好</span>
        <div className="page-head-btns">
          <Button icon={<Icon name="add" size={14} />} type="primary" onClick={() => navigate('/entity')}>
            新建项目
          </Button>
        </div>
      </div>
      <div className="stat-grid">
        {DASH_STATS.map((stat) => (
          <div key={stat.label} className="stat-card">
            <span className="stat-ico">
              <Icon name={stat.icon} size={17} />
            </span>
            <div>
              <div className="stat-value">{stat.value}</div>
              <div className="stat-label">{stat.label}</div>
              <div className="stat-sub">{stat.sub}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="dash-cols">
        <section className="v-panel">
          <div className="v-panel-head">
            待办事项
            <span className="v-link" style={{ marginLeft: 'auto', fontSize: 12 }}>
              全部
            </span>
          </div>
          {DASH_TODOS.map((todo) => (
            <div key={todo.title} className="todo-row">
              <span className="todo-tag">{todo.tag}</span>
              <span className="todo-title">{todo.title}</span>
              <span className="todo-time">{todo.time}</span>
            </div>
          ))}
        </section>
        <section className="v-panel">
          <div className="v-panel-head">最近使用</div>
          {DASH_RECENTS.map((recent) => (
            <div key={recent.code} className="todo-row">
              <span className="v-link">{recent.code}</span>
              <span className="todo-title">{recent.name}</span>
              <span className="todo-time">
                {recent.user} · {recent.time}
              </span>
            </div>
          ))}
        </section>
      </div>
    </>
  )
}
