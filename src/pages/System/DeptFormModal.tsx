import { useEffect, useState } from 'react'
import { App, Form, Input, InputNumber, Modal, Select } from 'antd'

import type { DeptDTO, SystemStatus, UserOption } from '../../api/system'
import { createDept, updateDept } from '../../api/system'
import { errorMessage } from '../../utils/error'
import { STATUS_OPTIONS } from './common'
import { buildDeptSelectOptions } from './helpers'

interface DeptFormValues {
  name: string
  parent_id?: number
  leader_uid?: number
  sort?: number
  status?: SystemStatus
}

export interface DeptFormModalProps {
  open: boolean
  dept: DeptDTO | null
  depts: DeptDTO[]
  users: UserOption[]
  onCancel: () => void
  onSaved: () => void
}

// DeptFormModal 新增/编辑部门弹窗：上级部门排除自身与后代，负责人从用户列表选择。
export default function DeptFormModal({
  open,
  dept,
  depts,
  users,
  onCancel,
  onSaved,
}: DeptFormModalProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<DeptFormValues>()
  const [submitting, setSubmitting] = useState(false)
  const editing = dept !== null

  useEffect(() => {
    if (!open) {
      return
    }
    form.resetFields()
    if (dept) {
      form.setFieldsValue({
        name: dept.name,
        parent_id: dept.parent_id || undefined,
        leader_uid: dept.leader_uid || undefined,
        sort: dept.sort,
        status: dept.status,
      })
    } else {
      form.setFieldsValue({ sort: 0 })
    }
  }, [open, dept, form])

  const handleSubmit = async () => {
    let values: DeptFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSubmitting(true)
    try {
      if (dept) {
        await updateDept(dept.id, {
          name: values.name.trim(),
          parent_id: values.parent_id ?? 0,
          sort: values.sort ?? 0,
          status: values.status ?? dept.status,
          leader_uid: values.leader_uid ?? 0,
        })
        message.success('部门已更新')
      } else {
        await createDept({
          name: values.name.trim(),
          parent_id: values.parent_id ?? 0,
          sort: values.sort ?? 0,
          leader_uid: values.leader_uid ?? 0,
        })
        message.success('部门已创建')
      }
      onSaved()
    } catch (error) {
      message.error(errorMessage(error, editing ? '更新部门失败' : '创建部门失败'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title={editing ? '编辑部门' : '新增部门'}
      open={open}
      okText={editing ? '保存' : '创建'}
      confirmLoading={submitting}
      onOk={() => void handleSubmit()}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        <Form.Item
          name="name"
          label="部门名称"
          rules={[
            { required: true, message: '请输入部门名称' },
            { max: 64, message: '部门名称不能超过 64 个字符' },
          ]}
        >
          <Input placeholder="请输入部门名称" />
        </Form.Item>
        <Form.Item name="parent_id" label="上级部门">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="无（顶级部门）"
            options={buildDeptSelectOptions(depts, dept?.id)}
          />
        </Form.Item>
        <Form.Item name="leader_uid" label="部门负责人">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="请选择负责人"
            options={users.map((user) => ({
              value: user.id,
              label: `${user.nickname || user.username}（${user.username}）`,
            }))}
          />
        </Form.Item>
        <Form.Item name="sort" label="排序">
          <InputNumber min={0} precision={0} style={{ width: '100%' }} placeholder="数值越小越靠前" />
        </Form.Item>
        {editing && (
          <Form.Item name="status" label="状态">
            <Select options={STATUS_OPTIONS} />
          </Form.Item>
        )}
      </Form>
    </Modal>
  )
}
