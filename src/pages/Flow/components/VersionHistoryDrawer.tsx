import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Collapse,
  Descriptions,
  Drawer,
  Empty,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
} from 'antd'

import type {
  FlowDraft,
  FlowDesignChange,
  FlowDesignRef,
  FlowDesignVersionDTO,
  FlowDesignVersionDetailDTO,
  FlowDesignVersionSource,
} from '../../../api/workflow'
import {
  compareFlowDesigns,
  fetchFlowDefinitionVersion,
  fetchFlowDefinitionVersions,
} from '../../../api/workflow'
import Icon from '../../../components/icons'
import { formatDateTime } from '../../../utils/format'
import { FlowDesignChanges } from './FlowDesignChanges'

const SOURCE_LABELS: Record<FlowDesignVersionSource, string> = {
  create: '新建',
  save: '保存',
  publish: '发布',
  rollback: '恢复',
}

const PAGE_SIZE = 20

interface VersionHistoryDrawerProps {
  hasLive: boolean
  draft?: FlowDraft | null
  open: boolean
  flowId: number
  readOnly: boolean
  onClose: () => void
  onRollback: (version: FlowDesignVersionDTO) => Promise<boolean>
}

/** 流程设计版本历史抽屉：查看完整快照并恢复到历史版本。 */
export default function VersionHistoryDrawer({
  hasLive,
  draft,
  open,
  flowId,
  readOnly,
  onClose,
  onRollback,
}: VersionHistoryDrawerProps) {
  const [versions, setVersions] = useState<FlowDesignVersionDTO[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [loadMoreError, setLoadMoreError] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [preview, setPreview] = useState<FlowDesignVersionDetailDTO | null>(null)
  const [rollingId, setRollingId] = useState<number | null>(null)
  const [compareFrom, setCompareFrom] = useState<number>()
  const [comparison, setComparison] = useState<{ title: string; changes: FlowDesignChange[]; restore?: FlowDesignVersionDTO }>()
  const [compareError, setCompareError] = useState('')
  const compareRequest = useRef(0)
  const liveAvailable = hasLive
  useEffect(() => {
    setComparison(undefined)
    setCompareError('')
    return () => { compareRequest.current++ }
  }, [flowId, open, draft?.revision, draft?.base_version_id, compareFrom, liveAvailable])

  const compare = async (version?: FlowDesignVersionDTO, restore = false) => {
    const draftRef: FlowDesignRef | undefined = draft ? {
      source: 'draft', revision: draft.revision, base_version_id: draft.base_version_id,
    } : undefined
    const left: FlowDesignRef = !version ? { source: 'live' }
      : compareFrom && !restore ? { source: 'history', version_id: compareFrom }
        : draftRef ?? { source: 'live' }
    const right: FlowDesignRef | undefined = version ? { source: 'history', version_id: version.id } : draftRef
    if (!right) return
    const request = ++compareRequest.current
    setCompareError('')
    try {
      const changes = await compareFlowDesigns(flowId, left, right)
      if (compareRequest.current !== request) return
      const label = (ref: FlowDesignRef) => ref.source === 'live' ? '线上'
        : ref.source === 'draft' ? `草稿 r${ref.revision}`
          : `v${versions.find(item => item.id === ref.version_id)?.version_no}`
      setComparison({ title: `${label(left)} → ${label(right)}`, changes, restore: restore ? version : undefined })
    } catch (error) {
      if (compareRequest.current !== request) return
      setCompareError(error instanceof Error ? error.message : '版本比较失败')
    }
  }

  const loadVersions = useCallback(async (targetPage = 1, append = false) => {
    if (!Number.isInteger(flowId) || flowId <= 0) return
    if (append) {
      setLoadingMore(true)
      setLoadMoreError('')
    } else {
      setLoading(true)
      setLoadError('')
    }
    try {
      const result = await fetchFlowDefinitionVersions(flowId, { page: targetPage, limit: PAGE_SIZE })
      const nextList = Array.isArray(result.list) ? result.list : []
      setVersions((prev) => {
        if (!append) return nextList
        const merged = new Map(prev.map((item) => [item.id, item]))
        nextList.forEach((item) => merged.set(item.id, item))
        return Array.from(merged.values())
      })
      setPage(targetPage)
      setTotal(Number(result.total) || nextList.length)
    } catch (error) {
      if (!append) {
        setVersions([])
        setTotal(0)
        setPage(1)
        setLoadError(error instanceof Error ? error.message : '加载版本历史失败')
      } else {
        setLoadMoreError(error instanceof Error ? error.message : '加载更多版本失败')
      }
    } finally {
      if (append) {
        setLoadingMore(false)
      } else {
        setLoading(false)
      }
    }
  }, [flowId])

  useEffect(() => {
    if (!open) return
    setPreview(null)
    setCompareFrom(undefined)
    setCompareError('')
    setComparison(undefined)
    setPreviewOpen(false)
    setLoadMoreError('')
    void loadVersions(1, false)
  }, [loadVersions, open])

  const openPreview = async (version: FlowDesignVersionDTO) => {
    setPreviewOpen(true)
    setPreview(null)
    setPreviewLoading(true)
    try {
      setPreview(await fetchFlowDefinitionVersion(flowId, version.id))
    } catch {
      setPreview(null)
    } finally {
      setPreviewLoading(false)
    }
  }

  const rollback = async (version: FlowDesignVersionDTO) => {
    setRollingId(version.id)
    try {
      const restored = await onRollback(version)
      if (restored) {
        await loadVersions(1, false)
      }
    } finally {
      setRollingId(null)
    }
  }

  const formText = useMemo(
    () => (preview ? JSON.stringify(preview.form_json || {}, null, 2) : ''),
    [preview],
  )
  const fillText = useMemo(
    () => (preview ? JSON.stringify(preview.fill_json || {}, null, 2) : ''),
    [preview],
  )
  const flowText = useMemo(
    () => (preview ? JSON.stringify(preview.flow_json || [], null, 2) : ''),
    [preview],
  )
  const settingsText = useMemo(
    () => (preview ? JSON.stringify(preview.settings_json || {}, null, 2) : ''),
    [preview],
  )

  return (
    <>
      <Drawer
        open={open}
        width={720}
        title="版本历史"
        onClose={onClose}
        extra={
          <Space wrap>
            {draft && liveAvailable && (
              <Button size="small" onClick={() => void compare()}>比较线上与草稿</Button>
            )}
            <Button
              size="small"
              icon={<Icon name="refresh" size={14} />}
              loading={loading}
              onClick={() => void loadVersions(1, false)}
            >
              刷新
            </Button>
          </Space>
        }
      >
        {readOnly && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 14 }}
            message="流程已发布，请先编辑新草稿，再从历史版本恢复。"
          />
        )}
        <Select
          allowClear aria-label="比较基准" style={{ width: '100%', marginBottom: 12 }}
          placeholder={draft ? '默认与当前草稿比较' : liveAvailable ? '默认与线上版本比较' : '选择历史版本作为比较基准'}
          options={versions.map((item) => ({ value: item.id, label: `v${item.version_no} · ${item.name}` }))}
          value={compareFrom} onChange={setCompareFrom}
        />
        {compareError && <Alert type="error" message={compareError} />}
        {loadMoreError && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 14 }}
            message={`加载更多版本失败：${loadMoreError}`}
          />
        )}
        {loading && versions.length === 0 ? (
          <div className="flow-version-state">
            <Spin />
            <span>正在加载版本历史…</span>
          </div>
        ) : loadError ? (
          <div className="flow-version-state is-error">
            <Icon name="error" size={28} />
            <span>{loadError}</span>
            <Button onClick={() => void loadVersions(1, false)}>重试</Button>
          </div>
        ) : versions.length === 0 ? (
          <Empty description="暂无设计版本。保存、发布或恢复流程后会生成版本记录。" />
        ) : (
          <div className="flow-version-list">
            {versions.map((version) => (
              <article key={version.id} className="flow-version-item">
                <div className="flow-version-head">
                  <div className="flow-version-title">
                    <Tag color="blue">v{version.version_no}</Tag>
                    <strong>{version.name || '未命名流程'}</strong>
                    <span className="flow-version-source">
                      {SOURCE_LABELS[version.source] || version.source}
                      {version.source === 'rollback' && version.source_version_no > 0
                        ? `自 v${version.source_version_no}`
                        : ''}
                    </span>
                  </div>
                  <div className="flow-version-actions">
                    <Button size="small" disabled={(!compareFrom && !draft && !liveAvailable) || compareFrom === version.id}
                      onClick={() => void compare(version)}>比较</Button>
                    <Button size="small" onClick={() => void openPreview(version)}>
                      查看
                    </Button>
                    {draft ? (
                      <Button size="small" disabled={readOnly || rollingId !== null} onClick={() => void compare(version, true)}>
                        恢复为草稿
                      </Button>
                    ) : <Popconfirm
                      title={`恢复到版本 v${version.version_no}？`}
                      description="当前未发布的流程设计将被该版本覆盖，并生成一条新的恢复记录。"
                      okText="恢复"
                      cancelText="取消"
                      disabled={readOnly || rollingId !== null}
                      onConfirm={() => rollback(version)}
                    >
                      <Button
                        size="small"
                        type="primary"
                        danger
                        disabled={readOnly || rollingId !== null}
                        loading={rollingId === version.id}
                      >
                        恢复此版本
                      </Button>
                    </Popconfirm>}
                  </div>
                </div>
                {version.description && (
                  <p className="flow-version-description">{version.description}</p>
                )}
                <div className="flow-version-meta">
                  <span>{version.creator_name || `用户 #${version.create_uid}`}</span>
                  <span>{formatDateTime(version.create_time)}</span>
                </div>
              </article>
            ))}
            {versions.length < total && (
              <div style={{ textAlign: 'center', marginTop: 12 }}>
                <Button
                  loading={loadingMore}
                  onClick={() => void loadVersions(page + 1, true)}
                >
                  加载更多（已显示 {versions.length}/{total}）
                </Button>
              </div>
            )}
          </div>
        )}
      </Drawer>
      <Modal
        open={Boolean(comparison)} width={900} title={`设计差异 · ${comparison?.title}`}
        onCancel={() => setComparison(undefined)}
        okText={comparison?.restore ? '保留当前副本并恢复为草稿' : '关闭'}
        cancelText="取消" confirmLoading={rollingId !== null}
        onOk={async () => {
          if (comparison?.restore) await rollback(comparison.restore)
          setComparison(undefined)
        }}
      >
        {comparison && <FlowDesignChanges changes={comparison.changes} />}
      </Modal>

      <Modal
        open={previewOpen}
        width={820}
        title={preview ? `版本 v${preview.version_no} 快照` : '版本快照'}
        footer={null}
        destroyOnHidden
        onCancel={() => setPreviewOpen(false)}
      >
        {previewLoading ? (
          <div className="flow-version-state">
            <Spin />
            <span>正在读取版本快照…</span>
          </div>
        ) : !preview ? (
          <Empty description="版本快照加载失败" />
        ) : (
          <>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="流程名称">{preview.name}</Descriptions.Item>
              <Descriptions.Item label="版本来源">
                {SOURCE_LABELS[preview.source] || preview.source}
                {preview.source === 'rollback' && preview.source_version_no > 0
                  ? `自 v${preview.source_version_no}`
                  : ''}
              </Descriptions.Item>
              <Descriptions.Item label="表单字段">
                {preview.form_json?.rule?.length || 0} 个
              </Descriptions.Item>
              <Descriptions.Item label="流程节点">
                {preview.flow_json?.length || 0} 个
              </Descriptions.Item>
              <Descriptions.Item label="创建人">
                {preview.creator_name || `用户 #${preview.create_uid}`}
              </Descriptions.Item>
              <Descriptions.Item label="创建时间">
                {formatDateTime(preview.create_time)}
              </Descriptions.Item>
              <Descriptions.Item label="说明" span={2}>
                {preview.description || '—'}
              </Descriptions.Item>
            </Descriptions>
            <Collapse
              style={{ marginTop: 16 }}
              items={[
                {
                  key: 'settings',
                  label: '基础设置 JSON',
                  children: <pre className="flow-version-json">{settingsText}</pre>,
                },
                {
                  key: 'form',
                  label: '表单设计 JSON',
                  children: <pre className="flow-version-json">{formText}</pre>,
                },
                {
                  key: 'fill',
                  label: '填单设置 JSON',
                  children: <pre className="flow-version-json">{fillText}</pre>,
                },
                {
                  key: 'flow',
                  label: '流程设定 JSON',
                  children: <pre className="flow-version-json">{flowText}</pre>,
                },
              ]}
            />
          </>
        )}
      </Modal>
    </>
  )
}
