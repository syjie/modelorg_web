import { useEffect, useState } from 'react'
import { App, Form, Input, Modal, Select } from 'antd'

import type { RoleDTO, SystemStatus } from '../../api/system'
import { createRole, updateRole } from '../../api/system'
import { errorMessage } from '../../utils/error'
import { STATUS_OPTIONS } from './common'

interface RoleFormValues {
  name: string
  code?: string
  status: SystemStatus
}

export interface RoleFormModalProps {
  open: boolean
  role: RoleDTO | null
  onCancel: () => void
  onSaved: () => void
}

// RoleFormModal 新建/编辑角色弹窗：编码创建后不可修改，编辑仅调整名称与状态。
export default function RoleFormModal({
  open,
  role,
  onCancel,
  onSaved,
}: RoleFormModalProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<RoleFormValues>()
  const [submitting, setSubmitting] = useState(false)
  const editing = role !== null

  useEffect(() => {
    if (!open) {
      return
    }
    form.resetFields()
    if (role) {
      form.setFieldsValue({
        name: role.name,
        code: role.code,
        status: role.status,
      })
    } else {
      form.setFieldsValue({ status: 1 })
    }
  }, [open, role, form])

  const handleSubmit = async () => {
    let values: RoleFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSubmitting(true)
    try {
      if (role) {
        await updateRole(role.id, {
          name: values.name.trim(),
          status: values.status,
        })
        message.success('角色已更新')
      } else {
        await createRole({
          name: values.name.trim(),
          code: (values.code ?? '').trim(),
          status: values.status,
        })
        message.success('角色已创建')
      }
      onSaved()
    } catch (error) {
      message.error(errorMessage(error, editing ? '更新角色失败' : '创建角色失败'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title={editing ? '编辑角色' : '新建角色'}
      open={open}
      okText={editing ? '保存' : '创建'}
      confirmLoading={submitting}
      onOk={() => void handleSubmit()}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        <Form.Item
          name="name"
          label="角色名称"
          rules={[
            { required: true, message: '请输入角色名称' },
            { max: 64, message: '角色名称不能超过 64 个字符' },
          ]}
        >
          <Input placeholder="请输入角色名称" />
        </Form.Item>
        <Form.Item
          name="code"
          label="角色编码"
          rules={
            editing
              ? []
              : [
                  { required: true, message: '请输入角色编码' },
                  { max: 64, message: '角色编码不能超过 64 个字符' },
                  { pattern: /^[A-Za-z0-9_-]+$/, message: '仅支持字母、数字、下划线与短横线' },
                ]
          }
        >
          <Input placeholder="如 flow_admin" disabled={editing} autoComplete="off" />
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
