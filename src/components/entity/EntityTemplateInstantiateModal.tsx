import { useEffect, useRef, useState } from 'react'
import { Alert, App, Button, Input, Modal, Space, Tag } from 'antd'
import { useNavigate } from 'react-router-dom'

import type {
  EntityTemplateInstantiateInputDTO,
  EntityTemplatePreviewDTO,
  EntityTemplateRelationTargetDTO,
  EntityTemplateSummaryDTO,
} from '../../api/entity'
import {
  copyEntityStructure,
  instantiateEntityTemplate,
  previewEntityStructureCopy,
  previewEntityTemplateInstantiation,
} from '../../api/entity'
import { errorMessage } from '../../utils/error'

interface EntityTemplateInstantiateModalProps {
  open: boolean
  mode: 'template' | 'copy'
  template?: EntityTemplateSummaryDTO | null
  sourceEntity?: { id: number; name: string; api_name: string } | null
  onClose: () => void
  onCreated?: () => void
}

function copyAPIName(apiName: string): string {
  const base = `${apiName || 'entity'}_copy`.toLowerCase()
  return base.slice(0, 64)
}

/** EntityTemplateInstantiateModal 预览依赖和编码冲突后从模板或结构复制生成草稿实体。 */
export default function EntityTemplateInstantiateModal({
  open,
  mode,
  template,
  sourceEntity,
  onClose,
  onCreated,
}: EntityTemplateInstantiateModalProps) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const previewRequestId = useRef(0)
  const createRequestId = useRef(0)
  const creatingRef = useRef(false)
  const [name, setName] = useState('')
  const [apiName, setApiName] = useState('')
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [relationTargets, setRelationTargets] = useState<EntityTemplateRelationTargetDTO[]>([])
  const [preview, setPreview] = useState<EntityTemplatePreviewDTO | null>(null)
  const [dirty, setDirty] = useState(true)
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)

  const sourceName = template?.source_entity_name || sourceEntity?.name || ''
  const sourceAPI = template?.source_entity_api_name || sourceEntity?.api_name || ''

  const requestInput = (
    nextName = name,
    nextAPI = apiName,
    nextMapping = mapping,
  ): EntityTemplateInstantiateInputDTO => ({
    name: nextName.trim(),
    api_name: nextAPI.trim(),
    relation_targets: Object.fromEntries(
      Object.entries(nextMapping)
        .map(([source, target]) => [source, target.trim()])
        .filter(([, target]) => Boolean(target)),
    ),
  })

  const runPreview = async (
    nextName = name,
    nextAPI = apiName,
    nextMapping = mapping,
  ) => {
    const input = requestInput(nextName, nextAPI, nextMapping)
    const requestId = previewRequestId.current + 1
    previewRequestId.current = requestId
    setLoading(true)
    try {
      const result =
        mode === 'template'
          ? await previewEntityTemplateInstantiation(template!.id, input)
          : await previewEntityStructureCopy(sourceEntity!.id, input)
      if (previewRequestId.current !== requestId) return
      setPreview(result)
      setRelationTargets(result.relation_targets)
      setDirty(false)
    } catch (error) {
      if (previewRequestId.current === requestId) {
        message.error(errorMessage(error, '模板预览失败'))
      }
    } finally {
      if (previewRequestId.current === requestId) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    if (!open || (mode === 'template' ? !template : !sourceEntity)) return
    const initialName = `${sourceName}副本`
    const initialAPI = copyAPIName(sourceAPI)
    setName(initialName)
    setApiName(initialAPI)
    setMapping({})
    setRelationTargets([])
    setPreview(null)
    setDirty(true)
    createRequestId.current += 1
    creatingRef.current = false
    setCreating(false)
    void runPreview(initialName, initialAPI, {})
    return () => {
      previewRequestId.current += 1
      createRequestId.current += 1
      creatingRef.current = false
    }
    // source identity is fixed while the modal is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, template?.id, sourceEntity?.id])

  const create = async () => {
    if (creatingRef.current) return
    const requestId = createRequestId.current + 1
    createRequestId.current = requestId
    creatingRef.current = true
    const input = requestInput()
    setCreating(true)
    try {
      const result =
        mode === 'template'
          ? await instantiateEntityTemplate(template!.id, input)
          : await copyEntityStructure(sourceEntity!.id, input)
      if (createRequestId.current !== requestId) return
      creatingRef.current = false
      message.success(`${mode === 'template' ? '已从模板创建' : '已复制结构'}：${result.entity_name}（草稿）`)
      onCreated?.()
      onClose()
      navigate(`/admin/entities/${result.entity_id}`)
    } catch (error) {
      if (createRequestId.current === requestId) {
        creatingRef.current = false
        message.error(errorMessage(error, '生成草稿实体失败'))
      }
    } finally {
      if (createRequestId.current === requestId) {
        creatingRef.current = false
        setCreating(false)
      }
    }
  }

  const close = () => {
    previewRequestId.current += 1
    createRequestId.current += 1
    creatingRef.current = false
    setLoading(false)
    setCreating(false)
    onClose()
  }

  const invalidatePreview = () => {
    previewRequestId.current += 1
    setDirty(true)
    setLoading(false)
  }

  const updateName = (value: string) => {
    invalidatePreview()
    setName(value)
  }

  const updateAPI = (value: string) => {
    invalidatePreview()
    setApiName(value)
  }

  const updateMapping = (source: string, target: string) => {
    invalidatePreview()
    setMapping((current) => ({ ...current, [source]: target }))
  }

  const title = mode === 'template' ? `从模板新建：${template?.name || ''}` : `复制结构：${sourceName}`
  const description =
    mode === 'template'
      ? '模板只包含设计元数据。生成的新实体为草稿，默认不向应用开放，不继承原发布状态、记录、运行或实例 ID、角色授权。'
      : '复制字段、关系、布局、规则和共享视图结构，不复制业务记录、运行或实例 ID、发布状态或角色授权；新实体为草稿且默认不向应用开放。'

  return (
    <Modal
      title={title}
      open={open}
      width={760}
      onCancel={close}
      destroyOnHidden
      footer={
        <Space>
          <Button onClick={close}>取消</Button>
          <Button disabled={creating} loading={loading} onClick={() => void runPreview()}>
            重新预览
          </Button>
          <Button
            type="primary"
            loading={creating}
            disabled={!preview?.valid || dirty || loading}
            onClick={() => void create()}
          >
            生成草稿实体
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={14} style={{ width: '100%' }}>
        <Alert type="info" showIcon message={description} />
        <label className="v-field">
          <span className="v-label">新实体名称</span>
          <Input
            aria-label="新实体名称"
            maxLength={64}
            disabled={creating}
            value={name}
            onChange={(event) => updateName(event.target.value)}
          />
        </label>
        <label className="v-field">
          <span className="v-label">新实体 API 名称</span>
          <Input
            aria-label="新实体 API 名称"
            maxLength={64}
            disabled={creating}
            value={apiName}
            onChange={(event) => updateAPI(event.target.value)}
          />
        </label>
        {relationTargets.length > 0 && (
          <section className="v-panel" style={{ padding: 12 }}>
            <strong>重新绑定跨实体关系</strong>
            <p className="v-meta">填写目标实体当前 API 名称；未绑定时禁止生成。</p>
            <Space direction="vertical" style={{ width: '100%' }}>
              {relationTargets.map((target) => (
                <label key={target.source_api_name} className="v-field">
                  <span className="v-label">
                    {target.source_name || target.source_api_name}
                    <Tag style={{ marginLeft: 6 }}>{target.source_api_name}</Tag>
                  </span>
                  <Input
                    aria-label={`绑定${target.source_api_name}`}
                    placeholder="目标实体 API 名称"
                    disabled={creating}
                    value={mapping[target.source_api_name] || ''}
                    onChange={(event) =>
                      updateMapping(target.source_api_name, event.target.value)
                    }
                  />
                </label>
              ))}
            </Space>
          </section>
        )}
        {preview && (
          <Alert
            type={preview.valid ? 'success' : 'warning'}
            showIcon
            message={
              preview.valid
                ? '依赖检查通过，可生成新草稿'
                : `发现 ${preview.issues.length} 个阻断项`
            }
            description={
              preview.valid ? (
                <Space wrap>
                  <Tag>{preview.counts.fields} 字段</Tag>
                  <Tag>{preview.counts.relations} 关系</Tag>
                  <Tag>{preview.counts.layouts} 布局</Tag>
                  <Tag>{preview.counts.rules} 规则</Tag>
                  <Tag>{preview.counts.unique_rules} 唯一约束</Tag>
                  <Tag>{preview.counts.views} 视图</Tag>
                </Space>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {preview.issues.map((issue, index) => (
                    <li key={`${issue.code}-${issue.path}-${index}`}>{issue.message}</li>
                  ))}
                </ul>
              )
            }
          />
        )}
        {dirty && preview && (
          <span className="v-meta">名称或关系绑定已修改，请重新预览后再生成。</span>
        )}
      </Space>
    </Modal>
  )
}
