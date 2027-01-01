import { useEffect, useMemo, useState, type Key } from 'react'
import { App, Empty, Modal, Spin, Tree } from 'antd'

import type { MenuDTO, RoleDTO } from '../../api/system'
import { updateRoleMenus } from '../../api/system'
import { errorMessage } from '../../utils/error'
import { collectMenuIds, toMenuCheckTreeData } from './helpers'

export interface RoleMenuModalProps {
  open: boolean
  role: RoleDTO | null
  menus: MenuDTO[]
  loadingMenus: boolean
  onCancel: () => void
  onSaved: () => void
}

// RoleMenuModal 角色菜单授权弹窗：以菜单树勾选并全量提交 menu_ids。
export default function RoleMenuModal({
  open,
  role,
  menus,
  loadingMenus,
  onCancel,
  onSaved,
}: RoleMenuModalProps) {
  const { message } = App.useApp()
  const [checkedKeys, setCheckedKeys] = useState<number[]>([])
  const [expandedKeys, setExpandedKeys] = useState<number[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setCheckedKeys(role?.menu_ids ?? [])
    }
  }, [open, role])

  useEffect(() => {
    if (open) {
      setExpandedKeys(collectMenuIds(menus))
    }
  }, [open, menus])

  const treeData = useMemo(() => toMenuCheckTreeData(menus), [menus])
  const menuById = useMemo(() => {
    const byId = new Map<number, MenuDTO>()
    const visit = (nodes: MenuDTO[]) => nodes.forEach(node => {
      byId.set(node.id, node)
      visit(node.children || [])
    })
    visit(menus)
    return byId
  }, [menus])
  const hasButtons = Array.from(menuById.values()).some(node => node.target_type === 'button')

  const handleCheck = (checked: Key[] | { checked: Key[]; halfChecked: Key[] }, info: { checked: boolean; node: { key: Key } }) => {
    const keys = Array.isArray(checked) ? checked : checked.checked
    const selected = new Set(keys.map(Number).filter(Number.isFinite))
    if (hasButtons) {
      const node = menuById.get(Number(info.node.key))
      if (node) {
        if (info.checked && node.target_type === 'button') {
          selected.add(node.parent_id)
        } else if (info.checked) {
          // 批量选择导航节点时，按钮权限需要单独勾选。
          for (const id of collectMenuIds(node.children || [])) {
            if (menuById.get(id)?.target_type !== 'button') selected.add(id)
          }
        } else {
          for (const id of collectMenuIds(node.children || [])) selected.delete(id)
        }
      }
    }
    setCheckedKeys(Array.from(selected))
  }

  const handleSubmit = async () => {
    if (!role) {
      return
    }
    setSaving(true)
    try {
      const menuIds = Array.from(new Set(checkedKeys)).sort((a, b) => a - b)
      await updateRoleMenus(role.id, menuIds)
      message.success('菜单授权已保存')
      onSaved()
    } catch (error) {
      message.error(errorMessage(error, '保存菜单授权失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={role ? `菜单授权：${role.name}` : '菜单授权'}
      open={open}
      width={480}
      confirmLoading={saving}
      okText="保存"
      onOk={() => void handleSubmit()}
      onCancel={onCancel}
    >
      {menus.length > 0 ? (
        <div
          style={{
            maxHeight: 420,
            overflow: 'auto',
            marginTop: 12,
            padding: '6px 8px',
            border: '1px solid var(--c-border)',
            borderRadius: 4,
          }}
        >
          <Tree
            checkable
            checkStrictly={hasButtons}
            blockNode
            selectable={false}
            treeData={treeData}
            checkedKeys={checkedKeys}
            onCheck={handleCheck}
            expandedKeys={expandedKeys}
            onExpand={(keys) => setExpandedKeys(keys.map((key) => Number(key)))}
          />
        </div>
      ) : (
        <div style={{ padding: '32px 0', textAlign: 'center' }}>
          <Spin spinning={loadingMenus}>
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={loadingMenus ? '加载菜单中…' : '暂无菜单数据'}
            />
          </Spin>
        </div>
      )}
    </Modal>
  )
}
