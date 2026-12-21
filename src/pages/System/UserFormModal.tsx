import { useEffect, useState } from 'react'
import { App, Form, Input, Modal, Select } from 'antd'

import type { DeptDTO, RoleDTO, SystemStatus, UserDTO } from '../../api/system'
import { createUser, updateUser } from '../../api/system'
import { errorMessage } from '../../utils/error'
import { STATUS_OPTIONS } from './common'
import { buildDeptSelectOptions } from './helpers'

interface UserFormValues {
  username: string
  nickname: string
  password?: string
  dept_id?: number
  status: SystemStatus
  role_ids?: number[]
}

export interface UserFormModalProps {
  open: boolean
  user: UserDTO | null
  depts: DeptDTO[]
  roles: RoleDTO[]
  onCancel: () => void
  onSaved: () => void
}

// UserFormModal 新建/编辑用户弹窗：新建需用户名与初始密码，编辑调整昵称、部门、状态与角色。
export default function UserFormModal({
  open,
  user,
  depts,
  roles,
  onCancel,
  onSaved,
}: UserFormModalProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<UserFormValues>()
  const [submitting, setSubmitting] = useState(false)
  const editing = user !== null

  useEffect(() => {
    if (!open) {
      return
    }
    form.resetFields()
    if (user) {
      form.setFieldsValue({
        username: user.username,
        nickname: user.nickname,
        dept_id: user.dept_id || undefined,
        status: user.status,
        role_ids: user.role_ids ?? [],
      })
    } else {
      form.setFieldsValue({ status: 1, role_ids: [] })
    }
  }, [open, user, form])

  const handleSubmit = async () => {
    let values: UserFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSubmitting(true)
    try {
      if (user) {
        await updateUser(user.id, {
          nickname: values.nickname.trim(),
          dept_id: values.dept_id ?? 0,
          status: values.status,
          role_ids: values.role_ids ?? [],
        })
        message.success('用户已更新')
      } else {
        await createUser({
          username: values.username.trim(),
          nickname: values.nickname.trim(),
          password: values.password ?? '',
          dept_id: values.dept_id ?? 0,
          status: values.status,
          role_ids: values.role_ids ?? [],
        })
        message.success('用户已创建')
      }
      onSaved()
    } catch (error) {
      message.error(errorMessage(error, editing ? '更新用户失败' : '创建用户失败'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title={editing ? '编辑用户' : '新建用户'}
      open={open}
      width={560}
      okText={editing ? '保存' : '创建'}
      confirmLoading={submitting}
      onOk={() => void handleSubmit()}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        <Form.Item
          name="username"
          label="用户名"
          rules={
            editing
              ? []
              : [
                  { required: true, message: '请输入用户名' },
                  { max: 64, message: '用户名不能超过 64 个字符' },
                ]
          }
        >
          <Input placeholder="请输入用户名" autoComplete="off" disabled={editing} />
        </Form.Item>
        <Form.Item
          name="nickname"
          label="昵称"
          rules={[
            { required: true, message: '请输入昵称' },
            { max: 64, message: '昵称不能超过 64 个字符' },
          ]}
        >
          <Input placeholder="请输入昵称" />
        </Form.Item>
        {!editing && (
          <Form.Item
            name="password"
            label="初始密码"
            rules={[
              { required: true, message: '请输入初始密码' },
              { min: 6, message: '密码至少 6 位' },
            ]}
          >
            <Input.Password placeholder="至少 6 位" autoComplete="new-password" />
          </Form.Item>
        )}
        <Form.Item name="dept_id" label="所属部门">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="请选择部门"
            options={buildDeptSelectOptions(depts)}
          />
        </Form.Item>
        <Form.Item name="role_ids" label="角色">
          <Select
            mode="multiple"
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="请选择角色（可多选）"
            options={roles.map((role) => ({
              value: role.id,
              label: `${role.name}（${role.code}）`,
            }))}
          />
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
