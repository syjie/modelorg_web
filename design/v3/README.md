# ModelOrg 设计稿 v3 · 参考图风格（纷享销客 CRM 基准）

以 4 张参考图（ref1 设置表单 / ref2 布局设计器 / ref3 组件面板 / ref4 CRM 列表）为最高优先的全站风格稿。
主色取自参考图逐像素采样：橙红 `#FF684A`；浅蓝图标栏 `#B0DAFF`；深色 logo 块 `#181C25`；桃色选中底 `#FFF5F0`；表格链接蓝 `#0C6CFF`。

## 预览

```bash
cd design/v3 && python3 -m http.server 8125
```

访问 <http://localhost:8125/>（登录页任意账号密码；或 URL 加 `?demo=1` 免登录，如 `http://localhost:8125/?demo=1#/entity`）。

| 页面 | 路由 |
| --- | --- |
| 登录 | `#/login` |
| 工作台 | `#/` |
| 实体列表（对齐 ref4） | `#/entity` |
| 实体设计器·字段（对齐 ref2/ref3） | `#/entity/1` |
| 实体设计器·基础信息 | `#/entity/1/base` |
| 实体设计器·数据 | `#/entity/1/data` |
| 设置表单页（对齐 ref1） | `#/settings` |
| 组件状态页 | `#/components` |

## 色板再生成（material-color-utilities，Apache-2.0）

```bash
cd design/v3/tools
npm install
node generate-tokens.mjs   # 输出 tokens/tokens.{json,css}
node build-icons.mjs       # 输出 shared/icons.js（Material Symbols Outlined 内联 SVG）
```

- 色板证据：`tokens/tokens.json`（完整 HCT 色阶 + M3 语义 token + 参考图取色 token）与 `tokens/tokens.css`。
- 图标：统一 Material Symbols Outlined 内联 SVG（145 个，`shared/icons.js`）。

## 设计文档

见 `DESIGN-V3.md`（tokens 摘要、参考图对照结论、antd v5 ConfigProvider 落地要点）。
