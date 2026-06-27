# 课题组汇报平台

课题组汇报平台是一个面向课题组日常组会、任务追踪和进度反馈的轻量级 Web 系统。项目包含一套可直接打开的前端页面，也包含一份正式部署包，正式多人使用时应运行 Node.js 后端，让所有老师和学生访问同一个服务地址。

## 项目功能

- 首页公开展示课题组任务数、提交数、成员数、平均进度和需要处理的事项。
- 支持课题组申请、个人账号申请、审核通过后登录。
- 支持网站超级管理员、课题组管理员、学生三类角色。
- 管理员可以创建课题组、创建账号、审核申请、分配任务、查看进度、重置密码。
- 学生可以查看自己的任务、提交进度、上传附件、反馈阻塞问题。
- 任务工作台支持老师指导、学生继续反馈和处理状态闭环。
- 数据仓库可以按任务、附件类型、日期、标签筛选提交材料。
- 后端支持 Google Drive OAuth 或服务账号上传，可定时把任务 Markdown、附件和归档清单同步到 Google Drive。
- 前端保留浏览器本地缓存作为断网兜底；正式部署时以后端 JSON 数据为准。

## 目录说明

| 路径 | 说明 |
| --- | --- |
| `index.html` | 静态前端入口，可用于快速预览 |
| `styles.css` | 页面样式 |
| `app.js` | 前端交互、角色界面、任务与提交逻辑 |
| `lab-report-platform-deploy/` | 正式部署包，包含前端文件、Node 后端和 npm 依赖清单 |
| `lab-report-platform-deploy/server.js` | Express 后端，负责接口、共享数据、权限、Google Drive 同步 |
| `lab-report-platform-deploy/package.json` | 后端直接依赖 |
| `lab-report-platform-deploy/.env.example` | 环境变量模板 |
| `lab-report-platform-data/` | 运行时共享数据目录，已在根目录 `.gitignore` 中排除 |
| `OPEN_SOURCE.md` | 开源项目与许可证说明 |

## 快速预览

只想看界面效果时，可以直接在浏览器打开根目录的 `index.html`。这种方式只使用浏览器本地存储，不适合多人正式使用，也不能连接 Google Drive 后端。

静态预览模式内置以下公开演示账号，仅用于本地查看界面，不应用于正式部署：

| 身份 | 账号 | 默认密码 |
| --- | --- | --- |
| 网站超级管理员 | `demo-superadmin` | `DemoPass2026` |
| 课题组管理员 | `demo-admin` | `DemoPass2026` |
| 学生 | `demo-student-a` | `DemoPass2026` |
| 学生 | `demo-student-b` | `DemoPass2026` |
| 学生 | `demo-student-c` | `DemoPass2026` |

正式后端部署不会使用这些静态演示账号作为公开默认口令。首次初始化超级管理员请通过 `.env` 设置。

## 正式部署

进入部署包目录：

```bash
cd lab-report-platform-deploy
```

安装依赖：

```bash
npm install
```

复制环境变量模板：

```bash
cp .env.example .env
```

至少建议设置：

```env
PORT=3000
SESSION_SECRET=请换成至少32位的随机字符串
INITIAL_SUPER_ADMIN_USERNAME=你的管理员账号
INITIAL_SUPER_ADMIN_PASSWORD=你的强密码
DATA_DIR=/absolute/path/lab-report-platform-data
```

启动服务：

```bash
npm start
```

访问地址：

```text
http://服务器IP:3000
```

多人使用时必须让所有人访问同一个 Node 服务地址。不要让每个人各自打开 `index.html`，否则每个浏览器都会产生独立数据，账号、任务和提交不会互通。

## Google Drive 同步

系统支持两种 Google Drive 连接方式。

方式 A 是页面 OAuth 登录。需要在 Google Cloud 启用 Google Drive API，创建 Web application 类型 OAuth Client ID，并把回调地址配置为：

```text
https://你的域名/api/drive/oauth/callback
```

本地测试可以使用：

```text
http://localhost:3000/api/drive/oauth/callback
```

然后在 `.env` 中填写：

```env
GOOGLE_CLIENT_ID=你的OAuth客户端ID
GOOGLE_CLIENT_SECRET=你的OAuth客户端密钥
GOOGLE_OAUTH_REDIRECT_URI=https://你的域名/api/drive/oauth/callback
```

方式 B 是服务账号上传。需要创建 Service Account，下载 JSON 密钥，把目标 Google Drive 文件夹共享给该服务账号邮箱，并设置：

```env
GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/service-account.json
GOOGLE_DRIVE_ROOT_FOLDER_ID=你的网盘文件夹ID
```

也可以把服务账号 JSON 放入 `GOOGLE_SERVICE_ACCOUNT_JSON`。启用同步后，系统会按 `DRIVE_SYNC_CRON` 定时归档，默认是每 3 天凌晨 03:00。

## 数据与安全

- 运行时数据默认保存到部署包外的 `../lab-report-platform-data/`，也可以用 `DATA_DIR` 指定绝对路径。
- `.env`、`node_modules/`、运行时 JSON 数据已通过 `.gitignore` 排除，不应上传到 GitHub。
- 后端会把密码哈希后保存，旧版本明文密码会在服务启动或登录时自动迁移。
- 仍建议为 `DATA_DIR` 做定期备份，并在正式服务前配置 HTTPS、访问日志、系统更新和反向代理限流。
- 如果站点前面接了 CDN 或 Cloudflare，更新后建议清理 `/index.html`、`/app.js`、`/styles.css` 缓存。

## 使用到的开源项目

本项目的前端没有使用 React、Vue、Next.js、Tailwind CSS、Bootstrap、jQuery 或 CDN 脚本，主要由原生 HTML、CSS、JavaScript 编写。正式部署包使用 Node.js 后端，直接 npm 依赖如下：

| 开源项目 | 锁定版本 | 许可证 | 项目中的用途 |
| --- | --- | --- | --- |
| Node.js | 运行环境 | MIT | 运行后端服务 |
| Express | 4.22.2 | MIT | HTTP 服务、静态文件托管、业务 API |
| dotenv | 16.6.1 | BSD-2-Clause | 读取 `.env` 环境变量 |
| googleapis | 173.0.0 | Apache-2.0 | 调用 Google Drive API |
| node-cron | 4.2.1 | ISC | 定时执行 Google Drive 归档同步 |

重要间接依赖包括 `google-auth-library`、`googleapis-common`、`gaxios`、`gtoken`、`node-fetch`、`body-parser`、`serve-static`、`send`、`mime-types`、`qs` 等。完整依赖版本以 `lab-report-platform-deploy/package-lock.json` 为准，许可证说明见 `OPEN_SOURCE.md`。

## 常见问题

直接打开 `index.html` 后别人看不到我的数据，是正常现象。静态打开只使用当前浏览器的本地存储；多人共享必须运行 `lab-report-platform-deploy/server.js`。

Google Drive 按钮不可用时，请确认页面是通过 Node 服务访问的，并检查 `.env` 中的 OAuth 或服务账号配置是否完整。

忘记普通账号密码时，可以由课题组管理员或网站超级管理员重置。忘记超级管理员密码时，需要直接处理服务器数据文件或重新初始化账号。
