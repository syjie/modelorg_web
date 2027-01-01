import { useCallback, useEffect, useMemo, useRef, useState, type HTMLAttributes } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { App, Button, Dropdown, Form, Input, Modal, Select, Space, Switch, Table, Tag, Tree } from 'antd'
import type { TreeDataNode } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { createEntity, enableEntity, fetchEntities, fetchEntityNavigation, offlineEntity, updateEntityNavigation, type EntityListItem, type EntityNavigationItem } from '../../api/entity'
import { copySavedEntityDesign, deleteInitialEntity, getEntityDraft } from '../../api/entityDraft'
import { createMenu, deleteMenu, fetchAdminMenuTree, updateMenu, type MenuDTO } from '../../api/system'
import { isEntityModule } from '../../utils/menu'
import { errorMessage } from '../../utils/error'
import { formatDateTime } from '../../utils/format'
import { suggestEntityName } from '../../utils/entityNames'
import Icon from '../../components/icons'
import { useDesignTranslation } from '../../hooks/useDesignTranslation'
import { useMenuSort } from '../../hooks/useMenuSort'

const statusOptions = [
  { value: 'all', label: '全部' }, { value: '0', label: '草稿' },
  { value: '1', label: '启用' }, { value: '2', label: '禁用' },
]
const returnKey = 'modelorg:entity-list-return'

const positive = (value: string | null, fallback: number) =>
  Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback

export default function EntityList() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const paramsRef = useRef(params)
  paramsRef.current = params
  const { message, modal } = App.useApp()
  const [form] = Form.useForm<{ name: string; api_name: string; module_id?: number; directory_id?: number; menu_visible?: boolean }>()
  const [entities, setEntities] = useState<EntityListItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [open, setOpen] = useState(false)
  const [menuTree, setMenuTree] = useState<MenuDTO[]>([])
  const [navigationItems, setNavigationItems] = useState<EntityNavigationItem[]>([])
  const modules = useMemo(() => menuTree.filter(isEntityModule), [menuTree])
  const [moduleLoading, setModuleLoading] = useState(false)
  const [collapsedKeys, setCollapsedKeys] = useState<string[]>([])
  const [groupForm] = Form.useForm<{ title: string }>()
  const [groupModal, setGroupModal] = useState<{ editing?: MenuDTO; parentId: number }>()
  const [savingGroup, setSavingGroup] = useState(false)
  const [moveTarget, setMoveTarget] = useState<{ row: EntityListItem; enableMenu: boolean }>()
  const [moveForm] = Form.useForm<{ module_id: number; directory_id?: number; menu_visible: boolean }>()
  const [savingMove, setSavingMove] = useState(false)
  const [draggedEntityId, setDraggedEntityId] = useState<number>()
  const [entityDropTarget, setEntityDropTarget] = useState<string>()
  const createModuleId = Form.useWatch('module_id', form)
  const moveModuleId = Form.useWatch('module_id', moveForm)
  const [copyTarget, setCopyTarget] = useState<EntityListItem | null>(null)
  const [copyForm] = Form.useForm<{ name: string; api_name: string }>()
  const [copying, setCopying] = useState(false)
  const [busy, setBusy] = useState<number>()
  const manuallyNamed = useRef(false)
  const translation = useDesignTranslation()
  const requestSequence = useRef(0)
  const keyword = params.get('keyword') || ''
  const [search, setSearch] = useState(keyword)
  const status = params.get('status') || 'all'
  const page = positive(params.get('page'), 1)
  const limit = positive(params.get('limit'), 20)
  const moduleParam = params.get('module_id')
  const moduleNumber = Number(moduleParam)
  const selectedGroup = moduleParam !== null && Number.isSafeInteger(moduleNumber) && moduleNumber >= 0 ? moduleNumber : undefined
  const selectedDirectory = selectedGroup ? positive(params.get('directory_id'), 0) : 0
  const selectedEntity = positive(params.get('entity_id'), 0)
  const directories = (moduleId?: number) => modules.find(module => module.id === moduleId)?.children?.filter(child => child.target_type === 'group') || []
  const directoryOptions = (moduleId?: number) => [{ value: 0, label: '直接归属模块' }, ...directories(moduleId).map(directory => ({ value: directory.id, label: directory.title }))]

  useEffect(() => {
    const module = (location.state as { module?: MenuDTO } | null)?.module
    if (!module || !isEntityModule(module)) return
    setMenuTree(current => current.some(item => item.id === module.id) ? current : [...current, module])
    form.setFieldsValue({ module_id: module.id, menu_visible: true })
    setOpen(true)
    const next = new URLSearchParams(location.search)
    next.set('module_id', String(module.id))
    next.delete('directory_id')
    next.delete('entity_id')
    next.delete('page')
    navigate(location.pathname + '?' + next.toString(), { replace: true, state: null })
  }, [form, location.pathname, location.search, location.state, navigate])

  const loadModules = useCallback(async () => {
    setModuleLoading(true)
    try {
      const [tree, items] = await Promise.all([fetchAdminMenuTree(), fetchEntityNavigation()])
      setMenuTree(tree)
      setNavigationItems(items)
    } catch (error) {
      message.error(errorMessage(error, '加载模块目录失败'))
    } finally { setModuleLoading(false) }
  }, [message])
  useEffect(() => { void loadModules() }, [loadModules])

  const patchQuery = (patch: Record<string, string>) => {
    const next = new URLSearchParams(paramsRef.current)
    Object.entries(patch).forEach(([key, value]) => {
      if (value) next.set(key, value)
      else next.delete(key)
    })
    setParams(next, { replace: true })
  }

  const load = useCallback(async () => {
    const sequence = ++requestSequence.current
    setLoading(true)
    try {
      const result = await fetchEntities({ page, limit, keyword, status: status === 'all' ? undefined : Number(status), ...(selectedGroup !== undefined ? { module_id: selectedGroup } : {}), ...(selectedDirectory ? { directory_id: selectedDirectory } : {}), ...(selectedEntity ? { entity_id: selectedEntity } : {}) })
      if (requestSequence.current !== sequence) return
      setEntities(result.list)
      setTotal(result.total)
    } catch (error) {
      if (requestSequence.current === sequence) message.error(errorMessage(error, '加载失败'))
    } finally {
      if (requestSequence.current === sequence) setLoading(false)
    }
  }, [keyword, limit, message, page, status, selectedGroup, selectedDirectory, selectedEntity])

  const loadRef = useRef(load)
  loadRef.current = load
  const menuSort = useMenuSort(menuTree, () => Promise.all([loadModules(), loadRef.current()]), !savingMove)

  useEffect(() => { void load() }, [load])
  useEffect(() => { setSearch(keyword) }, [keyword])
  useEffect(() => {
    if (loading) return
    try {
      const saved = sessionStorage.getItem(returnKey)
      if (!saved) return
      const payload = JSON.parse(saved) as { query: string; scrollTop: number }
      if (payload.query !== params.toString()) return
      const timer = window.setTimeout(() => {
        document.querySelector('.management-content')?.scrollTo(0, payload.scrollTop)
        sessionStorage.removeItem(returnKey)
      }, 0)
      return () => window.clearTimeout(timer)
    } catch { return }
  }, [loading, params])

  const design = (id: number) => {
    const query = params.toString()
    try {
      sessionStorage.setItem(returnKey, JSON.stringify({
        query, scrollTop: document.querySelector('.management-content')?.scrollTop || 0,
      }))
    } catch { message.warning('浏览器无法保存滚动位置') }
    navigate('/admin/entities/' + id + (query ? '?' + query : ''))
  }

  const create = async () => {
    if (creating || translation.pending) return
    const values = await form.validateFields().catch(() => null)
    if (!values) return
    setCreating(true)
    try {
      const entity = await createEntity({ name: values.name, api_name: values.api_name, ...(values.module_id ? { module_id: values.module_id, ...(values.directory_id ? { directory_id: values.directory_id } : {}), ...(values.menu_visible === false ? { menu_visible: false } : {}) } : {}) })
      setOpen(false)
      form.resetFields()
      design(entity.id)
    } catch (error) {
      form.setFields([{ name: 'api_name', errors: [errorMessage(error, '创建失败')] }])
    } finally { setCreating(false) }
  }

  const openCreate = () => {
    translation.cancel()
    manuallyNamed.current = false
    form.resetFields()
    form.setFieldsValue({ module_id: selectedGroup || undefined, directory_id: selectedDirectory, menu_visible: true })
    setOpen(true)
  }
  const openGroup = (editing?: MenuDTO, parentId = editing?.parent_id || 0) => {
    groupForm.resetFields()
    groupForm.setFieldsValue({ title: editing?.title || '' })
    setGroupModal({ editing, parentId })
  }
  const saveGroup = async () => {
    const values = await groupForm.validateFields().catch(() => null)
    if (!values || !groupModal || savingGroup) return
    setSavingGroup(true)
    try {
      const group = groupModal.editing
        ? await updateMenu(groupModal.editing.id, { title: values.title.trim() })
        : await createMenu({ title: values.title.trim(), target_type: 'group', parent_id: groupModal.parentId, icon: 'folder_open', status: 1 })
      setGroupModal(undefined)
      await loadModules()
      const moduleId = groupModal.parentId || group.id
      setCollapsedKeys(current => current.filter(key => key !== String(moduleId)))
      patchQuery({ module_id: String(moduleId), directory_id: groupModal.parentId ? String(group.id) : '', entity_id: '', page: '' })
    } catch (error) { message.error(errorMessage(error, '保存模块或目录失败')) }
    finally { setSavingGroup(false) }
  }
  const removeDirectory = (directory: MenuDTO) => {
    modal.confirm({
      title: `删除目录「${directory.title}」？`,
      content: '目录下存在菜单时无法删除，请先移动实体。',
      onOk: async () => {
        try {
          await deleteMenu(directory.id)
          await loadModules()
          if (selectedDirectory === directory.id) patchQuery({ directory_id: '', page: '' })
        } catch (error) { message.error(errorMessage(error, '删除目录失败')) }
      },
    })
  }
  const setMenuVisibility = async (row: EntityListItem, checked: boolean) => {
    if (checked && !row.module_id) {
      openMove(row, true)
      return
    }
    setBusy(row.id)
    try {
      await updateEntityNavigation(row.id, { menu_visible: checked })
      await Promise.all([loadModules(), load()])
    } catch (error) { message.error(errorMessage(error, '更新菜单显示失败')) }
    finally { setBusy(undefined) }
  }
  const openMove = (row: EntityListItem, enableMenu = false) => {
    moveForm.resetFields()
    moveForm.setFieldsValue({
      module_id: enableMenu ? (modules.length === 1 ? modules[0].id : undefined) : row.module_id || 0,
      directory_id: row.directory_id || 0,
      menu_visible: enableMenu || !!row.menu_visible,
    })
    setMoveTarget({ row, enableMenu })
  }
  const refreshAfterMove = async (entityId: number, moduleId: number, directoryId: number) => {
    setCollapsedKeys(current => current.filter(key => key !== String(moduleId) && key !== String(directoryId)))
    const current = paramsRef.current
    if (positive(current.get('entity_id'), 0) === entityId && (current.get('module_id') !== String(moduleId) || positive(current.get('directory_id'), 0) !== directoryId)) {
      patchQuery({ module_id: String(moduleId), directory_id: directoryId ? String(directoryId) : '', page: '' })
      await loadModules()
      return
    }
    await Promise.all([loadModules(), loadRef.current()])
  }
  const saveMove = async () => {
    if (!moveTarget || savingMove) return
    const values = await moveForm.validateFields().catch(() => null)
    if (!values) return
    setSavingMove(true)
    try {
      await updateEntityNavigation(moveTarget.row.id, {
        module_id: values.module_id,
        directory_id: values.directory_id || 0,
        menu_visible: moveTarget.enableMenu || (values.module_id > 0 && values.menu_visible),
      })
      setMoveTarget(undefined)
      await refreshAfterMove(moveTarget.row.id, values.module_id, values.directory_id || 0)
    } catch (error) { message.error(errorMessage(error, moveTarget.enableMenu ? '更新菜单显示失败' : '更新所属位置失败')) }
    finally { setSavingMove(false) }
  }

  const manage = async (row: EntityListItem, action: 'delete' | 'enable' | 'disable') => {
    setBusy(row.id)
    try {
      if (action === 'delete') {
        const current = await getEntityDraft(row.id)
        await deleteInitialEntity(row.id, current?.revision ?? 0)
      } else if (action === 'enable') {
        await enableEntity(row.id)
      } else {
        await offlineEntity(row.id)
      }
      await Promise.all([loadModules(), load()])
      if (action === 'delete' && selectedEntity === row.id) patchQuery({ entity_id: '', page: '' })
    } catch (error) { message.error(errorMessage(error, '操作失败')) }
    finally { setBusy(undefined) }
  }

  const columns: ColumnsType<EntityListItem> = [
    { title: '实体名称', dataIndex: 'name', render: (name: string, row) => {
      const handle = menuSort.handleProps(row.menu_id)
      return <>{handle && <span {...handle}><Icon name="drag_indicator" size={16} /></span>}<Button type="link" onClick={() => design(row.id)}>{name}</Button></>
    } },
    { title: 'API Name', dataIndex: 'api_name', ellipsis: true },
    { title: '模块', render: (_, row) => modules.find(module => module.id === row.module_id)?.title || '未归属实体' },
    { title: '目录', render: (_, row) => directories(row.module_id).find(directory => directory.id === row.directory_id)?.title || '—' },
    { title: '菜单显示', width: 100, render: (_, row) => <Switch checked={!!row.menu_visible} aria-label={`${row.name}菜单显示`} loading={busy === row.id} checkedChildren="显示" unCheckedChildren="隐藏" onChange={checked => void setMenuVisibility(row, checked)} /> },
    { title: '状态', dataIndex: 'status', render: (value: number, row) => <Space wrap>
      <Tag color={value === 1 ? 'green' : value === 2 ? 'default' : 'blue'}>{statusOptions.find(item => item.value === String(value))?.label}</Tag>
      {row.has_unpublished_changes && <Tag color="orange">有未发布修改</Tag>}
    </Space> },
    { title: '最近修改', render: (_, row) => <span>{row.updater_name || '—'} · {formatDateTime(row.update_time)}</span> },
    { title: '操作', width: 140, render: (_, row) => <Space>
      <Button type="link" onClick={() => design(row.id)}>设计</Button>
      <Dropdown menu={{
        items: [
          { key: 'move', label: '更换模块或目录' },
          { key: 'copy', label: '复制实体' },
          row.status === 0 ? { key: 'delete', label: '删除草稿', danger: true }
            : row.status === 1 ? { key: 'disable', label: '禁用', danger: true }
              : { key: 'enable', label: '启用' },
        ],
        onClick: ({ key }) => {
          if (key === 'move') { openMove(row); return }
          if (key === 'copy') { copyForm.setFieldsValue({ name: row.name + ' 副本', api_name: row.api_name.slice(0, 48) + '_copy' }); setCopyTarget(row); return }
          if (key === 'enable') { void manage(row, key); return }
          if (key === 'delete' || key === 'disable') {
            modal.confirm({
              title: (key === 'delete' ? '删除草稿 ' : '禁用实体 ') + row.name + '？',
              content: key === 'delete' ? '仅允许删除首次发布前且没有依赖的实体。' : '禁用后业务人员将无法访问该实体。',
              okButtonProps: { danger: true },
              onOk: () => manage(row, key),
            })
          }
        },
      }}><Button type="text" loading={busy === row.id} aria-label="更多操作">⋯</Button></Dropdown>
    </Space> },
  ]

  const finishEntityDrag = () => {
    setDraggedEntityId(undefined)
    setEntityDropTarget(undefined)
    menuSort.cancelDrag()
  }
  const moveEntityTo = async (entity: EntityNavigationItem, moduleId: number, directoryId: number) => {
    if (savingMove || menuSort.saving || (entity.module_id === moduleId && entity.directory_id === directoryId)) return
    setSavingMove(true)
    try {
      await updateEntityNavigation(entity.id, { module_id: moduleId, directory_id: directoryId })
      await refreshAfterMove(entity.id, moduleId, directoryId)
      message.success('已更新实体所属位置')
    } catch (error) { message.error(errorMessage(error, '移动实体失败')) }
    finally { setSavingMove(false) }
  }
  const groupDropProps = (moduleId: number, directoryId: number): HTMLAttributes<HTMLSpanElement> => {
    const entity = navigationItems.find(item => item.id === draggedEntityId)
    const menuId = directoryId || moduleId
    if (!entity) return menuSort.rowProps<HTMLSpanElement>(menuId)
    if (savingMove || menuSort.saving || (entity.module_id === moduleId && entity.directory_id === directoryId)) return {}
    const key = String(menuId)
    return {
      style: entityDropTarget === key ? { backgroundColor: 'var(--c-primary-bg, #e6f4ff)', outline: '2px solid var(--c-primary, #1677ff)', outlineOffset: -2, borderRadius: 4 } : undefined,
      onDragOver: event => {
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = 'move'
        setEntityDropTarget(key)
      },
      onDragLeave: event => {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
        setEntityDropTarget(current => current === key ? undefined : current)
      },
      onDrop: event => {
        event.preventDefault()
        event.stopPropagation()
        finishEntityDrag()
        void moveEntityTo(entity, moduleId, directoryId)
      },
    }
  }
  const groupTitle = (group: MenuDTO) => {
    const handle = menuSort.handleProps(group.id)
    const dragRow = groupDropProps(group.parent_id || group.id, group.parent_id ? group.id : 0)
    return <span {...dragRow} style={{ ...dragRow.style, display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
      {handle && <span {...handle}><Icon name="drag_indicator" size={15} /></span>}
      <Icon name="folder_open" size={16} />
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={group.title}>{group.title}</span>
      {group.parent_id === 0 && <Button type="text" size="small" title="添加目录" aria-label="添加目录" icon={<Icon name="add" size={14} />}
        onClick={event => { event.stopPropagation(); openGroup(undefined, group.id) }} />}
      <Button type="text" size="small" title={`重命名${group.title}`} aria-label={`重命名${group.title}`} icon={<Icon name="edit" size={14} />}
        onClick={event => { event.stopPropagation(); openGroup(group) }} />
      {group.parent_id !== 0 && <Button type="text" size="small" danger title={`删除${group.title}`} aria-label={`删除${group.title}`} icon={<Icon name="delete" size={14} />}
        onClick={event => { event.stopPropagation(); removeDirectory(group) }} />}
    </span>
  }
  const entityNode = (entity: EntityNavigationItem): TreeDataNode => {
    const handle = menuSort.handleProps(entity.menu_id)
    const dragRow = menuSort.rowProps<HTMLSpanElement>(entity.menu_id)
    const draggable = !savingMove && !menuSort.saving && busy !== entity.id
    return { key: `entity:${entity.id}`, title: <span {...dragRow} draggable={draggable}
      title="拖拽实体到模块或目录，或调整同级顺序"
      aria-label={`拖拽实体 ${entity.name}`}
      onDragStart={event => {
        if (!draggable) { event.preventDefault(); return }
        setDraggedEntityId(entity.id)
        setEntityDropTarget(undefined)
        if (handle?.onDragStart) handle.onDragStart(event)
        else {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', `entity:${entity.id}`)
        }
      }}
      onDragEnd={finishEntityDrag}
      onDrop={event => {
        if (dragRow.onDrop) dragRow.onDrop(event)
        finishEntityDrag()
      }}
      style={{ ...dragRow.style, display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, cursor: draggable ? 'grab' : undefined }}>
      <span style={{ color: 'var(--c-text-2)', display: 'inline-flex' }}><Icon name="drag_indicator" size={15} /></span>
      <Icon name="description" size={15} />
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={entity.name}>{entity.name}</span>
    </span> }
  }
  const childrenFor = (module: MenuDTO, directory?: MenuDTO): TreeDataNode[] => {
    const parent = directory || module
    const order = new Map((parent.children || []).map((child, index) => [child.id, index]))
    const folders = directory ? [] : directories(module.id).map(child => ({
      menuId: child.id, node: { key: String(child.id), title: groupTitle(child), children: childrenFor(module, child) },
    }))
    const leaves = navigationItems.filter(entity => entity.module_id === module.id && entity.directory_id === (directory?.id || 0))
      .map(entity => ({ menuId: entity.menu_id, node: entityNode(entity) }))
    return [...folders, ...leaves].sort((a, b) => (order.get(a.menuId) ?? order.size) - (order.get(b.menuId) ?? order.size)).map(item => item.node)
  }
  const unassignedDrop = groupDropProps(0, 0)
  const treeData: TreeDataNode[] = [
    { key: 'all', title: '全部实体' },
    { key: '0', title: <span {...unassignedDrop} style={{ ...unassignedDrop.style, display: 'block' }}>未归属实体</span>, children: navigationItems.filter(entity => entity.module_id === 0).map(entityNode) },
    ...modules.map(module => ({
      key: String(module.id), title: groupTitle(module),
      children: childrenFor(module),
    })),
  ]
  const collectExpandableKeys = (nodes: TreeDataNode[]): string[] => nodes.flatMap(node => node.children?.length
    ? [String(node.key), ...collectExpandableKeys(node.children)] : [])
  const expandableKeys = collectExpandableKeys(treeData)
  const selectGroup = (key: string) => {
    if (key.startsWith('entity:')) {
      const entity = navigationItems.find(item => `entity:${item.id}` === key)
      if (entity) patchQuery({ module_id: String(entity.module_id), directory_id: entity.directory_id ? String(entity.directory_id) : '', entity_id: String(entity.id), page: '', keyword: '', status: '' })
      return
    }
    const parent = modules.find(module => directories(module.id).some(directory => String(directory.id) === key))
    patchQuery({ module_id: parent ? String(parent.id) : key === 'all' ? '' : key, directory_id: parent ? key : '', entity_id: '', page: '' })
  }
  const importQuery = new URLSearchParams()
  if (selectedGroup !== undefined) importQuery.set('module_id', String(selectedGroup))
  if (selectedDirectory) importQuery.set('directory_id', String(selectedDirectory))

  return <div className="entity-manage-page" style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
    <aside aria-label="模块目录" style={{ flex: '0 0 280px', minWidth: 0, border: '1px solid var(--c-border, #e5e7eb)', background: 'var(--c-bg, #fff)', borderRadius: 6, padding: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <strong>模块目录</strong>
        <Button size="small" type="text" icon={<Icon name="add" size={15} />} onClick={() => openGroup()}>添加模块</Button>
      </div>
      <Tree className="entity-module-tree" blockNode showLine={{ showLeafIcon: false }} treeData={treeData}
        selectedKeys={[selectedEntity ? `entity:${selectedEntity}` : selectedDirectory ? String(selectedDirectory) : selectedGroup === undefined ? 'all' : String(selectedGroup)]}
        expandedKeys={expandableKeys.filter(key => !collapsedKeys.includes(key))}
        onExpand={keys => setCollapsedKeys(expandableKeys.filter(key => !keys.includes(key)))}
        onSelect={(_, info) => selectGroup(String(info.node.key))} />
      {moduleLoading && modules.length === 0 && <span className="v-meta">模块目录加载中…</span>}
    </aside>
    <div className="entity-manage-panel" style={{ flex: '1 1 600px', minWidth: 0 }}>
      <div className="entity-manage-toolbar" style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
        <Input.Search allowClear placeholder="搜索名称或 API Name" value={search} style={{ width: 270 }}
          onChange={event => setSearch(event.target.value)} onSearch={value => patchQuery({ keyword: value.trim(), page: '' })} />
        <Select aria-label="实体状态" value={status} options={statusOptions} onChange={value => patchQuery({ status: value === 'all' ? '' : value, page: '' })} />
        <div style={{ flex: 1 }} />
        <Dropdown.Button type="primary" onClick={openCreate} menu={{ items: [{ key: 'excel', label: '从 Excel 创建' }], onClick: () => navigate('/admin/entities/import' + (importQuery.size ? `?${importQuery}` : '')) }}>新建实体</Dropdown.Button>
      </div>
      <Table rowKey="id" size="middle" loading={loading || menuSort.saving || savingMove} dataSource={entities} columns={columns} onRow={row => menuSort.rowProps(row.menu_id)}
        scroll={{ x: 900 }} pagination={{ current: page, pageSize: limit, total, showSizeChanger: true, showTotal: count => '共 ' + count + ' 项',
          onChange: (next, size) => patchQuery({ page: String(next), limit: String(size) }) }} />
    </div>
    {groupModal && <Modal open title={`${groupModal.editing ? '重命名' : '添加'}${groupModal.parentId ? '目录' : '模块'}`} okText="保存" confirmLoading={savingGroup} onCancel={() => setGroupModal(undefined)} onOk={() => void saveGroup()}>
      <Form form={groupForm} layout="vertical">
        <Form.Item name="title" label={groupModal.parentId ? '目录名称' : '模块名称'} rules={[{ required: true, whitespace: true, message: '请输入名称' }, { max: 64 }]}><Input placeholder={groupModal.parentId ? '例如 项目管理' : '例如 CRM'} /></Form.Item>
      </Form>
    </Modal>}
    <Modal open={!!moveTarget} title={moveTarget?.enableMenu ? '开启菜单显示' : '更换所属模块或目录'} okText="保存" confirmLoading={savingMove} onCancel={() => setMoveTarget(undefined)} onOk={() => void saveMove()}>
      <Form form={moveForm} layout="vertical">
        <Form.Item name="module_id" label="所属模块" rules={[{ required: true, message: '请选择所属模块' }]}
          extra={moveTarget?.enableMenu ? '请选择实体所属模块和目录。' : undefined}>
          <Select loading={moduleLoading} placeholder="请选择所属模块"
            options={[...(moveTarget?.enableMenu ? [] : [{ value: 0, label: '未归属实体' }]), ...modules.map(module => ({ value: module.id, label: module.title }))]}
            onChange={value => { moveForm.setFieldValue('directory_id', 0); if (!value) moveForm.setFieldValue('menu_visible', false) }} />
        </Form.Item>
        {moveModuleId ? <Form.Item name="directory_id" label="所属目录"><Select options={directoryOptions(moveModuleId)} placeholder="直接归属模块" /></Form.Item> : null}
        {!moveTarget?.enableMenu && <Form.Item name="menu_visible" label="在应用端菜单显示" valuePropName="checked"><Switch disabled={!moveModuleId} /></Form.Item>}
      </Form>
    </Modal>
    <Modal open={!!copyTarget} title="复制实体" okText="复制并设计" cancelText="取消" confirmLoading={copying}
      onCancel={() => setCopyTarget(null)} onOk={async () => {
        if (!copyTarget || copying) return
        const values = await copyForm.validateFields().catch(() => null)
        if (!values) return
        setCopying(true)
        try {
          const result = await copySavedEntityDesign(copyTarget.id, values)
          setCopyTarget(null)
          design(result.id)
        } catch (error) { copyForm.setFields([{ name: 'api_name', errors: [errorMessage(error, '复制失败')] }]) }
        finally { setCopying(false) }
      }}>
      <Form form={copyForm} layout="vertical">
        <Form.Item name="name" label="实体名称" rules={[{ required: true }, { max: 64 }]}><Input /></Form.Item>
        <Form.Item name="api_name" label="API Name" rules={[{ required: true }, { pattern: /^[a-z][a-z0-9_]{1,52}$/ }]}><Input /></Form.Item>
      </Form>
      <p style={{ color: '#64748b' }}>复制已保存的设计及专属子表。新实体默认仅本人记录可见，发布前请检查角色授权。</p>
    </Modal>
    <Modal open={open} title="新建实体" okText="创建并设计" cancelText="取消" confirmLoading={creating}
      onCancel={() => { translation.cancel(); setOpen(false) }} onOk={() => void create()} okButtonProps={{ disabled: translation.pending > 0 }}>
      <Form form={form} layout="vertical" onValuesChange={(changed, values) => {
        if ('api_name' in changed) manuallyNamed.current = true
        if ('name' in changed && !manuallyNamed.current) form.setFieldValue('api_name', suggestEntityName(values.name))
      }}>
        <Form.Item name="module_id" label="所属模块">
          <Select allowClear loading={moduleLoading} placeholder="未归属实体" options={modules.map(module => ({ value: module.id, label: module.title }))} onChange={() => form.setFieldValue('directory_id', 0)} />
        </Form.Item>
        {createModuleId ? <Form.Item name="directory_id" label="所属目录"><Select options={directoryOptions(createModuleId)} placeholder="直接归属模块" /></Form.Item> : null}
        {createModuleId ? <Form.Item name="menu_visible" label="在应用端菜单显示" valuePropName="checked" extra="启用后，实体发布时出现在所属模块的菜单中。"><Switch /></Form.Item> : null}
        <Form.Item name="name" label="实体名称" rules={[{ required: true, message: '请输入实体名称' }, { max: 64 }]}>
          <Input placeholder="销售合同" autoFocus onBlur={event => {
            const source = event.target.value
            if (manuallyNamed.current || form.getFieldValue('api_name') || suggestEntityName(source)) return
            void translation.run('entity-name', source, result => {
              if (form.getFieldValue('name') === source && !manuallyNamed.current && result.code) {
                form.setFieldValue('api_name', result.code)
              }
            })
          }} />
        </Form.Item>
        <Form.Item name="api_name" label="API Name" rules={[{ required: true, message: '请输入英文 API Name' }, { pattern: /^[a-z][a-z0-9_]{1,52}$/, message: '小写字母开头，仅允许英文、数字和下划线，2–53 位' }]}>
          <Input placeholder="根据实体名称自动生成" />
        </Form.Item>
      </Form>
    </Modal>
  </div>
}
