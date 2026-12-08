import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { App, Button, Checkbox, Form, Input, Radio, Select, Tooltip } from 'antd'

import Icon from '../../components/icons'

const HELP = 'help' as const

interface SectionAnchor {
  key: string
  label: string
  anchor: string
}

const SECTIONS: SectionAnchor[] = [
  { key: 'base', label: '对象基本信息', anchor: 'sec-base' },
  { key: 'options', label: '可选功能', anchor: 'sec-options' },
  { key: 'mainField', label: '主属性字段设置', anchor: 'sec-main' },
]

const FEATURE_OPTIONS = ['启用业务流程', '启用审批流程', '启用相关团队', '启用动态', '启用修改记录', '启用打印模板']

export default function Settings() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [activeAnchor, setActiveAnchor] = useState('sec-base')
  const [saving, setSaving] = useState(false)
  const [form] = Form.useForm()

  const scrollTo = (anchor: string) => {
    setActiveAnchor(anchor)
    document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const onSave = async () => {
    setSaving(true)
    try {
      await form.validateFields()
      message.success('已保存')
    } catch {
      // 校验失败时保持页面，由 antd 就地提示
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div className="page-head">
        <h2 className="page-title">对象设置</h2>
        <span className="v-meta">自定义对象(示例) · 字段与功能配置</span>
        <div className="page-head-btns">
          <Button onClick={() => navigate('/')}>取消</Button>
          <Button type="primary" loading={saving} onClick={() => void onSave()}>
            保存
          </Button>
        </div>
      </div>
      <div className="settings-body">
        <nav className="anchor-nav">
          {SECTIONS.map((section) => (
            <button
              key={section.anchor}
              type="button"
              className={`anchor-item${activeAnchor === section.anchor ? ' is-active' : ''}`}
              onClick={() => scrollTo(section.anchor)}
            >
              {section.label}
            </button>
          ))}
        </nav>
        <div className="set-scroll">
          <Form
            form={form}
            layout="vertical"
            requiredMark
            initialValues={{
              name: '自定义对象(示例)',
              status: '启用',
              remark: '示例实体，用于布局配置演示。',
              features: ['启用业务流程', '启用审批流程', '启用动态'],
              main_field_type: '单行文本',
              display_format: '前缀+流水号',
              prefix: 'N4',
              serial_length: '6',
            }}
          >
            <section id="sec-base" className="set-section">
              <h3 className="set-title">
                对象基本信息
                <Tooltip title="对象的基本信息与展示配置">
                  <span className="f-help">
                    <Icon name={HELP} size={14} />
                  </span>
                </Tooltip>
              </h3>
              <div className="form-grid">
                <Form.Item
                  name="name"
                  label="名称"
                  tooltip="对象在系统中的显示名称"
                  rules={[{ required: true, message: '请输入名称' }]}
                >
                  <Input />
                </Form.Item>
                <Form.Item name="status" label="状态">
                  <Radio.Group>
                    <Radio value="启用">启用</Radio>
                    <Radio value="禁用">禁用</Radio>
                  </Radio.Group>
                </Form.Item>
                <Form.Item label="对象图标">
                  <span className="icon-line">
                    <span className="icon-pick is-active">
                      <Icon name="folder_open" size={18} />
                    </span>
                    <Button type="primary" size="small" onClick={() => message.info('对象图标二期开放（演示）')}>
                      更换
                    </Button>
                  </span>
                </Form.Item>
                <Form.Item
                  name="remark"
                  label="描述"
                  tooltip="对象的用途说明"
                  className="f-full"
                >
                  <Input.TextArea rows={2} />
                </Form.Item>
              </div>
            </section>

            <section id="sec-options" className="set-section">
              <h3 className="set-title">
                可选功能
                <Tooltip title="按需开启对象级功能">
                  <span className="f-help">
                    <Icon name={HELP} size={14} />
                  </span>
                </Tooltip>
              </h3>
              <Form.Item name="features" label="功能开关">
                <Checkbox.Group
                  options={FEATURE_OPTIONS}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 20px' }}
                />
              </Form.Item>
            </section>

            <section id="sec-main" className="set-section">
              <h3 className="set-title">
                主属性字段设置
                <Tooltip title="决定记录列表中显示的主要标识字段">
                  <span className="f-help">
                    <Icon name={HELP} size={14} />
                  </span>
                </Tooltip>
              </h3>
              <div className="form-grid">
                <Form.Item
                  name="main_field_type"
                  label="主属性字段类型"
                  tooltip="决定记录列表中显示的主要标识字段"
                  rules={[{ required: true, message: '请选择主属性字段类型' }]}
                >
                  <Radio.Group>
                    <Radio value="单行文本">单行文本</Radio>
                    <Radio value="自增编号">自增编号</Radio>
                  </Radio.Group>
                </Form.Item>
                <Form.Item
                  name="display_format"
                  label="显示格式"
                  rules={[{ required: true, message: '请选择显示格式' }]}
                >
                  <Select options={[{ value: '前缀+流水号', label: '前缀+流水号' }, { value: '纯流水号', label: '纯流水号' }]} />
                </Form.Item>
                <Form.Item
                  name="prefix"
                  label="前缀"
                  rules={[{ required: true, message: '请输入前缀' }]}
                >
                  <Input />
                </Form.Item>
                <Form.Item
                  name="serial_length"
                  label="流水号长度"
                  rules={[{ required: true, message: '请输入流水号长度' }]}
                >
                  <Input />
                </Form.Item>
              </div>
            </section>
          </Form>
          <div className="set-foot">
            <Button type="primary" loading={saving} onClick={() => void onSave()}>
              保存
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
