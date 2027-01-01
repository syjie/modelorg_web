import { useEffect, useState } from 'react'
import { App, Form, Input, InputNumber, Modal, Select } from 'antd'

import type { MenuDTO, MenuTargetType, SystemStatus } from '../../api/system'
import { createMenu, updateMenu } from '../../api/system'
import { isEntityModule, isFlowModule, isNavigationMenu } from '../../utils/menu'
import { fetchFlowDefinitions, type FlowDefinitionListItem } from '../../api/workflow'
import { errorMessage } from '../../utils/error'
import { STATUS_OPTIONS } from './common'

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
  parentId?: number
  onCancel: () => void
  onSaved: () => void
}

const TARGET_TYPE_OPTIONS: Array<{ value: MenuTargetType; label: string }> = [
  { value: 'group', label: '目录' },
  { value: 'page', label: '应用内置页面' },
  { value: 'flow', label: '已发布流程' },
  { value: 'button', label: '按钮' },
]

const PAGE_OPTIONS = [
  { value: 'workbench', label: '工作台（/app）' },
  { value: 'flows', label: '流程（/app/flows）' },
  { value: 'tasks', label: '我的待办（/app/tasks）' },
  { value: 'messages', label: '消息中心（/app/messages）' },
  { value: 'settings', label: '个人设置（/app/settings）' },
]

const PAGE_PATHS: Record<string, string> = {
  workbench: '/app',
  flows: '/app/flows',
  tasks: '/app/tasks',
  messages: '/app/messages',
  settings: '/app/settings',
}

function targetPath(values: Partial<MenuFormValues>) {
  if (values.target_type === 'page') {
    return PAGE_PATHS[values.target_key || ''] || '/app'
  }
  if (values.target_type === 'flow') {
    return `/app/flows/${values.target_id || ':id'}/start`
  }
  return ''
}

function parentOptions(menus: MenuDTO[], targetType: MenuTargetType | undefined, menu: MenuDTO | null) {
  if (targetType === 'button') {
    const options = menus.flatMap(module => (module.children || []).flatMap(child => {
      if (child.id === menu?.id) return []
      if (isNavigationMenu(child) && child.target_type !== 'entity') return [{ value: child.id, label: `${module.title} / ${child.title}` }]
      return (child.children || []).filter(item => isNavigationMenu(item) && item.target_type !== 'entity' && item.id !== menu?.id)
        .map(item => ({ value: item.id, label: `${module.title} / ${child.title} / ${item.title}` }))
    }))
    return [{ label: '按钮（菜单下）', options }]
  }
  const modules = menus.filter(item => item.id !== menu?.id && (
    targetType === 'flow' ? isFlowModule(item) :
    targetType === 'group' ? !isEntityModule(item) && (item.target_type === 'group' || isFlowModule(item)) :
    item.target_type === 'group' || isFlowModule(item)
  ))
  const firstLevel = modules.map(item => ({ value: item.id, label: item.title }))
  const secondLevel = modules.flatMap(module => (module.children || [])
    .filter(child => child.id !== menu?.id && child.target_type === 'group')
    .map(child => ({ value: child.id, label: `${module.title} / ${child.title}` })))
  const options = []
  if (targetType !== 'flow' && (targetType !== 'group' || menu?.parent_id === 0)) {
    options.push({ label: '模块', options: [{ value: 0, label: '模块（最左侧导航）' }] })
  }
  if (firstLevel.length) options.push({ label: targetType === 'group' ? '目录（模块下）' : '菜单（模块下）', options: firstLevel })
  if (secondLevel.length && targetType !== 'group' && !menu?.children?.some(child => child.target_type !== 'button')) options.push({ label: '菜单（目录下）', options: secondLevel })
  return options
}

/** 菜单表单：配置系统内置导航和流程菜单。 */
export default function MenuFormModal({
  open,
  menu,
  menus,
  parentId,
  onCancel,
  onSaved,
}: MenuFormModalProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<MenuFormValues>()
  const [submitting, setSubmitting] = useState(false)
  const [flows, setFlows] = useState<FlowDefinitionListItem[]>([])
  const [targetLoading, setTargetLoading] = useState(false)
  const targetType = Form.useWatch('target_type', form)
  const targetKey = Form.useWatch('target_key', form)
  const targetId = Form.useWatch('target_id', form)
  const editing = menu !== null
  const fixedFlow = menu !== null && isFlowModule(menu)
  const flowModule = menus.find(isFlowModule)
  const parentModule = menus.find(item => item.id === parentId || item.children?.some(child => child.id === parentId || child.children?.some(nested => nested.id === parentId)))
  const parentMenu = parentModule?.children?.flatMap(child => [child, ...(child.children || [])]).find(child => child.id === parentId)
  const buttonOnly = Boolean(parentMenu && isNavigationMenu(parentMenu))
  const defaultTarget = buttonOnly ? 'button' : parentModule && isFlowModule(parentModule) ? 'flow' : 'page'
  const placementOptions = parentOptions(menus, targetType, menu)

  useEffect(() => {
    if (!open) {
      return
    }
    form.resetFields()
    form.setFieldsValue(
      menu
        ? {
            parent_id: menu.parent_id,
            title: menu.title,
            target_type: menu.target_type || 'group',
            target_key: menu.target_key || undefined,
            target_id: menu.target_id || undefined,
            icon: menu.icon,
            sort: menu.sort,
            status: menu.status,
          }
        : {
            parent_id: parentId ?? 0,
            target_type: defaultTarget,
            icon: '',
            sort: 0,
            status: 1,
          },
    )
  }, [open, menu, form, parentId, defaultTarget])

  useEffect(() => {
    if (!open || targetType !== 'flow') {
      return
    }
    let active = true
    setTargetLoading(true)
    fetchFlowDefinitions({ page: 1, limit: 500, status: 1 })
      .then((flowResult) => {
        if (!active) {
          return
        }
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
        values.target_type === 'page' || values.target_type === 'button' ? (values.target_key || '').trim() : '',
      target_id:
        values.target_type === 'flow'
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

  const flowOptions = flows.map((item) => ({ value: item.id, label: item.name }))
  if (menu?.target_type === 'flow' && menu.target_id && !flowOptions.some((opt) => opt.value === menu.target_id)) {
    flowOptions.push({ value: menu.target_id, label: `当前流程 #${menu.target_id}` })
  }

  return (
    <Modal
      title={editing ? '编辑菜单' : buttonOnly ? '添加按钮' : '新建内置菜单'}
      open={open}
      width={580}
      okText={editing ? '保存' : '创建'}
      confirmLoading={submitting}
      onOk={() => void handleSubmit()}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        {!fixedFlow && <Form.Item
          name="parent_id"
          label="菜单层级及上级"
          rules={[{ required: true, message: '请选择菜单位置' }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="选择所属模块、目录或菜单"
            options={placementOptions}
          />
        </Form.Item>}
        <Form.Item
          name="title"
          label={targetType === 'button' ? '按钮名称' : '菜单标题'}
          rules={[
            { required: true, message: '请输入菜单标题' },
            { max: 64, message: '菜单标题不能超过 64 个字符' },
          ]}
        >
          <Input placeholder="请输入菜单标题" />
        </Form.Item>
        <Form.Item hidden={fixedFlow || buttonOnly}
          name="target_type"
          label="菜单类型"
          rules={[{ required: true, message: '请选择菜单类型' }]}
        >
          <Select
            options={TARGET_TYPE_OPTIONS}
            onChange={(value) => {
              form.setFieldsValue({ target_key: undefined, target_id: undefined })
              const currentParent = form.getFieldValue('parent_id')
              const options = parentOptions(menus, value, menu)
              if (!options.some(group => group.options.some(option => option.value === currentParent))) {
                form.setFieldValue('parent_id', value === 'flow' ? flowModule?.id : undefined)
              }
            }}
          />
        </Form.Item>
        {targetType === 'page' && (
          <Form.Item
            name="target_key"
            label="应用页面"
            rules={[{ required: true, message: '请选择应用页面' }]}
          >
            <Select disabled={fixedFlow} options={fixedFlow ? PAGE_OPTIONS : PAGE_OPTIONS.filter(option => option.value !== 'flows')} placeholder="选择页面" />
          </Form.Item>
        )}
        {targetType === 'button' && (
          <Form.Item
            name="target_key"
            label="权限标识"
            rules={[{ required: true, message: '请输入按钮权限标识', whitespace: true }, { max: 64, message: '权限标识不能超过 64 个字符' }]}
          >
            <Input placeholder="例如 create、edit、delete" />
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
        {targetType !== 'group' && targetType !== 'button' && (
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
