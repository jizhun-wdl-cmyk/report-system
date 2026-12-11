# 检测报告与电池护照合规管理系统

一套面向检测机构的**多租户 SaaS**：报告管理 + 电池护照（DPP）+ 销售 + 财务 + 系统设置 + 平台管理。零前端构建、单进程部署，本地零依赖跑通，接 `DATABASE_URL` 后自动切换 PostgreSQL。

> 本系统为**自研实现**，仅对齐行业通用功能范畴，未复制任何第三方系统的文案、界面或代码。合规结论与法律动作（GS1 申请、EU DPP Registry / QSeal 验证）仍须按官方流程由贵司或欧盟伙伴完成。

---

## 一、功能清单

| 模块 | 已实现 |
| --- | --- |
| 工作台 | 报告/案件/客户/电池/收款/报价单统计 + 最近报告 |
| 工程 | 案件管理、样品资料、检测产品、报告统计（按状态/类型/近7天） |
| 报告 | 报告列表、单份生成（按报告类型动态表单）、批量生成、报告类型配置、发布/作废、二维码 + 公开验证页、**AI 报告助手（文字/图片识别填表、结论起草与润色）**、**报告运营分析**、**签发后邮件/短信/微信/QQ/接口通知客户** |
| 电池护照 | 电池产品（GTIN/批次/序列号/电芯）、批量序列号、二维码模板、批次、多语言、序列号规则、电芯库、数据统计、动态信息更新（SOH/SOC/循环）、公开二维码页 + 护照页（含 GS1 数字链接）、**二维码翻译库** |
| 市场 | **渠道市场大厅（供给/需求发布、跨公司对接）** |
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

**自动部署（已配置）**：本服务在 Render 上以公共仓库地址创建，Render 不会在代码更新时自动部署。现在改用「推送并部署」脚本：推送 `main` 成功后立即调用 Render 的 Deploy Hook 触发部署，无需再到 Render 后台手动点击。

- 位置：仓库外的 `deploy/` 目录（与 `report-system` 同级）——`push-and-deploy.ps1`（脚本）、`push-and-deploy.cmd`（双击运行）、`deploy-hook.txt`（Render 部署钩子地址，属于机密，不要外传）、`deploy.log`（每次部署记录）。
- 用法：在 `deploy` 目录运行 `powershell -File push-and-deploy.ps1`，或双击 `push-and-deploy.cmd`。只推送 `main` 分支；没有新提交时不会重复触发部署（加 `-Force` 可强制触发一次）。
- 说明：Git 没有推送之后的钩子，直接执行 `git push` 不会触发部署，请统一使用该脚本推送。通知 Render 时如遇网络波动会自动重试 3 次；若窗口仍提示「通知 Render 部署失败」，代码已推送成功，重新运行脚本即可（无需重新提交）。
- 在 Render 后台「Settings → Deploy → Regenerate hook」重新生成钩子后，要同步更新 `deploy-hook.txt`。

## 五、目录结构

```
report-system/
├─ server.js            # 入口：静态/SPA/公开页 + API 路由
├─ lib/
│  ├─ db.js             # JSON 文件存储 + PostgreSQL 双模式
│  ├─ auth.js           # 会话/口令/RBAC
│  ├─ seed.js           # 演示数据
│  ├─ api.js            # 通用业务接口 + 各模块挂载
│  ├─ market.js         # 渠道市场大厅
│  ├─ analytics.js      # 报告运营分析
│  ├─ translations.js   # 二维码翻译库
│  ├─ ai.js             # AI / OCR 报告助手
│  └─ notify.js         # 报告签发通知（邮件/短信/微信/QQ/第三方接口）
├─ public/
│  ├─ index.html        # 管理端壳
│  ├─ public.html       # 公开页（报告验证/电池二维码/护照，多语言）
│  ├─ css/style.css
│  └─ js/{api.js,app.js,eu-passport.js,ext.js}
└─ data/db.json         # 本地数据（运行后生成）
```

## 六、接口速览

- 认证：`POST /api/auth/login`、`GET /api/auth/me`、`PUT /api/auth/profile/password`
- 通用 CRUD：`GET/POST /api/<collection>`、`GET/PUT/DELETE /api/<collection>/:id`
- 报告：`POST /api/reports/generate`、`POST /api/reports/batch`、`POST /api/reports/:id/publish|void`、`GET /api/statistics/reports`
- 电池：`POST /api/batteries/generate-serials`、`PUT /api/batteries/:id/dynamic`、`GET /api/batteries/statistics`
- 公开：`GET /api/public/report/:token`、`GET /api/public/battery/:token`（支持 `?lang=` 与手机系统语言）、`GET /api/qr?text=`
- 渠道市场：`GET /api/market/overview`、`GET/POST /api/market/offers`、`GET/POST /api/market/needs`、`PUT/DELETE /api/market/{offers|needs}/:id`、`POST /api/market/{offers|needs}/:id/status`、`GET/POST /api/market/leads`、`POST /api/market/leads/:id/status`
- 运营分析：`GET /api/analytics/overview?from&to`（最多 3 年，超过 92 天按月统计）、`GET /api/analytics/export?from&to`（CSV）
- 翻译库：`GET /api/translations/meta`、`GET/PUT/DELETE /api/translations`、`GET /api/translations/export?lang=`、`POST /api/translations/import`
- AI 报告助手：`GET/PUT /api/ai/settings`、`POST /api/ai/test`、`POST /api/ai/extract`、`POST /api/ai/ocr`、`POST /api/ai/conclusion`、`POST /api/ai/polish`
- 通知：`GET/PUT /api/notify/settings`、`POST /api/notify/test`、`POST /api/notify/send`、`POST /api/notify/resend`、`GET /api/notify/logs`、`GET /api/notify/status?reportId=`

## 七、扩展模块说明

| 模块 | 菜单位置 | 说明 |
| --- | --- | --- |
| 渠道市场大厅 | 市场 | 公司发布「供给」（检测能力、分包、设备）或「需求」（寻找合作实验室），已上架信息对全部公司可见；可向其他公司的信息发起对接，对方接受后即建立联系。需「销售」权限；平台超管可上下架、删除违规信息，但不能发布。首次启动放入几条标注「示例」的信息。 |
| 报告运营分析 | 工程 | 按时间范围（最多 3 年，数据长期留存）统计生成/签发/作废、准时签发率、平均周期、报告费用、加急数量，含趋势（92 天内按日、更长按月）、按报告类型、客户排名、流程现状、报价成交与回款、工程案件与电池护照登记、超期未交清单；可导出 CSV。 |
| 二维码翻译库 | 电池护照 | 维护公开页在各国语言下的界面文案与字段值译文（产品名称、型号、电芯、分类、状态、公司名称）。扫码时按手机系统语言自动显示，也可用 `?lang=ja` 指定；没有译文的语言显示英文。支持导入/导出 JSON。需「电池」权限。 |
| AI 报告助手 | 报告 | 粘贴文字或上传报告/委托单图片，自动识别各字段并填入「单份生成」表单；可起草、润色检测结论。模型接口在「AI 设置」中配置（兼容 OpenAI Chat Completions 格式：接口地址、API Key、文本模型、视觉模型），密钥只存服务端。**未配置模型时使用本地规则识别**（按字段名称在文字中查找取值，内容不上传），此时不支持图片识别与结论起草。 |

| 报告签发通知 | 设置 | 报告签发后自动通知客户，也可在报告列表点「通知客户」手动发送。渠道：邮件（SMTP）、短信（阿里云或转发接口）、微信（企业微信机器人、公众号模板消息或转发接口）、QQ（Qmsg 酱或转发接口）、第三方接口（POST JSON）。客户联系方式取客户档案的邮箱、手机号、QQ 号、微信 OpenID。全部发送记录可在「通知记录」查看，失败的可以重发。密钥只存服务端，页面不回显。 |

AI 提示：识别结果仅供参考，报告须由工程师核对后签发；「起草结论」只依据已填字段表述，不会替您判定合格与否。

后续仍可扩展：AI 用量配额限制、客户在线查询与下载报告。

## 八、欧盟电池二维码护照（ESPR 附件 XIII）

- 法规依据：ESPR (EU) 2024/1781 第13条第6款(B)项·附件XIII；电池条例 (EU) 2023/1542 第7/8/11/38/77条；CRM 法案 (EU) 2024/1252；REACH 第33条；RoHS 2011/65/EU；WFD 2008/98/EC。
- 后台菜单「电池护照 → 欧盟电池二维码护照」：23 个板块、37 个必填项，顶部进度条 + 左侧板块导航（已填/必填徽章），支持保存草稿、创建/更新并重新签发、二维码下载、符合性声明（DoC）、批量签发 DoC、导出到欧盟登记册（JSON）。
- 二维码：创建护照时自动生成唯一令牌，二维码指向 `https://<域名>/p/eu/<token>`，扫码后按手机系统语言自动显示 **26 国语言**（欧盟 24 种官方语言 + 冰岛语、挪威语，另含中文），页面顶部可手动切换语言；「我已查阅护照信息」按钮记录扫码确认（国家、语言、时间），后台列表显示扫码次数。
- 相关接口：`GET /api/eu-passports/schema`、`POST/GET /api/eu-passports`、`GET/PUT /api/eu-passports/:id`、`POST /api/eu-passports/:id/issue|archive`、`GET /api/eu-passports/:id/doc?lang=`、`GET /api/eu-passports/docs?lang=`、`GET /api/eu-passports/export`、`GET /api/public/eu/:token?lang=`、`POST /api/public/eu/:token/confirm`。
- 说明：本系统生成符合附件XIII结构的数据包与二维码解析页；登记册登记见下一节。

## 八之二、提交欧盟 DPP 登记册（DPP Registry）

- 依据：欧盟 DPP 登记册 Service API 1.0.0、Activity Dashboard API 1.0.0、语义数据资源 core 1.0.0 / product batteries 1.0.0（2026-10-30 发布）、Service Account Technical Integration Guide。
- 前提（系统不能代办）：投放市场的经济运营商须先在登记册开户并完成机构验证，再创建服务账号，取得 Client ID、Key ID 与私钥。登记册官网 <https://registry.product-passport.ec.europa.eu/>，测试环境 <https://registry.acc.product-passport.ec.europa.eu/>。
- 「登记设置」按客户（电池厂商）分别配置（`GET /dpp-registry/overview` 列出各客户状态；`GET/PUT /api/dpp-registry/config?customerId=` 读写某个客户的设置）：每个客户单独一套登记环境、登记人名称、Client ID、Key ID 与私钥（PEM，仅保存在服务端，不回传页面），护照访问地址对所有客户共用。页面可一键为客户生成密钥对并下载公钥（public.pem），公钥需登记到该客户在登记册的服务账号。
- 提交时护照一律用它所属客户的服务账号（登记册按服务账号所属机构确定护照登记在谁名下，不接受在请求里另指定机构）；未关联客户的护照、客户未配置服务账号的护照会被跳过并写明原因。登记人名称（registrantIdentity）留空时用该客户的名称。
- 「保存并测试连接」（`POST /api/dpp-registry/test`，`{customerId}`）会用该客户的服务账号取访问令牌并读取产品组。
- 机器可读护照数据：登记册按护照地址读取数据。用 `Accept: application/json` 请求 `/p/eu/<token>`（或加 `?format=json`）即返回官方 JSON 格式的护照数据；浏览器打开同一地址仍是多语言护照页。数据由 `lib/eu-dpp-semantic.js` 从护照记录转换，字段名与受控词汇（电池类别、电化学体系、关键原材料、计量单位等）均使用欧盟官方标识。
- 提交登记（`POST /api/eu-passports/registry-submit`，`{ids}`）：每份护照单独提交，提交前自检登记册要求的数据点，未签发、缺数据、未关联客户或客户未配置服务账号的护照会被跳过并列出原因；预览与自检见 `GET /api/eu-passports/:id/dpp`。
- 处理结果（`POST /api/eu-passports/:id/registry-refresh`）：查询登记册任务状态与逐项结果，写回护照的 `registry` 字段；列表中「欧盟登记」列显示 未登记 / 登记处理中 / 已登记 / 登记未通过 / 登记异常。
- 鉴权：OAuth 2.0 `client_credentials` + `private_key_jwt`（ES256/ES384/ES512，断言有效期 60–120 秒），访问令牌在有效期内复用；提交带 `Idempotency-Key` 与 `X-Correlation-Id`。
- 环境变量只对公司级通用设置生效（不适用于已指定客户的护照）：`DPP_REGISTRY_ENV`（acc/prod）、`DPP_SA_CLIENT_ID`、`DPP_SA_KID`、`DPP_SA_PRIVATE_KEY`、`DPP_REGISTRANT_ID`、`DPP_PUBLIC_BASE_URL`。
- 本地联调（脚本在本机 `tools/` 目录，不随仓库发布）：`node tools/test-registry.mjs` 会启动模拟登记册（`tools/mock-registry.mjs`，仅本地使用），验证两个客户各用自己的服务账号提交、凭据不串用、未关联客户与未配置客户被跳过。
- 注意：登记是否成功以欧盟登记册的处理结果为准；官方数据点清单仍在更新，登记被拒时按逐项原因补齐后重新提交。

## 九、报价 · 费用 · 周期 · 报告状态

- 报价单：按费用项目（名称/数量/单价/周期）自动计算合计、标准周期、加急费（30%）、交付周期（加急减半）、报价有效期（30 天）；状态：草稿 → 已发送 → 已接受 / 已拒绝 / 已过期；可打印报价单。
- 报告：按报告类型自动带出标准费用与周期（通用 5 天 ¥1500、电池 7 天 ¥3800、安规 7 天 ¥2800，可按类型维护），加急 1.5 倍费用、周期减半，自动计算应交日期；状态：草稿 → 待审核 → 已签发 / 已作废（签发前校验模板必填项）。
- 控制台：新增待处理报价、待审核/草稿报告、超期案件、超期未交报告与本月报价、报告费用、回款、应付款等财务卡片。
