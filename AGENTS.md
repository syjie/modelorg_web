# ModelOrg Web（React）· Agent 入口

全新产品前端仓库（React 18 + Vite + TypeScript + antd）。参考项目 `modelorg_oa_web` 仅作交互口径参考，不迁代码。

## 硬规则
- 新代码一律 TypeScript（`strict`）；禁止 `any` 绕过类型（第三方缺类型时补 `.d.ts`）。
- 组件：页面组件免写类型导出；通用组件必须带 props 类型与 JSDoc。
- 请求统一走 `src/api/http.ts`（响应契约 `{code, msg, data}`，code=0 成功，拦截器已解包）；禁止散落裸 axios。
- 登录态统一走 `src/store/auth.ts`（zustand + localStorage token）；禁止页面自行读写 localStorage token。
- UI 一律 antd；风格/文案中文统一；表单校验规则就近写在页面。
- 状态管理只用 zustand；服务端数据请求用 TanStack Query（引入后）或本地 hooks，禁止组件内堆裸请求。
- 设计器/渲染器（阶段 1）与运行时渲染器共用组件库，禁止复制两份字段组件。
- 测试：`test/` 目录（不入库）放联调脚本与临时数据；正式组件测试用 vitest + testing-library（引入后）。

## 仓库纪律
- 本仓只维护前端；后端契约见接口文档，跨仓改动各自提交。
- 提交前 `npm run typecheck` 必须通过；发布遵循 `syj → master` 流程。
