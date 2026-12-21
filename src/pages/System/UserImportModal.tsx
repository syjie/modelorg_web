import { useEffect, useState } from 'react'
import { Alert, App, Button, Form, Input, Modal, Table, Upload } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type { UserImportFailed, UserImportResult } from '../../api/system'
import { downloadUserImportTemplate, importUsers } from '../../api/system'
import Icon from '../../components/icons'
import { saveBlob } from '../../utils/download'
import { errorMessage } from '../../utils/error'

interface UserImportFormValues {
  default_password: string
}

export interface UserImportModalProps {
  open: boolean
  onCancel: () => void
  onImported?: () => void
}

const ALLOWED_EXTENSIONS = ['.xlsx', '.xls', '.csv']

// UserImportModal 用户批量导入弹窗：下载模板、设置默认密码、上传文件并展示失败行。
export default function UserImportModal({
  open,
  onCancel,
  onImported,
}: UserImportModalProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<UserImportFormValues>()
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<UserImportResult | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    if (!open) {
      return
    }
    form.resetFields()
    setFile(null)
    setResult(null)
    setSubmitting(false)
    setDownloading(false)
  }, [open, form])

  const handleClose = () => {
    form.resetFields()
    setFile(null)
    setResult(null)
    onCancel()
  }

  const handleDownloadTemplate = async () => {
    setDownloading(true)
    try {
      const blob = await downloadUserImportTemplate()
      saveBlob(blob, '用户导入模板.xlsx')
      message.success('导入模板已下载')
    } catch (error) {
      message.error(errorMessage(error, '下载导入模板失败'))
    } finally {
      setDownloading(false)
    }
  }

  const handleSubmit = async () => {
    if (!file) {
      message.warning('请先选择要导入的文件')
      return
    }
    let values: UserImportFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSubmitting(true)
    try {
      const imported = await importUsers(file, values.default_password)
      setResult(imported)
      if (imported.failed.length === 0) {
        message.success(`导入成功，共 ${imported.success} 人`)
      } else {
        message.warning(
          `导入完成：成功 ${imported.success} 人，失败 ${imported.failed.length} 人`,
        )
      }
      if (imported.success > 0) {
        onImported?.()
      }
    } catch (error) {
      message.error(errorMessage(error, '批量导入用户失败'))
    } finally {
      setSubmitting(false)
    }
  }

  const failedColumns: ColumnsType<UserImportFailed> = [
    { title: '行号', dataIndex: 'row', width: 80, align: 'right' },
    { title: '失败原因', dataIndex: 'error' },
  ]

  return (
    <Modal
      open={open}
      title="导入用户"
      width={640}
      okText="开始导入"
      cancelText="关闭"
      confirmLoading={submitting}
      okButtonProps={{ disabled: !file }}
      onOk={() => void handleSubmit()}
      onCancel={handleClose}
    >
      <div className="entity-import-toolbar" style={{ marginTop: 12 }}>
        <span className="v-meta">
          表头：用户名*、昵称*、部门、角色编码；支持 .xlsx / .xls / .csv
        </span>
        <Button
          size="small"
          icon={<Icon name="download" size={13} />}
          loading={downloading}
          onClick={() => void handleDownloadTemplate()}
        >
          下载导入模板
        </Button>
      </div>
      <Form form={form} layout="vertical">
        <Form.Item
          name="default_password"
          label="默认密码"
          extra="导入成功的新账号将使用该初始密码登录"
          rules={[
            { required: true, message: '请输入默认密码' },
            { min: 6, message: '默认密码至少 6 位' },
          ]}
        >
          <Input.Password placeholder="至少 6 位" autoComplete="new-password" />
        </Form.Item>
        <Form.Item label="导入文件" required>
          <div className="entity-import-pick">
            <Upload
              accept=".xlsx,.xls,.csv"
              maxCount={1}
              showUploadList={false}
              beforeUpload={(selected) => {
                const lowerName = selected.name.toLowerCase()
                if (!ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
                  message.error('仅支持 .xlsx、.xls 或 .csv 文件')
                  return Upload.LIST_IGNORE
                }
                setFile(selected)
                setResult(null)
                return false
              }}
            >
              <Button icon={<Icon name="upload" size={14} />}>选择文件</Button>
            </Upload>
            {file ? (
              <span className="entity-import-file">
                {file.name}
                <Button
                  size="small"
                  type="link"
                  onClick={() => {
                    setFile(null)
                    setResult(null)
                  }}
                >
                  移除
                </Button>
              </span>
            ) : (
              <span className="v-meta">尚未选择文件</span>
            )}
          </div>
        </Form.Item>
      </Form>
      {result && (
        <div className="entity-import-result">
          <Alert
            type={result.failed.length === 0 ? 'success' : 'warning'}
            showIcon
            message={`共处理 ${result.total} 行，成功 ${result.success} 行，失败 ${result.failed.length} 行`}
          />
          {result.failed.length > 0 && (
            <Table
              rowKey={(row) => `${row.row}-${row.error}`}
              size="small"
              pagination={false}
              dataSource={result.failed}
              columns={failedColumns}
              style={{ marginTop: 10 }}
            />
          )}
        </div>
      )}
    </Modal>
  )
}
