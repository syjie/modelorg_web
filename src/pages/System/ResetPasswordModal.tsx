import { useEffect, useState } from 'react'
import { App, Form, Input, Modal } from 'antd'

import type { UserDTO } from '../../api/system'
import { resetUserPassword } from '../../api/system'
import { errorMessage } from '../../utils/error'

interface ResetPasswordValues {
  password: string
  confirm: string
}

export interface ResetPasswordModalProps {
  open: boolean
  user: UserDTO | null
  onCancel: () => void
  onSaved: () => void
}

// ResetPasswordModal 重置用户登录密码弹窗（两次输入校验，至少 6 位）。
export default function ResetPasswordModal({
  open,
  user,
  onCancel,
  onSaved,
}: ResetPasswordModalProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<ResetPasswordValues>()
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open) {
      form.resetFields()
    }
  }, [open, form])

  const handleSubmit = async () => {
    if (!user) {
      return
    }
    let values: ResetPasswordValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSubmitting(true)
    try {
      await resetUserPassword(user.id, values.password)
      message.success('密码已重置')
      onSaved()
    } catch (error) {
      message.error(errorMessage(error, '重置密码失败'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title={user ? `重置密码：${user.nickname || user.username}` : '重置密码'}
      open={open}
      confirmLoading={submitting}
      onOk={() => void handleSubmit()}
      onCancel={onCancel}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        <Form.Item
          name="password"
          label="新密码"
          rules={[
            { required: true, message: '请输入新密码' },
            { min: 6, message: '密码至少 6 位' },
          ]}
        >
          <Input.Password placeholder="至少 6 位" autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirm"
          label="确认新密码"
          dependencies={['password']}
          rules={[
            { required: true, message: '请再次输入新密码' },
            ({ getFieldValue }) => ({
              validator(_, value: string | undefined) {
                if (!value || getFieldValue('password') === value) {
                  return Promise.resolve()
                }
                return Promise.reject(new Error('两次输入的密码不一致'))
              },
            }),
          ]}
        >
          <Input.Password placeholder="请再次输入新密码" autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  )
}
