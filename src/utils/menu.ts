import type { MenuDTO } from '../api/system'

/** 判断一级菜单是否是用于管理业务实体的模块。 */
export function isEntityModule(menu: MenuDTO): boolean {
  return menu.parent_id === 0 && menu.target_type === 'group' && menu.is_entity_group === true
}

/** 流程为固定内置应用入口。 */
export function isFlowModule(menu: MenuDTO): boolean {
  return menu.parent_id === 0 && menu.target_type === 'page' && menu.target_key === 'flows'
}

/** 可导航的非模块菜单可以包含按钮权限节点。 */
export function isNavigationMenu(menu: MenuDTO): boolean {
  return menu.parent_id !== 0 && (menu.target_type === 'page' || menu.target_type === 'entity' || menu.target_type === 'flow')
}
