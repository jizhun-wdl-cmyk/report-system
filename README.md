# 检测报告与电池护照合规管理系统

一套面向检测机构的**多租户 SaaS**：报告管理 + 电池护照（DPP）+ 销售 + 财务 + 系统设置 + 平台管理。零前端构建、单进程部署，本地零依赖跑通，接 `DATABASE_URL` 后自动切换 PostgreSQL。

> 本系统为**自研实现**，仅对齐行业通用功能范畴，未复制任何第三方系统的文案、界面或代码。合规结论与法律动作（GS1 申请、EU DPP Registry / QSeal 验证）仍须按官方流程由贵司或欧盟伙伴完成。

---

## 一、功能清单

| 模块 | 已实现 |
| --- | --- |
| 工作台 | 报告/案件/客户/电池/收款/报价单统计 + 最近报告 |
| 工程 | 案件管理、样品资料、报告统计（按状态/类型/近7天） |
| 报告 | 报告列表、单份生成（按报告类型动态表单）、批量生成、报告类型配置、发布/作废、二维码 + 公开验证页 |
| 电池护照 | 电池产品（GTIN/批次/序列号/电芯）、批量序列号、二维码模板、批次、多语言、序列号规则、电芯库、数据统计、动态信息更新（SOH/SOC/循环）、公开二维码页 + 护照页（含 GS1 数字链接） |
| 销售 | 客户、报价单、销售合同 |
| 财务 | 收款、应付款、发票、供应商、银行账号 |
| 设置 | 人员、角色（权限）、部门、数据字典、单号配置、报告流程配置、操作日志、个人中心/改密 |
| 平台 | 公司管理、平台报告模板、全局操作日志（超级管理员） |

## 二、技术栈

- 后端：Node.js 原生 `http`（零框架），`crypto` 口令散列 + 会话令牌，RBAC 权限
- 存储：默认 JSON 文件（`data/db.json`）；设 `DATABASE_URL` 后自动用 PostgreSQL（`pg`）
- 二维码：`qrcode`；前端：原生 HTML/CSS/JS 单页（hash 路由），无构建步骤

## 三、本地运行

```powershell
cd report-system
npm install
npm start
# 打开 http://localhost:3000
```

演示账号：

- 公司管理员：`jizhun` / `admin123`（可看全部业务模块）
- 平台超级管理员：`admin` / `admin123`（公司管理、平台模板、全局日志）
- 首次登录后请在「个人中心 → 修改密码」更换默认密码

## 四、部署到 Render + Neon（与既有 battery-dpp 同一套路径）

1. 把 `report-system` 目录推送到 GitHub（`gh repo create report-system --public --push`）。
2. Neon 建项目，复制 `DATABASE_URL`（池化连接串可用，`pg` 兼容）。
3. Render → New Web Service → 连接该仓库：
   - Build Command：`npm install`
   - Start Command：`npm start`
   - 环境变量：`DATABASE_URL` = Neon 连接串（`PORT` 由 Render 自动注入，无需设置）
4. Deploy 后访问 `https://<app>.onrender.com`。

> 说明：Render 免费实例磁盘不持久，**务必配置 `DATABASE_URL`** 才可持久化；不配置则数据只存在进程内存与临时文件里，重启会丢失。启动时云库有数据则以云库为准。

## 五、目录结构

```
report-system/
├─ server.js            # 入口：静态/SPA/公开页 + API 路由
├─ lib/
│  ├─ db.js             # JSON 文件存储 + PostgreSQL 双模式
│  ├─ auth.js           # 会话/口令/RBAC
│  ├─ seed.js           # 演示数据
│  └─ api.js            # 全部业务接口
├─ public/
│  ├─ index.html        # 管理端壳
│  ├─ public.html       # 公开页（报告验证/电池二维码/护照）
│  ├─ css/style.css
│  └─ js/{api.js,app.js}
└─ data/db.json         # 本地数据（运行后生成）
```

## 六、接口速览

- 认证：`POST /api/auth/login`、`GET /api/auth/me`、`PUT /api/auth/profile/password`
- 通用 CRUD：`GET/POST /api/<collection>`、`GET/PUT/DELETE /api/<collection>/:id`
- 报告：`POST /api/reports/generate`、`POST /api/reports/batch`、`POST /api/reports/:id/publish|void`、`GET /api/statistics/reports`
- 电池：`POST /api/batteries/generate-serials`、`PUT /api/batteries/:id/dynamic`、`GET /api/batteries/statistics`
- 公开：`GET /api/public/report/:token`、`GET /api/public/battery/:token`、`GET /api/qr?text=`

## 七、后续可扩展（架构已就绪）

AI 智能体报告、报告识别/清洗（OCR）、报告发布与分发、渠道市场大厅、二维码翻译库、报告运营分析、AI 用量监控、第三方接口。以上均可在现有「集合 + 通用 CRUD + 菜单」结构上直接新增集合与页面，无需改动底层。
