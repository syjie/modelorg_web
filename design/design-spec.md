# ModelOrg Web 设计规范（Design Spec v0.1）

- 日期：2026-12-08
- 适用仓库：`modelorg_web`（React 18 + Vite + TypeScript + antd v5）
- 目标风格：现代简洁（modern minimal），内容密度优先
- 配套原型：`design/prototype/`（静态 HTML/CSS/JS，无构建依赖，hash 路由）

---

## 1. 仓库现状核对（真实路由与菜单，以代码为准）

以下内容于 2026-12-08 从 `src/` 实际代码核对（master @ v0.1.0），非推测。

### 1.1 路由定义（`src/App.tsx`）

| 路径 | 页面 | 是否在布局内 | 功能要点 |
| --- | --- | --- | --- |
| `/login` | 登录页 `pages/Login` | 否 | 用户名/密码、登录按钮；成功后跳 `/` |
| `/` | 工作台 `pages/Dashboard` | 是（`AdminLayout`） | 欢迎语 + 阶段 0 骨架能力清单 |
| `/entity` | 实体列表 `pages/Entity` | 是 | 搜索/状态筛选/刷新/新建；发布、下架 |
| `/entity/:id` | 实体设计器 `pages/Entity/Design` | 是 | 基础信息 / 字段 / 数据 / 关联关系 / 权限 五个 Tab |
| `*` | 重定向到 `/` | — | 兜底 |

### 1.2 后台布局（`src/layouts/AdminLayout.tsx`）

- 侧边菜单（`Sider theme="dark"`）：**工作台** `/`、**实体** `/entity`、**流程** `/flow`（`disabled`，阶段 2 预留，无对应路由）。
- 顶栏（白色）：右侧用户信息（小头像 = 昵称首字 + 昵称/用户名），下拉菜单仅一项「退出登录」；退出后 `message.success('已退出登录')` 并跳 `/login`。
- 内容区 `margin 24`，页面主体为 antd `Card`。
- 应用入口 `src/main.tsx`：`ConfigProvider locale={zhCN}` + `App` 容器 + `antd/dist/reset.css`，尚未配置自定义 theme token（本次规范补齐）。

### 1.3 实体列表页（`/entity`）状态清单

- 工具栏：关键字搜索框（占位「搜索名称 / API 名称」）、状态下拉（草稿/已发布/已下架）、刷新按钮、主按钮「新建实体」。
- 表格列：实体名称（可点击进设计页）、API 名称（`code` 字体）、状态（`Tag`）、字段数、版本、操作（设计 / 发布 / 下架），分页支持切页与 pageSize。
- 发布：仅草稿可发布，成功提示 `发布成功 v{version}`；下架走 `Popconfirm`（「确定下架？表与列保留，仅不可访问」）。
- 新建弹窗：实体名称（必填）、API 名称（必填，`^[a-z][a-z0-9_]{1,63}$`，「发布后不可修改」）、标题字段（默认 `title`）、记录级权限（全部可见/本部门可见/仅创建人可见）、备注。

### 1.4 实体设计器（`/entity/:id`）状态清单

- 页头：返回按钮、实体名称、`api_name`（code 字）、状态 Tag、版本号。
- Tab「基础信息」：实体名称 / 标题字段 / 记录级权限 / 备注 表单 + 保存；发布（先弹「发布预览」Modal 展示待执行 DDL，含 warning 与「确认发布」）；已发布实体提供「下架」（Popconfirm）。
- Tab「字段（N）」：表格列 字段名 / 中文名 / 类型 / 必填 / 排序 / 状态（启用/停用）/ 操作（编辑、停用）；系统字段不可停用。新增字段弹窗支持 19 种字段类型（input/textarea/richtext/number/date/datetime/time/select/radio/switch/checkbox/member/department/region/location/serial/attachment/lookup/masterDetail），含默认值来源、必填、最大长度、选项列表、关联配置（lookup 目标实体 + 展示字段，masterDetail 子表 + 级联删除）等类型化配置。
- Tab「数据」：仅在实体已发布（status=1）时可用；未发布显示「实体尚未发布，发布后才能录入数据。」工具栏（搜索标题 / 刷新 / 新增记录 Drawer）；表格列=ID、标题 + 各启用字段（可编辑字段点击单元格即改，Enter 保存 / Esc 取消，`update_time` 乐观锁），行尾删除（Popconfirm）。新增记录用右侧 Drawer，字段渲染复用 `FieldInput` 组件。
- Tab「关联关系」：表格 字段 / 类型（关联记录/子表）/ 目标实体 ID / 展示字段 / 级联删除；空态文案「暂无关联关系。在「字段」中新增 lookup / 子表 字段时配置。」
- Tab「权限」：空态默认文案「未配置角色权限（无 ACL 行 = 不限角色）。角色权限编辑在系统权限模块接入后开放。」有 ACL 时表格展示 角色/查看/新建/编辑/删除。

### 1.5 工作台（`/`）

单 Card：欢迎语 + 阶段 0 骨架清单（两仓骨架、登录/用户/部门/菜单、统一响应契约 + JWT、审计、golden 口径清单）。

### 1.6 设计规范 ↔ 原型映射

| 仓库现状 | 原型页面 |
| --- | --- |
| `/login` | `#/login` |
| `/` 工作台 | `#/` |
| `/entity` | `#/entity`（含新建弹窗、发布/下架、分页） |
| `/entity/:id` | `#/entity/1` 等（五个 Tab 全量还原，含行内编辑、发布预览、字段编辑、新增记录 Drawer） |
| `/flow`（disabled 菜单，无路由） | `#/flow`（菜单保持 disabled 与仓库一致；直接访问展示「阶段 2 预留」空态示意） |
| 通用组件与状态 | `#/components`（原型专用入口，菜单项带「原型」标记，非真实菜单） |

> 原型中**菜单「流程」保持 disabled**，与仓库一致；`#/components` 为原型自带的组件状态总览页，不属于真实应用的菜单。

---

## 2. Design Tokens

### 2.1 色彩

#### 主色（Primary：稳重的企业蓝，非渐变、非蓝紫）

| Token | 值 | 用途 |
| --- | --- | --- |
| `colorPrimary` | `#2563EB` | 主按钮、选中态、链接、焦点环 |
| `colorPrimaryHover` | `#1D4ED8` | 主按钮/链接 hover |
| `colorPrimaryActive` | `#1E40AF` | 主按钮/链接 active |
| `colorPrimaryBg` | `#EFF4FF` | 选中底色、信息底色 |
| `colorPrimaryBorder` | `#BBD0FF` | 选中边框、浅色主色描边 |

#### 中性色阶（Neutral）

| Token | 值 | 用途 |
| --- | --- | --- |
| `colorText` | `#1F2329` | 标题、正文（一级） |
| `colorTextSecondary` | `#646A73` | 次要文字、表头辅助、说明 |
| `colorTextTertiary` | `#8F959E` | 占位符、弱化信息 |
| `colorTextDisabled` | `#C7CBD1` | disabled 文字 |
| `colorBorder` | `#E1E3E8` | 控件/分隔常规边框 |
| `colorBorderSecondary` | `#EDEEF2` | 表格行分隔、卡片内分隔 |
| `colorBgLayout` | `#F5F6F8` | 页面底色 |
| `colorBgContainer` | `#FFFFFF` | 卡片、表格、浮层底色 |
| `colorFillTertiary`（行 hover） | `#F5F7FA` | 表格行 hover、菜单项 hover |
| `colorBgMask` | `rgba(15, 23, 42, 0.45)` | 遮罩 |

#### 状态色（Semantic）

| 状态 | 色值 | 浅底（Tag/徽标） | 应用场景 |
| --- | --- | --- | --- |
| Success | `#16A34A` | `#ECFDF3` | 已发布、启用、成功提示 |
| Warning | `#D97706` | `#FFFBEB` | 草稿提示、下架/停用告警 |
| Error | `#DC2626` | `#FEF2F2` | 必填错误、删除、失败提示 |
| Info | `#2563EB`（同主色） | `#EFF4FF` | 中性提示、加载 |

- 原则：状态色仅用于表达状态，不使用大面积饱和色；Tag 用浅底 + 4px 圆角小字。

### 2.2 字体与字号层级

字体族（正文/界面）：

```
-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto,
'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif
```

数字 / 表格 / 代码用字（API 名称、版本号、金额、数量、ID、行数字）：

```
ui-monospace, 'SF Mono', SFMono-Regular, 'JetBrains Mono', Menlo, Consolas, 'Liberation Mono', monospace
```

| 层级 | 字号/行高 | 用途 |
| --- | --- | --- |
| Caption | 12px / 18px | 辅助说明、表格内小注、Tag 文字 |
| Table | 13px / 20px | 表格正文、表头、列表项 |
| Body | 14px / 22px | 默认正文、表单控件、按钮 |
| Card/Title5 | 16px / 24px | 次级标题、卡片标题 |
| PageTitle（antd h4） | 20px / 28px | 页面标题（设计器页头） |
| Heading3 | 24px / 32px | 登录页主标题等少数场景 |

- 中文字体不加粗过度：标题用 600，正文 400/500。
- 数字默认渲染保持等宽对齐；表格中的代码/数字列使用 mono 字体 13px。

### 2.3 间距节奏（4 / 8 基准）

| Token（antd） | 值 | 用途 |
| --- | --- | --- |
| `spaceXS` | 4px | 图标与文字、Tag 内边距 |
| `spaceSM` | 8px | 紧凑组合、表单格间距 |
| `space`（默认） | 16px | 控件间距、卡片内边距等 |
| `spaceLG` | 24px | 区块间距、页面边距（Content margin） |
| `spaceXL` | 32px | 大区块间隔 |

- 表格行高：标准 48px、紧凑 40px；单元格 padding `9px 12px`。
- 表单 `layout="vertical"` 时 label 与控件间距 6~8px；`horizontal` 时 12px。
- 工具条与表格间距 16px；页面标题与工具条间距 16px。

### 2.4 圆角 / 阴影 / 边框

| Token | 值 | 用途 |
| --- | --- | --- |
| `borderRadiusSM` | 4px | Tag、输入框内小组件 |
| `borderRadius` | 6px | 按钮、输入框、下拉、悬浮操作 |
| `borderRadiusLG` | 8px | Card、Modal、Drawer、Popover |
| 阴影（浮层专用） | `0 6px 16px rgba(15,23,42,.08), 0 2px 6px rgba(15,23,42,.06)` | 仅 Modal/Drawer/Dropdown/Popover；内容区一律不用阴影 |
| 卡片 | 无阴影，1px `#E1E3E8` 边框 | 平面化分层 |
| Focus 环 | `2px solid rgba(37,99,235,.35)` + 1px 主色描边 | 键盘可达控件 |

### 2.5 图标

- 全站统一一套内联 SVG 图标：`viewBox 0 0 24 24`、`fill:none`、`stroke:currentColor`、`stroke-width:1.6`、`stroke-linecap/join:round`，视觉与 `@ant-design/icons` 的 Outlined 风格一致。
- 尺寸：菜单/按钮 16px，表格操作 14px，页头/弹窗标题 16px；颜色继承 `currentColor`。
- **严禁 emoji 当图标**；严禁混用多套图标风格（实心+线性混排）。

---

## 3. 核心组件各状态规范

> 视觉示意见原型 `#/components`（组件状态总览页）。

### 3.1 按钮 Button

| 状态 | 规则 |
| --- | --- |
| 默认（default） | 白底、1px 边框 `#E1E3E8`、正文色文字 |
| 主按钮（primary） | 主色底白字；hover 加深 `#1D4ED8`，active `#1E40AF` |
| 文字按钮（text/link） | 无边框；hover 主色文字 + `#F5F7FA` 底；danger 文字用 `#DC2626` |
| hover | 默认按钮边框加深 `#C2C9D4`、文字不变 |
| active | 按下加深 + 无位移（扁平） |
| focus | `2px solid rgba(37,99,235,.35)` 焦点环 |
| disabled | 文字 `#C7CBD1`、边框/底色 `#F2F3F5`，无阴影 |
| loading | 图标位显示 16px 旋转 spinner，文字保留 |

- 尺寸：默认 32px 高（`controlHeight`），小按钮 24px，登录页/弹窗主行动大按钮可选 40px。
- 文案：动词开头（新建、保存、发布、下架、确认）；按钮内不写「点击」。

### 3.2 表格 Table

| 状态 | 规则 |
| --- | --- |
| 表头 | 底色 `#FAFBFC`，13px 中黑字（600），默认左对齐；数字/代码列右对齐用 mono |
| 行 hover | `#F5F7FA` |
| 行 selected | `#EFF4FF` |
| 边界 | 行下 1px `#EDEEF2`；容器 1px `#E1E3E8` 或直接贴内容区 |
| 排序/筛选 | 表头出现 14px 排序箭头，active 用主色 |
| 空态 | 居中「暂无数据」+ 轻量线框插画（统一风格） |
| loading | 表头下方骨架条（3 行 shimmer），非整页遮罩 |
| 行内编辑 | 悬停单元格显示编辑光标与浅主色底，点击变输入控件 + 确认/取消 |

- 列宽原则：操作列最右侧固定，间距 8px；列多时横向滚动。
- 分页：默认 20/页，提供 pageSize 切换；页码 hover 主色浅底。

### 3.3 表单 Form

| 状态 | 规则 |
| --- | --- |
| label | 13px/14px，正文色；必填 `*` 用错误色，位于 label 前 |
| 帮助/说明 | `colorTextTertiary` 12px，tooltip 用问号图标 |
| 输入控件 | 默认白底、1px 边框；hover 边框加深；focus 主色边框 + 焦点环 |
| placeholder | `#8F959E` |
| error | 边框/文字 `#DC2626`，错误文案 12px 常驻于控件下方（不复用 tooltip） |
| disabled | 底色 `#F5F6F8`、文字 `#C7CBD1` |
| 校验 | 就近写在页面（`rules`）；提交时校验失败高亮第一处错误并聚焦 |

### 3.4 弹窗 Modal / 抽屉 Drawer

| 状态 | 规则 |
| --- | --- |
| 结构 | 标题 16px/600 + 关闭按钮（hover 变主色）；底部右对齐操作 |
| 边框/圆角 | 8px、1px 边框 + 浮层阴影 |
| 遮罩 | `rgba(15,23,42,.45)` |
| 宽 | 表单弹窗 480~720px，DDL 预览 720px；Drawer 固定 480px |
| 关闭交互 | `Esc` 可关；`destroyOnClose` 清空表单 |
| 底部按钮 | 次要（取消）+ 主要（提交，loading 状态） |

### 3.5 标签 Tag

| 状态 | 规则 |
| --- | --- |
| 默认 | 浅灰底 `#F2F3F5` + 灰字 |
| 成功/警告/错误 | 对应状态浅底 + 深色字（见 2.1） |
| 可关闭 | 右侧 12px X，hover 变错误色 |
| 尺寸 | 12px 字、4px 圆角、`4px 8px` 内边距 |

### 3.6 菜单 Menu（暗色侧边栏）

| 状态 | 规则 |
| --- | --- |
| 容器 | `#16181D`，宽 208px，顶部 Logo 区 56px |
| 普通项 | 文字 `rgba(255,255,255,.66)`，图标 16px |
| hover | 底 `rgba(255,255,255,.06)` |
| selected | 底 `rgba(37,99,235,.26)` + 文字白 + 左侧 2px 主色竖条 |
| disabled | `rgba(255,255,255,.24)`，不响应点击（流程入口，阶段 2 预留） |

### 3.7 Tabs

- 泳道（ink bar）2px 主色；hover 文字主色；选中 600 字重。
- Tab 项间距 24px；徽标（如字段数「字段（9）」）用 12px 灰字。

---

## 4. antd v5 ConfigProvider 主题（可直接落地）

在 `src/main.tsx` 的 `ConfigProvider` 上追加 `theme`：

```tsx
import { theme as antdTheme } from 'antd'

const appTheme = {
  token: {
    colorPrimary: '#2563EB',
    colorInfo: '#2563EB',
    colorSuccess: '#16A34A',
    colorWarning: '#D97706',
    colorError: '#DC2626',
    colorText: '#1F2329',
    colorTextSecondary: '#646A73',
    colorTextTertiary: '#8F959E',
    colorTextDisabled: '#C7CBD1',
    colorBorder: '#E1E3E8',
    colorBorderSecondary: '#EDEEF2',
    colorBgLayout: '#F5F6F8',
    colorBgContainer: '#FFFFFF',
    colorFillTertiary: '#F5F7FA',
    colorPrimaryBg: '#EFF4FF',
    colorPrimaryBorder: '#BBD0FF',
    colorBgMask: 'rgba(15, 23, 42, 0.45)',
    borderRadius: 6,
    borderRadiusSM: 4,
    borderRadiusLG: 8,
    fontSize: 14,
    fontSizeSM: 12,
    fontSizeLG: 16,
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif",
    controlHeight: 32,
    controlHeightSM: 24,
    lineWidth: 1,
  },
  components: {
    Button: {
      primaryShadow: 'none',
      defaultShadow: 'none',
      dangerShadow: 'none',
      fontWeight: 500,
      contentFontSize: 14,
      contentFontSizeSM: 13,
    },
    Table: {
      headerBg: '#FAFBFC',
      headerColor: '#1F2329',
      headerSplitColor: 'transparent',
      rowHoverBg: '#F5F7FA',
      headerBorderRadius: 0,
      cellPaddingBlock: 9,
      cellPaddingInline: 12,
      footerBg: 'transparent',
      headerFontSize: 13,
      cellFontSize: 13,
    },
    Form: {
      labelColor: '#1F2329',
      labelFontSize: 13,
      verticalLabelPadding: '0 0 6px',
      itemMarginBottom: 16,
      errorActiveShadow: '0 0 0 2px rgba(220, 38, 38, 0.12)',
    },
    Modal: {
      borderRadiusLG: 8,
      titleFontSize: 16,
      headerBg: '#FFFFFF',
      contentBg: '#FFFFFF',
      footerBg: 'transparent',
    },
    Drawer: {
      borderRadiusLG: 8,
      titleFontSize: 16,
      paddingLG: 24,
    },
    Tabs: {
      inkBarColor: '#2563EB',
      itemSelectedColor: '#2563EB',
      itemHoverColor: '#1D4ED8',
      itemColor: '#646A73',
      horizontalItemGutter: 24,
      titleFontSize: 14,
    },
    Tag: {
      borderRadiusSM: 4,
    },
    Menu: {
      darkItemBg: '#16181D',
      darkPopupBg: '#1F2329',
      darkSubMenuItemBg: 'transparent',
      darkItemSelectedBg: 'rgba(37, 99, 235, 0.26)',
      darkItemSelectedColor: '#FFFFFF',
      darkItemColor: 'rgba(255, 255, 255, 0.66)',
      darkItemHoverBg: 'rgba(255, 255, 255, 0.06)',
      darkItemHoverColor: '#FFFFFF',
      darkItemDisabledColor: 'rgba(255, 255, 255, 0.24)',
      itemHeight: 40,
      itemMarginInline: 8,
      collapsedWidth: 64,
    },
    Pagination: {
      itemActiveBg: '#EFF4FF',
    },
    Input: {
      activeShadow: '0 0 0 2px rgba(37, 99, 235, 0.15)',
      errorActiveShadow: '0 0 0 2px rgba(220, 38, 38, 0.12)',
      paddingInline: 11,
    },
    Select: {
      optionSelectedBg: '#EFF4FF',
      optionActiveBg: '#F5F7FA',
    },
    Checkbox: {
      colorPrimary: '#2563EB',
      borderRadiusSM: 4,
    },
    Radio: {
      colorPrimary: '#2563EB',
    },
    Switch: {
      colorPrimary: '#2563EB',
    },
    DatePicker: {
      activeShadow: '0 0 0 2px rgba(37, 99, 235, 0.15)',
    },
    Dropdown: {
      borderRadiusLG: 6,
    },
    Popconfirm: {
      borderRadiusLG: 6,
    },
    Message: {
      contentBg: '#1F2329',
      colorText: '#FFFFFF',
      borderRadiusLG: 6,
    },
    Breadcrumb: {
      fontSize: 14,
    },
  },
}

export default function App() {
  return (
    <ConfigProvider theme={appTheme} locale={zhCN}>
      <AntdApp>…</AntdApp>
    </ConfigProvider>
  )
}
```

落地注意：

- 侧边 `Sider` 仍用 `theme="dark"`（`Menu darkItem*` token 生效）。
- 表格数字/代码列建议自行给 `Typography.Text code` 或加 mono font，antd 无全局数字字体 token。
- 行内编辑单元格、Tooltip「点击编辑」等复用现有 `InlineEditableCell`，不需要额外样式。
- 阴影收口：全局按钮 shadow 全部置 `none`；卡片不要阴影，用边框即可。
- 接入后跑 `npm run typecheck` 与肉眼巡检 `#/components` 对应状态。

---

## 5. 规避「AI 味」清单（团队必读）

1. **不用渐变蓝紫**：禁止 `linear-gradient(135deg, #667EEA, #764BA2)` 一类按钮/背景/图表渐变；配色只有纯色与极浅单色底。
2. **少卡片**：页面主体不层层套 Card；只有需要聚焦分组的区域（登录、工作台模块）才用 Card。列表/表格直接铺在内容区。
3. **少圆角少阴影**：交互控件 6px、容器 8px 封顶，不做大圆角「悬浮胶囊」；内容区一律 0 阴影，层级用 1px 边框表达。
4. **图标统一**：同一套 1.6 线宽内联 SVG；emoji、实心/线性混排、多品牌图标库混用一律禁止。
5. **内容密度优先**：表格 13px、操作列紧凑、分页紧凑、工具条一次放完常用操作；不要为了「留白美感」把表格行高撑到 60px+。
6. **不堆装饰**：不加大幅插画、多彩统计卡、渐变头像、错落卡片墙；空态用一套轻量线框图形即可。
7. **文案克制**：统一中文用语（「实体列表」不说「实体列表展示中心」）；按钮动词开头；错误提示具体可行动（「请重试」而非感叹号轰炸）。
8. **颜色克制**：一屏主色只出现 1 次重点强调；状态色只表达状态，不信手用红绿点缀。

---

## 6. 交付清单

- 本规范：`design/design-spec.md`
- 高保真原型：`design/prototype/index.html`（hash 路由：`#/login`、`#/`、`#/entity`、`#/entity/:id`、`#/flow`、`#/components`）
- 预览方式：`cd design/prototype && python3 -m http.server 8123`，浏览器打开 `http://localhost:8123/`（从 `/login` 登录进入，演示环境任意账号密码）。
- 快速预览：打开 `http://localhost:8123/?demo=1` 免登录直达工作台；设计器支持 Tab 直达链接，如 `#/entity/1/field`、`#/entity/1/data`。
- 关键页面截图：`design/prototype/screenshots/`
