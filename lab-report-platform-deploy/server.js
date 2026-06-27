const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { Readable } = require("node:stream");

require("dotenv").config();

const cron = require("node-cron");
const express = require("express");
const { google } = require("googleapis");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const STATIC_DIR = __dirname;
const LEGACY_DATA_DIR = path.join(__dirname, "data");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "..", "lab-report-platform-data"));
const APP_STATE_FILE = path.join(DATA_DIR, "app-state.json");
const SNAPSHOT_FILE = path.join(DATA_DIR, "snapshot.json");
const SYNC_LOG_FILE = path.join(DATA_DIR, "sync-log.json");
const DRIVE_TOKEN_FILE = path.join(DATA_DIR, "drive-token.json");
const DEFAULT_FOLDER = "课题组数据仓库";
const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
const JSON_LIMIT = process.env.JSON_LIMIT || "256mb";
const SESSION_SECRET = process.env.SESSION_SECRET || process.env.AUTH_SECRET || crypto.randomBytes(32).toString("hex");
const SESSION_MAX_AGE_MS = Number(process.env.SESSION_MAX_AGE_MS || 7 * 24 * 60 * 60 * 1000);
const MAX_ATTACHMENT_BYTES = Number(process.env.MAX_ATTACHMENT_BYTES || 20 * 1024 * 1024);
const DEFAULT_GROUP_ID = "g-default";
const SUPER_ADMIN_ID = "u-superadmin";
const DEFAULT_SUPER_ADMIN_USERNAME = String(process.env.INITIAL_SUPER_ADMIN_USERNAME || "admin").trim() || "admin";
const GENERATED_SUPER_ADMIN_PASSWORD = `Admin${crypto.randomBytes(12).toString("base64url")}2026`;
const DEFAULT_SUPER_ADMIN_PASSWORD = process.env.INITIAL_SUPER_ADMIN_PASSWORD || GENERATED_SUPER_ADMIN_PASSWORD;
const PASSWORD_RULE_TEXT = "密码至少 10 位，并包含字母和数字，不能使用常见弱密码。";
const oauthStates = new Map();
const rateBuckets = new Map();
const WEAK_PASSWORDS = new Set([
  "123456",
  "12345678",
  "123456789",
  "1234567890",
  "111111",
  "000000",
  "password",
  "password123",
  "admin123",
  "admin123456",
  "qwerty123",
]);
const BLOCKED_DATA_URL_MIME_TYPES = new Set([
  "text/html",
  "text/xml",
  "application/xml",
  "application/xhtml+xml",
  "application/javascript",
  "text/javascript",
  "image/svg+xml",
]);

const statusText = {
  todo: "待开始",
  doing: "进行中",
  blocked: "遇到阻塞",
  review: "等待反馈",
  done: "已完成",
};

const priorityText = {
  high: "高优先级",
  medium: "中优先级",
  low: "低优先级",
};

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(applySecurityHeaders);
app.use("/api", createRateLimiter({ windowMs: 60 * 1000, max: 180 }));
app.use(express.json({ limit: JSON_LIMIT }));

app.use((request, response, next) => {
  if (["/", "/index.html", "/app.js", "/styles.css"].includes(request.path)) {
    response.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    response.set("Pragma", "no-cache");
    response.set("Expires", "0");
  }
  next();
});

app.get("/api/public-state", async (_request, response) => {
  const record = await readStateRecord();
  response.json({ ok: true, state: getPublicState(record.state), updatedAt: record.updatedAt });
});

app.post("/api/login", createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30 }), async (request, response) => {
  try {
    const record = await readStateRecord();
    const userId = String(request.body?.userId || "");
    const password = String(request.body?.password || "");
    const user = record.state.users.find((item) => item.id === userId);
    if (!user || !(await verifyPassword(password, user))) {
      response.status(401).json({ ok: false, error: "账号或密码不正确。" });
      return;
    }

    const securedState = secureStateForStorage(record.state);
    const securedUser = securedState.users.find((item) => item.id === user.id);
    const updatedAt = new Date().toISOString();
    await writeJson(APP_STATE_FILE, { state: securedState, updatedAt });
    const token = createSessionToken(securedUser);
    response.json({
      ok: true,
      token,
      user: getPublicUser(securedUser),
      state: filterStateForActor(securedState, securedUser),
      updatedAt,
    });
  } catch (error) {
    response.status(500).json({ ok: false, error: error.message || "登录失败。" });
  }
});

app.post("/api/group-requests", createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20 }), async (request, response) => {
  try {
    const record = await readStateRecord();
    const state = secureStateForStorage(record.state);
    const username = normalizeUsername(request.body?.username);
    const password = String(request.body?.password || "");
    if (!validatePassword(password)) throw new Error(PASSWORD_RULE_TEXT);
    if (isUsernameTaken(state, username)) throw new Error("这个登录账号已经存在或正在审核中，请换一个。");
    const createdAt = new Date().toISOString();
    state.groupRequests.push({
      id: makeId("gr"),
      groupName: cleanText(request.body?.groupName, 80),
      applicantName: cleanText(request.body?.applicantName, 60),
      username,
      passwordHash: hashPassword(password),
      note: cleanText(request.body?.note, 500),
      status: "pending",
      createdAt,
      updatedAt: createdAt,
    });
    await writeStateAndSnapshot(state);
    response.json({ ok: true, state: getPublicState(state), updatedAt: createdAt });
  } catch (error) {
    response.status(400).json({ ok: false, error: error.message || "课题组申请提交失败。" });
  }
});

app.post("/api/account-requests", createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30 }), async (request, response) => {
  try {
    const record = await readStateRecord();
    const state = secureStateForStorage(record.state);
    const username = normalizeUsername(request.body?.username);
    const password = String(request.body?.password || "");
    const groupId = String(request.body?.groupId || DEFAULT_GROUP_ID);
    if (!state.groups.some((group) => group.id === groupId)) throw new Error("课题组不存在。");
    if (!validatePassword(password)) throw new Error(PASSWORD_RULE_TEXT);
    if (isUsernameTaken(state, username)) throw new Error("这个登录账号已经存在或正在审核中，请换一个。");
    const createdAt = new Date().toISOString();
    state.accountRequests.push({
      id: makeId("ar"),
      groupId,
      name: cleanText(request.body?.name, 60),
      role: request.body?.role === "admin" ? "admin" : "student",
      username,
      passwordHash: hashPassword(password),
      topic: cleanText(request.body?.topic, 80),
      note: cleanText(request.body?.note, 500),
      status: "pending",
      createdAt,
      updatedAt: createdAt,
    });
    await writeStateAndSnapshot(state);
    response.json({ ok: true, state: getPublicState(state), updatedAt: createdAt });
  } catch (error) {
    response.status(400).json({ ok: false, error: error.message || "账号申请提交失败。" });
  }
});

app.get("/api/state", requireAuth, async (request, response) => {
  response.json({
    ok: true,
    state: filterStateForActor(request.stateRecord.state, request.user),
    updatedAt: request.stateRecord.updatedAt,
  });
});

app.put("/api/state", requireAuth, async (request, response) => {
  try {
    const incomingState = normalizeClientState(request.body?.state);
    const deletedIds = normalizeDeletedIds(request.body?.deletedIds);
    const currentState = request.stateRecord.state;
    const state = secureStateForStorage(
      mergeAuthorizedState(currentState, incomingState, deletedIds, request.user),
      currentState,
    );
    const updatedAt = await writeStateAndSnapshot(state);
    response.json({
      ok: true,
      state: filterStateForActor(state, state.users.find((user) => user.id === request.user.id) || request.user),
      updatedAt,
      merged: true,
    });
  } catch (error) {
    response.status(400).json({ ok: false, error: error.message || "状态保存失败。" });
  }
});

app.post("/api/password", requireAuth, async (request, response) => {
  try {
    const userId = String(request.body?.userId || "");
    const currentPassword = String(request.body?.currentPassword || "");
    const nextPassword = String(request.body?.nextPassword || "");
    if (!validatePassword(nextPassword)) throw new Error(PASSWORD_RULE_TEXT);
    const state = secureStateForStorage(request.stateRecord.state);
    const actor = state.users.find((user) => user.id === request.user.id);
    const target = state.users.find((user) => user.id === userId);
    if (!actor || !target || !canResetPassword(actor, target)) throw new Error("没有权限修改这个账号的密码。");
    if (actor.id === target.id && !(await verifyPassword(currentPassword, target))) {
      throw new Error("原密码不正确。");
    }
    target.passwordHash = hashPassword(nextPassword);
    target.passwordUpdatedAt = new Date().toISOString();
    target.updatedAt = target.passwordUpdatedAt;
    const updatedAt = await writeStateAndSnapshot(state);
    const token = actor.id === target.id ? createSessionToken(target) : "";
    response.json({
      ok: true,
      token,
      state: filterStateForActor(state, target.id === actor.id ? target : actor),
      updatedAt,
    });
  } catch (error) {
    response.status(400).json({ ok: false, error: error.message || "密码修改失败。" });
  }
});

app.get("/api/drive/status", requireAuth, requireAdminLike, async (_request, response) => {
  const snapshot = await readJson(SNAPSHOT_FILE, null);
  const logs = await readJson(SYNC_LOG_FILE, []);
  const token = await readJson(DRIVE_TOKEN_FILE, null);
  const hasServiceAccount = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS);
  const oauthConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  response.json({
    ok: true,
    configured: hasServiceAccount || Boolean(token?.access_token || token?.refresh_token),
    authMode: hasServiceAccount ? "service_account" : token ? "oauth" : oauthConfigured ? "oauth_pending" : "unconfigured",
    oauthConfigured,
    hasSnapshot: Boolean(snapshot),
    latestSync: logs[0] || null,
    cron: process.env.DRIVE_SYNC_CRON || "0 3 */3 * *",
  });
});

app.get("/api/drive/auth-url", requireAuth, requireAdminLike, (request, response) => {
  try {
    const oauthClient = getOAuthClient(getRedirectUri(request));
    const oauthState = createOAuthState(request.user);
    const authUrl = oauthClient.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: [DRIVE_SCOPE],
      state: oauthState,
    });
    response.json({ ok: true, authUrl });
  } catch (error) {
    response.status(400).json({ ok: false, error: error.message || "Google OAuth 未配置。" });
  }
});

app.get("/api/drive/oauth/callback", async (request, response) => {
  try {
    if (!request.query.code) {
      throw new Error("Google OAuth 回调缺少 code。");
    }
    if (!verifyOAuthState(String(request.query.state || ""))) {
      throw new Error("Google OAuth state 校验失败，请回到平台重新连接。");
    }
    const oauthClient = getOAuthClient(getRedirectUri(request));
    const { tokens } = await oauthClient.getToken(String(request.query.code));
    await writeJson(DRIVE_TOKEN_FILE, tokens);
    response.send(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><title>Google Drive 已连接</title></head><body style="font-family: sans-serif; padding: 32px;"><h1>Google Drive 已连接</h1><p>授权已完成，可以返回课题组汇报平台继续同步。</p><p><a href="/">返回平台</a></p></body></html>`);
  } catch (error) {
    response.status(500).send(`Google Drive 授权失败：${error.message || "未知错误"}`);
  }
});

app.post("/api/drive/logout", requireAuth, requireAdminLike, async (_request, response) => {
  await fs.rm(DRIVE_TOKEN_FILE, { force: true });
  response.json({ ok: true });
});

app.post("/api/drive/snapshot", requireAuth, requireAdminLike, async (request, response) => {
  try {
    await saveSnapshot(createAuthorizedDrivePayload(request));
    response.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (error) {
    response.status(500).json({ ok: false, error: error.message || "快照保存失败。" });
  }
});

app.post("/api/drive/sync", requireAuth, requireAdminLike, async (request, response) => {
  try {
    const payload = createAuthorizedDrivePayload(request);
    await saveSnapshot(payload);
    const result = await uploadSnapshotToDrive(payload, { automatic: Boolean(request.body.automatic) });
    response.json({ ok: true, ...result });
  } catch (error) {
    response.status(500).json({ ok: false, error: error.message || "Google Drive 同步失败。" });
  }
});

app.use("/data", (_request, response) => {
  response.status(404).send("Not found");
});

app.use(express.static(STATIC_DIR, { dotfiles: "ignore", index: "index.html" }));

app.get("*", (_request, response) => {
  response.sendFile(path.join(STATIC_DIR, "index.html"));
});

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function migrateLegacyDataDir() {
  if (DATA_DIR === LEGACY_DATA_DIR) return;
  await ensureDataDir();
  const migrations = [
    ["app-state.json", APP_STATE_FILE],
    ["snapshot.json", SNAPSHOT_FILE],
    ["sync-log.json", SYNC_LOG_FILE],
    ["drive-token.json", DRIVE_TOKEN_FILE],
  ];
  for (const [fileName, targetFile] of migrations) {
    const sourceFile = path.join(LEGACY_DATA_DIR, fileName);
    try {
      await fs.access(targetFile);
    } catch {
      try {
        await fs.copyFile(sourceFile, targetFile);
        console.log(`已迁移旧数据文件：${sourceFile} -> ${targetFile}`);
      } catch {
        // Fresh deployments do not have legacy data yet.
      }
    }
  }
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(file, value) {
  await ensureDataDir();
  await fs.writeFile(file, JSON.stringify(value, null, 2));
}

async function writeStateAndSnapshot(state) {
  const updatedAt = new Date().toISOString();
  await writeJson(APP_STATE_FILE, { state, updatedAt });
  await saveSnapshot({
    folderName: state.driveSync?.folderName || DEFAULT_FOLDER,
    state,
    savedAt: updatedAt,
  });
  return updatedAt;
}

async function migrateStoredCredentials() {
  const saved = await readJson(APP_STATE_FILE, null);
  if (!saved?.state) return;
  const normalized = normalizeClientState(saved.state);
  const secured = secureStateForStorage(normalized);
  if (JSON.stringify(normalized) !== JSON.stringify(secured)) {
    await writeJson(APP_STATE_FILE, { state: secured, updatedAt: saved.updatedAt || new Date().toISOString() });
    console.log("已将本地账号密码迁移为哈希保存。");
  }
}

async function readStateRecord() {
  const saved = await readJson(APP_STATE_FILE, null);
  if (saved?.state) {
    return {
      state: normalizeClientState(saved.state),
      updatedAt: saved.updatedAt || "",
    };
  }

  const snapshot = await readJson(SNAPSHOT_FILE, null);
  if (snapshot?.state) {
    return {
      state: normalizeClientState(snapshot.state),
      updatedAt: snapshot.savedAt || "",
    };
  }

  return { state: secureStateForStorage(createSeedState()), updatedAt: "" };
}

function normalizeClientState(value) {
  if (!value || typeof value !== "object") {
    throw new Error("缺少可保存的平台数据。");
  }

  const state = {
    groups: Array.isArray(value.groups) ? value.groups : [],
    users: Array.isArray(value.users) ? value.users : [],
    tasks: Array.isArray(value.tasks) ? value.tasks : [],
    reports: Array.isArray(value.reports) ? value.reports : [],
    messages: Array.isArray(value.messages) ? value.messages : [],
    groupRequests: Array.isArray(value.groupRequests) ? value.groupRequests : [],
    accountRequests: Array.isArray(value.accountRequests) ? value.accountRequests : [],
    driveSync: {
      enabled: Boolean(value.driveSync?.enabled),
      folderName: value.driveSync?.folderName || DEFAULT_FOLDER,
      lastSyncAt: value.driveSync?.lastSyncAt || "",
      archives: Array.isArray(value.driveSync?.archives) ? value.driveSync.archives : [],
      updatedAt: value.driveSync?.updatedAt || "",
    },
  };

  return normalizeStateRelations(state);
}

function createSeedState() {
  const now = new Date().toISOString();
  return {
    groups: [
      {
        id: DEFAULT_GROUP_ID,
        name: "默认课题组",
        description: "旧数据自动迁移到这个课题组。",
        createdAt: "2026-06-01T00:00:00.000Z",
        updatedAt: "2026-06-01T00:00:00.000Z",
      },
    ],
    users: [
      {
        id: SUPER_ADMIN_ID,
        name: "网站超级管理员",
        role: "superadmin",
        username: DEFAULT_SUPER_ADMIN_USERNAME,
        password: DEFAULT_SUPER_ADMIN_PASSWORD,
        topic: "全站管理",
        createdAt: now,
        updatedAt: now,
      },
    ],
    tasks: [],
    reports: [],
    messages: [],
    groupRequests: [],
    accountRequests: [],
    driveSync: {
      enabled: false,
      folderName: DEFAULT_FOLDER,
      lastSyncAt: "",
      archives: [],
      updatedAt: "",
    },
  };
}

function normalizeStateRelations(state) {
  const now = new Date().toISOString();
  const groups = state.groups.length ? state.groups : createSeedState().groups;
  if (!groups.some((group) => group.id === DEFAULT_GROUP_ID)) {
    groups.unshift(createSeedState().groups[0]);
  }

  let users = state.users.length ? state.users : createSeedState().users;
  if (!users.some((user) => user.role === "superadmin")) {
    users = [createSeedState().users[0], ...users];
  }

  const normalized = {
    ...state,
    groups: groups.map((group) => ({
      ...group,
      id: String(group.id || makeId("g")),
      name: cleanText(group.name || "未命名课题组", 80),
      description: cleanText(group.description || "", 300),
      createdAt: group.createdAt || now,
      updatedAt: group.updatedAt || group.createdAt || now,
    })),
    users: users.map((user) => {
      const role = user.role === "superadmin" ? "superadmin" : user.role === "admin" ? "admin" : "student";
      return {
        ...user,
        id: String(user.id || makeId("u")),
        name: cleanText(user.name || "未命名账号", 60),
        role,
        username: normalizeUsername(user.username || user.id || user.name),
        groupId: role === "superadmin" ? "" : String(user.groupId || DEFAULT_GROUP_ID),
        topic: cleanText(user.topic || (role === "superadmin" ? "全站管理" : role === "admin" ? "课题组管理员" : "课题组成员"), 100),
        createdAt: user.createdAt || now,
        updatedAt: user.updatedAt || user.createdAt || now,
      };
    }),
  };

  normalized.tasks = normalized.tasks.map((task) => ({
    ...task,
    id: String(task.id || makeId("t")),
    groupId: String(task.groupId || getUserGroupId(normalized.users, task.assigneeId) || DEFAULT_GROUP_ID),
    assigneeId: String(task.assigneeId || ""),
    title: cleanText(task.title || "未命名任务", 120),
    description: cleanText(task.description || "", 1200),
    due: cleanText(task.due || "", 20),
    priority: ["high", "medium", "low"].includes(task.priority) ? task.priority : "medium",
    status: statusText[task.status] ? task.status : "todo",
    guidanceStatus: ["waiting", "resolved", ""].includes(task.guidanceStatus) ? task.guidanceStatus : "",
    progress: clampProgress(task.progress),
    createdAt: task.createdAt || now,
    updatedAt: task.updatedAt || task.createdAt || now,
  }));
  normalized.reports = normalized.reports.map((report) => normalizeReport(report, normalized));
  normalized.messages = normalized.messages.map((message) => normalizeMessage(message, normalized));
  normalized.groupRequests = normalized.groupRequests.map((request) => normalizeGroupRequest(request));
  normalized.accountRequests = normalized.accountRequests.map((request) => normalizeAccountRequest(request, normalized));
  return normalized;
}

function normalizeReport(report, state) {
  const now = new Date().toISOString();
  const task = state.tasks.find((item) => item.id === report.taskId);
  return {
    ...report,
    id: String(report.id || makeId("r")),
    groupId: String(report.groupId || task?.groupId || getUserGroupId(state.users, report.userId) || DEFAULT_GROUP_ID),
    taskId: String(report.taskId || ""),
    userId: String(report.userId || ""),
    status: statusText[report.status] ? report.status : "doing",
    progress: clampProgress(report.progress),
    note: cleanText(report.note || "", 3000),
    link: sanitizeExternalUrl(report.link),
    attachments: Array.isArray(report.attachments) ? report.attachments.map(normalizeAttachment).filter(Boolean) : [],
    createdAt: report.createdAt || now,
    updatedAt: report.updatedAt || report.createdAt || now,
  };
}

function normalizeMessage(message, state) {
  const now = new Date().toISOString();
  const task = state.tasks.find((item) => item.id === message.taskId);
  return {
    ...message,
    id: String(message.id || makeId("m")),
    groupId: String(message.groupId || task?.groupId || getUserGroupId(state.users, message.userId) || DEFAULT_GROUP_ID),
    taskId: String(message.taskId || ""),
    userId: String(message.userId || ""),
    role: message.role === "admin" ? "admin" : message.role === "superadmin" ? "superadmin" : "student",
    type: message.type === "guidance" ? "guidance" : "question",
    resolution: Boolean(message.resolution),
    note: cleanText(message.note || "", 3000),
    createdAt: message.createdAt || now,
    updatedAt: message.updatedAt || message.createdAt || now,
  };
}

function normalizeGroupRequest(request) {
  const now = new Date().toISOString();
  return {
    ...request,
    id: String(request.id || makeId("gr")),
    groupName: cleanText(request.groupName || "", 80),
    applicantName: cleanText(request.applicantName || "", 60),
    username: normalizeUsername(request.username),
    note: cleanText(request.note || "", 500),
    status: ["pending", "approved", "rejected"].includes(request.status) ? request.status : "pending",
    createdAt: request.createdAt || now,
    updatedAt: request.updatedAt || request.createdAt || now,
  };
}

function normalizeAccountRequest(request, state) {
  const now = new Date().toISOString();
  const groupId = String(request.groupId || DEFAULT_GROUP_ID);
  return {
    ...request,
    id: String(request.id || makeId("ar")),
    groupId: state.groups.some((group) => group.id === groupId) ? groupId : DEFAULT_GROUP_ID,
    name: cleanText(request.name || "", 60),
    role: request.role === "admin" ? "admin" : "student",
    username: normalizeUsername(request.username),
    topic: cleanText(request.topic || "", 100),
    note: cleanText(request.note || "", 500),
    status: ["pending", "approved", "rejected"].includes(request.status) ? request.status : "pending",
    createdAt: request.createdAt || now,
    updatedAt: request.updatedAt || request.createdAt || now,
  };
}

function normalizeAttachment(attachment = {}) {
  const size = Number(attachment.size || 0);
  const type = cleanText(attachment.type || "application/octet-stream", 120).toLowerCase();
  const dataUrl = sanitizeDataUrl(attachment.dataUrl, type, size);
  return {
    id: String(attachment.id || makeId("a")),
    name: sanitizeName(attachment.name || "未命名文件"),
    type,
    size: Number.isFinite(size) && size >= 0 ? size : 0,
    tag: cleanText(attachment.tag || "未标注", 80),
    category: cleanText(attachment.category || "其他", 40),
    dataUrl,
  };
}

function cleanText(value = "", max = 500) {
  return String(value).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function clampProgress(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(100, Math.round(number)));
}

function sanitizeExternalUrl(value = "") {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function sanitizeDataUrl(value = "", declaredType = "", declaredSize = 0) {
  const dataUrl = String(value || "");
  if (!dataUrl) return "";
  const match = dataUrl.match(/^data:([^;,]+)?(?:;base64)?,/i);
  if (!match) return "";
  const mimeType = String(match[1] || declaredType || "application/octet-stream").toLowerCase();
  if (BLOCKED_DATA_URL_MIME_TYPES.has(mimeType)) return "";
  if (Number(declaredSize) > MAX_ATTACHMENT_BYTES) return "";
  if (dataUrl.length > Math.ceil(MAX_ATTACHMENT_BYTES * 1.5) + 256) return "";
  return dataUrl;
}

function normalizeUsername(value = "") {
  return String(value).trim().replace(/\s+/g, "").toLowerCase().slice(0, 80);
}

function validatePassword(value = "") {
  const password = String(value || "");
  const normalized = password.trim().toLowerCase();
  return password.length >= 10 && /[a-z]/i.test(password) && /\d/.test(password) && !WEAK_PASSWORDS.has(normalized);
}

function getUserGroupId(users, userId) {
  return users.find((user) => user.id === userId)?.groupId || "";
}

function getPublicUser(user = {}) {
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    username: user.username,
    groupId: user.groupId || "",
    topic: user.topic || "",
    createdAt: user.createdAt || "",
    updatedAt: user.updatedAt || "",
  };
}

function redactCredentials(value) {
  if (!value || typeof value !== "object") return value;
  const { password, passwordHash, ...rest } = value;
  return rest;
}

function redactState(state) {
  return {
    ...state,
    users: state.users.map((user) => redactCredentials(user)),
    groupRequests: state.groupRequests.map((request) => redactCredentials(request)),
    accountRequests: state.accountRequests.map((request) => redactCredentials(request)),
  };
}

function getPublicState(state) {
  const formalGroupIds = new Set(state.groups.filter((group) => group.id !== DEFAULT_GROUP_ID).map((group) => group.id));
  const publicTasks = state.tasks
    .filter((task) => formalGroupIds.has(task.groupId || DEFAULT_GROUP_ID))
    .map((task) => ({
      id: task.id,
      groupId: task.groupId,
      assigneeId: task.assigneeId,
      title: task.title,
      due: task.due,
      priority: task.priority,
      status: task.status,
      guidanceStatus: task.guidanceStatus,
      progress: task.progress,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    }));
  const publicTaskIds = new Set(publicTasks.map((task) => task.id));
  return {
    groups: state.groups
      .filter((group) => group.id !== DEFAULT_GROUP_ID)
      .map((group) => ({ id: group.id, name: group.name, description: group.description, createdAt: group.createdAt, updatedAt: group.updatedAt })),
    users: state.users.map((user) => getPublicUser(user)),
    tasks: publicTasks,
    reports: state.reports
      .filter((report) => publicTaskIds.has(report.taskId))
      .map((report) => ({
        id: report.id,
        groupId: report.groupId,
        taskId: report.taskId,
        userId: report.userId,
        status: report.status,
        progress: report.progress,
        createdAt: report.createdAt,
        updatedAt: report.updatedAt,
        attachments: [],
      })),
    messages: [],
    groupRequests: [],
    accountRequests: [],
    driveSync: { enabled: false, folderName: DEFAULT_FOLDER, lastSyncAt: "", archives: [], updatedAt: "" },
  };
}

function filterStateForActor(state, actor) {
  if (actor.role === "superadmin") return redactState(state);
  if (actor.role === "admin") {
    const groupId = actor.groupId || DEFAULT_GROUP_ID;
    return redactState({
      ...state,
      groups: state.groups.filter((group) => group.id === groupId),
      users: state.users.filter((user) => user.role !== "superadmin" && (user.groupId || DEFAULT_GROUP_ID) === groupId),
      tasks: state.tasks.filter((task) => (task.groupId || DEFAULT_GROUP_ID) === groupId),
      reports: state.reports.filter((report) => getItemGroupId(state, report) === groupId),
      messages: state.messages.filter((message) => getItemGroupId(state, message) === groupId),
      groupRequests: [],
      accountRequests: state.accountRequests.filter((request) => (request.groupId || DEFAULT_GROUP_ID) === groupId),
    });
  }

  const taskIds = new Set(state.tasks.filter((task) => task.assigneeId === actor.id).map((task) => task.id));
  const groupId = actor.groupId || DEFAULT_GROUP_ID;
  return redactState({
    ...state,
    groups: state.groups.filter((group) => group.id === groupId),
    users: state.users.filter((user) => user.id === actor.id || (user.role === "admin" && (user.groupId || DEFAULT_GROUP_ID) === groupId)),
    tasks: state.tasks.filter((task) => taskIds.has(task.id)),
    reports: state.reports.filter((report) => report.userId === actor.id && taskIds.has(report.taskId)),
    messages: state.messages.filter((message) => taskIds.has(message.taskId)),
    groupRequests: [],
    accountRequests: [],
    driveSync: { enabled: false, folderName: DEFAULT_FOLDER, lastSyncAt: "", archives: [], updatedAt: "" },
  });
}

function getItemGroupId(state, item = {}) {
  if (item.groupId) return item.groupId;
  if (item.taskId) {
    const task = state.tasks.find((taskItem) => taskItem.id === item.taskId);
    if (task?.groupId) return task.groupId;
  }
  if (item.userId) return getUserGroupId(state.users, item.userId) || DEFAULT_GROUP_ID;
  return DEFAULT_GROUP_ID;
}

function secureStateForStorage(state, previousState = null) {
  const credentialByUserId = new Map();
  const credentialByUsername = new Map();
  const rememberCredential = (item = {}) => {
    const credential = item.passwordHash || (item.password ? hashPassword(item.password) : "");
    if (!credential) return;
    if (item.id) credentialByUserId.set(String(item.id), credential);
    if (item.username) credentialByUsername.set(normalizeUsername(item.username), credential);
  };
  for (const source of [previousState, state]) {
    if (!source) continue;
    source.users?.forEach(rememberCredential);
    source.groupRequests?.forEach(rememberCredential);
    source.accountRequests?.forEach(rememberCredential);
  }

  const applyCredential = (item = {}) => {
    const next = { ...item };
    const username = normalizeUsername(next.username);
    const hasPlainPassword = Boolean(next.password);
    const credential =
      next.passwordHash ||
      (next.password ? hashPassword(next.password) : "") ||
      credentialByUserId.get(String(next.id || "")) ||
      credentialByUsername.get(username) ||
      "";
    delete next.password;
    if (credential) next.passwordHash = credential;
    if (hasPlainPassword && !next.passwordUpdatedAt) next.passwordUpdatedAt = new Date().toISOString();
    return next;
  };

  return normalizeClientState({
    ...state,
    users: state.users.map(applyCredential),
    groupRequests: state.groupRequests.map(applyCredential),
    accountRequests: state.accountRequests.map(applyCredential),
  });
}

function normalizeDeletedIds(value = {}) {
  return {
    groups: new Set(Array.isArray(value.groups) ? value.groups.map(String) : []),
    users: new Set(Array.isArray(value.users) ? value.users.map(String) : []),
    tasks: new Set(Array.isArray(value.tasks) ? value.tasks.map(String) : []),
    reports: new Set(Array.isArray(value.reports) ? value.reports.map(String) : []),
    messages: new Set(Array.isArray(value.messages) ? value.messages.map(String) : []),
    groupRequests: new Set(Array.isArray(value.groupRequests) ? value.groupRequests.map(String) : []),
    accountRequests: new Set(Array.isArray(value.accountRequests) ? value.accountRequests.map(String) : []),
  };
}

function applyDeletedIds(state, deletedIds) {
  return {
    ...state,
    groups: state.groups.filter((item) => !deletedIds.groups.has(String(item.id))),
    users: state.users.filter((item) => !deletedIds.users.has(String(item.id))),
    tasks: state.tasks.filter((item) => !deletedIds.tasks.has(String(item.id))),
    reports: state.reports.filter((item) => !deletedIds.reports.has(String(item.id))),
    messages: state.messages.filter((item) => !deletedIds.messages.has(String(item.id))),
    groupRequests: state.groupRequests.filter((item) => !deletedIds.groupRequests.has(String(item.id))),
    accountRequests: state.accountRequests.filter((item) => !deletedIds.accountRequests.has(String(item.id))),
  };
}

function mergeClientStates(currentState, incomingState, deletedIds) {
  return {
    groups: mergeById(currentState.groups, incomingState.groups, deletedIds.groups),
    users: mergeById(currentState.users, incomingState.users, deletedIds.users),
    tasks: mergeById(currentState.tasks, incomingState.tasks, deletedIds.tasks),
    reports: mergeById(currentState.reports, incomingState.reports, deletedIds.reports),
    messages: mergeById(currentState.messages, incomingState.messages, deletedIds.messages),
    groupRequests: mergeById(currentState.groupRequests, incomingState.groupRequests, deletedIds.groupRequests),
    accountRequests: mergeById(currentState.accountRequests, incomingState.accountRequests, deletedIds.accountRequests),
    driveSync: shouldUseIncomingItem(currentState.driveSync, incomingState.driveSync)
      ? incomingState.driveSync
      : currentState.driveSync,
  };
}

function mergeById(currentItems = [], incomingItems = [], deletedSet = new Set()) {
  const merged = new Map();
  for (const item of currentItems) {
    if (!item?.id || deletedSet.has(String(item.id))) continue;
    merged.set(String(item.id), item);
  }

  for (const item of incomingItems) {
    if (!item?.id || deletedSet.has(String(item.id))) continue;
    const key = String(item.id);
    const existing = merged.get(key);
    if (!existing || shouldUseIncomingItem(existing, item)) {
      merged.set(key, item);
    }
  }

  return [...merged.values()];
}

function shouldUseIncomingItem(currentItem = {}, incomingItem = {}) {
  const currentStamp = getItemStamp(currentItem);
  const incomingStamp = getItemStamp(incomingItem);
  if (!currentStamp && !incomingStamp) return false;
  return incomingStamp >= currentStamp;
}

function getItemStamp(item = {}) {
  return Date.parse(item.updatedAt || item.createdAt || item.guidanceAt || item.savedAt || "") || 0;
}

function mergeAuthorizedState(currentState, incomingState, deletedIds, actor) {
  if (actor.role === "superadmin") {
    return mergeClientStates(currentState, incomingState, deletedIds);
  }
  if (actor.role === "admin") {
    return mergeAdminState(currentState, incomingState, deletedIds, actor);
  }
  return mergeStudentState(currentState, incomingState, actor);
}

function mergeAdminState(currentState, incomingState, deletedIds, actor) {
  const groupId = actor.groupId || DEFAULT_GROUP_ID;
  const isGroupUser = (user) => user.role !== "superadmin" && (user.groupId || DEFAULT_GROUP_ID) === groupId;
  const isGroupTask = (task) => (task.groupId || DEFAULT_GROUP_ID) === groupId;
  const isGroupItem = (item) => getItemGroupId(currentState, item) === groupId || getItemGroupId(incomingState, item) === groupId;
  return {
    ...currentState,
    users: mergeScopedItems(currentState.users, incomingState.users, deletedIds.users, isGroupUser),
    tasks: mergeScopedItems(currentState.tasks, incomingState.tasks, deletedIds.tasks, isGroupTask),
    reports: mergeScopedItems(currentState.reports, incomingState.reports, deletedIds.reports, isGroupItem),
    messages: mergeScopedItems(currentState.messages, incomingState.messages, deletedIds.messages, isGroupItem),
    accountRequests: mergeScopedItems(
      currentState.accountRequests,
      incomingState.accountRequests,
      deletedIds.accountRequests,
      (request) => (request.groupId || DEFAULT_GROUP_ID) === groupId,
    ),
    driveSync: shouldUseIncomingItem(currentState.driveSync, incomingState.driveSync)
      ? incomingState.driveSync
      : currentState.driveSync,
  };
}

function mergeStudentState(currentState, incomingState, actor) {
  const actorTaskIds = new Set(
    currentState.tasks
      .filter((task) => task.assigneeId === actor.id && (task.groupId || DEFAULT_GROUP_ID) === (actor.groupId || DEFAULT_GROUP_ID))
      .map((task) => task.id),
  );
  const incomingTasks = new Map(incomingState.tasks.map((task) => [task.id, task]));
  return {
    ...currentState,
    tasks: currentState.tasks.map((task) => {
      if (!actorTaskIds.has(task.id)) return task;
      const incoming = incomingTasks.get(task.id);
      if (!incoming || !shouldUseIncomingItem(task, incoming)) return task;
      return {
        ...task,
        status: statusText[incoming.status] ? incoming.status : task.status,
        progress: clampProgress(incoming.progress ?? task.progress),
        guidanceStatus: ["waiting", "resolved", ""].includes(incoming.guidanceStatus)
          ? incoming.guidanceStatus
          : task.guidanceStatus,
        guidanceAcknowledgedAt: incoming.guidanceAcknowledgedAt || task.guidanceAcknowledgedAt || "",
        guidanceNote: incoming.guidanceStatus === "waiting" ? "" : task.guidanceNote || "",
        guidanceAt: incoming.guidanceStatus === "waiting" ? "" : task.guidanceAt || "",
        updatedAt: incoming.updatedAt || task.updatedAt,
      };
    }),
    reports: mergeScopedItems(
      currentState.reports,
      incomingState.reports,
      new Set(),
      (report) => report.userId === actor.id && actorTaskIds.has(report.taskId),
    ),
    messages: mergeScopedItems(
      currentState.messages,
      incomingState.messages,
      new Set(),
      (message) => message.userId === actor.id && actorTaskIds.has(message.taskId),
    ),
  };
}

function mergeScopedItems(currentItems = [], incomingItems = [], deletedSet = new Set(), isAuthorized = () => false) {
  const merged = new Map();
  for (const item of currentItems) {
    if (!item?.id) continue;
    if (isAuthorized(item) && deletedSet.has(String(item.id))) continue;
    merged.set(String(item.id), item);
  }
  for (const item of incomingItems) {
    if (!item?.id || !isAuthorized(item) || deletedSet.has(String(item.id))) continue;
    const key = String(item.id);
    const existing = merged.get(key);
    if (!existing || shouldUseIncomingItem(existing, item)) {
      merged.set(key, item);
    }
  }
  return [...merged.values()];
}

function canResetPassword(actor, target) {
  if (actor.id === target.id) return true;
  if (actor.role === "superadmin") return true;
  return actor.role === "admin" && target.role !== "superadmin" && target.groupId === actor.groupId;
}

async function requireAuth(request, response, next) {
  try {
    const token = getBearerToken(request);
    const payload = token ? verifySessionToken(token) : null;
    if (!payload?.sub) {
      response.status(401).json({ ok: false, error: "请先登录。" });
      return;
    }
    const stateRecord = await readStateRecord();
    const user = stateRecord.state.users.find((item) => item.id === payload.sub);
    if (!user) {
      response.status(401).json({ ok: false, error: "登录账号已不存在，请重新登录。" });
      return;
    }
    const passwordUpdatedAt = Date.parse(user.passwordUpdatedAt || user.updatedAt || "") || 0;
    if (passwordUpdatedAt && payload.iat && payload.iat * 1000 + 1000 < passwordUpdatedAt) {
      response.status(401).json({ ok: false, error: "密码已更新，请重新登录。" });
      return;
    }
    request.user = user;
    request.stateRecord = stateRecord;
    next();
  } catch {
    response.status(401).json({ ok: false, error: "登录已失效，请重新登录。" });
  }
}

function requireAdminLike(request, response, next) {
  if (request.user?.role === "admin" || request.user?.role === "superadmin") {
    next();
    return;
  }
  response.status(403).json({ ok: false, error: "需要管理员权限。" });
}

function getBearerToken(request) {
  const header = request.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

function createSessionToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: user.id,
    role: user.role,
    groupId: user.groupId || "",
    iat: now,
    exp: now + Math.floor(SESSION_MAX_AGE_MS / 1000),
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signValue(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token = "") {
  const [encodedPayload, signature] = String(token).split(".");
  if (!encodedPayload || !signature || !timingSafeEqual(signature, signValue(encodedPayload))) return null;
  const payload = JSON.parse(base64UrlDecode(encodedPayload));
  if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
  return payload;
}

function signValue(value) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(value).digest("base64url");
}

function timingSafeEqual(left = "", right = "") {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function base64UrlEncode(value) {
  return Buffer.from(String(value)).toString("base64url");
}

function base64UrlDecode(value) {
  return Buffer.from(String(value), "base64url").toString("utf8");
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("base64url");
  const iterations = 210000;
  const hash = crypto.pbkdf2Sync(String(password), salt, iterations, 32, "sha256").toString("base64url");
  return `pbkdf2-sha256$${iterations}$${salt}$${hash}`;
}

async function verifyPassword(password, user = {}) {
  if (user.passwordHash) {
    const [algorithm, iterationText, salt, expectedHash] = String(user.passwordHash).split("$");
    if (algorithm !== "pbkdf2-sha256" || !iterationText || !salt || !expectedHash) return false;
    const iterations = Number(iterationText);
    const actualHash = crypto.pbkdf2Sync(String(password), salt, iterations, 32, "sha256").toString("base64url");
    return timingSafeEqual(actualHash, expectedHash);
  }
  return Boolean(user.password) && timingSafeEqual(String(password), String(user.password));
}

function createOAuthState(user) {
  const value = crypto.randomBytes(24).toString("base64url");
  oauthStates.set(value, { userId: user.id, expiresAt: Date.now() + 10 * 60 * 1000 });
  return value;
}

function verifyOAuthState(value = "") {
  const state = oauthStates.get(value);
  oauthStates.delete(value);
  return Boolean(state && state.expiresAt > Date.now());
}

function createAuthorizedDrivePayload(request) {
  const folderName = sanitizeName(request.body?.folderName || request.stateRecord.state.driveSync?.folderName || DEFAULT_FOLDER);
  return {
    ...request.body,
    folderName,
    state: filterStateForActor(request.stateRecord.state, request.user),
  };
}

function isUsernameTaken(state, username, ignoredRequestId = "") {
  const normalized = normalizeUsername(username);
  if (!normalized) return true;
  return (
    state.users.some((user) => normalizeUsername(user.username) === normalized) ||
    state.groupRequests.some(
      (request) =>
        request.id !== ignoredRequestId &&
        request.status === "pending" &&
        normalizeUsername(request.username) === normalized,
    ) ||
    state.accountRequests.some(
      (request) =>
        request.id !== ignoredRequestId &&
        request.status === "pending" &&
        normalizeUsername(request.username) === normalized,
    )
  );
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
}

function applySecurityHeaders(_request, response, next) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join("; "),
  );
  next();
}

function createRateLimiter({ windowMs, max }) {
  return (request, response, next) => {
    const key = `${request.ip}:${request.method}:${request.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > max) {
      response.status(429).json({ ok: false, error: "请求过于频繁，请稍后再试。" });
      return;
    }
    next();
  };
}

async function saveSnapshot(payload) {
  await writeJson(SNAPSHOT_FILE, {
    ...payload,
    savedAt: new Date().toISOString(),
  });
}

function getRedirectUri(request) {
  if (process.env.GOOGLE_OAUTH_REDIRECT_URI) return process.env.GOOGLE_OAUTH_REDIRECT_URI;
  const protocol = request.get("x-forwarded-proto") || request.protocol || "http";
  const host = request.get("host");
  return `${protocol}://${host}/api/drive/oauth/callback`;
}

function getOAuthClient(redirectUri) {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    throw new Error("未配置 Google OAuth。请设置 GOOGLE_CLIENT_ID 和 GOOGLE_CLIENT_SECRET。");
  }
  return new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, redirectUri);
}

async function getGoogleAuth() {
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return new google.auth.GoogleAuth({
      credentials: JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON),
      scopes: [DRIVE_SCOPE],
    });
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return new google.auth.GoogleAuth({
      keyFile: process.env.GOOGLE_APPLICATION_CREDENTIALS,
      scopes: [DRIVE_SCOPE],
    });
  }

  const token = await readJson(DRIVE_TOKEN_FILE, null);
  if (token) {
    const oauthClient = getOAuthClient(process.env.GOOGLE_OAUTH_REDIRECT_URI || "http://localhost:3000/api/drive/oauth/callback");
    oauthClient.setCredentials(token);
    oauthClient.on("tokens", async (tokens) => {
      await writeJson(DRIVE_TOKEN_FILE, { ...token, ...tokens });
    });
    return oauthClient;
  }

  throw new Error("未连接 Google Drive。请在页面点击“连接 Google Drive”，或配置服务账号。");
}

async function getDriveClient() {
  return google.drive({
    version: "v3",
    auth: await getGoogleAuth(),
  });
}

function sanitizeName(value = "") {
  return String(value)
    .trim()
    .replace(/[\\/:*?"<>|#]+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120) || "未命名";
}

function escapeDriveQuery(value = "") {
  return String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function formatDateTime(dateString) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(dateString));
}

function formatDate(dateString) {
  if (!dateString) return "未设置";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(dateString));
}

function getUser(state, userId) {
  return state.users.find((user) => user.id === userId);
}

function getTask(state, taskId) {
  return state.tasks.find((task) => task.id === taskId);
}

function getTaskReports(state, taskId) {
  return state.reports.filter((report) => report.taskId === taskId);
}

function getRepositoryItems(state) {
  return state.reports.flatMap((report) => {
    const task = getTask(state, report.taskId);
    const user = getUser(state, report.userId);
    return (report.attachments || []).map((attachment) => ({
      ...attachment,
      reportId: report.id,
      reportNote: report.note,
      reportCreatedAt: report.createdAt,
      dateLabel: report.createdAt.slice(0, 10),
      taskId: report.taskId,
      taskTitle: task?.title || "未知任务",
      userId: report.userId,
      userName: user?.name || "成员",
      status: report.status,
      progress: report.progress,
      tag: attachment.tag || "未标注",
      category: attachment.category || "其他",
    }));
  });
}

function buildTaskMarkdown(state, task) {
  const assignee = getUser(state, task.assigneeId);
  const reports = getTaskReports(state, task.id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const reportText = reports.length
    ? reports
        .map((report) => `- ${formatDateTime(report.createdAt)} · ${statusText[report.status]} · ${report.progress}%：${report.note || "无说明"}`)
        .join("\n")
    : "- 暂无提交";

  return [
    `# ${task.title}`,
    "",
    `- 负责人：${assignee?.name || "未分配"}`,
    `- 状态：${statusText[task.status] || task.status}`,
    `- 进度：${task.progress}%`,
    `- 优先级：${priorityText[task.priority] || task.priority || "未设置"}`,
    `- 截止日期：${formatDate(task.due)}`,
    `- 创建时间：${task.createdAt ? formatDateTime(task.createdAt) : "未记录"}`,
    "",
    "## 任务说明",
    "",
    task.description || "暂无说明",
    "",
    "## 提交记录",
    "",
    reportText,
    "",
  ].join("\n");
}

function dataUrlToBuffer(dataUrl = "") {
  const match = String(dataUrl).match(/^data:([^;,]+)?(?:;base64)?,(.*)$/);
  if (!match) return null;
  const isBase64 = dataUrl.includes(";base64,");
  const payload = match[2] || "";
  return Buffer.from(isBase64 ? payload : decodeURIComponent(payload), isBase64 ? "base64" : "utf8");
}

async function ensureFolder(drive, name, parentId) {
  const safeName = sanitizeName(name);
  const parent = parentId || "root";
  const query = [
    `mimeType='${DRIVE_FOLDER_MIME}'`,
    `name='${escapeDriveQuery(safeName)}'`,
    "trashed=false",
    `'${escapeDriveQuery(parent)}' in parents`,
  ].join(" and ");

  const found = await drive.files.list({
    q: query,
    spaces: "drive",
    fields: "files(id,name)",
    pageSize: 1,
  });

  if (found.data.files?.[0]?.id) {
    return found.data.files[0].id;
  }

  const created = await drive.files.create({
    requestBody: {
      name: safeName,
      mimeType: DRIVE_FOLDER_MIME,
      parents: [parent],
    },
    fields: "id",
  });
  return created.data.id;
}

async function ensureFolderPath(drive, segments) {
  let parentId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || "root";
  for (const segment of segments) {
    parentId = await ensureFolder(drive, segment, parentId);
  }
  return parentId;
}

async function uploadFile(drive, folderId, name, content, mimeType) {
  const buffer = Buffer.isBuffer(content) ? content : Buffer.from(String(content), "utf8");
  const created = await drive.files.create({
    requestBody: {
      name: sanitizeName(name),
      parents: [folderId],
      mimeType,
    },
    media: {
      mimeType,
      body: Readable.from(buffer),
    },
    fields: "id,name,webViewLink",
  });
  return created.data;
}

async function uploadSnapshotToDrive(payload, { automatic = false } = {}) {
  const drive = await getDriveClient();
  const state = payload.state;
  if (!state?.tasks || !state?.reports) {
    throw new Error("同步数据不完整。");
  }

  const folderName = payload.folderName || DEFAULT_FOLDER;
  const now = new Date();
  const batchName = now.toISOString().replace(/[:.]/g, "-");
  const batchPath = [folderName, "归档", batchName];
  const batchFolderId = await ensureFolderPath(drive, batchPath);

  const manifest = payload.markdown || "# 课题组数据仓库归档\n";
  const manifestFile = await uploadFile(
    drive,
    batchFolderId,
    payload.manifestName || `课题组数据仓库-归档-${now.toISOString().slice(0, 10)}.md`,
    manifest,
    "text/markdown",
  );

  let taskFileCount = 0;
  for (const task of state.tasks) {
    const taskFolderId = await ensureFolderPath(drive, [...batchPath, "任务", statusText[task.status] || "未知状态"]);
    await uploadFile(drive, taskFolderId, `${task.title}.md`, buildTaskMarkdown(state, task), "text/markdown");
    taskFileCount += 1;
  }

  let fileCount = 0;
  const items = getRepositoryItems(state);
  for (const item of items) {
    const buffer = dataUrlToBuffer(item.dataUrl);
    if (!buffer) continue;

    const fileFolderId = await ensureFolderPath(drive, [
      ...batchPath,
      "文件",
      item.category || "其他",
      item.dateLabel || item.reportCreatedAt.slice(0, 10),
      item.tag || "未标注",
      item.taskTitle || "未知任务",
    ]);
    await uploadFile(drive, fileFolderId, item.name, buffer, item.type || "application/octet-stream");
    fileCount += 1;
  }

  const result = {
    uploadedAt: now.toISOString(),
    automatic,
    folderId: batchFolderId,
    manifestId: manifestFile.id,
    manifestUrl: manifestFile.webViewLink,
    taskFileCount,
    fileCount,
  };
  const logs = await readJson(SYNC_LOG_FILE, []);
  await writeJson(SYNC_LOG_FILE, [result, ...logs].slice(0, 20));
  return result;
}

async function runScheduledSync() {
  const snapshot = await readJson(SNAPSHOT_FILE, null);
  if (!snapshot?.state?.driveSync?.enabled) return;
  await uploadSnapshotToDrive(snapshot, { automatic: true });
}

cron.schedule(process.env.DRIVE_SYNC_CRON || "0 3 */3 * *", () => {
  runScheduledSync().catch((error) => {
    console.error("[drive-sync]", error);
  });
});

migrateLegacyDataDir()
  .then(migrateStoredCredentials)
  .then(() => {
    if (!process.env.SESSION_SECRET && !process.env.AUTH_SECRET) {
      console.warn("警告：未设置 SESSION_SECRET，服务重启后登录会失效。上线前请在 .env 设置强随机 SESSION_SECRET。");
    }
    if (!process.env.INITIAL_SUPER_ADMIN_PASSWORD) {
      console.warn(`警告：未设置 INITIAL_SUPER_ADMIN_PASSWORD；首次初始化会使用临时初始密码：${DEFAULT_SUPER_ADMIN_PASSWORD}`);
    }
    app.listen(PORT, () => {
      console.log(`课题组汇报平台已启动：http://0.0.0.0:${PORT}`);
      console.log(`数据目录：${DATA_DIR}`);
    });
  })
  .catch((error) => {
    console.error("服务启动失败：", error);
    process.exit(1);
  });
