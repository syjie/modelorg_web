import { useEffect, useState } from 'react'
import { App, Form, Input, InputNumber, Modal, Select, TreeSelect } from 'antd'

import { fetchEntities, type EntityListItem } from '../../api/entity'
import type { MenuDTO, MenuTargetType, SystemStatus } from '../../api/system'
import { createMenu, updateMenu } from '../../api/system'
import { fetchFlowDefinitions, type FlowDefinitionListItem } from '../../api/workflow'
import { errorMessage } from '../../utils/error'
import { STATUS_OPTIONS } from './common'
import { toMenuSelectTreeData } from './helpers'

interface MenuFormValues {
  parent_id?: number
  title: string
  target_type: MenuTargetType
  target_key?: string
  target_id?: number
  icon?: string
  sort?: number
  status: SystemStatus
}

export interface MenuFormModalProps {
  open: boolean
  menu: MenuDTO | null
  menus: MenuDTO[]
  onCancel: () => void
  onSaved: () => void
}

const TARGET_TYPE_OPTIONS: Array<{ value: MenuTargetType; label: string }> = [
  { value: 'group', label: '菜单分组' },
  { value: 'page', label: '应用内置页面' },
  { value: 'entity', label: '已发布实体' },
  { value: 'flow', label: '已发布流程' },
]

const PAGE_OPTIONS = [
  { value: 'workbench', label: '工作台（/app）' },
  { value: 'tasks', label: '我的待办（/app/tasks）' },
  { value: 'messages', label: '消息中心（/app/messages）' },
  { value: 'settings', label: '个人设置（/app/settings）' },
]

const PAGE_PATHS: Record<string, string> = {
  workbench: '/app',
  tasks: '/app/tasks',
  messages: '/app/messages',
  settings: '/app/settings',
}

function targetPath(values: Partial<MenuFormValues>) {
  if (values.target_type === 'page') {
    return PAGE_PATHS[values.target_key || ''] || '/app'
  }
  if (values.target_type === 'entity') {
    return `/app/entities/${values.target_id || ':id'}`
  }
  if (values.target_type === 'flow') {
    return `/app/flows/${values.target_id || ':id'}/start`
  }
  return ''
}

/** 菜单表单：只允许指向内置应用页面或已发布的实体、流程目标。 */
export default function MenuFormModal({
  open,
  menu,
  menus,
  onCancel,
  onSaved,
}: MenuFormModalProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<MenuFormValues>()
  const [submitting, setSubmitting] = useState(false)
  const [entities, setEntities] = useState<EntityListItem[]>([])
  const [flows, setFlows] = useState<FlowDefinitionListItem[]>([])
  const [targetLoading, setTargetLoading] = useState(false)
  const targetType = Form.useWatch('target_type', form)
  const targetKey = Form.useWatch('target_key', form)
  const targetId = Form.useWatch('target_id', form)
  const editing = menu !== null

  useEffect(() => {
    if (!open) {
      return
    }
    form.resetFields()
    form.setFieldsValue(
      menu
        ? {
            parent_id: menu.parent_id || undefined,
            title: menu.title,
            target_type: menu.target_type || 'group',
            target_key: menu.target_key || undefined,
            target_id: menu.target_id || undefined,
            icon: menu.icon,
            sort: menu.sort,
            status: menu.status,
          }
        : {
            target_type: 'group',
            icon: '',
            sort: 0,
            status: 1,
          },
    )
  }, [open, menu, form])

  useEffect(() => {
    if (!open || (targetType !== 'entity' && targetType !== 'flow')) {
      return
    }
    let active = true
    setTargetLoading(true)
    Promise.all([
      fetchEntities({ page: 1, limit: 500, status: 1 }),
      fetchFlowDefinitions({ page: 1, limit: 500, status: 1 }),
    ])
      .then(([entityResult, flowResult]) => {
        if (!active) {
          return
        }
        setEntities(entityResult.list)
        setFlows(flowResult.list)
      })
      .catch((error) => {
        if (active) {
          message.error(errorMessage(error, '加载可选目标失败'))
        }
      })
      .finally(() => {
        if (active) {
          setTargetLoading(false)
        }
      })
    return () => {
      active = false
    }
  }, [open, targetType, message])

  const handleSubmit = async () => {
    let values: MenuFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSubmitting(true)
    const payload = {
      parent_id: values.parent_id ?? 0,
      title: values.title.trim(),
      target_type: values.target_type,
      target_key:
        values.target_type === 'page' ? (values.target_key || '').trim() : '',
      target_id:
        values.target_type === 'entity' || values.target_type === 'flow'
          ? Number(values.target_id)
          : 0,
      icon: (values.icon ?? '').trim(),
      sort: values.sort ?? 0,
      status: values.status,
    }
    try {
      if (menu) {
        await updateMenu(menu.id, payload)
        message.success('菜单已更新')
      } else {
        await createMenu(payload)
        message.success('菜单已创建')
      }
      onSaved()
    } catch (error) {
      message.error(errorMessage(error, editing ? '更新菜单失败' : '创建菜单失败'))
    } finally {
      setSubmitting(false)
    }
  }

  const entityOptions = entities.map((item) => ({ value: item.id, label: item.name }))
  const flowOptions = flows.map((item) => ({ value: item.id, label: item.name }))
  if (menu?.target_type === 'entity' && menu.target_id && !entityOptions.some((opt) => opt.value === menu.target_id)) {
    entityOptions.push({ value: menu.target_id, label: `当前实体 #${menu.target_id}` })
  }
  if (menu?.target_type === 'flow' && menu.target_id && !flowOptions.some((opt) => opt.value === menu.target_id)) {
    flowOptions.push({ value: menu.target_id, label: `当前流程 #${menu.target_id}` })
  }

  return (
    <Modal
      title={editing ? '编辑菜单' : '新建菜单'}
      open={open}
      width={580}
      okText={editing ? '保存' : '创建'}
      confirmLoading={submitting}
      onOk={() => void handleSubmit()}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        <Form.Item name="parent_id" label="上级菜单">
          <TreeSelect
            allowClear
            showSearch
            treeNodeFilterProp="title"
            placeholder="无（顶级菜单）"
            treeDefaultExpandAll
            treeData={toMenuSelectTreeData(menus, menu?.id)}
          />
        </Form.Item>
        <Form.Item
          name="title"
          label="菜单标题"
          rules={[
            { required: true, message: '请输入菜单标题' },
            { max: 64, message: '菜单标题不能超过 64 个字符' },
          ]}
        >
          <Input placeholder="请输入菜单标题" />
        </Form.Item>
        <Form.Item
          name="target_type"
          label="菜单类型"
          rules={[{ required: true, message: '请选择菜单类型' }]}
        >
          <Select
            options={TARGET_TYPE_OPTIONS}
            onChange={() => form.setFieldsValue({ target_key: undefined, target_id: undefined })}
          />
        </Form.Item>
        {targetType === 'page' && (
          <Form.Item
            name="target_key"
            label="应用页面"
            rules={[{ required: true, message: '请选择应用页面' }]}
          >
            <Select options={PAGE_OPTIONS} placeholder="选择页面" />
          </Form.Item>
        )}
        {targetType === 'entity' && (
          <Form.Item
            name="target_id"
            label="实体"
            rules={[{ required: true, message: '请选择已发布实体' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              loading={targetLoading}
              options={entityOptions}
              placeholder="选择已发布实体"
            />
          </Form.Item>
        )}
        {targetType === 'flow' && (
          <Form.Item
            name="target_id"
            label="流程"
            rules={[{ required: true, message: '请选择已发布流程' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              loading={targetLoading}
              options={flowOptions}
              placeholder="选择已发布流程"
            />
          </Form.Item>
        )}
        {targetType !== 'group' && (
          <div className="v-meta" style={{ margin: '-10px 0 14px' }}>
            应用端地址：{targetPath({ target_type: targetType, target_key: targetKey, target_id: targetId })}
          </div>
        )}
        <Form.Item
          name="icon"
          label="图标"
          tooltip="填写 Material Symbols 图标名，如 home、settings"
          rules={[{ max: 64, message: '图标名不能超过 64 个字符' }]}
        >
          <Input placeholder="图标名（文本）" />
        </Form.Item>
        <Form.Item name="sort" label="排序">
          <InputNumber min={0} precision={0} style={{ width: '100%' }} placeholder="数值越小越靠前" />
        </Form.Item>
        <Form.Item
          name="status"
          label="状态"
          rules={[{ required: true, message: '请选择状态' }]}
        >
          <Select options={STATUS_OPTIONS} />
        </Form.Item>
      </Form>
    </Modal>
  )
}
