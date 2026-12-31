import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, App, Button, Form, Input } from 'antd'

import { changePassword, fetchMe } from '../../api/auth'
import PersonalSignature from './PersonalSignature'
import Icon from '../../components/icons'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'

interface PasswordForm {
  old_password: string
  new_password: string
  confirm_password: string
}

export default function Settings() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const logout = useAuthStore((s) => s.logout)
  const [form] = Form.useForm<PasswordForm>()
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetchMe()
      .then(setUser)
      .catch((error) => {
        message.error(errorMessage(error, '加载账户信息失败'))
      })
  }, [message, setUser])

  const onChangePassword = async () => {
    let values: PasswordForm
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSaving(true)
    try {
      await changePassword({
        old_password: values.old_password,
        new_password: values.new_password,
      })
      message.success('密码已修改，请使用新密码重新登录')
      logout()
      navigate('/login', { replace: true })
    } catch (error) {
      message.error(errorMessage(error, '修改密码失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <h2 className="page-title">个人设置</h2>
        <span className="v-meta">账户信息与登录密码</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 820 }}>
        {user?.must_change_password && (
          <Alert
            type="warning"
            showIcon
            message="首次登录需先修改登录密码，修改后需重新登录"
          />
        )}
        <section className="v-panel" style={{ padding: 16 }}>
          <div className="v-panel-head">账户信息</div>
          <div className="form-grid">
            <div>
              <div className="v-meta">用户名</div>
              <div>{user?.username || '—'}</div>
            </div>
            <div>
              <div className="v-meta">昵称</div>
              <div>{user?.nickname || '—'}</div>
            </div>
            <div>
              <div className="v-meta">角色</div>
              <div>{user?.is_super ? '超级管理员' : '普通用户'}</div>
            </div>
            <div>
              <div className="v-meta">用户 ID</div>
              <div>{user?.uid ?? '—'}</div>
            </div>
          </div>
        </section>

        <section className="v-panel" style={{ padding: 16 }}>
          <div className="v-panel-head">修改登录密码</div>
          <Form form={form} layout="vertical" style={{ maxWidth: 420 }} requiredMark>
            <Form.Item
              name="old_password"
              label="原密码"
              rules={[{ required: true, message: '请输入原密码' }]}
            >
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            <Form.Item
              name="new_password"
              label="新密码"
              rules={[
                { required: true, message: '请输入新密码' },
                { min: 6, message: '密码长度不能少于 6 位' },
              ]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <Form.Item
              name="confirm_password"
              label="确认新密码"
              dependencies={['new_password']}
              rules={[
                { required: true, message: '请再次输入新密码' },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (!value || getFieldValue('new_password') === value) {
                      return Promise.resolve()
                    }
                    return Promise.reject(new Error('两次输入的新密码不一致'))
                  },
                }),
              ]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <Button type="primary" loading={saving} onClick={() => void onChangePassword()}>
              修改密码
            </Button>
          </Form>
        </section>

        <PersonalSignature />
        {user?.is_super && (
          <section className="v-panel" style={{ padding: 16 }}>
            <div className="v-panel-head">管理端</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <Button type="primary" icon={<Icon name="settings" size={14} />} onClick={() => navigate('/admin')}>
                进入管理端
              </Button>
              <span className="v-meta">管理实体、流程、菜单以及组织权限</span>
            </div>
          </section>
        )}
      </div>
    </>
  )
}
