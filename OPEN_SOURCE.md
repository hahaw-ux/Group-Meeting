# 开源项目使用说明

本项目是课题组汇报平台，前端页面使用原生 HTML、CSS、JavaScript 编写；后端使用 Node.js。前端没有引入 React、Vue、Next.js、Tailwind、Framer Motion 或 CDN 脚本。

## 运行环境

| 开源项目 | 说明 | 许可证 | 用途 |
| --- | --- | --- | --- |
| Node.js | 运行时环境 | MIT | 运行部署包中的 `server.js` 后端服务 |

## 直接运行依赖

这些依赖写在 `lab-report-platform-deploy/package.json` 中，由后端 `server.js` 直接使用；当前锁定版本以 `lab-report-platform-deploy/package-lock.json` 为准。

| 开源项目 | 当前安装版本 | 许可证 | 用途 |
| --- | --- | --- | --- |
| Express | 4.22.2 | MIT | 提供 Node HTTP 服务、静态文件托管和 `/api/state`、Google Drive 相关接口 |
| dotenv | 16.6.1 | BSD-2-Clause | 读取 `.env` 环境变量，如端口、Google OAuth、Google Drive 配置 |
| googleapis | 173.0.0 | Apache-2.0 | 调用 Google Drive API，完成 OAuth、服务账号上传和归档同步 |
| node-cron | 4.2.1 | ISC | 后端定时任务，每 3 天触发一次 Google Drive 自动归档 |

## 间接依赖概况

`npm install` 会根据上述直接依赖安装间接依赖。当前已安装 `node_modules` 中可识别的第三方包共 126 个，许可证分布如下：

| 许可证 | 数量 |
| --- | ---: |
| MIT | 99 |
| Apache-2.0 | 7 |
| ISC | 12 |
| BlueOak-1.0.0 | 4 |
| BSD-3-Clause | 2 |
| BSD | 1 |
| BSD-2-Clause | 1 |

其中较重要的间接依赖包括：

- Express 相关：`body-parser`、`serve-static`、`send`、`mime-types`、`qs` 等。
- Google API 相关：`google-auth-library`、`googleapis-common`、`gaxios`、`gtoken`、`node-fetch` 等。

完整版本以 `lab-report-platform-deploy/package-lock.json` 为准。

## 外部服务

- Google Drive API：用于上传归档文件、任务 Markdown 和附件；它是外部服务/API，不是本项目代码依赖。

## 未使用的常见开源框架

当前项目没有实际使用以下框架或库：

- React
- Vue
- Next.js
- Astro
- FastAPI
- Tailwind CSS
- Framer Motion
- Element Plus
- Bootstrap
- jQuery
