import { useState } from 'react'
import { Alert, App, Button, Modal, Table, Upload } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type { EntityImportFailedRow, EntityImportResult, EntityListItem } from '../../api/entity'
import { downloadImportTemplate, importEntity } from '../../api/entity'
import Icon from '../../components/icons'
import { errorMessage } from '../../utils/error'
import { saveBlob } from '../../utils/download'

export interface EntityImportModalProps {
  entity: EntityListItem
  onClose: () => void
  onImported?: () => void
}

// EntityImportModal 实体数据导入：支持 xlsx/csv 上传、模板下载与失败行汇总。
export default function EntityImportModal({ entity, onClose, onImported }: EntityImportModalProps) {
  const { message } = App.useApp()
  const [file, setFile] = useState<File | null>(null)
  const [importing, setImporting] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [result, setResult] = useState<EntityImportResult | null>(null)

  const handleTemplate = async () => {
    setDownloading(true)
    try {
      const blob = await downloadImportTemplate(entity.id)
      saveBlob(blob, `${entity.name}-导入模板.xlsx`)
      message.success('导入模板已下载')
    } catch (error) {
      message.error(errorMessage(error, '下载模板失败'))
    } finally {
      setDownloading(false)
    }
  }

  const handleImport = async () => {
    if (result || importing) return
    if (!file) {
      message.warning('请先选择要导入的 xlsx 或 csv 文件')
      return
    }
    setImporting(true)
    try {
      const imported = await importEntity(entity.id, file)
      setResult(imported)
      if (imported.failed.length === 0) {
        message.success(`导入成功，共 ${imported.success} 条`)
      } else {
        message.warning(`导入完成：成功 ${imported.success} 条，失败 ${imported.failed.length} 条`)
      }
      onImported?.()
    } catch (error) {
      message.error(errorMessage(error, '导入失败'))
    } finally {
      setImporting(false)
    }
  }

  const failedColumns: ColumnsType<EntityImportFailedRow> = [
    { title: '行号', dataIndex: 'row', width: 80, align: 'right' },
    { title: '失败原因', dataIndex: 'error' },
  ]

  return (
    <Modal
      open
      title={`导入数据：${entity.name}`}
      width={680}
      okText="开始导入"
      cancelText="关闭"
      confirmLoading={importing}
      okButtonProps={{ disabled: !file || Boolean(result) }}
      onOk={() => void handleImport()}
      onCancel={onClose}
      destroyOnHidden
    >
      <div className="entity-import-toolbar">
        <span className="v-meta">
          支持 xlsx / csv，按表头匹配字段中文名或字段名；单行失败不会中断其他行。
        </span>
        <Button
          size="small"
          icon={<Icon name="download" size={13} />}
          loading={downloading}
          onClick={() => void handleTemplate()}
        >
          下载导入模板
        </Button>
      </div>
      <div className="entity-import-pick">
        <Upload
          accept=".xlsx,.csv"
          disabled={importing}
          maxCount={1}
          showUploadList={false}
          beforeUpload={(selected) => {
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
              disabled={importing}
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
      {result && (
        <div className="entity-import-result">
          <Alert
            type={result.failed.length === 0 ? 'success' : 'warning'}
            showIcon
            message={`共处理 ${result.total} 行，成功 ${result.success} 行，失败 ${result.failed.length} 行`}
          />
          {result.failed.length > 0 && (
            <><Button style={{ marginTop: 10 }} size="small" onClick={() => {
              const escape = (value: string) => '"' + value.replace(/"/g, '""') + '"'
              const csv = ['行号,失败原因', ...result.failed.map(row => `${row.row},${escape(row.error)}`)].join('\r\n')
              saveBlob(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }), `${entity.name}-导入失败清单.csv`)
            }}>下载失败清单</Button>
            {result.retry_csv && <Button style={{ margin: '10px 0 0 8px' }} size="small" onClick={() =>
              saveBlob(new Blob(['\uFEFF', result.retry_csv || ''], { type: 'text/csv;charset=utf-8' }), `${entity.name}-仅失败行.csv`)
            }>下载失败行并修正后重试</Button>}
            <Table
              rowKey={(row) => `${row.row}-${row.error}`}
              size="small"
              pagination={false}
              dataSource={result.failed}
              columns={failedColumns}
              style={{ marginTop: 10 }}
            /></>
          )}
        </div>
      )}
    </Modal>
  )
}
