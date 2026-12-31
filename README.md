# ModelOrg Web

ModelOrg 是一套可配置的组织业务系统：通过实体设计器定义业务对象与字段，
通过流程设计器编排审批流程，发布后即可在应用端运行，无需为每个业务单独开发。
本仓库是前端应用，后端见 [modelorg_api](https://github.com/syjie/modelorg_api)。

## 功能

- **应用端**：工作台、待办、我发起的流程、站内消息、个人设置
- **实体运行页**：记录列表/详情/新增编辑、导入导出、附件、行内编辑
- **流程运行**：发起、审批、实例详情
- **管理端**（仅超级管理员）：实体设计器、流程设计器、用户/部门/角色/菜单管理、审计日志
- **三级导航**：大模块 / 子模块 / 页面，按角色授权动态生成菜单

## 技术栈

React 18 + Vite + TypeScript + antd。

## 本地启动

```bash
npm install
npm run dev
```

开发服务固定监听 `http://127.0.0.1:5173`，修改源码后自动热更新。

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
src/layouts    登录守卫 / 应用端与管理端布局
src/pages      页面（应用运行 / 业务配置 / 系统管理）
src/components/fields  共用字段组件（FieldInput / FieldValue / InlineEditableCell / AttachmentInput）
```

## 约定

- 响应契约 `{code, msg, data}`，拦截器已解包，页面拿到的就是 `data`。
- 登录态存 localStorage（key `token`），由 `store/auth.ts` 统一管理。
- 应用端位于 `/app`：工作台、待办、消息、个人设置以及授权菜单指向的实体和流程。
  实体运行页为 `/app/entities/:id`，流程发起页为 `/app/flows/:id/start`，
  待办与实例详情的地址为 `/app/tasks`、`/app/instances/:id`。
- 管理端位于 `/admin`，仅超级管理员可从左下角「设置」进入：实体列表/设计器、
  流程列表/设计器、菜单、用户、部门、角色和日志都在独立管理外壳内。
- 实体配置使用 `/admin/entities` 与 `/admin/entities/:id`，设计器只包含基础信息、
  字段、布局、关联关系和权限；记录列表、新增编辑、导入导出在应用端运行页。
- 行内编辑：点击列表单元格直接修改，单格 patch + `update_time` 乐观锁；
  新增记录与 lookup 选项复用 `FieldInput` 渲染器（与运行时/设计器共用组件库）。
- 布局配置：实体设计器的「布局配置」读写管理端布局接口，支持 new/detail/list/mobile、
  字段顺序/显隐/宽度；应用端实体运行页读取已发布布局。
- 流程配置使用 `/admin/flows` 与 `/admin/flows/:id`；流程运行只保留发起、待办、
  实例详情与审批，不在设计器中提供发起入口。
- 支撑能力（阶段 3）：`/messages` 站内消息（未读徽标），实体列表支持导入 / 导出 / 模板下载，
  字段类型 `attachment` 接入上传、下载与附件名展示。
- 系统管理：`/admin/system/users`、`depts`、`roles`、`menus`、`logs`。管理端入口和接口都只允许超管。
- 用户批量导入：超管在用户管理页下载 xlsx 模板，按「用户名*、昵称*、部门、角色编码」填写后上传
  `.xlsx/.xls/.csv`，设置不少于 6 位的默认密码，结果区展示成功数与失败行原因。
- 审计日志：超管按表名、事件、操作人 UID、记录 ID、关键词与日期范围筛选，查看字段级旧值/新值详情。
- 应用菜单由 `GET /menus` 按角色授权返回。菜单只允许绑定内置页面、已发布实体或已发布流程，
  后端根据目标生成 `/app/...` 地址；目标下架后入口隐藏，重新发布后恢复。
- 应用端导航为三级结构：最左侧轨道是菜单树一级大模块，中间栏只展示当前大模块下的子模块，
  右侧内容区承载所选菜单对应的列表页、详情页与操作；一级叶子菜单没有子模块时中间栏自动隐藏。
- 工作台 `/app`：展示待我审批、未读消息与我发起的流程。
- 个人设置 `/app/settings`：展示账户信息与修改密码；超管从这里进入管理端。首次登录需改密时自动进入该页。
- 旧地址 `/entity*`、`/flows*`、`/system*`、`/tasks`、`/instances/*`、`/messages`、`/settings`
  保留兼容跳转。

## 开源协议

本项目采用 [MIT 协议](LICENSE) 开源。

