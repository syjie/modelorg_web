# ModelOrg v3 设计规范 · 参考图风格（纷享销客 CRM 基准）

## 0. 参考图对照结论（视觉最高优先）

| 参考 | 已落实要点 |
| --- | --- |
| ref1 设置表单 | 白底、橙红主色（选中 radio/主按钮/链接/锚点）；左侧锚点导航（小字、选中橙红+左边条+桃色底）；双列表单；radio 圆形规范（选中橙红环点）、checkbox 方形规范；按钮小而紧凑（30/26px）；标签带问号帮助图标与必填红星 |
| ref2 布局设计器 | 顶部步骤条（新建自定义对象 ①基础信息②布局配置，当前步橙红）+ 右上按钮组（?/上一步/保存(橙红)/保存并退出/取消）；三栏：左组件面板（搜索+分组+两列小按钮）、中画布（白底区块、橙色虚线选中框+橙色组件标签）、右属性面板（全局/属性 Tab + 表单 + 上左右右布局缩略） |
| ref3 组件面板 | 组件分组：通用组件（21 项）/ AI 组件（AI Chat/AI洞察/AI产物）/ 容器（页签容器/栅格容器）/ 字段信息（字段 | (0)隐藏的字段 双子 Tab + 43 项字段类型，含业务字段口径），两列紧凑小按钮、分组可折叠、搜索过滤 |
| ref4 CRM 列表 | 浅蓝 `#B0DAFF` 图标栏（active 白色胶囊+橙红 CRM）+ 白色菜单栏（分组菜单、项目管理展开、选中桃色底橙红字）+ 顶部 logo 深色块；带计数页签（全部(99+)/等待派工(31)/…，选中橙红描边）+ 新建(橙红)；工具条（下拉筛选/筛选/搜索）；紧凑表格（行高 33、编号蓝色链接、桃色高亮行、操作列头像/箭头）；底部统计与分页（当前页结算额 8,400.00 / 约1000+条 1/50+） |

## 1. Design Tokens（`tokens/tokens.css`，material-color-utilities 生成）

### 1.1 主色与参考图取色

- 主色源：`#FF684A`（ref1/ref2/ref4 按钮与选中态逐像素采样）。经 `SchemeTonalSpot` 生成完整 M3 色阶（primary tone40 `#904B3D`、primaryContainer `#FFDAD3` 等全套 on-/container token）；**交互色（按钮/选中/链接态）按参考图直接使用源色 `#FF684A` 及 hover `#F0553A` / active `#D94427`**（参考图 > MD3 默认形态）。
- 参考图取色 token（`--ref-*`）：`railBlue #B0DAFF`、`logoNavy #181C25`、`peachSelected #FFF5F0`、`peachHover #FEF0E8`、`tableLinkBlue #0C6CFF`、`pageGrey #EFF1F3`。

### 1.2 状态色（HCT 派生）

- success `#006D2F`（container `#95F8A5`）、warning `#8A5100`（container `#FFDCBD`）、error `#BA1A1A`（M3 标准）。

### 1.3 字体与字号层级

```css
font-family: 'Noto Sans SC', 'Inter', 'Roboto', 'PingFang SC', 'Microsoft YaHei', sans-serif;
```

- 页标题 19/700 · 面板标题 13.5/600 · 正文 13 · 表格 12.5 · 辅助 12 · 数字（统计/金额）`Inter` 20/700 等宽数字观感。

### 1.4 密度与形状

- 间距 4/8 基准：内容区 14/20，卡片内 12–16，表单纵向 14。
- 行高：表格行 33px，菜单 34px，页签 28px，按钮 30/26(sm)，输入 30。
- 圆角：3/4/6/8（小）；阴影仅浮层（modal `0 10px 32px`、drawer、toast），普通卡片/表格 0 阴影、1px 边框。

## 2. 核心组件状态

- 按钮：default / hover(橙红字+桃底橙框) / active / focus-visible(橙红 ring) / disabled(灰底灰字)；primary 橙红填充 hover `#F0553A`；danger-ghost 红。
- 表格：紧凑行 33px、行 hover `#F5F7FA`、高亮行 `#FFF5F0`、编号列链接蓝 `#0C6CFF`、锁定图标灰、操作列头像/箭头。
- 表单：输入 hover 深边框、focus 橙红边+ring；radio 圆形（选中 4.5px 橙环点）、checkbox 方形（选中橙底白勾）、switch 橙红 on；必填红星 `#FF684A`、问号帮助图标。
- 弹窗：白底 radius 6、深色遮罩 45%、头部/底部 1px 分割、footer 右对齐（取消 ghost / 确定 primary）。
- 抽屉：右滑 440px、阴影浮层、关闭按钮。
- Toast：顶部居中深色 `#181C25` 胶囊、success/warning/error/info 彩色图标、2.2s 自动消失。
- 页签：28px、选中橙红字+橙红描边白底；菜单项 34px、选中桃色底橙红字；锚点选中橙红字+左侧 3px 橙条。
- 空态/错误态/加载态：居中灰图标+文案；错误红图标+重试按钮；加载橙红旋转。

## 3. antd v5 ConfigProvider 落地要点

```ts
import { ConfigProvider, theme } from 'antd';
import zhCN from 'antd/locale/zh_CN';

const v3Theme = {
  token: {
    colorPrimary: '#FF684A',
    colorInfo: '#0C6CFF',
    colorSuccess: '#006D2F',
    colorWarning: '#8A5100',
    colorError: '#BA1A1A',
    colorTextBase: '#181C25',
    colorBgLayout: '#EFF1F3',
    borderRadius: 4,
    controlHeight: 30,
    fontSize: 13,
    fontFamily: "'Noto Sans SC','Inter','Roboto','PingFang SC','Microsoft YaHei',sans-serif",
  },
  components: {
    Table: { cellPaddingBlockSM: 6, cellPaddingInlineSM: 10, headerBg: '#FFFFFF', rowHoverBg: '#F5F7FA', rowSelectedBg: '#FFF5F0', rowSelectedHoverBg: '#FEF0E8', borderColor: '#EEF0F3' },
    Button: { fontWeight: 400, primaryShadow: 'none', defaultBorderColor: '#C9CDD4' },
    Input: { activeBorderColor: '#FF684A', hoverBorderColor: '#C9CDD4', activeShadow: '0 0 0 3px rgba(255,104,74,0.18)' },
    Radio: { colorPrimary: '#FF684A' },
    Checkbox: { colorPrimary: '#FF684A' },
    Modal: { borderRadiusLG: 6 },
    Drawer: {},
    Tabs: { itemColor: '#3D4756', itemSelectedColor: '#FF684A', inkBarColor: '#FF684A' },
    Menu: { itemSelectedBg: '#FFF5F0', itemSelectedColor: '#FF684A', itemHeight: 34 },
    Layout: { siderBg: '#FFFFFF', headerBg: '#FFFFFF', headerHeight: 48 },
    Pagination: { itemActiveBg: '#FFF5F0' },
  },
};

<ConfigProvider locale={zhCN} theme={v3Theme}>…</ConfigProvider>
```

## 4. 自测记录

- Chrome 1440px 截图：`screenshots/`（登录/工作台/列表/设计器/设置/组件各 1 张，与 4 张参考图逐张对照）。
- 交互走查：登录、菜单切换、页签切换、弹窗/抽屉开合、Toast、画布块选中（橙色虚线+标签）、组件面板折叠/搜索、设置锚点滚动、数据页内联编辑、用户下拉退出。
