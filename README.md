# ModelOrg Web（React）

全新系统前端：React 18 + Vite + TypeScript + antd。

## 本地启动

```bash
npm install
npm run dev
```

开发代理：`/api` → `http://127.0.0.1:8080`（后端 `modelorg_api`）。

## 命令

```bash
npm run dev          # 开发
npm run typecheck    # tsc 类型检查
npm run build        # 类型检查 + 构建
npm run preview      # 预览产物
```

## 目录

```text
src/api        接口封装（统一 http 实例与响应契约）
src/store      全局状态（auth）
src/layouts    登录守卫 / 后台布局
src/pages      页面（Login / Dashboard / Entity 列表与设计）
src/components/fields  共用字段组件（FieldInput / FieldValue / InlineEditableCell）
```

## 约定

- 响应契约 `{code, msg, data}`，拦截器已解包，页面拿到的就是 `data`。
- 登录态存 localStorage（key `token`），由 `store/auth.ts` 统一管理。
- 实体模组（阶段 1）：`/entity` 实体列表（新建/发布/下架），`/entity/:id` 设计器
  （基础信息 / 字段设计 / 数据行内编辑 / 关联关系 / 权限）。
- 行内编辑：点击列表单元格直接修改，单格 patch + `update_time` 乐观锁；
  新增记录与 lookup 选项复用 `FieldInput` 渲染器（与运行时/设计器共用组件库）。
- 流程入口阶段 2 接入（表单双入口 + LogicFlow 流程设计器）。
