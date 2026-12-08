import { Card, List, Typography } from 'antd'

import { useAuthStore } from '../../store/auth'

const phase0Items = [
  '两仓骨架：modelorg_api（Go）+ modelorg_web（React）',
  '登录/用户/部门/菜单（阶段 0 骨架）',
  '统一响应契约 {code, msg, data} + JWT 鉴权',
  '审计：ya_system_log 字段级',
  'golden 口径清单（随阶段 0/1 抽取）',
]

export default function Dashboard() {
  const user = useAuthStore((s) => s.user)

  return (
    <Card title="工作台">
      <Typography.Paragraph>
        欢迎，{user?.nickname || user?.username}。当前为阶段 0 骨架，后续能力将逐步接入：
      </Typography.Paragraph>
      <List
        size="small"
        dataSource={phase0Items}
        renderItem={(item) => <List.Item>{item}</List.Item>}
      />
    </Card>
  )
}
