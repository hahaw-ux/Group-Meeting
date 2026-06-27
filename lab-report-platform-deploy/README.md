# 课题组汇报平台上线部署说明

这是课题组汇报平台正式部署包，包含前端页面和 Google Drive 上传后端。

## 文件

- `index.html`：页面入口
- `styles.css`：样式
- `app.js`：前端交互
- `server.js`：Node 后端，负责多人共享数据、Google Drive 上传和 3 天定时同步
- `package.json`：后端依赖
- `package-lock.json`：依赖锁定文件
- `OPEN_SOURCE.md`：开源项目、版本和许可证说明
- `.env.example`：环境变量模板
- `.gitignore`：忽略 `.env`、`node_modules/` 和运行时数据
- 运行时数据默认保存到部署包外的 `../lab-report-platform-data/`，不要放进可公开访问的静态目录

## 多人使用方式

所有老师和学生必须访问同一个 Node 服务地址，例如：

```text
http://服务器IP:3000
```

不要让每个人各自打开一份 `index.html`，也不要在每台电脑分别启动一个网站。那样每个浏览器都会变成独立数据，账号、任务和提交不会互通。

当前版本会把共享数据保存到服务器，默认路径是：

```text
../lab-report-platform-data/app-state.json
```

前端仍会保留浏览器本地缓存作为断网兜底，但正式数据以服务器数据文件为准。一个人提交申请、提交任务或老师反馈后，其他电脑访问同一个服务地址会自动同步，通常 5 秒内刷新出来。

## 登录与审核

首页会公开显示当前课题进展概览，但进入工作台操作必须登录。

首次启动前，请在 `.env` 中设置初始网站超级管理员：

```env
INITIAL_SUPER_ADMIN_USERNAME=你的管理员账号
INITIAL_SUPER_ADMIN_PASSWORD=你的强密码
```

如果没有设置 `INITIAL_SUPER_ADMIN_PASSWORD`，服务首次初始化时会在控制台打印一个临时初始密码。上线前请务必改为自己的强密码；不要使用 `123456`、`admin123456` 这类常见密码，浏览器会把它们识别为已经泄漏的密码。

密码会由后端哈希保存，不会在接口和超级管理员界面显示明文；忘记密码时只能由本人用原密码修改，或由管理员/超级管理员重置。旧版本留下的明文密码会在服务启动或登录时自动迁移为哈希。

账号体系：

- 访问者可以提交“课题组申请”，审核通过后会创建一个新课题组和该课题组管理员账号。
- 访问者可以提交“个人账号申请”，选择所属课题组，审核通过后才会进入登录账号列表。
- 网站超级管理员可以直接创建课题组，也可以直接给某个课题组加入账号。
- 网站超级管理员的账号管理使用二级表格：第一层是课题组，展开后第二层是该课题组下的账号；全站超级管理员单独在“全站账号”分组里。

如果站点前面套了 Cloudflare，更新代码后建议执行一次：

1. Cloudflare 后台清理缓存，至少清理 `/app.js`、`/styles.css`、`/index.html`。
2. 用户浏览器强制刷新页面。

当前页面已经给核心静态文件加了版本号，服务器也会对 `index.html / app.js / styles.css` 返回 `no-store`，用于减少旧前端缓存导致的不同步问题。

## Google Drive 准备

系统支持两种方式，推荐方式 A。

### 方式 A：页面登录 Google Drive

这种方式会在管理员“数据仓库”里显示“连接 Google Drive”按钮。

1. 在 Google Cloud 创建项目，启用 Google Drive API。
2. 创建 OAuth Client ID，类型选择 Web application。
3. Authorized redirect URI 填：

```text
https://你的域名/api/drive/oauth/callback
```

本地测试可填：

```text
http://localhost:3000/api/drive/oauth/callback
```

4. 把 OAuth 的 Client ID 和 Client Secret 填进 `.env`。
5. 启动服务后，进入管理员账号，在“数据仓库”里点击“连接 Google Drive”。

### 方式 B：服务账号

1. 在 Google Cloud 创建项目，启用 Google Drive API。
2. 创建 Service Account，下载 JSON 密钥。
3. 在你的 Google Drive 里新建一个目标文件夹。
4. 把这个目标文件夹共享给 Service Account 的邮箱，权限给“编辑者”。
5. 从目标文件夹 URL 里复制文件夹 ID，填到 `GOOGLE_DRIVE_ROOT_FOLDER_ID`。

文件夹 URL 通常类似：

```text
https://drive.google.com/drive/folders/这里就是文件夹ID
```

## 配置

复制环境变量模板：

```bash
cp .env.example .env
```

推荐使用密钥文件路径：

```env
PORT=3000
SESSION_SECRET=请换成至少32位的随机字符串
INITIAL_SUPER_ADMIN_USERNAME=你的管理员账号
INITIAL_SUPER_ADMIN_PASSWORD=你的强密码
GOOGLE_CLIENT_ID=你的OAuth客户端ID
GOOGLE_CLIENT_SECRET=你的OAuth客户端密钥
GOOGLE_OAUTH_REDIRECT_URI=https://你的域名/api/drive/oauth/callback

GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/service-account.json
GOOGLE_DRIVE_ROOT_FOLDER_ID=你的网盘文件夹ID
DRIVE_SYNC_CRON="0 3 */3 * *"
JSON_LIMIT=256mb
MAX_ATTACHMENT_BYTES=20971520
DATA_DIR=/absolute/path/lab-report-platform-data
```

使用方式 A 时，`GOOGLE_APPLICATION_CREDENTIALS` 可以留空。使用方式 B 时，`GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET` 可以留空。

也可以把服务账号 JSON 压成一行后放到：

```env
GOOGLE_SERVICE_ACCOUNT_JSON=留空或粘贴服务账号JSON字符串
```

## 启动

安装依赖：

```bash
npm install
```

启动：

```bash
npm start
```

访问：

```text
http://服务器IP:3000
```

## Google Drive 同步方式

- 管理员在“数据仓库”里开启“每 3 天”。
- 前端会把最新任务、提交、附件快照发送到后端。
- 点击“立即同步”会马上上传到 Google Drive。
- 后端会按照 `DRIVE_SYNC_CRON` 每 3 天自动上传一次最近快照。
- 每次同步会在网盘里创建一个批次目录：

```text
课题组数据仓库/归档/时间批次/
```

批次目录内会按下面结构保存：

```text
任务/状态/任务名.md
文件/类型/日期/标签/任务/文件名
课题组数据仓库-归档-日期.md
```

## Nginx 反向代理

Node 服务监听 `3000`，Nginx 可以这样代理：

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## 重要说明

当前版本已经改为服务器共享数据，登录、状态写入和 Google Drive 操作都由后端校验。数据仍然是 JSON 文件落盘，正式长期使用时建议定期备份 `DATA_DIR`，并在服务器或反向代理层继续做好 HTTPS、访问日志和系统更新。

如果只把 `index.html / styles.css / app.js` 当静态页面部署，页面可以打开，但多人共享、Google Drive 上传都不会生效；必须运行 `server.js`，并让所有人访问同一个服务地址。
