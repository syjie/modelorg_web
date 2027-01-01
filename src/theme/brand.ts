/** 部署时可通过 VITE_APP_BRAND 配置组织品牌，默认使用 ModelOrg。 */
export const APP_BRAND = String(import.meta.env.VITE_APP_BRAND || '').trim() || 'ModelOrg'
