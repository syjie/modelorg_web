# ModelOrg 设计 v2 · Material 3 基准 A/B/C 三套风格稿

在 v1（`design/design-spec.md` + `design/prototype/`）基础上推倒重做的三套可点击高保真原型。
v1 文件保持原样未动，本目录独立交付。

## 预览（三套对比，便捷优先）

```bash
cd design/v2 && python3 -m http.server 8124
```

| 方案 | 地址 |
| --- | --- |
| A 沉稳工具型 | <http://localhost:8124/a/> |
| B 呼吸留白型 | <http://localhost:8124/b/> |
| C 紧凑工作台型 | <http://localhost:8124/c/> |

- 登录页从 `#/login` 进入（演示环境任意账号密码）；三套均支持 `?demo=1` 免登录直达（如 `http://localhost:8124/a/?demo=1#/entity`）。
- 设计器 Tab 直链：`#/entity/1/base | field | data | relation | acl`。

## 色板再生成（material-color-utilities，Apache-2.0）

```bash
cd design/v2/tools
npm install                # 安装 @material/material-color-utilities 与 @material/symbols/svg-400
node generate-tokens.mjs   # 生成 a/b/c tokens/tokens.{json,css}
node build-icons.mjs       # 生成 shared/icons.js（Material Symbols Outlined 内联 SVG）
```

- 色板证据：`design/v2/<x>/tokens/tokens.json`（完整 HCT 色阶 + M3 语义 token）与 `tokens.css`（CSS 变量）。
- 图标：`shared/icons.js`（来自 @material-symbols/svg-400，Outlined 档，统一 viewBox）。
- 字体：Google Fonts `Inter + Noto Sans SC`（各 index.html 引入，含系统回退栈）。

## 结构

```
design/v2/
├── a/ b/ c/               # 三套独立原型（index.html + style.css + tokens/ + screenshots/）
├── shared/                # 共用：base.css（组件行为，变量驱动）、core.js（路由+页面+交互）、data.js、icons.js
└── tools/                 # 色板/图标生成脚本（node_modules 不入库）
```
