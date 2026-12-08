# ModelOrg Web 设计规范 v2 · Material 3 基准 A/B/C 三套风格稿

- 日期：2026-12-08
- 基准：Material Design 3（m3.material.io）的**思想**（elevation tiers、surface/container 层级、Navigation Rail / Top App Bar / FAB / Filled-Tonal-Outlined-Text 按钮四档等）做后台界面，非 1:1 照搬。
- 配色：`@material/material-color-utilities`（官方 HCT 色板生成库，Apache-2.0）生成，见 `tools/generate-tokens.mjs` 与各套 `tokens/tokens.{json,css}`；success/warning 亦由库内 HCT + TonalPalette 机制派生（tone 40/90/10/100），非手写近似色。
- 图标：Material Symbols **Outlined** 一套（`shared/icons.js`，来自 @material-symbols/svg-400，Apache-2.0）；严禁 emoji 与混用多套风格。
- 字体：Google Fonts `Inter + Noto Sans SC`（正文 `Inter, 'Noto Sans SC', ...`；数字/代码 `Inter + ui-monospace` 栈）；字号层级见各套 tokens 摘要。

路由与仓库实际一致：`/login`、`/`（工作台）、`/entity`、`/entity/:id`（基础信息/字段/数据/关联关系/权限）、`#/components`（组件状态示例，原型专用入口）、`/flow`（与仓库一致保持 disabled，直达时展示「阶段 2 预留」空态）。页面结构与假数据复用 v1，换皮重做。

---

## 三套方案对比

| 维度 | A 沉稳工具型 | B 呼吸留白型 | C 紧凑工作台型 |
| --- | --- | --- | --- |
| 主色（生成） | `#4D5C92`（冷蓝 #2962FF 系，primaryContainer `#DCE1FF`） | `#086B5A`（莫兰迪青绿 #4C8577 系，primaryContainer `#A0F2DD`） | `#8B4F24`（琥珀暖橙 #E0710B 系，primaryContainer `#FFDCC7`） |
| 底色体系 | `surface #FAF8FF` + 低饱和中性灰阶（neutral10 `#1A1B21`） | `surface #F5FBF7` 浅青灰底，柔和分隔 | `surface #FFF8F5` 暖白底，暖灰阶分隔 |
| 布局结构 | **Navigation Rail**（88px 深色竖轨，图标+小字）+ Top App Bar + **FAB** 主操作 | **宽 Navigation Drawer**（280px 浅色，胶囊选中项）+ 大标题顶栏，无 FAB | **紧凑 Sidebar**（224px 浅暖底，行高 36px）+ 紧凑顶栏 + FAB |
| 密度档位 | 标准：行高 44、控件 40、页距 28 | 松弛：行高 54、控件 48、页距 36、大圆角 | 高密度：行高 34、控件 32、页距 18、小圆角 |
| 圆角 | 控件 6 / 卡片 14 / 弹层 28，按钮全圆胶囊 | 控件 12 / 卡片 24 / 弹层 32，全圆胶囊 | 控件 6 / 卡片 10 / 弹层 16，按钮 8px |
| 阴影角色 | 仅浮层（modal/drawer/dropdown/snackbar/FAB）Elevation-3/4；卡片与表格一律 0 阴影，用 1px outlineVariant 分隔 | 同左（更轻） | 同左（更轻） |
| 风格气质 | 沉稳、专业、工具感强，适合高频操作型后台 | 从容、透气、低噪，适合观察/审批型场景 | 明快、高效、一屏多容，适合重度录入/运维 |

三套在配色（蓝/青绿/暖橙三主色 + 各自 HCT 中性阶）、布局（Rail / 宽 Drawer / 紧凑 Sidebar，FAB 有无）、密度（标准 / 松弛 / 高密度）三个维度均有实质差异。

### 各套 Tokens 摘要

字号层级（三套一致，按密度微调）：`Caption 12 / Table 13-14 / Body 14-15 / Card 标题 16-18 / 页面标题 20-30`；数字、代码、版本号一律 mono。

**A 沉稳工具型**：primary `#4D5C92` / onPrimary `#FFFFFF` / primaryContainer `#DCE1FF` / onPrimaryContainer `#354479`；secondary `#595D72`、tertiary `#75546F`、neutral 10-100、neutral-variant 全阶见 `a/tokens/tokens.json`；success `#006D2F`（container `#95F8A5`）、warning `#8A5100`（container `#FFDCBD`）、error `#BA1A1A`（container `#FFDAD6`）；正文 14、表格 13.5、页标题 24；间距 4/8 基准（4/8/12/16/24/32）。

**B 呼吸留白型**：primary `#086B5A` / primaryContainer `#A0F2DD`；secondary `#4B635C`、tertiary 等见 `b/tokens/tokens.json`；success `#176B4B`（container `#A4F3CA`）、warning `#875300`（container `#FFDDB9`）、error `#BA1A1A`；正文 14、表格 14、页标题 30；间距放大一档（8/12/16/24/36）。

**C 紧凑工作台型**：primary `#8B4F24` / primaryContainer `#FFDCC7`；secondary `#755846` 等见 `c/tokens/tokens.json`；success `#006D43`（container `#9BF5C0`）、warning `#875200`（container `#FFDDBA`）、error `#BA1A1A`；正文 13.5、表格 13、页标题 20；间距收紧一档（4/8/10/12/18）。

完整色阶（primary/secondary/tertiary/neutral/neutral-variant/success/warning/error 的 tone 0/10/20/.../100，含 on-色与 container 色）以 `tokens/tokens.json` + `tokens.css` 为准，均由脚本生成。

---

## antd v5 落地要点（每套一套 ConfigProvider 映射）

从原型 token → antd v5 的映射关系（三套同构，仅取值不同）：

```ts
const theme = {
  token: {
    colorPrimary: <md-sys-color-primary>,        // A #4D5C92 / B #086B5A / C #8B4F24
    colorInfo: <md-sys-color-primary>,
    colorSuccess: <md-status-success-base>,
    colorWarning: <md-status-warning-base>,
    colorError: <md-sys-color-error>,
    colorText: <md-sys-color-onSurface>,
    colorTextSecondary: <md-sys-color-onSurfaceVariant>,
    colorBorder: <md-sys-color-outline>,
    colorBorderSecondary: <md-sys-color-outlineVariant>,
    colorBgLayout: <md-sys-color-background>,
    colorBgContainer: <md-sys-color-surface>,
    borderRadius: 8,                              // A 8 / B 12 / C 6
    fontSize: 14,                                 // A/B 14 / C 13.5
    fontFamily: "Inter, 'Noto Sans SC', ...",
  },
  components: {
    Button: { borderRadius: 999, primaryShadow: 'none', defaultShadow: 'none' }, // C 用 8
    Table: { headerBg: <md-sys-color-surfaceContainerHighest>, rowHoverBg: <md-sys-color-surfaceContainerHigh>, cellPaddingBlock: <A 12 / B 15 / C 8>, headerFontSize: <A 13.5 / B 14 / C 12.5>, cellFontSize: <A 13.5 / B 14 / C 13> },
    Form: { labelFontSize: <A 13 / B 13.5 / C 12.5>, verticalLabelPadding: '0 0 6px' },
    Modal: { borderRadiusLG: <A 28 / B 32 / C 16>, titleFontSize: 18 },
    Drawer: { borderRadiusLG: 同 Modal },
    Menu: {
      // A：Rail 深色 → theme="dark" + darkItemBg #2F3036(neutral20)、darkItemSelectedBg <md-sys-color-secondaryContainer>
      // B/C：浅色侧栏 → theme="light"，itemSelectedBg <md-sys-color-primaryContainer>，itemSelectedColor <md-sys-color-onPrimaryContainer>
    },
    Pagination: { itemActiveBg: <md-sys-color-secondaryContainer> },
    Input: { activeShadow: 'none' },              // 原型 focus 用 2px 下缘线，antd 可接受默认 box-shadow
    Segmented/Tabs: { inkBarColor: <md-sys-color-primary>, itemSelectedColor: <md-sys-color-primary> },
  },
};
```

落地注意：

- 侧栏形态（Rail/Drawer/Sidebar）在 antd 中用 `Layout.Sider`（`collapsedWidth` 88 模拟 Rail，或 280/224），`Menu theme` 按 A 深色 / B C 浅色区分。
- FAB 用 `FloatButton`（primaryContainer 底色 + Elevation）；B 方案不引入 FAB，主操作留在工具条。
- Elevation 语义只用于浮层：`Modal/Drawer/Dropdown/Popover/FloatButton` 允许阴影；`Card/Table` 用 `bordered` 1px outlineVariant、无阴影。
- 行内编辑、发布预览 DDL、字段编辑等交互沿用现有 `InlineEditableCell`/`FieldInput` 组件库，不复制组件。

## 自测记录

- `tools/generate-tokens.mjs` 真实调用 HCT/SchemeTonalSpot/TonalPalette 生成三套 token（输出 `tokens.json/css`）。
- jsdom 交互冒烟（登录→工作台→实体列表→新建弹窗→设计器字段/数据 Tab→行内编辑→新增记录抽屉→组件页→用户下拉→退出）三套各 14 项全部通过，无 JS 错误。
- Chrome 1440px 目检并截图：每套 6 张（登录/工作台/实体列表/设计器-字段/设计器-数据/组件状态），位于 `design/v2/<x>/screenshots/`。
