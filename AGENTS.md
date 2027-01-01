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

## 多 Agent 并行协作（Codex / Dot）

- 用户可能同时在 Codex 和 Dot 中修改代码。开始任务前检查 `git status --short` 并记录 `origin/syj` 的基准 SHA；新任务优先使用独立分支及 worktree（如 `dot/fix-YYYYMMDD-主题`、`codex/主题`），不要共用另一个 Agent 的工作树。
- 不修改、暂存、还原、stash 或清理其他 Agent/用户的未提交改动；如当前工作树已有这些改动，不切换分支、不重置，改用独立 worktree 或克隆。仅暂存本任务的明确文件，提交前检查实际 diff。
- 提交前自己 review 并运行相关回归测试，涉及接口契约时同时核对 API/Web；测试通过后才提交。不得把未通过或未验证的修复当成已发布。
- 推送前重新 fetch `origin syj`，检查远端是否在任务过程中推进。基准未变且验证通过才能普通 fast-forward push；如远端有不重叠的新提交，仅在自己的分支整合后重新测试，再检查远端并普通 push。涉及相同文件/逻辑/接口、产生冲突或验证失败时，保留独立修复分支并向用户报告，不擅自覆盖别人正在进行的改动。
- 禁止 force push、重写共享分支历史、强制还原他人提交；不自动合并 master 或部署。尊重用户当天指定的分支、审批及发布边界；远端拒绝推送时重新获取最新状态，不能绕过保护。
