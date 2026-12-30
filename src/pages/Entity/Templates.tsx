import { useCallback, useEffect, useState } from 'react'
import { Alert, App, Button, Popconfirm, Space, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useNavigate } from 'react-router-dom'

import type { EntityTemplateSummaryDTO } from '../../api/entity'
import {
  deleteEntityTemplate,
  fetchEntityTemplates,
} from '../../api/entity'
import EntityTemplateInstantiateModal from '../../components/entity/EntityTemplateInstantiateModal'
import { errorMessage } from '../../utils/error'
import { formatDateTime } from '../../utils/format'

/** EntityTemplates 展示已保存模板并提供实例化入口。 */
export default function EntityTemplates() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [templates, setTemplates] = useState<EntityTemplateSummaryDTO[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [active, setActive] = useState<EntityTemplateSummaryDTO | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      setTemplates(await fetchEntityTemplates())
    } catch (error) {
      setTemplates([])
      setLoadError(errorMessage(error, '加载实体模板失败'))
    } finally {
      setLoading(false)
    }
  }, [message])

  useEffect(() => {
    void load()
  }, [load])

  const remove = async (template: EntityTemplateSummaryDTO) => {
    try {
      await deleteEntityTemplate(template.id)
      message.success('实体模板已删除')
      void load()
    } catch (error) {
      message.error(errorMessage(error, '删除实体模板失败'))
    }
  }

  const columns: ColumnsType<EntityTemplateSummaryDTO> = [
    {
      title: '模板名称',
      dataIndex: 'name',
      width: 210,
      render: (value: string, row) => (
        <div>
          <strong>{value}</strong>
          <div className="v-meta">{row.description || '—'}</div>
        </div>
      ),
    },
    {
      title: '来源实体',
      width: 190,
      render: (_, row) => (
        <button
          type="button"
          className="entity-name-link"
          onClick={() => navigate(`/admin/entities/${row.source_entity_id}`)}
        >
          {row.source_entity_name || `#${row.source_entity_id}`}
        </button>
      ),
    },
    {
      title: '包含配置',
      render: (_, row) => (
        <Space wrap size={[4, 4]}>
          <Tag>{row.counts.fields} 字段</Tag>
          <Tag>{row.counts.relations} 关系</Tag>
          <Tag>{row.counts.layouts} 布局</Tag>
          <Tag>{row.counts.rules} 规则</Tag>
          <Tag>{row.counts.unique_rules} 唯一约束</Tag>
          <Tag>{row.counts.views} 视图</Tag>
        </Space>
      ),
    },
    {
      title: '版本',
      dataIndex: 'revision',
      width: 72,
      render: (value: number) => `v${value}`,
    },
    {
      title: '更新时间',
      dataIndex: 'update_time',
      width: 160,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      width: 150,
      render: (_, row) => (
        <Space>
          <Button size="small" type="link" onClick={() => setActive(row)}>
            使用模板
          </Button>
          <Popconfirm
            title="删除该实体模板？"
            description="已经生成的实体不受影响"
            onConfirm={() => void remove(row)}
          >
            <Button size="small" type="link" danger>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div className="entity-manage">
      <div className="entity-manage-head">
        <div className="entity-manage-title">
          <h2 className="page-title">实体模板</h2>
          <Tag color="blue">只保存设计元数据</Tag>
        </div>
        <Space>
          <Button onClick={() => navigate('/admin/entities/import')}>导入定义</Button>
          <Button type="primary" onClick={() => navigate('/admin/entities')}>
            返回实体管理
          </Button>
        </Space>
      </div>
      <p className="v-meta" style={{ marginBottom: 12 }}>
        模板实例化会生成新的草稿实体。跨实体关系必须重新绑定，记录、发布状态和原角色授权不会复制。
      </p>
      {loadError ? (
        <Alert
          type="error"
          showIcon
          message="实体模板加载失败"
          description={loadError}
          action={
            <Button size="small" onClick={() => void load()}>
              重试
            </Button>
          }
        />
      ) : (
        <Table
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={templates}
          columns={columns}
          pagination={templates.length > 20 ? { pageSize: 20 } : false}
        />
      )}
      <EntityTemplateInstantiateModal
        open={Boolean(active)}
        mode="template"
        template={active}
        onClose={() => setActive(null)}
        onCreated={() => void load()}
      />
    </div>
  )
}
