import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Space } from 'antd'

import type { EntityDetailDTO, EntityLayoutDTO } from '../../api/entity'
import { fetchEntityDetail, fetchEntityLayout } from '../../api/entity'
import EntityRecordsView from '../../components/entity/EntityRecordsView'
import Icon from '../../components/icons'
import { errorMessage } from '../../utils/error'

const EMPTY_STATE_COPY: Record<number, { icon: 'inbox' | 'lock'; title: string; description: string }> = {
  0: {
    icon: 'inbox',
    title: '实体尚未发布',
    description: '实体发布后才能录入和查看记录，请联系管理员完成发布。',
  },
  2: {
    icon: 'lock',
    title: '实体已下架',
    description: '实体下架后不可访问，请联系管理员重新发布。',
  },
}

/** 应用端实体记录运行页，按已发布实体及列表/新建布局承载数据操作。 */
export default function EntityRecords() {
  const { id } = useParams()
  const entityId = Number(id)
  const validId = Number.isInteger(entityId) && entityId > 0
  const navigate = useNavigate()
  const [detail, setDetail] = useState<EntityDetailDTO | null>(null)
  const [listLayout, setListLayout] = useState<EntityLayoutDTO | null>(null)
  const [newLayout, setNewLayout] = useState<EntityLayoutDTO | null>(null)
  const [detailLayout, setDetailLayout] = useState<EntityLayoutDTO | null>(null)
  const [mobileLayout, setMobileLayout] = useState<EntityLayoutDTO | null>(null)
  const [loading, setLoading] = useState(validId)
  const [loadError, setLoadError] = useState('')

  const load = useCallback(async () => {
    if (!validId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError('')
    setDetail(null)
    setListLayout(null)
    setNewLayout(null)
    setDetailLayout(null)
    setMobileLayout(null)
    try {
      const entityDetail = await fetchEntityDetail(entityId)
      setDetail(entityDetail)
      if (entityDetail.record_permissions?.can_view === false) {
        setLoadError('无权限访问该实体的记录，请联系管理员授权。')
        return
      }
      if (entityDetail.entity.status !== 1) {
        return
      }
      const [listResult, newResult, detailResult, mobileResult] = await Promise.allSettled([
        fetchEntityLayout(entityId, 'list'),
        fetchEntityLayout(entityId, 'new'),
        fetchEntityLayout(entityId, 'detail'),
        fetchEntityLayout(entityId, 'mobile'),
      ])
      setListLayout(listResult.status === 'fulfilled' ? listResult.value : null)
      setNewLayout(newResult.status === 'fulfilled' ? newResult.value : null)
      setDetailLayout(detailResult.status === 'fulfilled' ? detailResult.value : null)
      setMobileLayout(mobileResult.status === 'fulfilled' ? mobileResult.value : null)
    } catch (error) {
      setLoadError(errorMessage(error, '加载实体失败'))
    } finally {
      setLoading(false)
    }
  }, [entityId, validId])

  useEffect(() => {
    void load()
  }, [load])

  if (loading || (!detail && !loadError && validId)) {
    return (
      <div className="state-demo">
        <span
          style={{
            color: 'var(--c-primary)',
            animation: 'v3-spin 0.9s linear infinite',
            display: 'inline-flex',
          }}
        >
          <Icon name="progress_activity" size={22} />
        </span>
        <p>正在加载实体…</p>
      </div>
    )
  }

  if (loadError || !detail) {
    const unavailable = /不存在|未找到|未发布|下架|无权/.test(loadError)
    return (
      <div>
        <div className="view-line">
          <Button
            type="text"
            size="small"
            icon={<Icon name="arrow_back" size={14} />}
            onClick={() => navigate('/app')}
          >
            返回工作台
          </Button>
        </div>
        <div className="v-panel">
          <div className="state-demo is-error">
            <Icon name="error" size={36} />
            <p>
              {!validId
                ? '访问地址无效'
                : unavailable
                  ? '实体不存在或暂不可访问'
                  : '实体加载失败'}
            </p>
            <span className="v-meta">{!validId ? '实体地址不合法' : loadError}</span>
            <Space style={{ marginTop: 8 }}>
              <Button type="primary" onClick={() => navigate('/app')}>
                返回工作台
              </Button>
              {validId && (
                <Button
                  onClick={() => {
                    void load()
                  }}
                >
                  重试
                </Button>
              )}
            </Space>
          </div>
        </div>
      </div>
    )
  }

  if (detail.entity.status !== 1) {
    const state = EMPTY_STATE_COPY[detail.entity.status] || {
      icon: 'lock' as const,
      title: '实体暂不可用',
      description: '当前实体状态不支持数据操作。',
    }
    return (
      <div>
        <div className="view-line">
          <Button
            type="text"
            size="small"
            icon={<Icon name="arrow_back" size={14} />}
            onClick={() => navigate('/app')}
          >
            返回工作台
          </Button>
          <span className="v-crumb">{detail.entity.name} / 数据</span>
        </div>
        <div className="v-panel">
          <div className="state-demo">
            <Icon name={state.icon} size={36} />
            <p>{state.title}</p>
            <span className="v-meta">{state.description}</span>
            <Button type="primary" style={{ marginTop: 8 }} onClick={() => navigate('/app')}>
              返回工作台
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="view-line">
        <Button
          type="text"
          size="small"
          icon={<Icon name="arrow_back" size={14} />}
          onClick={() => navigate('/app')}
        >
          返回工作台
        </Button>
        <span className="v-crumb">{detail.entity.name} / 数据</span>
      </div>
      <section className="v-panel">
        <div className="v-panel-head">
          <span>{detail.entity.name}</span>
          <span className="v-meta" style={{ fontWeight: 400 }}>
            {detail.entity.remark || '实体记录'}
          </span>
        </div>
        <EntityRecordsView
          detail={detail}
          listLayout={listLayout}
          newLayout={newLayout}
          detailLayout={detailLayout}
          mobileLayout={mobileLayout}
        />
      </section>
    </div>
  )
}
