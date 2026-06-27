const STORAGE_KEY = "lab-report-platform-v1";
const MAX_ATTACHMENT_SIZE = 20 * 1024 * 1024;
const DEFAULT_ATTACHMENT_TAGS = ["问题截图", "运行日志", "运行脚本"];
const SUBMISSIONS_PER_PAGE = 3;
const DRIVE_SYNC_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;
const DEFAULT_DRIVE_FOLDER = "课题组数据仓库";
const SERVER_STATE_POLL_MS = 5000;
const DEFAULT_GROUP_ID = "g-default";
const SUPER_ADMIN_ID = "u-superadmin";
const DEFAULT_SUPER_ADMIN_USERNAME = "demo-superadmin";
const DEFAULT_DEMO_PASSWORD = "DemoPass2026";
const DEFAULT_SUPER_ADMIN_PASSWORD = DEFAULT_DEMO_PASSWORD;
const LAST_LOGIN_USER_KEY = `${STORAGE_KEY}-last-login-user`;
const LAST_LOGIN_GROUP_KEY = `${STORAGE_KEY}-last-login-group`;
const LAST_LOGIN_READY_KEY = `${STORAGE_KEY}-last-login-ready`;
const AUTH_TOKEN_KEY = `${STORAGE_KEY}-auth-token`;
const PASSWORD_RULE_TEXT = "密码至少 10 位，并包含字母和数字，不能使用 123456、admin123456 等常见泄漏密码。";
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

const seedData = {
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
    { id: SUPER_ADMIN_ID, name: "演示超级管理员", role: "superadmin", username: DEFAULT_SUPER_ADMIN_USERNAME, password: DEFAULT_SUPER_ADMIN_PASSWORD, topic: "全站管理" },
    { id: "u-admin", name: "白老师", role: "admin", username: "demo-admin", password: DEFAULT_DEMO_PASSWORD, groupId: DEFAULT_GROUP_ID, topic: "课题组统筹" },
    { id: "u-lin", name: "成员甲", role: "student", username: "demo-student-a", password: DEFAULT_DEMO_PASSWORD, groupId: DEFAULT_GROUP_ID, topic: "资料整理" },
    { id: "u-chen", name: "成员乙", role: "student", username: "demo-student-b", password: DEFAULT_DEMO_PASSWORD, groupId: DEFAULT_GROUP_ID, topic: "数据核对" },
    { id: "u-yu", name: "成员丙", role: "student", username: "demo-student-c", password: DEFAULT_DEMO_PASSWORD, groupId: DEFAULT_GROUP_ID, topic: "汇报准备" },
  ],
  tasks: [
    {
      id: "t-001",
      assigneeId: "u-lin",
      title: "整理本周项目进度摘要",
      description: "汇总本周完成事项、待确认问题和下周计划，形成可复核的简短说明。",
      due: "2026-06-06",
      priority: "high",
      status: "doing",
      guidanceStatus: "",
      progress: 55,
      createdAt: "2026-05-28T09:30:00.000Z",
    },
    {
      id: "t-002",
      assigneeId: "u-chen",
      title: "核对共享数据表字段",
      description: "检查示例数据表的字段命名、缺失值和备注信息，输出一份问题清单。",
      due: "2026-06-09",
      priority: "medium",
      status: "blocked",
      guidanceStatus: "waiting",
      progress: 35,
      createdAt: "2026-05-29T07:20:00.000Z",
    },
    {
      id: "t-003",
      assigneeId: "u-yu",
      title: "更新组会展示材料",
      description: "准备三个通用展示页面截图，并标注数据来源、处理状态和待讨论问题。",
      due: "2026-06-04",
      priority: "medium",
      status: "review",
      guidanceStatus: "waiting",
      progress: 80,
      createdAt: "2026-05-30T11:00:00.000Z",
    },
  ],
  reports: [
    {
      id: "r-001",
      taskId: "t-001",
      userId: "u-lin",
      status: "doing",
      progress: 55,
      note: "已完成两份示例材料的整理，第三份材料有一处缺失值需要重新确认。",
      link: "",
      createdAt: "2026-05-31T13:45:00.000Z",
    },
    {
      id: "r-002",
      taskId: "t-002",
      userId: "u-chen",
      status: "blocked",
      progress: 35,
      note: "第 7 行记录与原始表格不一致，需要管理员确认是否采用新版数据。",
      link: "https://example.com/demo-data",
      createdAt: "2026-05-31T15:20:00.000Z",
    },
    {
      id: "r-003",
      taskId: "t-003",
      userId: "u-yu",
      status: "review",
      progress: 80,
      note: "已导出三个展示版本，等待确认是否补充对比说明。",
      link: "",
      createdAt: "2026-06-01T02:15:00.000Z",
    },
  ],
  messages: [],
  groupRequests: [],
  accountRequests: [],
};

let state = loadState();
let currentUserId = sessionStorage.getItem("lab-report-current-user") || "";
let authToken = sessionStorage.getItem(AUTH_TOKEN_KEY) || "";
if (currentUserId && !state.users.some((user) => user.id === currentUserId)) {
  currentUserId = "";
  sessionStorage.removeItem("lab-report-current-user");
}
let currentFilter = "all";
let activeReportTaskId = "";
let activeTaskWorkspaceId = "";
let passwordDialogUserId = "";
let passwordDialogRequiresCurrent = false;
let activeLoginGroupId = "";
let submissionPage = 1;
let selectedReportFiles = [];
let serverStateUpdatedAt = localStorage.getItem(`${STORAGE_KEY}-server-updated-at`) || "";
let serverStateScope = "";
let serverStateSaveTimer = 0;
let isSavingServerState = false;
let hasPendingServerStateSave = false;
let pendingDeletedIds = createEmptyDeletedIds();

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const elements = {
  authView: $("#authView"),
  workspace: $("#workspace"),
  sessionChip: $("#sessionChip"),
  changePasswordButton: $("#changePasswordButton"),
  logoutButton: $("#logoutButton"),
  loginTab: $("#loginTab"),
  groupRequestTab: $("#groupRequestTab"),
  accountRequestTab: $("#accountRequestTab"),
  loginForm: $("#loginForm"),
  groupRequestForm: $("#groupRequestForm"),
  accountRequestForm: $("#accountRequestForm"),
  loginGroup: $("#loginGroup"),
  loginUser: $("#loginUser"),
  loginPassword: $("#loginPassword"),
  loginSpecialEntries: $$("[data-login-group-entry]"),
  groupRequestName: $("#groupRequestName"),
  groupRequestApplicant: $("#groupRequestApplicant"),
  groupRequestUsername: $("#groupRequestUsername"),
  groupRequestPassword: $("#groupRequestPassword"),
  groupRequestNote: $("#groupRequestNote"),
  accountRequestGroup: $("#accountRequestGroup"),
  accountRequestName: $("#accountRequestName"),
  accountRequestRole: $("#accountRequestRole"),
  accountRequestUsername: $("#accountRequestUsername"),
  accountRequestPassword: $("#accountRequestPassword"),
  accountRequestTopic: $("#accountRequestTopic"),
  accountRequestNote: $("#accountRequestNote"),
  metricTasks: $("#metricTasks"),
  metricReports: $("#metricReports"),
  metricMembers: $("#metricMembers"),
  startAverageProgress: $("#startAverageProgress"),
  startNeedsGuidance: $("#startNeedsGuidance"),
  startTaskCount: $("#startTaskCount"),
  startTaskList: $("#startTaskList"),
  startProcessList: $("#startProcessList"),
  roleEyebrow: $("#roleEyebrow"),
  workspaceTitle: $("#workspaceTitle"),
  workspaceSubtitle: $("#workspaceSubtitle"),
  currentAvatar: $("#currentAvatar"),
  currentName: $("#currentName"),
  currentTopic: $("#currentTopic"),
  statList: $("#statList"),
  timelineMini: $("#timelineMini"),
  superAdminPanel: $("#superAdminPanel"),
  groupForm: $("#groupForm"),
  groupName: $("#groupName"),
  groupDescription: $("#groupDescription"),
  siteUserForm: $("#siteUserForm"),
  siteUserGroup: $("#siteUserGroup"),
  siteUserRole: $("#siteUserRole"),
  siteUserName: $("#siteUserName"),
  siteUserTopic: $("#siteUserTopic"),
  siteUsername: $("#siteUsername"),
  sitePassword: $("#sitePassword"),
  pendingSummaryCount: $("#pendingSummaryCount"),
  groupRequestList: $("#groupRequestList"),
  accountRequestList: $("#accountRequestList"),
  groupSummaryCount: $("#groupSummaryCount"),
  groupList: $("#groupList"),
  siteUserSummaryCount: $("#siteUserSummaryCount"),
  siteUserList: $("#siteUserList"),
  adminPanel: $("#adminPanel"),
  studentPanel: $("#studentPanel"),
  taskForm: $("#taskForm"),
  taskAssignee: $("#taskAssignee"),
  taskDue: $("#taskDue"),
  taskTitle: $("#taskTitle"),
  taskPriority: $("#taskPriority"),
  taskStatus: $("#taskStatus"),
  taskDescription: $("#taskDescription"),
  teamProgressList: $("#teamProgressList"),
  adminAccountRequestSummaryCount: $("#adminAccountRequestSummaryCount"),
  adminAccountRequestList: $("#adminAccountRequestList"),
  memberSummaryCount: $("#memberSummaryCount"),
  memberList: $("#memberList"),
  adminSubmissions: $("#adminSubmissions"),
  adminFilter: $("#adminFilter"),
  submissionSummaryCount: $("#submissionSummaryCount"),
  submissionPagination: $("#submissionPagination"),
  repoTaskFilter: $("#repoTaskFilter"),
  repoTypeFilter: $("#repoTypeFilter"),
  repoDateFilter: $("#repoDateFilter"),
  repoTagFilter: $("#repoTagFilter"),
  repositorySummaryCount: $("#repositorySummaryCount"),
  dataRepository: $("#dataRepository"),
  driveSyncEnabled: $("#driveSyncEnabled"),
  driveFolderName: $("#driveFolderName"),
  driveSyncFileCount: $("#driveSyncFileCount"),
  driveLastSync: $("#driveLastSync"),
  driveNextSync: $("#driveNextSync"),
  driveAuthStatus: $("#driveAuthStatus"),
  driveAuthHint: $("#driveAuthHint"),
  driveConnect: $("#driveConnect"),
  driveDisconnect: $("#driveDisconnect"),
  driveSyncStatus: $("#driveSyncStatus"),
  driveSyncNow: $("#driveSyncNow"),
  driveDownloadManifest: $("#driveDownloadManifest"),
  driveSyncHistory: $("#driveSyncHistory"),
  studentTasks: $("#studentTasks"),
  studentFilters: $("#studentFilters"),
  reportDialog: $("#reportDialog"),
  reportForm: $("#reportForm"),
  closeReportDialog: $("#closeReportDialog"),
  reportTaskTitle: $("#reportTaskTitle"),
  reportStatus: $("#reportStatus"),
  reportProgress: $("#reportProgress"),
  reportProgressOutput: $("#reportProgressOutput"),
  reportNote: $("#reportNote"),
  reportLink: $("#reportLink"),
  reportFiles: $("#reportFiles"),
  reportAttachmentList: $("#reportAttachmentList"),
  taskWorkspaceDialog: $("#taskWorkspaceDialog"),
  closeTaskWorkspace: $("#closeTaskWorkspace"),
  taskWorkspaceEyebrow: $("#taskWorkspaceEyebrow"),
  taskWorkspaceTitle: $("#taskWorkspaceTitle"),
  taskWorkspaceMeta: $("#taskWorkspaceMeta"),
  taskWorkspaceHistory: $("#taskWorkspaceHistory"),
  taskWorkspaceForm: $("#taskWorkspaceForm"),
  taskWorkspaceReplyLabel: $("#taskWorkspaceReplyLabel"),
  taskWorkspaceMessage: $("#taskWorkspaceMessage"),
  taskWorkspaceResolveRow: $("#taskWorkspaceResolveRow"),
  taskWorkspaceResolve: $("#taskWorkspaceResolve"),
  taskWorkspaceSubmit: $("#taskWorkspaceSubmit"),
  passwordDialog: $("#passwordDialog"),
  passwordForm: $("#passwordForm"),
  closePasswordDialog: $("#closePasswordDialog"),
  passwordDialogTitle: $("#passwordDialogTitle"),
  passwordDialogHint: $("#passwordDialogHint"),
  currentPasswordRow: $("#currentPasswordRow"),
  currentPasswordInput: $("#currentPasswordInput"),
  newPasswordInput: $("#newPasswordInput"),
  confirmPasswordInput: $("#confirmPasswordInput"),
};

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) {
    const freshState = normalizeState(structuredClone(seedData));
    persistLocalState(freshState);
    return freshState;
  }

  try {
    return normalizeState(JSON.parse(saved));
  } catch {
    const freshState = normalizeState(structuredClone(seedData));
    persistLocalState(freshState);
    return freshState;
  }
}

function normalizeState(data) {
  const groups = Array.isArray(data?.groups) && data.groups.length
    ? data.groups
    : structuredClone(seedData.groups);
  const next = {
    groups,
    users: Array.isArray(data?.users) ? data.users : [],
    tasks: Array.isArray(data?.tasks) ? data.tasks : [],
    reports: Array.isArray(data?.reports) ? data.reports : [],
    messages: Array.isArray(data?.messages) ? data.messages : [],
    groupRequests: Array.isArray(data?.groupRequests) ? data.groupRequests : [],
    accountRequests: Array.isArray(data?.accountRequests) ? data.accountRequests : [],
    driveSync: {
      enabled: Boolean(data?.driveSync?.enabled),
      folderName: data?.driveSync?.folderName || DEFAULT_DRIVE_FOLDER,
      lastSyncAt: data?.driveSync?.lastSyncAt || "",
      archives: Array.isArray(data?.driveSync?.archives) ? data.driveSync.archives : [],
      updatedAt: data?.driveSync?.updatedAt || "",
    },
  };

  if (!next.groups.some((group) => group.id === DEFAULT_GROUP_ID)) {
    next.groups.unshift(structuredClone(seedData.groups[0]));
  }

  if (!next.users.some((user) => user.role === "superadmin")) {
    next.users.unshift(structuredClone(seedData.users[0]));
  }

  next.groups = next.groups.map((group) => ({
    ...group,
    name: group.name || "未命名课题组",
    description: group.description || "",
    createdAt: group.createdAt || new Date().toISOString(),
    updatedAt: group.updatedAt || group.createdAt || new Date().toISOString(),
  }));

  next.users = next.users.map((user) => {
    const role = user.role === "superadmin" ? "superadmin" : user.role === "admin" ? "admin" : "student";
    return {
      ...user,
      role,
      groupId: role === "superadmin" ? "" : user.groupId || DEFAULT_GROUP_ID,
      username: normalizeUsername(user.username || user.id || user.name),
      password: user.password || "",
      topic: user.topic || (role === "superadmin" ? "全站管理" : role === "admin" ? "课题组管理员" : "课题组成员"),
      createdAt: user.createdAt || new Date().toISOString(),
      updatedAt: user.updatedAt || user.createdAt || new Date().toISOString(),
    };
  });
  next.tasks = next.tasks.map((task) => ({
    ...task,
    groupId: task.groupId || getUserGroupId(next.users, task.assigneeId) || DEFAULT_GROUP_ID,
    guidanceStatus:
      task.guidanceStatus || (task.status === "blocked" || task.status === "review" ? "waiting" : ""),
    updatedAt: task.updatedAt || task.createdAt || new Date().toISOString(),
  }));
  next.reports = next.reports.map((report) => ({
    ...report,
    groupId:
      report.groupId ||
      next.tasks.find((task) => task.id === report.taskId)?.groupId ||
      getUserGroupId(next.users, report.userId) ||
      DEFAULT_GROUP_ID,
    updatedAt: report.updatedAt || report.createdAt || new Date().toISOString(),
    attachments: Array.isArray(report.attachments)
      ? report.attachments.map((attachment) => ({
          ...attachment,
          tag: attachment.tag || "未标注",
          category: attachment.category || classifyAttachment(attachment),
        }))
      : [],
  }));
  next.messages = next.messages.map((message) => ({
    ...message,
    groupId:
      message.groupId ||
      next.tasks.find((task) => task.id === message.taskId)?.groupId ||
      getUserGroupId(next.users, message.userId) ||
      DEFAULT_GROUP_ID,
    updatedAt: message.updatedAt || message.createdAt || new Date().toISOString(),
  }));
  next.groupRequests = next.groupRequests.map((request) => ({
    ...request,
    status: request.status || "pending",
    createdAt: request.createdAt || new Date().toISOString(),
    updatedAt: request.updatedAt || request.createdAt || new Date().toISOString(),
  }));
  next.accountRequests = next.accountRequests.map((request) => ({
    ...request,
    role: request.role === "admin" ? "admin" : "student",
    status: request.status || "pending",
    groupId: request.groupId || DEFAULT_GROUP_ID,
    createdAt: request.createdAt || new Date().toISOString(),
    updatedAt: request.updatedAt || request.createdAt || new Date().toISOString(),
  }));
  return next;
}

function normalizeUsername(value = "") {
  return String(value).trim().replace(/\s+/g, "").toLowerCase();
}

function getUserGroupId(users, userId) {
  return users.find((user) => user.id === userId)?.groupId || "";
}

function persistLocalState(nextState = state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
}

function canUseServerState() {
  return window.location.protocol !== "file:";
}

function getAuthHeaders(extraHeaders = {}) {
  return authToken ? { ...extraHeaders, Authorization: `Bearer ${authToken}` } : extraHeaders;
}

function setAuthToken(token = "") {
  authToken = token;
  if (token) {
    sessionStorage.setItem(AUTH_TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
  }
}

function clearAuthSession() {
  setAuthToken("");
  currentUserId = "";
  serverStateScope = "";
  sessionStorage.removeItem("lab-report-current-user");
}

function rememberServerUpdatedAt(updatedAt = "") {
  serverStateUpdatedAt = updatedAt;
  if (updatedAt) {
    localStorage.setItem(`${STORAGE_KEY}-server-updated-at`, updatedAt);
  }
}

function createEmptyDeletedIds() {
  return { groups: [], users: [], tasks: [], reports: [], messages: [], groupRequests: [], accountRequests: [] };
}

function markDeletedIds(type, ids) {
  const values = Array.isArray(ids) ? ids : [ids];
  const bucket = new Set(pendingDeletedIds[type] || []);
  values.filter(Boolean).forEach((id) => bucket.add(id));
  pendingDeletedIds[type] = [...bucket];
}

function saveState() {
  try {
    persistLocalState();
  } catch {
    if (!canUseServerState()) {
      window.alert("浏览器本地存储空间不足，附件没有保存成功。请减少文件大小或清理历史数据后再试。");
      return false;
    }
  }

  queueServerStateSave();
  queueDriveSnapshotUpload();
  return true;
}

function queueServerStateSave() {
  if (!canUseServerState() || !authToken) return;
  window.clearTimeout(serverStateSaveTimer);
  serverStateSaveTimer = window.setTimeout(() => {
    serverStateSaveTimer = 0;
    saveStateToServer();
  }, 250);
}

async function saveStateToServer() {
  if (!canUseServerState() || !authToken) return false;
  if (isSavingServerState) {
    hasPendingServerStateSave = true;
    return false;
  }

  isSavingServerState = true;
  try {
    const response = await fetch("/api/state", {
      method: "PUT",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        state,
        baseUpdatedAt: serverStateUpdatedAt,
        deletedIds: pendingDeletedIds,
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) clearAuthSession();
      throw new Error(data.error || "服务器状态保存失败。");
    }
    rememberServerUpdatedAt(data.updatedAt);
    pendingDeletedIds = createEmptyDeletedIds();
    if (data.state) {
      state = normalizeState(data.state);
      try {
        persistLocalState();
      } catch {
        // Server state remains authoritative; local cache is only a fallback.
      }
    }
    queueDriveSnapshotUpload();
    return true;
  } catch (error) {
    console.warn("[state-sync]", error);
    return false;
  } finally {
    isSavingServerState = false;
    if (hasPendingServerStateSave) {
      hasPendingServerStateSave = false;
      saveStateToServer();
    }
  }
}

async function loadStateFromServer({ render = false, silent = true } = {}) {
  if (!canUseServerState() || isSavingServerState || serverStateSaveTimer) return false;

  try {
    const endpoint = authToken ? "/api/state" : "/api/public-state";
    const nextStateScope = authToken ? `auth:${currentUserId || "session"}` : "public";
    const response = await fetch(endpoint, { cache: "no-store", headers: getAuthHeaders() });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) {
        clearAuthSession();
        await loadStateFromServer({ render, silent: true });
      }
      throw new Error(data.error || "服务器状态读取失败。");
    }

    if (!data.state) {
      return true;
    }

    if (data.updatedAt && data.updatedAt === serverStateUpdatedAt && nextStateScope === serverStateScope) {
      return true;
    }

    state = normalizeState(data.state);
    serverStateScope = nextStateScope;
    rememberServerUpdatedAt(data.updatedAt);
    if (!authToken) {
      currentUserId = "";
      sessionStorage.removeItem("lab-report-current-user");
    }
    try {
      persistLocalState();
    } catch {
      // Server state remains authoritative; local cache is only a fallback.
    }

    if (currentUserId && !state.users.some((user) => user.id === currentUserId)) {
      currentUserId = "";
      sessionStorage.removeItem("lab-report-current-user");
    }

    if (render) {
      renderApp();
      if (activeTaskWorkspaceId && getTask(activeTaskWorkspaceId)) {
        renderTaskWorkspace();
      } else if (activeTaskWorkspaceId) {
        elements.taskWorkspaceDialog.close();
        activeTaskWorkspaceId = "";
      }
    }
    return true;
  } catch (error) {
    if (!silent) {
      window.alert(`无法连接共享数据服务：${error.message}`);
    }
    console.warn("[state-sync]", error);
    return false;
  }
}

function startServerStatePolling() {
  if (!canUseServerState()) return;
  window.setInterval(() => {
    loadStateFromServer({ render: true, silent: true });
  }, SERVER_STATE_POLL_MS);
  window.addEventListener("focus", () => {
    loadStateFromServer({ render: true, silent: true });
  });
}

function getCurrentUser() {
  return state.users.find((user) => user.id === currentUserId) || null;
}

function isSuperAdmin(user = getCurrentUser()) {
  return user?.role === "superadmin";
}

function getCurrentGroupId() {
  const user = getCurrentUser();
  return user && !isSuperAdmin(user) ? user.groupId || DEFAULT_GROUP_ID : "";
}

function getGroup(groupId) {
  return state.groups.find((group) => group.id === groupId);
}

function getGroupLeaderNames(groupId) {
  return state.users
    .filter((user) => user.role === "admin" && (user.groupId || DEFAULT_GROUP_ID) === groupId)
    .map((user) => user.name)
    .filter(Boolean);
}

function formatGroupLeaders(groupId) {
  const leaders = getGroupLeaderNames(groupId);
  return leaders.length ? leaders.join("、") : "暂未指定";
}

function getCurrentGroup() {
  return getGroup(getCurrentGroupId());
}

function belongsToCurrentGroup(item) {
  const groupId = getCurrentGroupId();
  if (!groupId) return true;
  return (item?.groupId || DEFAULT_GROUP_ID) === groupId;
}

function getVisibleUsers() {
  const user = getCurrentUser();
  if (!user) return state.users.filter((member) => member.role !== "superadmin");
  if (isSuperAdmin(user)) return state.users;
  return state.users.filter((member) => member.role !== "superadmin" && (member.groupId || DEFAULT_GROUP_ID) === user.groupId);
}

function getVisibleStudents() {
  return getVisibleUsers().filter((user) => user.role === "student");
}

function getVisibleTasks() {
  const user = getCurrentUser();
  if (!user || isSuperAdmin(user)) return state.tasks;
  return state.tasks.filter((task) => (task.groupId || DEFAULT_GROUP_ID) === user.groupId);
}

function getVisibleReports() {
  const user = getCurrentUser();
  if (!user || isSuperAdmin(user)) return state.reports;
  return state.reports.filter((report) => (report.groupId || DEFAULT_GROUP_ID) === user.groupId);
}

function getVisibleMessages() {
  const user = getCurrentUser();
  if (!user || isSuperAdmin(user)) return state.messages;
  return state.messages.filter((message) => (message.groupId || DEFAULT_GROUP_ID) === user.groupId);
}

function getPublicTasks() {
  return [...state.tasks];
}

function getPublicReports() {
  return [...state.reports];
}

function getRoleLabel(role) {
  if (role === "superadmin") return "网站超级管理员";
  if (role === "admin") return "课题组管理员";
  return "学员";
}

function isUsernameTaken(username, ignoredRequestId = "") {
  const normalized = normalizeUsername(username);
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

function validatePassword(value) {
  const password = String(value || "");
  const normalized = password.trim().toLowerCase();
  return password.length >= 10 && /[a-z]/i.test(password) && /\d/.test(password) && !WEAK_PASSWORDS.has(normalized);
}

function createUser({ name, role, username, password, groupId = "", topic = "" }) {
  const createdAt = new Date().toISOString();
  const finalRole = role === "superadmin" ? "superadmin" : role === "admin" ? "admin" : "student";
  return {
    id: makeId("u"),
    name: name.trim(),
    role: finalRole,
    username: normalizeUsername(username),
    password,
    groupId: finalRole === "superadmin" ? "" : groupId || DEFAULT_GROUP_ID,
    topic: topic.trim() || (finalRole === "superadmin" ? "全站管理" : finalRole === "admin" ? "课题组管理员" : "课题组成员"),
    createdAt,
    updatedAt: createdAt,
  };
}

function getUser(userId) {
  return state.users.find((user) => user.id === userId);
}

function getTask(taskId) {
  return state.tasks.find((task) => task.id === taskId);
}

function formatDate(dateString) {
  if (!dateString) return "未设置";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(dateString));
}

function formatDateTime(dateString) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(dateString));
}

function formatDateGroup(dateString) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).format(new Date(dateString));
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function safeExternalHref(value = "") {
  try {
    const url = new URL(String(value || "").trim());
    return ["http:", "https:"].includes(url.protocol) ? escapeHtml(url.href) : "";
  } catch {
    return "";
  }
}

function safeDataHref(value = "") {
  const dataUrl = String(value || "");
  if (!/^data:/i.test(dataUrl)) return "";
  if (/^data:(text\/html|text\/xml|application\/xml|application\/xhtml\+xml|application\/javascript|text\/javascript|image\/svg\+xml)/i.test(dataUrl)) {
    return "";
  }
  return escapeHtml(dataUrl);
}

function formatFileSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function isImageAttachment(file) {
  return file.type?.startsWith("image/");
}

function getFileExtension(fileName = "") {
  const index = fileName.lastIndexOf(".");
  return index >= 0 ? fileName.slice(index + 1).toLowerCase() : "";
}

function classifyAttachment(file = {}) {
  const type = file.type || "";
  const extension = getFileExtension(file.name);

  if (type.startsWith("image/")) return "图片";
  if (["sh", "bash", "zsh", "py", "r", "js", "ts", "pl", "sbatch", "slurm"].includes(extension)) {
    return "脚本";
  }
  if (["log", "out", "err"].includes(extension)) return "日志";
  if (["csv", "tsv", "xls", "xlsx"].includes(extension)) return "表格";
  if (["pdf", "doc", "docx", "ppt", "pptx", "txt", "md"].includes(extension)) return "文档";
  if (["zip", "tar", "gz", "bz2", "xz", "7z"].includes(extension)) return "压缩包";
  return "其他";
}

function formatDateOnly(dateString) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(dateString));
}

function getRepositoryItems() {
  return getVisibleReports().flatMap((report) => {
    const task = getTask(report.taskId);
    const user = getUser(report.userId);
    return (report.attachments || []).map((attachment) => ({
      ...attachment,
      reportId: report.id,
      reportNote: report.note,
      reportCreatedAt: report.createdAt,
      dateLabel: formatDateOnly(report.createdAt),
      taskId: report.taskId,
      taskTitle: task?.title || "未知任务",
      userId: report.userId,
      userName: user?.name || "成员",
      status: report.status,
      progress: report.progress,
      tag: attachment.tag || "未标注",
      category: attachment.category || classifyAttachment(attachment),
    }));
  });
}

function getDriveFolderName() {
  return (elements.driveFolderName?.value || state.driveSync.folderName || DEFAULT_DRIVE_FOLDER).trim() || DEFAULT_DRIVE_FOLDER;
}

function safePathPart(value = "") {
  return String(value)
    .trim()
    .replace(/[\\/:*?"<>|#]+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 80) || "未命名";
}

function markdownCell(value = "") {
  return String(value).replaceAll("|", "\\|").replace(/\s+/g, " ").trim() || "-";
}

function getDriveArchiveFileName(date = new Date()) {
  return `课题组数据仓库-归档-${date.toISOString().slice(0, 10)}.md`;
}

function getTaskMarkdownPath(task, folderName) {
  return `${folderName}/任务/${statusText[task.status] || "未知状态"}/${safePathPart(task.title)}.md`;
}

function getAttachmentArchivePath(item, folderName) {
  return [
    folderName,
    "文件",
    safePathPart(item.category || "其他"),
    item.reportCreatedAt.slice(0, 10),
    safePathPart(item.tag || "未标注"),
    safePathPart(item.taskTitle || "未知任务"),
    safePathPart(item.name),
  ].join("/");
}

function buildDriveMarkdown(folderName = DEFAULT_DRIVE_FOLDER) {
  const createdAt = new Date();
  const items = getRepositoryItems().sort((a, b) => new Date(b.reportCreatedAt) - new Date(a.reportCreatedAt));
  const tasks = [...getVisibleTasks()].sort(
    (a, b) =>
      Number(taskNeedsGuidance(b)) - Number(taskNeedsGuidance(a)) ||
      new Date(a.due || a.createdAt) - new Date(b.due || b.createdAt),
  );
  const categoryGroups = items.reduce((groups, item) => {
    const key = item.category || "其他";
    groups[key] = groups[key] || [];
    groups[key].push(item);
    return groups;
  }, {});

  const taskRows = tasks.length
    ? tasks
        .map((task) => {
          const assignee = getUser(task.assigneeId);
          return [
            markdownCell(task.title),
            markdownCell(assignee?.name || "未分配"),
            markdownCell(statusText[task.status]),
            `${task.progress}%`,
            markdownCell(formatDate(task.due)),
            markdownCell(getTaskMarkdownPath(task, folderName)),
          ].join(" | ");
        })
        .join("\n")
    : "| - | - | - | - | - | - |";

  const taskDetails = tasks.length
    ? tasks
        .map((task) => {
          const assignee = getUser(task.assigneeId);
          const reports = getTaskReports(task.id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
          return [
            `### ${task.title}`,
            "",
            `- 保存路径：\`${getTaskMarkdownPath(task, folderName)}\``,
            `- 负责人：${assignee?.name || "未分配"}`,
            `- 状态：${statusText[task.status]}`,
            `- 进度：${task.progress}%`,
            `- 截止日期：${formatDate(task.due)}`,
            `- 优先级：${priorityText[task.priority] || "未设置"}`,
            `- 说明：${task.description || "暂无说明"}`,
            `- 最新提交：${reports[0] ? `${formatDateTime(reports[0].createdAt)}，${reports[0].progress}%：${reports[0].note}` : "暂无提交"}`,
          ].join("\n");
        })
        .join("\n\n")
    : "暂无任务。";

  const fileSections = Object.entries(categoryGroups).length
    ? Object.entries(categoryGroups)
        .sort(([a], [b]) => a.localeCompare(b, "zh-CN"))
        .map(([category, groupItems]) =>
          [
            `### ${category}`,
            "",
            "| 日期 | 标签 | 任务 | 提交人 | 文件 | 保存路径 |",
            "| --- | --- | --- | --- | --- | --- |",
            ...groupItems.map((item) =>
              [
                markdownCell(item.reportCreatedAt.slice(0, 10)),
                markdownCell(item.tag),
                markdownCell(item.taskTitle),
                markdownCell(item.userName),
                markdownCell(item.name),
                markdownCell(getAttachmentArchivePath(item, folderName)),
              ].join(" | "),
            ),
          ].join("\n"),
        )
        .join("\n\n")
    : "暂无附件。";

  return [
    "# 课题组数据仓库归档",
    "",
    `- 生成时间：${formatDateTime(createdAt.toISOString())}`,
    `- 网盘文件夹：${folderName}`,
    "- 自动周期：每 3 天",
    "- 任务保存：每个任务生成一个 `.md` 文件",
    "- 文件保存：按类型、日期、标签、任务分类",
    "",
    "## 任务 Markdown 文件",
    "",
    "| 任务 | 负责人 | 状态 | 进度 | 截止 | 保存路径 |",
    "| --- | --- | --- | --- | --- | --- |",
    taskRows,
    "",
    "## 任务详情",
    "",
    taskDetails,
    "",
    "## 文件分类",
    "",
    fileSections,
    "",
    "## 说明",
    "",
    "当前系统会通过后端上传任务 Markdown、附件文件和归档清单到 Google Drive。",
  ].join("\n");
}

function downloadMarkdown(content, filename) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function postDriveSnapshot() {
  if (!state.driveSync?.enabled || window.location.protocol === "file:" || !authToken) return null;

  try {
    const response = await fetch("/api/drive/snapshot", {
      method: "POST",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        folderName: getDriveFolderName(),
        state,
      }),
    });
    return response.ok ? response.json() : null;
  } catch {
    return null;
  }
}

async function uploadDriveArchive(archive, markdown) {
  if (window.location.protocol === "file:") {
    throw new Error("请通过部署后的服务访问页面，file:// 无法连接 Google Drive 后端。");
  }
  if (!authToken) {
    throw new Error("请先登录管理员账号。");
  }

  const response = await fetch("/api/drive/sync", {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      archive,
      folderName: archive.folderName,
      manifestName: archive.manifestName,
      markdown,
      state,
      automatic: archive.automatic,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || "Google Drive 同步失败。");
  }
  return response.json();
}

let driveSnapshotTimer = 0;

function queueDriveSnapshotUpload() {
  if (!state.driveSync?.enabled || window.location.protocol === "file:" || !authToken) return;
  window.clearTimeout(driveSnapshotTimer);
  driveSnapshotTimer = window.setTimeout(() => {
    postDriveSnapshot();
  }, 700);
}

async function refreshDriveAuthStatus() {
  if (!elements.driveAuthStatus) return;
  if (window.location.protocol === "file:") {
    elements.driveAuthStatus.textContent = "需后端服务";
    elements.driveAuthStatus.className = "pill blocked";
    elements.driveAuthHint.textContent = "请运行部署包里的 Node 服务后访问页面，直接打开 file:// 时不能连接 Google Drive。";
    elements.driveConnect.classList.remove("hidden");
    elements.driveDisconnect.classList.add("hidden");
    return;
  }

  try {
    const response = await fetch("/api/drive/status", { headers: getAuthHeaders() });
    const status = await response.json();
    const connected = Boolean(status.configured);
    elements.driveAuthStatus.textContent = connected
      ? status.authMode === "service_account"
        ? "服务账号已连接"
        : "Google 已连接"
      : status.oauthConfigured
        ? "等待登录"
        : "未配置网盘";
    elements.driveAuthStatus.className = `pill ${connected ? "done" : "blocked"}`;
    elements.driveAuthHint.textContent = connected
      ? "Google Drive 已可用，点击立即同步会上传任务 .md、归档清单和附件。"
      : status.oauthConfigured
        ? "已检测到 OAuth 配置，点击“连接 Google Drive”完成管理员授权。"
        : "还没填写 GOOGLE_CLIENT_ID 和 GOOGLE_CLIENT_SECRET；复制 .env.example 为 .env，填入 Google OAuth 凭据并重启服务。";
    elements.driveConnect.classList.toggle("hidden", connected);
    elements.driveDisconnect.classList.toggle("hidden", status.authMode !== "oauth");
  } catch {
    elements.driveAuthStatus.textContent = "后端未连接";
    elements.driveAuthStatus.className = "pill blocked";
    elements.driveAuthHint.textContent = "当前页面没有连到 server.js，Google Drive 登录和自动上传需要通过部署后的 Node 服务访问。";
    elements.driveConnect.classList.remove("hidden");
    elements.driveDisconnect.classList.add("hidden");
  }
}

async function recordDriveArchive({ automatic = false, download = false, upload = true } = {}) {
  const folderName = getDriveFolderName();
  const createdAt = new Date();
  const items = getRepositoryItems();
  const markdown = buildDriveMarkdown(folderName);
  const categoryCounts = items.reduce((counts, item) => {
    const key = item.category || "其他";
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
  const archive = {
    id: makeId("gdrive"),
    createdAt: createdAt.toISOString(),
    folderName,
    fileCount: items.length,
    taskCount: getVisibleTasks().length,
    manifestName: getDriveArchiveFileName(createdAt),
    automatic,
    categoryCounts,
    remoteStatus: upload ? "pending" : "local",
  };

  state.driveSync.folderName = folderName;
  state.driveSync.lastSyncAt = archive.createdAt;
  state.driveSync.updatedAt = archive.createdAt;
  state.driveSync.archives = [archive, ...(state.driveSync.archives || [])].slice(0, 8);
  saveState();

  if (download) {
    downloadMarkdown(markdown, archive.manifestName);
  }
  if (upload) {
    try {
      const result = await uploadDriveArchive(archive, markdown);
      archive.remoteStatus = "uploaded";
      archive.driveFolderId = result.folderId || "";
      archive.driveFileCount = result.fileCount || archive.fileCount;
      archive.taskFileCount = result.taskFileCount || archive.taskCount;
      archive.uploadedAt = result.uploadedAt || new Date().toISOString();
      state.driveSync.updatedAt = archive.uploadedAt;
    } catch (error) {
      archive.remoteStatus = "failed";
      archive.error = error.message || "Google Drive 同步失败。";
      state.driveSync.updatedAt = new Date().toISOString();
      if (!automatic) {
        window.alert(`Google Drive 同步失败：${archive.error}`);
      }
    }
    saveState();
    renderDriveSyncPanel();
  }
  return archive;
}

function maybeRunScheduledDriveSync() {
  if (!state.driveSync.enabled) return;
  if (!state.driveSync.lastSyncAt) {
    recordDriveArchive({ automatic: true });
    return;
  }

  const elapsed = Date.now() - new Date(state.driveSync.lastSyncAt).getTime();
  if (elapsed >= DRIVE_SYNC_INTERVAL_MS) {
    recordDriveArchive({ automatic: true });
  }
}

function getTaskReports(taskId) {
  return getVisibleReports().filter((report) => report.taskId === taskId);
}

function getTaskMessages(taskId) {
  return getVisibleMessages().filter((message) => message.taskId === taskId);
}

function getLatestGuidance(taskId) {
  return getTaskMessages(taskId)
    .filter((message) => message.role === "admin")
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
}

function taskNeedsGuidance(task) {
  if (!task || task.guidanceStatus === "resolved") return false;
  return task.guidanceStatus === "waiting" || task.status === "blocked" || task.status === "review";
}

function groupByDate(items) {
  return items.reduce((groups, item) => {
    const key = formatDateGroup(item.createdAt);
    groups[key] = groups[key] || [];
    groups[key].push(item);
    return groups;
  }, {});
}

function renderMetrics() {
  const publicUsers = state.users.filter((user) => user.role !== "superadmin");
  elements.metricTasks.textContent = state.tasks.filter((task) => task.status !== "done").length;
  elements.metricReports.textContent = state.reports.length;
  elements.metricMembers.textContent = publicUsers.length;
  if (elements.memberSummaryCount) {
    elements.memberSummaryCount.textContent = `${getVisibleUsers().filter((user) => user.role !== "superadmin").length} 人`;
  }
  if (elements.submissionSummaryCount) {
    elements.submissionSummaryCount.textContent = `${getVisibleReports().length} 条`;
  }
  if (elements.repositorySummaryCount) {
    elements.repositorySummaryCount.textContent = `${getRepositoryItems().length} 个文件`;
  }
  renderStartOverview();
}

function renderStartOverview() {
  if (!elements.startTaskList) return;

  const groups = state.groups.filter((group) => group.id !== DEFAULT_GROUP_ID);
  const visibleGroupIds = new Set(groups.map((group) => group.id));
  const tasks = state.tasks
    .filter((task) => visibleGroupIds.has(task.groupId || DEFAULT_GROUP_ID))
    .sort(
    (a, b) =>
      Number(taskNeedsGuidance(b)) - Number(taskNeedsGuidance(a)) ||
      Number(a.status === "done") - Number(b.status === "done") ||
      new Date(a.due || a.createdAt) - new Date(b.due || b.createdAt),
  );
  const reports = state.reports
    .filter((report) => visibleGroupIds.has(report.groupId || getTask(report.taskId)?.groupId || DEFAULT_GROUP_ID))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const averageProgress = tasks.length
    ? Math.round(tasks.reduce((sum, task) => sum + Number(task.progress || 0), 0) / tasks.length)
    : 0;
  const needsGuidance = tasks.filter(taskNeedsGuidance).length;

  elements.startAverageProgress.textContent = `${averageProgress}%`;
  elements.startNeedsGuidance.textContent = needsGuidance;
  elements.startTaskCount.textContent = `${groups.length} 组 · ${tasks.length} 项`;
  elements.startTaskList.innerHTML = groups.length
    ? groups
        .map((group) => {
      const groupTasks = tasks.filter((task) => (task.groupId || DEFAULT_GROUP_ID) === group.id);
      const groupTaskIds = new Set(groupTasks.map((task) => task.id));
      const groupReports = reports.filter(
        (report) => (report.groupId || getTask(report.taskId)?.groupId || DEFAULT_GROUP_ID) === group.id,
      );
      const groupAverage = groupTasks.length
        ? Math.round(groupTasks.reduce((sum, task) => sum + Number(task.progress || 0), 0) / groupTasks.length)
        : 0;
      const groupNeedsGuidance = groupTasks.filter(taskNeedsGuidance).length;

      return `
        <section class="start-group-card ${groupNeedsGuidance ? "needs-guidance" : ""}">
          <header class="start-group-head">
	            <div>
	              <small>课题组</small>
	              <strong>${escapeHtml(group.name)}</strong>
	              <p>负责人：${escapeHtml(formatGroupLeaders(group.id))}</p>
	              ${group.description ? `<p>${escapeHtml(group.description)}</p>` : ""}
	            </div>
            <div class="start-group-stats">
              <span><strong>${groupAverage}%</strong><small>平均进度</small></span>
              <span><strong>${groupNeedsGuidance}</strong><small>需处理</small></span>
            </div>
          </header>
          <div class="start-group-content">
            <div>
              <div class="start-list-title">
                <strong>任务</strong>
                <small>${groupTasks.length} 项</small>
              </div>
              <div class="start-task-list">
                ${
                  groupTasks.length
                    ? groupTasks
                        .slice(0, 4)
                        .map((task) => {
                          const assignee = getUser(task.assigneeId);
                          return `
                            <article class="start-task-row ${taskNeedsGuidance(task) ? "needs-guidance" : ""}">
                              <div>
                                <strong>${escapeHtml(task.title)}</strong>
                                <div class="submission-meta">
                                  <span class="pill">${escapeHtml(assignee?.name || "未分配")}</span>
                                  <span class="pill ${task.status}">${statusText[task.status]}</span>
                                  <span class="pill">截止 ${formatDate(task.due)}</span>
                                  ${taskNeedsGuidance(task) ? `<span class="pill blocked">需反馈</span>` : ""}
                                </div>
                              </div>
                              <div class="start-task-progress">
                                <small>${task.progress}%</small>
                                <div class="progress-track" aria-label="${escapeHtml(task.title)} 进度">
                                  <div class="progress-bar" style="width: ${task.progress}%"></div>
                                </div>
                              </div>
                            </article>
                          `;
                        })
                        .join("")
                    : createEmptyState("暂无任务", "该课题组还没有分配任务。")
                }
              </div>
            </div>
            <div>
              <div class="start-list-title">
                <strong>进程</strong>
                <small>最新提交</small>
              </div>
              <div class="start-process-list">
                ${
                  groupReports.length
                    ? groupReports
                        .filter((report) => groupTaskIds.has(report.taskId) || report.groupId === group.id)
                        .slice(0, 3)
                        .map((report) => {
                          const task = getTask(report.taskId);
                          const user = getUser(report.userId);
                          return `
                            <article class="start-process-row">
                              <span class="timeline-dot" aria-hidden="true"></span>
                              <div>
                                <strong>${escapeHtml(user?.name || "成员")} · ${statusText[report.status]}</strong>
                                <p>${escapeHtml(task?.title || "未知任务")}</p>
                                <small>${formatDateTime(report.createdAt)} · ${report.progress}%</small>
                              </div>
                            </article>
                          `;
                        })
                        .join("")
                    : createEmptyState("暂无进程", "该课题组还没有提交进度。")
                }
              </div>
            </div>
          </div>
        </section>
      `;
        })
        .join("")
    : createEmptyState("暂无正式课题组", "默认课题组已隐藏，创建正式课题组后会在这里显示进度。");
}

function populateAssignees() {
  const students = getVisibleStudents();
  elements.taskAssignee.innerHTML = students
    .map((user) => `<option value="${user.id}">${user.name} · ${user.topic}</option>`)
    .join("");
}

function populateAdminFilter() {
  const options = [
    '<option value="all">全部学员</option>',
    ...getVisibleStudents()
      .map((user) => `<option value="${user.id}">${user.name}</option>`),
  ];
  const previous = elements.adminFilter.value || "all";
  elements.adminFilter.innerHTML = options.join("");
  elements.adminFilter.value = [...elements.adminFilter.options].some((option) => option.value === previous)
    ? previous
    : "all";
}

function populateGroupSelects() {
  const activeGroups = state.groups;
  populateLoginGroups();
  if (elements.accountRequestGroup) {
    elements.accountRequestGroup.innerHTML = activeGroups
      .map((group) => `<option value="${group.id}">${escapeHtml(group.name)}</option>`)
      .join("");
  }
  if (elements.siteUserGroup) {
    elements.siteUserGroup.innerHTML = [
      '<option value="">全站账号</option>',
      ...activeGroups.map((group) => `<option value="${group.id}">${escapeHtml(group.name)}</option>`),
    ].join("");
  }
}

function getLoginGroupOptions() {
  return state.groups
    .filter((group) => group.id !== DEFAULT_GROUP_ID)
    .map((group) => ({ id: group.id, name: group.name }));
}

function getLoginUsersByGroup(groupId) {
  if (groupId === "special") {
    return state.users.filter(
      (user) => user.role === "superadmin" || (user.role !== "superadmin" && (user.groupId || DEFAULT_GROUP_ID) === DEFAULT_GROUP_ID),
    );
  }

  return state.users.filter((user) => user.role !== "superadmin" && (user.groupId || DEFAULT_GROUP_ID) === groupId);
}

function populateLoginGroups() {
  if (!elements.loginGroup || !elements.loginUser) return;

  const hasRememberedLogin = localStorage.getItem(LAST_LOGIN_READY_KEY) === "1";
  const savedGroupIdValue = hasRememberedLogin ? localStorage.getItem(LAST_LOGIN_GROUP_KEY) || "" : "";
  const savedGroupId = savedGroupIdValue === "site" || savedGroupIdValue === DEFAULT_GROUP_ID ? "special" : savedGroupIdValue;
  const previousUserId =
    currentUserId || elements.loginUser.value || (hasRememberedLogin ? localStorage.getItem(LAST_LOGIN_USER_KEY) || "" : "");
  const previousUser = getUser(previousUserId);
  const previousGroupId = previousUser
    ? previousUser.role === "superadmin" || (previousUser.groupId || DEFAULT_GROUP_ID) === DEFAULT_GROUP_ID
      ? "special"
      : previousUser.groupId
    : "";
  const groups = getLoginGroupOptions();
  const preferredGroupId = activeLoginGroupId || savedGroupId || previousGroupId;
  const hasPreferredFormalGroup = groups.some((group) => group.id === preferredGroupId);

  elements.loginGroup.innerHTML = groups
    .map((group) => `<option value="${group.id}">${escapeHtml(group.name)}</option>`)
    .join("");

  if (hasPreferredFormalGroup) {
    activeLoginGroupId = preferredGroupId;
    elements.loginGroup.value = preferredGroupId;
  } else if (preferredGroupId === "special") {
    activeLoginGroupId = "special";
    elements.loginGroup.value = "";
    elements.loginGroup.selectedIndex = -1;
  } else {
    activeLoginGroupId = "";
    elements.loginGroup.value = "";
    elements.loginGroup.selectedIndex = -1;
  }
  updateLoginSpecialEntries();
  populateLoginUsers();
}

function populateLoginUsers() {
  if (!elements.loginUser) return;
  const hasRememberedLogin = localStorage.getItem(LAST_LOGIN_READY_KEY) === "1";
  const previous = currentUserId || elements.loginUser.value || (hasRememberedLogin ? localStorage.getItem(LAST_LOGIN_USER_KEY) || "" : "");
  const selectedGroupId = activeLoginGroupId || elements.loginGroup?.value || "";
  if (!selectedGroupId) {
    elements.loginUser.innerHTML = "";
    elements.loginUser.value = "";
    elements.loginUser.disabled = true;
    return;
  }
  elements.loginUser.disabled = false;
  const users = [...getLoginUsersByGroup(selectedGroupId)].sort((a, b) => {
    const roleRank = { superadmin: 0, admin: 1, student: 2 };
    return (roleRank[a.role] || 9) - (roleRank[b.role] || 9) || a.name.localeCompare(b.name, "zh-CN");
  });

  if (!users.length) {
    const emptyText =
      selectedGroupId === "special" ? "特殊入口暂无可登录账号" : "当前课题组暂无可登录账号";
    elements.loginUser.innerHTML = `<option value="">${emptyText}</option>`;
    elements.loginUser.value = "";
    elements.loginUser.disabled = true;
    return;
  }
  elements.loginUser.disabled = false;

  elements.loginUser.innerHTML = users
    .map((user) => {
      const suffix = user.role === "superadmin" ? "全站账号" : getGroup(user.groupId)?.name || "默认课题组";
      return `<option value="${user.id}">${escapeHtml(user.name)} · ${getRoleLabel(user.role)} · ${escapeHtml(suffix)}</option>`;
    })
    .join("");
  elements.loginUser.value = users.some((user) => user.id === previous) ? previous : users[0]?.id || "";
}

function updateLoginSpecialEntries() {
  elements.loginSpecialEntries.forEach((button) => {
    button.classList.toggle("active", button.dataset.loginGroupEntry === activeLoginGroupId);
  });
}

function switchAuthMode(mode) {
  const isLogin = mode === "login";
  const isGroupRequest = mode === "group";
  const isAccountRequest = mode === "account";
  elements.loginTab.classList.toggle("active", isLogin);
  elements.groupRequestTab.classList.toggle("active", isGroupRequest);
  elements.accountRequestTab.classList.toggle("active", isAccountRequest);
  elements.loginTab.setAttribute("aria-selected", String(isLogin));
  elements.groupRequestTab.setAttribute("aria-selected", String(isGroupRequest));
  elements.accountRequestTab.setAttribute("aria-selected", String(isAccountRequest));
  elements.loginForm.classList.toggle("hidden", !isLogin);
  elements.groupRequestForm.classList.toggle("hidden", !isGroupRequest);
  elements.accountRequestForm.classList.toggle("hidden", !isAccountRequest);
}

function renderApp() {
  renderMetrics();
  populateGroupSelects();
  populateAssignees();
  populateAdminFilter();

  const user = getCurrentUser();
  if (!user) {
    elements.authView.classList.remove("hidden");
    elements.workspace.classList.add("hidden");
    elements.changePasswordButton.classList.add("hidden");
    elements.logoutButton.classList.add("hidden");
    elements.sessionChip.textContent = "未登录";
    return;
  }

  elements.authView.classList.add("hidden");
  elements.workspace.classList.remove("hidden");
  elements.changePasswordButton.classList.remove("hidden");
  elements.logoutButton.classList.remove("hidden");
  const roleLabel = user.role === "superadmin" ? "网站超级管理员" : user.role === "admin" ? "管理员" : "学员";
  const group = getGroup(user.groupId);
  elements.sessionChip.textContent = `${roleLabel} · ${user.name}`;
  elements.roleEyebrow.textContent =
    user.role === "superadmin" ? "Site Workspace" : user.role === "admin" ? "Admin Workspace" : "Student Workspace";
  elements.workspaceTitle.textContent =
    user.role === "superadmin" ? "全站管理" : user.role === "admin" ? `${group?.name || "课题组"}进度总览` : `${user.name}，欢迎回来`;
  elements.workspaceSubtitle.textContent =
    user.role === "superadmin"
      ? "审核课题组与账号申请，维护全站课题组和成员。"
      : user.role === "admin"
        ? "分配任务、查看提交、快速发现阻塞点。"
        : "查看老师分配的任务，提交阶段进展和需要反馈的问题。";
  elements.currentAvatar.textContent = user.name.slice(0, 1);
  elements.currentName.textContent = user.name;
  elements.currentTopic.textContent =
    user.role === "superadmin"
      ? "全站管理"
      : `${group?.name || "课题组"} · 负责人：${formatGroupLeaders(user.groupId || DEFAULT_GROUP_ID)}`;
  elements.superAdminPanel.classList.toggle("hidden", user.role !== "superadmin");
  elements.adminPanel.classList.toggle("hidden", user.role !== "admin");
  elements.studentPanel.classList.toggle("hidden", user.role !== "student");

  renderStats(user);
  renderTimeline(user);
  if (user.role === "superadmin") {
    renderSuperAdmin();
  } else if (user.role === "admin") {
    renderTeamProgress();
    renderAdminAccountRequests();
    renderMembers();
    renderAdminSubmissions();
    renderDataRepository();
  } else {
    renderStudentTasks();
  }
}

function renderStats(user) {
  const visibleTasks =
    user.role === "superadmin" || user.role === "admin" ? getVisibleTasks() : getVisibleTasks().filter((task) => task.assigneeId === user.id);
  const visibleReports =
    user.role === "superadmin" || user.role === "admin" ? getVisibleReports() : getVisibleReports().filter((report) => report.userId === user.id);
  const stats = [
    ["任务总数", visibleTasks.length],
    ["进行中", visibleTasks.filter((task) => task.status === "doing" || task.status === "review").length],
    ["阻塞", visibleTasks.filter((task) => task.status === "blocked").length],
    ["已提交", visibleReports.length],
  ];

  elements.statList.innerHTML = stats
    .map(
      ([label, value]) => `
        <div class="stat-item">
          <span>${label}</span>
          <strong>${value}</strong>
        </div>
      `,
    )
    .join("");
}

function renderTimeline(user) {
  const reports = [...getVisibleReports()]
    .filter((report) => user.role === "superadmin" || user.role === "admin" || report.userId === user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 4);

  if (!reports.length) {
    elements.timelineMini.innerHTML = "";
    return;
  }

  elements.timelineMini.innerHTML = reports
    .map((report) => {
      const task = getTask(report.taskId);
      const owner = getUser(report.userId);
      return `
        <div class="timeline-item">
          <span class="timeline-dot" aria-hidden="true"></span>
          <span>${formatDateTime(report.createdAt)} · ${owner?.name || "成员"} 提交 ${task?.title || "任务"}</span>
        </div>
      `;
    })
    .join("");
}

function createEmptyState(title, text) {
  return `
    <div class="empty-state">
      <strong>${title}</strong>
      <span>${text}</span>
    </div>
  `;
}

function renderTeamProgress() {
  if (!elements.teamProgressList) return;

  const students = getVisibleStudents();
  if (!students.length) {
    elements.teamProgressList.innerHTML = createEmptyState("暂无学员", "注册学员后会在这里显示任务进度。");
    return;
  }

  elements.teamProgressList.innerHTML = students
    .map((student) => {
      const tasks = state.tasks
        .filter((task) => task.assigneeId === student.id)
        .sort((a, b) => Number(taskNeedsGuidance(b)) - Number(taskNeedsGuidance(a)) || new Date(a.due) - new Date(b.due));
      const waitingTasks = tasks.filter(taskNeedsGuidance);
      const averageProgress = tasks.length
        ? Math.round(tasks.reduce((sum, task) => sum + Number(task.progress || 0), 0) / tasks.length)
        : 0;

      return `
        <section class="team-progress-card">
          <header>
            <div>
              <h4>${escapeHtml(student.name)}</h4>
              <p>${escapeHtml(student.topic)}</p>
            </div>
            <div class="submission-meta">
              <span class="pill">${tasks.length} 个任务</span>
              <span class="pill">${averageProgress}% 平均进度</span>
              ${waitingTasks.length ? `<span class="pill blocked">${waitingTasks.length} 个需处理</span>` : `<span class="pill done">暂无阻塞</span>`}
            </div>
          </header>
          ${
            tasks.length
              ? `<div class="team-task-list">
                  ${tasks
                    .map(
                      (task) => `
                        <article class="team-task-row ${taskNeedsGuidance(task) ? "needs-guidance" : ""}">
                          <div>
                            <strong>${escapeHtml(task.title)}</strong>
	                            <div class="submission-meta">
	                              <span class="pill ${task.status}">${statusText[task.status]}</span>
	                              <span class="pill">${task.progress}%</span>
	                              <span class="pill">截止 ${formatDate(task.due)}</span>
	                              ${taskNeedsGuidance(task) ? `<span class="pill blocked">需要解决</span>` : ""}
	                            </div>
	                          </div>
	                          <div class="team-task-progress">
	                            <label class="priority-editor">
	                              <span>优先级</span>
	                              <select data-task-priority="${task.id}" aria-label="修改 ${escapeHtml(task.title)} 优先级">
	                                ${Object.entries(priorityText)
                                      .map(
                                        ([value, label]) =>
                                          `<option value="${value}" ${task.priority === value ? "selected" : ""}>${label}</option>`,
                                      )
                                      .join("")}
	                              </select>
	                            </label>
	                            <div class="progress-track" aria-label="任务进度">
	                              <div class="progress-bar" style="width: ${task.progress}%"></div>
	                            </div>
	                            <button class="ghost-button" type="button" data-open-task="${task.id}">
	                              ${taskNeedsGuidance(task) ? "处理" : "查看"}
	                            </button>
	                            <button class="danger-button" type="button" data-delete-task="${task.id}">
	                              删除
	                            </button>
	                          </div>
                        </article>
                      `,
                    )
                    .join("")}
                </div>`
              : `<div class="empty-state"><strong>暂无任务</strong><span>给这位学员分配任务后会显示进度。</span></div>`
          }
        </section>
      `;
    })
	    .join("");
}

function updateTaskPriority(taskId, priority) {
  const user = getCurrentUser();
  const task = getTask(taskId);
  if (user?.role !== "admin" || !task || !priorityText[priority] || !belongsToCurrentGroup(task)) return;
  if (task.priority === priority) return;

  task.priority = priority;
  task.updatedAt = new Date().toISOString();
  if (!saveState()) return;
  renderTeamProgress();
  if (activeTaskWorkspaceId === task.id) {
    renderTaskWorkspace();
  }
}

function deleteTask(taskId) {
  const user = getCurrentUser();
  const task = getTask(taskId);
  if (user?.role !== "admin" || !task || !belongsToCurrentGroup(task)) return;
  if (!window.confirm(`确定删除任务「${task.title}」吗？相关提交、附件和任务空间记录也会一起删除。`)) return;

  const removedReportIds = state.reports.filter((report) => report.taskId === taskId).map((report) => report.id);
  const removedMessageIds = state.messages.filter((message) => message.taskId === taskId).map((message) => message.id);
  markDeletedIds("tasks", taskId);
  markDeletedIds("reports", removedReportIds);
  markDeletedIds("messages", removedMessageIds);
  state.tasks = state.tasks.filter((item) => item.id !== taskId);
  state.reports = state.reports.filter((report) => report.taskId !== taskId);
  state.messages = state.messages.filter((message) => message.taskId !== taskId);
  if (activeTaskWorkspaceId === taskId) {
    elements.taskWorkspaceDialog.close();
    activeTaskWorkspaceId = "";
  }
  saveState();
  renderApp();
}

function renderMembers() {
  if (!elements.memberList) return;

  const currentUser = getCurrentUser();
  const members = getVisibleUsers().filter((user) => user.role !== "superadmin");
  elements.memberList.innerHTML = members
    .map((user) => {
      const taskCount = getVisibleTasks().filter((task) => task.assigneeId === user.id).length;
      const reportCount = getVisibleReports().filter((report) => report.userId === user.id).length;
      const isCurrent = user.id === currentUser?.id;
      const lastAdmin =
        !isSuperAdmin(currentUser) &&
        user.role === "admin" &&
        members.filter((member) => member.role === "admin" && member.groupId === user.groupId).length === 1;
      const disabled = isCurrent || lastAdmin;
      const title = isCurrent ? "不能删除当前登录账号" : lastAdmin ? "至少保留一个管理员" : "删除账号";

      return `
        <article class="member-card">
          <div>
            <h4>${escapeHtml(user.name)}</h4>
            <p>${user.role === "admin" ? "管理员" : "学员"} · ${escapeHtml(user.topic)}</p>
            <div class="submission-meta">
              <span class="pill">${taskCount} 个任务</span>
              <span class="pill">${reportCount} 次提交</span>
            </div>
          </div>
          <div class="member-actions">
            <button class="ghost-button" type="button" data-reset-password="${user.id}">
              重置密码
            </button>
            <button class="danger-button" type="button" data-delete-user="${user.id}" ${disabled ? "disabled" : ""} title="${title}">
              删除
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

function canResetUserPassword(user, actor = getCurrentUser()) {
  if (!user || !actor) return false;
  if (isSuperAdmin(actor)) return true;
  return actor.role === "admin" && user.role !== "superadmin" && user.groupId === actor.groupId;
}

function resetUserPassword(userId) {
  const user = getUser(userId);
  if (!canResetUserPassword(user)) return;

  openPasswordDialog(userId, { requireCurrent: false });
}

function openPasswordDialog(userId, { requireCurrent = false } = {}) {
  const user = getUser(userId);
  const actor = getCurrentUser();
  if (!user || !actor) return;
  if (requireCurrent && user.id !== actor.id) return;
  if (!requireCurrent && !canResetUserPassword(user, actor)) return;

  passwordDialogUserId = user.id;
  passwordDialogRequiresCurrent = requireCurrent;
  elements.passwordDialogTitle.textContent = requireCurrent ? "修改我的密码" : `重置 ${user.name} 的密码`;
  elements.passwordDialogHint.textContent = requireCurrent
    ? `请先输入原密码。${PASSWORD_RULE_TEXT}`
    : `将直接改写 ${user.name} 的登录密码。${PASSWORD_RULE_TEXT}`;
  elements.currentPasswordRow.classList.toggle("hidden", !requireCurrent);
  elements.currentPasswordInput.required = requireCurrent;
  elements.passwordForm.reset();
  elements.passwordDialog.showModal();
  window.setTimeout(() => {
    (requireCurrent ? elements.currentPasswordInput : elements.newPasswordInput).focus();
  }, 0);
}

function closePasswordDialog() {
  elements.passwordDialog.close();
  passwordDialogUserId = "";
  passwordDialogRequiresCurrent = false;
  elements.passwordForm.reset();
}

async function handlePasswordSubmit(event) {
  event.preventDefault();
  const user = getUser(passwordDialogUserId);
  if (!user) return;
  if (!passwordDialogRequiresCurrent && !canResetUserPassword(user)) return;

  const nextPassword = elements.newPasswordInput.value;
  if (nextPassword !== elements.confirmPasswordInput.value) {
    window.alert("两次输入的新密码不一致。");
    return;
  }
  if (!validatePassword(nextPassword)) {
    window.alert(PASSWORD_RULE_TEXT);
    return;
  }

  if (canUseServerState() && authToken) {
    try {
      const response = await fetch("/api/password", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          userId: user.id,
          currentPassword: passwordDialogRequiresCurrent ? elements.currentPasswordInput.value : "",
          nextPassword,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "密码修改失败。");
      if (data.token) setAuthToken(data.token);
      if (data.state) state = normalizeState(data.state);
      serverStateScope = `auth:${currentUserId || user.id}`;
      rememberServerUpdatedAt(data.updatedAt);
      persistLocalState();
      const wasOwnPasswordChange = passwordDialogRequiresCurrent;
      closePasswordDialog();
      renderApp();
      window.alert(wasOwnPasswordChange ? "密码已修改，请使用新密码登录。" : `${user.name} 的密码已重置。`);
      return;
    } catch (error) {
      window.alert(error.message || "密码修改失败。");
      return;
    }
  }

  if (passwordDialogRequiresCurrent && elements.currentPasswordInput.value !== user.password) {
    window.alert("原密码不正确。");
    return;
  }

  user.password = nextPassword;
  user.updatedAt = new Date().toISOString();
  if (!saveState()) return;
  const wasOwnPasswordChange = passwordDialogRequiresCurrent;
  closePasswordDialog();
  renderApp();
  window.alert(wasOwnPasswordChange ? "密码已修改，请使用新密码登录。" : `${user.name} 的密码已重置。`);
}

function deleteUser(userId) {
  const user = getUser(userId);
  const currentUser = getCurrentUser();
  if (!user || user.id === currentUser?.id) return;
  if (user.role === "superadmin" && state.users.filter((member) => member.role === "superadmin").length === 1) return;
  if (
    !isSuperAdmin(currentUser) &&
    user.role === "admin" &&
    state.users.filter((member) => member.role === "admin" && member.groupId === user.groupId).length === 1
  ) {
    return;
  }
  if (!isSuperAdmin(currentUser) && user.groupId !== currentUser?.groupId) return;

  const confirmed = window.confirm(`确定删除 ${user.name} 吗？相关任务和提交记录也会一起移除。`);
  if (!confirmed) return;

  const removedTaskIds = state.tasks
    .filter((task) => task.assigneeId === userId)
    .map((task) => task.id);
  const removedReportIds = state.reports
    .filter((report) => report.userId === userId || removedTaskIds.includes(report.taskId))
    .map((report) => report.id);
  const removedMessageIds = state.messages
    .filter((message) => message.userId === userId || removedTaskIds.includes(message.taskId))
    .map((message) => message.id);
  markDeletedIds("users", userId);
  markDeletedIds("tasks", removedTaskIds);
  markDeletedIds("reports", removedReportIds);
  markDeletedIds("messages", removedMessageIds);
  state.users = state.users.filter((member) => member.id !== userId);
  state.tasks = state.tasks.filter((task) => task.assigneeId !== userId);
  state.reports = state.reports.filter(
    (report) => report.userId !== userId && !removedTaskIds.includes(report.taskId),
  );
  state.messages = state.messages.filter(
    (message) => message.userId !== userId && !removedTaskIds.includes(message.taskId),
  );
  state.accountRequests = state.accountRequests.filter(
    (request) => normalizeUsername(request.username) !== normalizeUsername(user.username),
  );
  if (elements.adminFilter.value === userId) {
    elements.adminFilter.value = "all";
  }
  saveState();
  renderApp();
}

function renderSuperAdmin() {
  const pendingGroupRequests = state.groupRequests.filter((request) => request.status === "pending");
  const pendingAccountRequests = state.accountRequests.filter((request) => request.status === "pending");
  elements.pendingSummaryCount.textContent = `${pendingGroupRequests.length + pendingAccountRequests.length} 个`;
  elements.groupSummaryCount.textContent = `${state.groups.length} 个`;
  elements.siteUserSummaryCount.textContent = `${state.users.length} 人`;

  renderPendingGroupRequests(pendingGroupRequests);
  renderPendingAccountRequests(pendingAccountRequests);
  renderGroupList();
  renderGroupedAccounts();
}

function renderPendingGroupRequests(requests) {
  if (!requests.length) {
    elements.groupRequestList.innerHTML = createEmptyState("暂无课题组申请", "新课题组提交申请后会显示在这里。");
    return;
  }

  elements.groupRequestList.innerHTML = requests
    .map(
      (request) => `
        <article class="member-card">
          <div>
            <h4>${escapeHtml(request.groupName)}</h4>
            <p>负责人：${escapeHtml(request.applicantName)} · 管理员账号：${escapeHtml(request.username)}</p>
            <div class="submission-meta">
              <span class="pill">${formatDateTime(request.createdAt)}</span>
              <span class="pill">课题组申请</span>
            </div>
            ${request.note ? `<p>${escapeHtml(request.note)}</p>` : ""}
          </div>
          <div class="task-actions">
            <button class="ghost-button" type="button" data-approve-group-request="${request.id}">通过</button>
            <button class="danger-button" type="button" data-reject-group-request="${request.id}">拒绝</button>
          </div>
        </article>
      `,
    )
    .join("");
}

function renderPendingAccountRequests(requests, target = elements.accountRequestList) {
  if (!target) return;
  if (!requests.length) {
    target.innerHTML = createEmptyState("暂无账号申请", "成员提交个人账号申请后会显示在这里。");
    return;
  }

  target.innerHTML = requests
    .map((request) => {
      const group = getGroup(request.groupId);
      return `
        <article class="member-card">
          <div>
            <h4>${escapeHtml(request.name)}</h4>
            <p>${getRoleLabel(request.role)} · ${escapeHtml(group?.name || "未知课题组")} · 账号：${escapeHtml(request.username)}</p>
            <div class="submission-meta">
              <span class="pill">${formatDateTime(request.createdAt)}</span>
              <span class="pill">个人账号申请</span>
              <span class="pill">${escapeHtml(request.topic || "未填写方向")}</span>
            </div>
            ${request.note ? `<p>${escapeHtml(request.note)}</p>` : ""}
          </div>
          <div class="task-actions">
            <button class="ghost-button" type="button" data-approve-account-request="${request.id}">通过</button>
            <button class="danger-button" type="button" data-reject-account-request="${request.id}">拒绝</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderAdminAccountRequests() {
  if (!elements.adminAccountRequestList || !elements.adminAccountRequestSummaryCount) return;
  const groupId = getCurrentGroupId();
  const requests = state.accountRequests.filter(
    (request) => request.status === "pending" && (request.groupId || DEFAULT_GROUP_ID) === groupId,
  );
  elements.adminAccountRequestSummaryCount.textContent = `${requests.length} 个`;
  renderPendingAccountRequests(requests, elements.adminAccountRequestList);
}

function renderGroupList() {
  elements.groupList.innerHTML = state.groups
    .map((group) => {
      const users = state.users.filter((user) => user.groupId === group.id);
      const tasks = state.tasks.filter((task) => task.groupId === group.id);
      const reports = state.reports.filter((report) => report.groupId === group.id);
      const disabled = group.id === DEFAULT_GROUP_ID;
      return `
        <article class="member-card">
	          <div>
	            <h4>${escapeHtml(group.name)}</h4>
	            <p>负责人：${escapeHtml(formatGroupLeaders(group.id))}</p>
	            <p>${escapeHtml(group.description || "暂无备注")}</p>
	            <div class="submission-meta">
              <span class="pill">${users.length} 个账号</span>
              <span class="pill">${tasks.length} 个任务</span>
              <span class="pill">${reports.length} 次提交</span>
            </div>
          </div>
          <button class="danger-button" type="button" data-delete-group="${group.id}" ${disabled ? "disabled" : ""}>
            删除
          </button>
        </article>
      `;
    })
    .join("");
}

function renderGroupedAccounts() {
  const siteAdmins = state.users.filter((user) => user.role === "superadmin");
  const groupRows = [
    {
      id: "site",
      name: "全站账号",
      description: "网站超级管理员，不属于具体课题组。",
      users: siteAdmins,
      taskCount: 0,
      reportCount: 0,
    },
    ...state.groups.map((group) => ({
      ...group,
      users: state.users.filter((user) => user.groupId === group.id),
      taskCount: state.tasks.filter((task) => task.groupId === group.id).length,
      reportCount: state.reports.filter((report) => report.groupId === group.id).length,
    })),
  ];

  elements.siteUserList.innerHTML = groupRows
    .map(
      (group) => `
        <details class="nested-table" open>
          <summary>
            <span>
              <small>${group.id === "site" ? "Site" : "Project"}</small>
              ${escapeHtml(group.name)}
            </span>
            <strong>${group.users.length} 个账号</strong>
          </summary>
          <div class="nested-table-meta">
            <span>${escapeHtml(group.description || "暂无备注")}</span>
            <span>${group.taskCount} 个任务</span>
            <span>${group.reportCount} 次提交</span>
          </div>
          <div class="nested-account-list">
            ${
              group.users.length
                ? group.users
                    .map((user) => {
                      const taskCount = state.tasks.filter((task) => task.assigneeId === user.id).length;
                      const reportCount = state.reports.filter((report) => report.userId === user.id).length;
                      const protectedOnlyAdmin =
                        user.role === "superadmin"
                          ? state.users.filter((member) => member.role === "superadmin").length === 1
                          : !isSuperAdmin(getCurrentUser()) &&
                            user.role === "admin" &&
                            state.users.filter((member) => member.role === "admin" && member.groupId === user.groupId).length === 1;
                      const isCurrent = user.id === currentUserId;
                      return `
                        <article class="member-card compact-member">
                          <div>
                            <h4>${escapeHtml(user.name)}</h4>
                            <p>${getRoleLabel(user.role)} · ${escapeHtml(user.topic)}</p>
                            <div class="credential-grid">
                              <span>账号 <code>${escapeHtml(user.username || "未设置账号")}</code></span>
                              <span>密码 <code>已加密保存，可重置</code></span>
                            </div>
                            <div class="submission-meta">
                              <span class="pill">${taskCount} 个任务</span>
                              <span class="pill">${reportCount} 次提交</span>
                            </div>
                          </div>
                          <div class="member-actions">
                            <button class="ghost-button" type="button" data-reset-password="${user.id}">
                              重置密码
                            </button>
                            <button class="danger-button" type="button" data-delete-user="${user.id}" ${isCurrent || protectedOnlyAdmin ? "disabled" : ""}>
                              删除
                            </button>
                          </div>
                        </article>
                      `;
                    })
                    .join("")
                : createEmptyState("暂无账号", "可在上方直接加入账号，或审核账号申请。")
            }
          </div>
        </details>
      `,
    )
    .join("");
}

function renderAttachmentPreview(attachment) {
  const dataHref = safeDataHref(attachment.dataUrl);
  if (isImageAttachment(attachment) && dataHref) {
    return `<span class="attachment-thumb"><img src="${dataHref}" alt="${escapeHtml(attachment.name)}" /></span>`;
  }

  const category = attachment.category || classifyAttachment(attachment);
  return `<span class="attachment-icon" aria-hidden="true">${escapeHtml(category.slice(0, 2))}</span>`;
}

function renderAttachments(attachments = []) {
  if (!attachments.length) return "";

  return `
    <div class="attachment-list">
      ${attachments
        .map((attachment) => {
          const name = escapeHtml(attachment.name);
          const category = attachment.category || classifyAttachment(attachment);
          const tag = attachment.tag || DEFAULT_ATTACHMENT_TAGS[0];
          const dataHref = safeDataHref(attachment.dataUrl);
          return `
            <article class="attachment-card">
              ${renderAttachmentPreview(attachment)}
              <div>
                ${
                  dataHref
                    ? `<a href="${dataHref}" download="${name}">${name}</a>`
                    : `<strong>${name}</strong>`
                }
                <small>${escapeHtml(attachment.type || "文件")} · ${formatFileSize(attachment.size)}</small>
                <div class="submission-meta">
                  <span class="pill">${escapeHtml(category)}</span>
                  <span class="pill">${escapeHtml(tag)}</span>
                </div>
              </div>
            </article>
          `;
        })
        .join("")}
    </div>
  `;
}

function getFileKey(file) {
  return [file.name, file.size, file.lastModified || 0].join("::");
}

function getReportFileTag(entry) {
  if (entry.tag !== "custom") return entry.tag;
  return entry.customTag.trim() || "自定义标签";
}

function renderTagOptions(selectedTag) {
  return [
    ...DEFAULT_ATTACHMENT_TAGS.map(
      (tag) => `<option value="${escapeHtml(tag)}" ${selectedTag === tag ? "selected" : ""}>${escapeHtml(tag)}</option>`,
    ),
    `<option value="custom" ${selectedTag === "custom" ? "selected" : ""}>自定义标签</option>`,
  ].join("");
}

function addReportFiles(files) {
  const nextFiles = [...selectedReportFiles];
  const existingKeys = new Set(nextFiles.map((entry) => getFileKey(entry.file)));

  files.forEach((file) => {
    const key = getFileKey(file);
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      nextFiles.push({
        id: makeId("file"),
        file,
        tag: DEFAULT_ATTACHMENT_TAGS[0],
        customTag: "",
      });
    }
  });

  if (!validateAttachments(nextFiles.map((entry) => entry.file))) {
    return false;
  }

  selectedReportFiles = nextFiles;
  return true;
}

function renderSelectedAttachments() {
  elements.reportAttachmentList.innerHTML = selectedReportFiles.length
    ? selectedReportFiles
        .map((entry, index) => {
          const file = entry.file;
          const tag = getReportFileTag(entry);
          const preview = {
            name: file.name,
            type: file.type,
            size: file.size,
            tag,
            category: classifyAttachment(file),
            dataUrl: "",
          };
          const name = escapeHtml(file.name);
          return `
            <article class="attachment-card selected-file">
              ${renderAttachmentPreview(preview)}
              <div>
                <strong>${name}</strong>
                <small>${escapeHtml(file.type || "文件")} · ${formatFileSize(file.size)}</small>
                <div class="submission-meta">
                  <span class="pill">${escapeHtml(preview.category)}</span>
                  <span class="pill">${escapeHtml(tag)}</span>
                </div>
              </div>
              <div class="file-tag-controls">
                <label class="file-tag-select">
                  <span>类型</span>
                  <select data-report-file-tag="${index}">
                    ${renderTagOptions(entry.tag)}
                  </select>
                </label>
                ${
                  entry.tag === "custom"
                    ? `<label class="file-custom-tag">
                        <span>自定义标签</span>
                        <input data-report-file-custom-tag="${index}" type="text" value="${escapeHtml(entry.customTag)}" placeholder="非必须填写" />
                      </label>`
                    : ""
                }
              </div>
              <button class="icon-button attachment-remove" type="button" data-remove-report-file="${index}" title="移除附件" aria-label="移除 ${name}">
                <span aria-hidden="true">×</span>
              </button>
            </article>
          `;
        })
        .join("")
    : "";
}

function syncAttachmentTagInput() {
  renderSelectedAttachments();
}

function showAttachmentTagPicker() {
  if (!selectedReportFiles.length) return;

  window.setTimeout(() => {
    const tagSelect = elements.reportAttachmentList.querySelector(
      `[data-report-file-tag="${selectedReportFiles.length - 1}"]`,
    );
    if (!tagSelect) return;
    tagSelect.focus({ preventScroll: true });
    if (typeof tagSelect.showPicker === "function") {
      try {
        tagSelect.showPicker();
      } catch {
        // Some browsers only allow showPicker during a direct user gesture.
      }
    }
  }, 0);
}

function validateAttachmentTags() {
  const missingIndex = selectedReportFiles.findIndex((entry) => entry.tag === "custom" && !entry.customTag.trim());
  if (missingIndex < 0) return true;

  const input = elements.reportAttachmentList.querySelector(`[data-report-file-custom-tag="${missingIndex}"]`);
  if (input) {
    input.setCustomValidity("请输入这个文件的自定义标签。");
    input.reportValidity();
    input.focus();
    input.setCustomValidity("");
  }
  return false;
}

function validateAttachments(files) {
  const oversized = files.find((file) => file.size > MAX_ATTACHMENT_SIZE);

  if (oversized) {
    window.alert(`${oversized.name} 超过 20 MB。请先上传较小文件。`);
    return false;
  }
  return true;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(reader.result));
    reader.addEventListener("error", reject);
    reader.readAsDataURL(file);
  });
}

async function readAttachments(fileEntries) {
  if (!fileEntries.length) return [];
  const files = fileEntries.map((entry) => entry.file);
  if (!validateAttachments(files)) return null;

  return Promise.all(
    fileEntries.map(async (entry) => {
      const file = entry.file;
      return {
        id: makeId("a"),
        name: file.name,
        type: file.type || "application/octet-stream",
        size: file.size,
        tag: getReportFileTag(entry),
        category: classifyAttachment(file),
        dataUrl: await readFileAsDataUrl(file),
      };
    }),
  );
}

function renderAdminSubmissions() {
  const filter = elements.adminFilter.value || "all";
  const reports = [...getVisibleReports()]
    .filter((report) => filter === "all" || report.userId === filter)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  if (!reports.length) {
    elements.adminSubmissions.innerHTML = createEmptyState("还没有提交", "学员提交进度后会显示在这里。");
    elements.submissionPagination.innerHTML = "";
    return;
  }

  const pageCount = Math.max(1, Math.ceil(reports.length / SUBMISSIONS_PER_PAGE));
  submissionPage = Math.min(submissionPage, pageCount);
  const start = (submissionPage - 1) * SUBMISSIONS_PER_PAGE;
  const pageReports = reports.slice(start, start + SUBMISSIONS_PER_PAGE);
  const groupedReports = groupByDate(pageReports);
  elements.adminSubmissions.innerHTML = Object.entries(groupedReports)
    .map(
      ([dateLabel, dateReports]) => `
        <section class="submission-date-group">
          <div class="date-heading">${dateLabel}</div>
          ${dateReports
            .map((report) => {
              const task = getTask(report.taskId);
              const user = getUser(report.userId);
              const needsGuidance = taskNeedsGuidance(task);
              return `
                <article class="submission-card">
                  <header>
                    <div>
                      <h4>${escapeHtml(task?.title || "未知任务")}</h4>
                      <div class="submission-meta">
                        <span class="pill">${escapeHtml(user?.name || "成员")}</span>
                        <span class="pill ${report.status}">${statusText[report.status]}</span>
                        <span class="pill">${report.progress}%</span>
                        <span class="pill">${formatDateTime(report.createdAt)}</span>
                        ${(report.attachments || []).length ? `<span class="pill">${report.attachments.length} 个附件</span>` : ""}
                        ${needsGuidance ? `<span class="pill blocked">待老师处理</span>` : ""}
                      </div>
                    </div>
                    ${
                      task
                        ? `<button class="ghost-button" type="button" data-open-task="${task.id}">
                            进入任务
                          </button>`
                        : ""
                    }
                  </header>
                  ${needsGuidance ? `<div class="guidance-card">学生当前状态需要反馈，可以进入任务空间给出解决提示。</div>` : ""}
                  <p>${escapeHtml(report.note)}</p>
                  ${safeExternalHref(report.link) ? `<p><a href="${safeExternalHref(report.link)}" target="_blank" rel="noreferrer">查看材料链接</a></p>` : ""}
                  ${renderAttachments(report.attachments || [])}
                </article>
              `;
            })
            .join("")}
        </section>
      `,
    )
    .join("");
  elements.submissionPagination.innerHTML =
    pageCount > 1
      ? Array.from(
          { length: pageCount },
          (_, index) => `
            <button class="page-button ${submissionPage === index + 1 ? "active" : ""}" type="button" data-submission-page="${index + 1}">
              ${index + 1}
            </button>
          `,
        ).join("")
      : "";
}

function setFilterOptions(select, options, allLabel) {
  const previous = select.value || "all";
  select.innerHTML = [
    `<option value="all">${allLabel}</option>`,
    ...options.map((option) => `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`),
  ].join("");
  select.value = [...select.options].some((option) => option.value === previous) ? previous : "all";
}

function renderRepositoryFilters(items) {
  const taskOptions = [...new Map(items.map((item) => [item.taskId, item.taskTitle])).entries()].map(
    ([value, label]) => ({ value, label }),
  );
  const typeOptions = [...new Set(items.map((item) => item.category))].sort().map((type) => ({
    value: type,
    label: type,
  }));
  const dateOptions = [...new Set(items.map((item) => item.dateLabel))].sort().reverse().map((date) => ({
    value: date,
    label: date,
  }));
  const tagOptions = [...new Set(items.map((item) => item.tag))].sort().map((tag) => ({
    value: tag,
    label: tag,
  }));

  setFilterOptions(elements.repoTaskFilter, taskOptions, "全部任务");
  setFilterOptions(elements.repoTypeFilter, typeOptions, "全部类型");
  setFilterOptions(elements.repoDateFilter, dateOptions, "全部日期");
  setFilterOptions(elements.repoTagFilter, tagOptions, "全部标签");
}

function renderDriveSyncPanel(items = getRepositoryItems()) {
  if (!elements.driveSyncEnabled) return;

  const sync = state.driveSync;
  const lastSyncDate = sync.lastSyncAt ? new Date(sync.lastSyncAt) : null;
  const nextSyncDate = lastSyncDate ? new Date(lastSyncDate.getTime() + DRIVE_SYNC_INTERVAL_MS) : null;
  const categoryText = items.length
    ? Object.entries(
        items.reduce((counts, item) => {
          const key = item.category || "其他";
          counts[key] = (counts[key] || 0) + 1;
          return counts;
        }, {}),
      )
        .map(([category, count]) => `${category} ${count}`)
        .join(" · ")
    : "暂无附件";

  elements.driveSyncEnabled.checked = sync.enabled;
  if (document.activeElement !== elements.driveFolderName) {
    elements.driveFolderName.value = sync.folderName || DEFAULT_DRIVE_FOLDER;
  }
  elements.driveSyncFileCount.textContent = items.length;
  elements.driveLastSync.textContent = sync.lastSyncAt ? formatDateTime(sync.lastSyncAt) : "未同步";
  elements.driveNextSync.textContent = !sync.enabled
    ? "未开启"
    : nextSyncDate
      ? formatDateTime(nextSyncDate.toISOString())
      : "待首次";
  elements.driveSyncStatus.textContent = sync.enabled ? "分类 .md 每 3 天" : "未开启";
  elements.driveSyncStatus.className = `pill ${sync.enabled ? "done" : ""}`;
  elements.driveSyncHistory.innerHTML = `
    <div class="drive-sync-paths">
      <span>任务：${escapeHtml(sync.folderName || DEFAULT_DRIVE_FOLDER)}/任务/状态/任务名.md</span>
      <span>文件：${escapeHtml(sync.folderName || DEFAULT_DRIVE_FOLDER)}/文件/类型/日期/标签/任务/文件名</span>
    </div>
    ${
      sync.archives.length
        ? sync.archives
            .map(
              (archive) => `
                <article class="drive-sync-log">
                  <div>
                    <strong>${archive.automatic ? "自动归档" : "手动归档"} · ${escapeHtml(archive.manifestName)}</strong>
                    <small>${formatDateTime(archive.createdAt)} · ${archive.taskCount} 个任务 · ${archive.fileCount} 个文件 · ${escapeHtml(archive.remoteStatus === "uploaded" ? "已上传网盘" : archive.remoteStatus === "failed" ? "网盘失败" : archive.remoteStatus === "pending" ? "等待上传" : "本地记录")}</small>
                    <small>${escapeHtml(Object.entries(archive.categoryCounts || {}).map(([category, count]) => `${category} ${count}`).join(" · ") || "暂无附件")}</small>
                    ${archive.error ? `<small>${escapeHtml(archive.error)}</small>` : ""}
                  </div>
                </article>
              `,
            )
            .join("")
        : `<div class="drive-sync-log"><small>还没有归档记录。开启后会生成任务 .md 和分类文件清单。</small></div>`
    }
    <div class="drive-sync-log"><small>当前分类：${escapeHtml(categoryText)}</small></div>
  `;
  refreshDriveAuthStatus();
}

function renderDataRepository() {
  if (!elements.dataRepository) return;

  maybeRunScheduledDriveSync();
  const items = getRepositoryItems().sort((a, b) => new Date(b.reportCreatedAt) - new Date(a.reportCreatedAt));
  renderRepositoryFilters(items);
  renderDriveSyncPanel(items);

  const taskFilter = elements.repoTaskFilter.value || "all";
  const typeFilter = elements.repoTypeFilter.value || "all";
  const dateFilter = elements.repoDateFilter.value || "all";
  const tagFilter = elements.repoTagFilter.value || "all";
  const filteredItems = items.filter(
    (item) =>
      (taskFilter === "all" || item.taskId === taskFilter) &&
      (typeFilter === "all" || item.category === typeFilter) &&
      (dateFilter === "all" || item.dateLabel === dateFilter) &&
      (tagFilter === "all" || item.tag === tagFilter),
  );

  if (!filteredItems.length) {
    elements.dataRepository.innerHTML = createEmptyState("暂无附件", "学员提交图片、文档或脚本后会进入数据仓库。");
    return;
  }

  const groupedByTask = filteredItems.reduce((groups, item) => {
    groups[item.taskId] = groups[item.taskId] || {
      title: item.taskTitle,
      items: [],
    };
    groups[item.taskId].items.push(item);
    return groups;
  }, {});

  elements.dataRepository.innerHTML = Object.values(groupedByTask)
    .map(
      (group) => `
        <section class="repository-group">
          <div class="date-heading">${escapeHtml(group.title)}</div>
          <div class="repository-files">
            ${group.items
              .map(
                (item) => `
                  <article class="repository-file-card">
                    ${renderAttachmentPreview(item)}
                    <div>
                      <h4>${escapeHtml(item.name)}</h4>
                      <div class="submission-meta">
                        <span class="pill">${escapeHtml(item.category)}</span>
                        <span class="pill">${escapeHtml(item.tag)}</span>
                        <span class="pill">${escapeHtml(item.dateLabel)}</span>
                        <span class="pill">${escapeHtml(item.userName)}</span>
                      </div>
                      <p>${escapeHtml(item.reportNote || "暂无说明")}</p>
                    </div>
	                    <div class="repository-file-actions">
	                      ${
	                        safeDataHref(item.dataUrl)
	                          ? `<a class="ghost-button" href="${safeDataHref(item.dataUrl)}" download="${escapeHtml(item.name)}">查看</a>`
	                          : `<span class="ghost-button disabled">不可预览</span>`
	                      }
	                      <button class="danger-button" type="button" data-delete-attachment="${item.reportId}:${item.id}">
	                        删除
	                      </button>
	                    </div>
	                  </article>
                `,
              )
              .join("")}
          </div>
        </section>
      `,
    )
	    .join("");
}

function deleteAttachmentFromReport(reportId, attachmentId) {
  const user = getCurrentUser();
  const report = state.reports.find((item) => item.id === reportId);
  if (user?.role !== "admin" || !report || !belongsToCurrentGroup(report)) return;
  const attachment = (report.attachments || []).find((item) => item.id === attachmentId);
  if (!attachment) return;
  if (!window.confirm(`确定删除文件「${attachment.name}」吗？提交记录会保留，只移除这个附件。`)) return;

  report.attachments = (report.attachments || []).filter((item) => item.id !== attachmentId);
  report.updatedAt = new Date().toISOString();
  saveState();
  renderDataRepository();
  renderAdminSubmissions();
  if (activeTaskWorkspaceId === report.taskId) {
    renderTaskWorkspace();
  }
}

function renderStudentTasks() {
  const user = getCurrentUser();
  const tasks = getVisibleTasks()
    .filter((task) => task.assigneeId === user.id)
    .filter((task) => currentFilter === "all" || task.status === currentFilter)
    .sort((a, b) => new Date(a.due) - new Date(b.due));

  if (!tasks.length) {
    elements.studentTasks.innerHTML = createEmptyState("暂无匹配任务", "可以切换筛选，或等待管理员分配新任务。");
    return;
  }

  elements.studentTasks.innerHTML = tasks
    .map((task) => {
      const reports = getVisibleReports()
        .filter((report) => report.taskId === task.id)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      const latest = reports[0];
      const latestGuidance = task.guidanceStatus === "resolved" ? getLatestGuidance(task.id) : null;
      return `
        <article class="task-card">
          <header>
            <div>
              <h4>${escapeHtml(task.title)}</h4>
              <div class="task-meta">
                <span class="pill ${task.priority}">${priorityText[task.priority]}</span>
                <span class="pill ${task.status}">${statusText[task.status]}</span>
                <span class="pill">截止 ${formatDate(task.due)}</span>
                ${task.guidanceStatus === "resolved" ? `<span class="pill done">老师已给提示</span>` : ""}
                ${task.guidanceStatus === "waiting" ? `<span class="pill blocked">等待老师反馈</span>` : ""}
              </div>
            </div>
            <small>${task.progress}%</small>
          </header>
          <p>${escapeHtml(task.description || "暂无补充说明")}</p>
          <div class="progress-track" aria-label="任务进度">
            <div class="progress-bar" style="width: ${task.progress}%"></div>
          </div>
          ${
            latestGuidance
              ? `<div class="guidance-card guidance-card-action">
                  <span><strong>老师提示：</strong>${escapeHtml(latestGuidance.note)}</span>
                  <button class="ghost-button" type="button" data-ack-guidance="${task.id}">收到</button>
                </div>`
              : ""
          }
          ${
            latest
              ? `<p><small>上次提交：${formatDateTime(latest.createdAt)} · ${escapeHtml(latest.note)}</small></p>`
              : `<p><small>还没有提交过进度。</small></p>`
          }
          <div class="task-actions">
            <button class="ghost-button" type="button" data-open-task="${task.id}">
              任务空间
            </button>
            <button class="ghost-button" type="button" data-report="${task.id}">
              <span aria-hidden="true">↑</span>
              提交进度
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

function acknowledgeGuidance(taskId) {
  const task = getTask(taskId);
  const user = getCurrentUser();
  if (!task || user?.role !== "student") return;

  const previousGuidanceStatus = task.guidanceStatus;
  const previousAcknowledgedAt = task.guidanceAcknowledgedAt;
  const previousUpdatedAt = task.updatedAt;
  const updatedAt = new Date().toISOString();
  task.guidanceStatus = "";
  task.guidanceAcknowledgedAt = updatedAt;
  task.updatedAt = updatedAt;
  if (!saveState()) {
    task.guidanceStatus = previousGuidanceStatus;
    task.guidanceAcknowledgedAt = previousAcknowledgedAt;
    task.updatedAt = previousUpdatedAt;
    return;
  }
  renderApp();
}

function getTaskWorkspaceEvents(task) {
  const events = [
    {
      id: `${task.id}-created`,
      kind: "created",
      taskId: task.id,
      userId: "",
      role: "system",
      note: task.description || "任务已创建。",
      createdAt: task.createdAt,
      task,
    },
    ...getTaskReports(task.id).map((report) => ({
      ...report,
      kind: "report",
      role: "student",
    })),
    ...getTaskMessages(task.id).map((message) => ({
      ...message,
      kind: "message",
    })),
  ];

  return events.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
}

function renderHistoryEvent(event) {
  const user = getUser(event.userId);
  const actorName = event.kind === "created" ? "任务创建" : user?.name || "成员";
  const avatar = event.kind === "created" ? "任" : actorName.slice(0, 1);
  const title =
    event.kind === "created"
      ? "任务创建"
      : event.kind === "report"
        ? "提交进度"
        : event.role === "admin"
          ? "老师指导"
          : "学生补充";
  const className =
    event.role === "admin" ? "teacher" : event.status === "blocked" || event.status === "review" ? "issue" : "";
  const meta =
    event.kind === "report"
      ? `
          <div class="submission-meta">
            <span class="pill ${event.status}">${statusText[event.status]}</span>
            <span class="pill">${event.progress}%</span>
            ${(event.attachments || []).length ? `<span class="pill">${event.attachments.length} 个附件</span>` : ""}
          </div>
        `
      : event.resolution
        ? `<div class="submission-meta"><span class="pill done">解决提示</span></div>`
        : "";

  return `
    <article class="history-item">
      <span class="history-avatar">${escapeHtml(avatar)}</span>
      <div class="history-body ${className}">
        <header>
          <div>
            <strong>${escapeHtml(title)}</strong>
            <small>${escapeHtml(actorName)} · ${formatDateTime(event.createdAt)}</small>
          </div>
          ${meta}
        </header>
        <p>${escapeHtml(event.note)}</p>
        ${safeExternalHref(event.link) ? `<p><a href="${safeExternalHref(event.link)}" target="_blank" rel="noreferrer">查看材料链接</a></p>` : ""}
        ${renderAttachments(event.attachments || [])}
      </div>
    </article>
  `;
}

function renderTaskWorkspace() {
  const task = getTask(activeTaskWorkspaceId);
  const user = getCurrentUser();
  if (!task || !user) return;

  const assignee = getUser(task.assigneeId);
  const latestGuidance = getLatestGuidance(task.id);
  const isAdmin = user.role === "admin";
  elements.taskWorkspaceEyebrow.textContent = isAdmin ? "Admin Task Space" : "Student Task Space";
  elements.taskWorkspaceTitle.textContent = task.title;
  elements.taskWorkspaceMeta.innerHTML = `
    <span class="pill">${escapeHtml(assignee?.name || "未分配")}</span>
    <span class="pill ${task.priority}">${priorityText[task.priority]}</span>
    <span class="pill ${task.status}">${statusText[task.status]}</span>
    <span class="pill">${task.progress}%</span>
    <span class="pill">截止 ${formatDate(task.due)}</span>
    ${task.guidanceStatus === "waiting" ? `<span class="pill blocked">等待老师反馈</span>` : ""}
    ${task.guidanceStatus === "resolved" ? `<span class="pill done">老师已给解决提示</span>` : ""}
  `;
  elements.taskWorkspaceHistory.innerHTML = getTaskWorkspaceEvents(task).map(renderHistoryEvent).join("");
  elements.taskWorkspaceReplyLabel.textContent = isAdmin ? "老师指导" : "继续反馈";
  elements.taskWorkspaceMessage.placeholder = isAdmin
    ? "写下解决思路、检查路径、下一步建议或需要学生补充的材料"
    : "继续补充问题、实验现象、数据路径或完成后的反馈";
  elements.taskWorkspaceSubmit.textContent = isAdmin ? "发送指导" : "发送反馈";
  elements.taskWorkspaceResolveRow.classList.toggle("hidden", !isAdmin);
  elements.taskWorkspaceResolve.checked = isAdmin && taskNeedsGuidance(task);

  if (latestGuidance && !isAdmin && task.guidanceStatus === "resolved") {
    elements.taskWorkspaceHistory.insertAdjacentHTML(
      "afterbegin",
      `<div class="guidance-card"><strong>最新老师提示：</strong>${escapeHtml(latestGuidance.note)}</div>`,
    );
  }
}

function openTaskWorkspace(taskId) {
  const task = getTask(taskId);
  if (!task) return;

  activeTaskWorkspaceId = taskId;
  elements.taskWorkspaceMessage.value = "";
  renderTaskWorkspace();
  elements.taskWorkspaceDialog.showModal();
}

function handleTaskWorkspaceSubmit(event) {
  event.preventDefault();
  const task = getTask(activeTaskWorkspaceId);
  const user = getCurrentUser();
  const note = elements.taskWorkspaceMessage.value.trim();
  if (!task || !user || !note) return;

  const previousTaskState = {
    guidanceStatus: task.guidanceStatus,
    guidanceNote: task.guidanceNote,
    guidanceAt: task.guidanceAt,
    guidanceBy: task.guidanceBy,
    updatedAt: task.updatedAt,
  };
  const isAdmin = user.role === "admin";
  const resolution = isAdmin && elements.taskWorkspaceResolve.checked;
  const message = {
    id: makeId("m"),
    groupId: task.groupId || getCurrentGroupId() || DEFAULT_GROUP_ID,
    taskId: task.id,
    userId: user.id,
    role: user.role,
    type: isAdmin ? "guidance" : "question",
    resolution,
    note,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  state.messages.push(message);
  task.updatedAt = message.createdAt;
  if (isAdmin && resolution) {
    task.guidanceStatus = "resolved";
    task.guidanceNote = note;
    task.guidanceAt = message.createdAt;
    task.guidanceBy = user.id;
  }
  if (!isAdmin) {
    task.guidanceStatus = "waiting";
    task.guidanceNote = "";
    task.guidanceAt = "";
    task.guidanceBy = "";
  }

  if (!saveState()) {
    state.messages = state.messages.filter((item) => item.id !== message.id);
    task.guidanceStatus = previousTaskState.guidanceStatus;
    task.guidanceNote = previousTaskState.guidanceNote;
    task.guidanceAt = previousTaskState.guidanceAt;
    task.guidanceBy = previousTaskState.guidanceBy;
    task.updatedAt = previousTaskState.updatedAt;
    return;
  }

  elements.taskWorkspaceMessage.value = "";
  renderApp();
  renderTaskWorkspace();
}

function openReportDialog(taskId) {
  const task = getTask(taskId);
  if (!task) return;

  activeReportTaskId = taskId;
  elements.reportTaskTitle.textContent = task.title;
  elements.reportStatus.value = task.status === "todo" ? "doing" : task.status;
  elements.reportProgress.value = task.progress;
  elements.reportProgressOutput.textContent = `${task.progress}%`;
  elements.reportNote.value = "";
  elements.reportLink.value = "";
  elements.reportFiles.value = "";
  selectedReportFiles = [];
  elements.reportAttachmentList.innerHTML = "";
  elements.reportDialog.showModal();
}

async function handleReportSubmit(event) {
  event.preventDefault();
  const task = getTask(activeReportTaskId);
  const user = getCurrentUser();
  if (!task || !user) return;

  const note = elements.reportNote.value.trim();
  if (!note) {
    elements.reportNote.value = "";
    elements.reportNote.reportValidity();
    elements.reportNote.focus();
    return;
  }

  if (!validateAttachmentTags()) return;

  const attachments = await readAttachments(selectedReportFiles);
  if (attachments === null) return;

  const updatedAt = new Date().toISOString();
  const report = {
    id: makeId("r"),
    groupId: task.groupId || getCurrentGroupId() || DEFAULT_GROUP_ID,
    taskId: task.id,
    userId: user.id,
    status: elements.reportStatus.value,
    progress: Number(elements.reportProgress.value),
    note,
    link: elements.reportLink.value.trim(),
    attachments,
    createdAt: updatedAt,
    updatedAt,
  };

  const previousTaskState = {
    status: task.status,
    progress: task.progress,
    guidanceStatus: task.guidanceStatus,
    guidanceNote: task.guidanceNote,
    guidanceAt: task.guidanceAt,
    updatedAt: task.updatedAt,
  };
  task.status = report.status;
  task.progress = report.progress;
  task.updatedAt = updatedAt;
  task.guidanceStatus = report.status === "blocked" || report.status === "review" ? "waiting" : "";
  if (task.guidanceStatus === "waiting") {
    task.guidanceNote = "";
    task.guidanceAt = "";
  }
  state.reports.push(report);
  if (!saveState()) {
    task.status = previousTaskState.status;
    task.progress = previousTaskState.progress;
    task.guidanceStatus = previousTaskState.guidanceStatus;
    task.guidanceNote = previousTaskState.guidanceNote;
    task.guidanceAt = previousTaskState.guidanceAt;
    task.updatedAt = previousTaskState.updatedAt;
    state.reports = state.reports.filter((item) => item.id !== report.id);
    return;
  }
  elements.reportDialog.close();
  selectedReportFiles = [];
  elements.reportFiles.value = "";
  submissionPage = 1;
  renderApp();
}

function handleTaskSubmit(event) {
  event.preventDefault();
  const createdAt = new Date().toISOString();
  const task = {
    id: makeId("t"),
    groupId: getCurrentGroupId() || DEFAULT_GROUP_ID,
    assigneeId: elements.taskAssignee.value,
    title: elements.taskTitle.value.trim(),
    description: elements.taskDescription.value.trim(),
    due: elements.taskDue.value,
    priority: elements.taskPriority.value,
    status: elements.taskStatus.value,
    guidanceStatus: elements.taskStatus.value === "blocked" ? "waiting" : "",
    progress: elements.taskStatus.value === "done" ? 100 : 0,
    createdAt,
    updatedAt: createdAt,
  };

  state.tasks.push(task);
  saveState();
  elements.taskForm.reset();
  setDefaultDueDate();
  renderApp();
}

async function handleGroupRequestSubmit(event) {
  event.preventDefault();
  const username = normalizeUsername(elements.groupRequestUsername.value);
  const password = elements.groupRequestPassword.value;
  if (isUsernameTaken(username)) {
    window.alert("这个登录账号已经存在或正在审核中，请换一个。");
    return;
  }
  if (!validatePassword(password)) {
    window.alert(PASSWORD_RULE_TEXT);
    return;
  }

  if (canUseServerState()) {
    try {
      const response = await fetch("/api/group-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupName: elements.groupRequestName.value.trim(),
          applicantName: elements.groupRequestApplicant.value.trim(),
          username,
          password,
          note: elements.groupRequestNote.value.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "课题组申请提交失败。");
      if (data.state) state = normalizeState(data.state);
      serverStateScope = "public";
      rememberServerUpdatedAt(data.updatedAt);
      persistLocalState();
      elements.groupRequestForm.reset();
      window.alert("课题组申请已提交，等待网站超级管理员审核。");
      switchAuthMode("login");
      renderApp();
      return;
    } catch (error) {
      window.alert(error.message || "课题组申请提交失败。");
      return;
    }
  }

  const createdAt = new Date().toISOString();
  state.groupRequests.push({
    id: makeId("gr"),
    groupName: elements.groupRequestName.value.trim(),
    applicantName: elements.groupRequestApplicant.value.trim(),
    username,
    password,
    note: elements.groupRequestNote.value.trim(),
    status: "pending",
    createdAt,
    updatedAt: createdAt,
  });
  saveState();
  elements.groupRequestForm.reset();
  window.alert("课题组申请已提交，等待网站超级管理员审核。");
  switchAuthMode("login");
  renderApp();
}

async function handleAccountRequestSubmit(event) {
  event.preventDefault();
  const username = normalizeUsername(elements.accountRequestUsername.value);
  const password = elements.accountRequestPassword.value;
  if (isUsernameTaken(username)) {
    window.alert("这个登录账号已经存在或正在审核中，请换一个。");
    return;
  }
  if (!validatePassword(password)) {
    window.alert(PASSWORD_RULE_TEXT);
    return;
  }

  if (canUseServerState()) {
    try {
      const response = await fetch("/api/account-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: elements.accountRequestGroup.value || DEFAULT_GROUP_ID,
          name: elements.accountRequestName.value.trim(),
          role: elements.accountRequestRole.value,
          username,
          password,
          topic: elements.accountRequestTopic.value.trim(),
          note: elements.accountRequestNote.value.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "账号申请提交失败。");
      if (data.state) state = normalizeState(data.state);
      rememberServerUpdatedAt(data.updatedAt);
      persistLocalState();
      elements.accountRequestForm.reset();
      window.alert("账号申请已提交，等待课题组管理员或网站超级管理员审核。");
      switchAuthMode("login");
      renderApp();
      return;
    } catch (error) {
      window.alert(error.message || "账号申请提交失败。");
      return;
    }
  }

  const createdAt = new Date().toISOString();
  state.accountRequests.push({
    id: makeId("ar"),
    groupId: elements.accountRequestGroup.value || DEFAULT_GROUP_ID,
    name: elements.accountRequestName.value.trim(),
    role: elements.accountRequestRole.value,
    username,
    password,
    topic: elements.accountRequestTopic.value.trim(),
    note: elements.accountRequestNote.value.trim(),
    status: "pending",
    createdAt,
    updatedAt: createdAt,
  });
  saveState();
  elements.accountRequestForm.reset();
  window.alert("账号申请已提交，等待课题组管理员或网站超级管理员审核。");
  switchAuthMode("login");
  renderApp();
}

function handleGroupSubmit(event) {
  event.preventDefault();
  const createdAt = new Date().toISOString();
  state.groups.push({
    id: makeId("g"),
    name: elements.groupName.value.trim(),
    description: elements.groupDescription.value.trim(),
    createdAt,
    updatedAt: createdAt,
  });
  saveState();
  elements.groupForm.reset();
  renderApp();
}

function handleSiteUserSubmit(event) {
  event.preventDefault();
  const role = elements.siteUserRole.value;
  const username = normalizeUsername(elements.siteUsername.value);
  const password = elements.sitePassword.value;
  if (isUsernameTaken(username)) {
    window.alert("这个登录账号已经存在或正在审核中，请换一个。");
    return;
  }
  if (!validatePassword(password)) {
    window.alert(PASSWORD_RULE_TEXT);
    return;
  }
  if (role !== "superadmin" && !elements.siteUserGroup.value) {
    window.alert("课题组管理员和学员必须选择所属课题组。");
    return;
  }

  state.users.push(
    createUser({
      name: elements.siteUserName.value,
      role,
      username,
      password,
      groupId: elements.siteUserGroup.value,
      topic: elements.siteUserTopic.value,
    }),
  );
  saveState();
  elements.siteUserForm.reset();
  renderApp();
}

function approveGroupRequest(requestId) {
  const request = state.groupRequests.find((item) => item.id === requestId);
  if (!request || request.status !== "pending") return;
  if (isUsernameTaken(request.username, request.id)) {
    window.alert("这个申请里的账号已经被占用，无法通过。");
    return;
  }

  const createdAt = new Date().toISOString();
  const group = {
    id: makeId("g"),
    name: request.groupName,
    description: request.note || `负责人：${request.applicantName}`,
    createdAt,
    updatedAt: createdAt,
  };
  state.groups.push(group);
  state.users.push(
    createUser({
      name: request.applicantName,
      role: "admin",
      username: request.username,
      password: request.password,
      groupId: group.id,
      topic: "课题组管理员",
    }),
  );
  request.status = "approved";
  request.updatedAt = createdAt;
  saveState();
  renderApp();
}

function approveAccountRequest(requestId) {
  const request = state.accountRequests.find((item) => item.id === requestId);
  const actor = getCurrentUser();
  if (!request || request.status !== "pending") return;
  if (!isSuperAdmin(actor) && (request.groupId || DEFAULT_GROUP_ID) !== getCurrentGroupId()) return;
  if (isUsernameTaken(request.username, request.id)) {
    window.alert("这个申请里的账号已经被占用，无法通过。");
    return;
  }

  state.users.push(
    createUser({
      name: request.name,
      role: request.role,
      username: request.username,
      password: request.password,
      groupId: request.groupId,
      topic: request.topic,
    }),
  );
  request.status = "approved";
  request.updatedAt = new Date().toISOString();
  saveState();
  renderApp();
}

function rejectGroupRequest(requestId) {
  const request = state.groupRequests.find((item) => item.id === requestId);
  if (!request) return;
  request.status = "rejected";
  request.updatedAt = new Date().toISOString();
  saveState();
  renderApp();
}

function rejectAccountRequest(requestId) {
  const request = state.accountRequests.find((item) => item.id === requestId);
  const actor = getCurrentUser();
  if (!request) return;
  if (!isSuperAdmin(actor) && (request.groupId || DEFAULT_GROUP_ID) !== getCurrentGroupId()) return;
  request.status = "rejected";
  request.updatedAt = new Date().toISOString();
  saveState();
  renderApp();
}

function deleteGroup(groupId) {
  if (groupId === DEFAULT_GROUP_ID) return;
  const group = getGroup(groupId);
  if (!group || !window.confirm(`确定删除课题组 ${group.name} 吗？`)) return;

  const removedUserIds = state.users.filter((user) => user.groupId === groupId).map((user) => user.id);
  const removedTaskIds = state.tasks.filter((task) => task.groupId === groupId).map((task) => task.id);
  const removedReportIds = state.reports.filter((report) => report.groupId === groupId).map((report) => report.id);
  const removedMessageIds = state.messages.filter((message) => message.groupId === groupId).map((message) => message.id);
  const removedAccountRequestIds = state.accountRequests.filter((request) => request.groupId === groupId).map((request) => request.id);
  const removedGroupRequestIds = state.groupRequests
    .filter((request) => request.groupName === group.name)
    .map((request) => request.id);

  markDeletedIds("groups", groupId);
  markDeletedIds("users", removedUserIds);
  markDeletedIds("tasks", removedTaskIds);
  markDeletedIds("reports", removedReportIds);
  markDeletedIds("messages", removedMessageIds);
  markDeletedIds("accountRequests", removedAccountRequestIds);
  markDeletedIds("groupRequests", removedGroupRequestIds);
  state.groups = state.groups.filter((item) => item.id !== groupId);
  state.users = state.users.filter((user) => user.groupId !== groupId);
  state.tasks = state.tasks.filter((task) => task.groupId !== groupId);
  state.reports = state.reports.filter((report) => report.groupId !== groupId);
  state.messages = state.messages.filter((message) => message.groupId !== groupId);
  state.accountRequests = state.accountRequests.filter((request) => request.groupId !== groupId);
  state.groupRequests = state.groupRequests.filter((request) => request.id && !removedGroupRequestIds.includes(request.id));
  saveState();
  renderApp();
}

function login(userId) {
  const user = getUser(userId);
  currentUserId = userId;
  sessionStorage.setItem("lab-report-current-user", currentUserId);
  localStorage.setItem(LAST_LOGIN_USER_KEY, currentUserId);
  localStorage.setItem(LAST_LOGIN_READY_KEY, "1");
  localStorage.setItem(
    LAST_LOGIN_GROUP_KEY,
    user && (user.role === "superadmin" || (user.groupId || DEFAULT_GROUP_ID) === DEFAULT_GROUP_ID)
      ? "special"
      : user?.groupId || "",
  );
  elements.loginPassword.value = "";
  renderApp();
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  if (!elements.loginUser.value) {
    window.alert("请先选择课题组和账号。");
    return;
  }
  if (canUseServerState()) {
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: elements.loginUser.value,
          password: elements.loginPassword.value,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.token) {
        throw new Error(data.error || "密码不正确，请重新输入。");
      }
      setAuthToken(data.token);
      if (data.state) state = normalizeState(data.state);
      serverStateScope = `auth:${data.user?.id || elements.loginUser.value}`;
      rememberServerUpdatedAt(data.updatedAt);
      persistLocalState();
      login(data.user?.id || elements.loginUser.value);
      return;
    } catch (error) {
      window.alert(error.message || "密码不正确，请重新输入。");
      elements.loginPassword.focus();
      return;
    }
  }
  const user = getUser(elements.loginUser.value);
  if (!user || user.password !== elements.loginPassword.value) {
    window.alert("密码不正确，请重新输入。");
    elements.loginPassword.focus();
    return;
  }
  login(user.id);
}

function logout() {
  clearAuthSession();
  elements.authView.classList.remove("hidden");
  elements.workspace.classList.add("hidden");
  elements.changePasswordButton.classList.add("hidden");
  elements.logoutButton.classList.add("hidden");
  elements.sessionChip.textContent = "未登录";
  switchAuthMode("login");
  populateLoginGroups();
  loadStateFromServer({ render: true, silent: true });
}

function setDefaultDueDate() {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  elements.taskDue.value = date.toISOString().slice(0, 10);
}

function bindEvents() {
  elements.loginTab.addEventListener("click", () => switchAuthMode("login"));
  elements.groupRequestTab.addEventListener("click", () => switchAuthMode("group"));
  elements.accountRequestTab.addEventListener("click", () => switchAuthMode("account"));
  elements.loginForm.addEventListener("submit", handleLoginSubmit);
  elements.groupRequestForm.addEventListener("submit", handleGroupRequestSubmit);
  elements.accountRequestForm.addEventListener("submit", handleAccountRequestSubmit);
  elements.authView.addEventListener("click", (event) => {
    const entry = event.target.closest("[data-login-group-entry]");
    if (!entry) return;
    activeLoginGroupId = entry.dataset.loginGroupEntry;
    elements.loginGroup.value = "";
    elements.loginPassword.value = "";
    switchAuthMode("login");
    updateLoginSpecialEntries();
    populateLoginUsers();
  });
  elements.changePasswordButton.addEventListener("click", () => {
    const user = getCurrentUser();
    if (user) openPasswordDialog(user.id, { requireCurrent: true });
  });
  elements.logoutButton.addEventListener("click", logout);
  elements.groupForm.addEventListener("submit", handleGroupSubmit);
  elements.siteUserForm.addEventListener("submit", handleSiteUserSubmit);
  elements.siteUserRole.addEventListener("change", () => {
    elements.siteUserGroup.disabled = elements.siteUserRole.value === "superadmin";
  });
  elements.loginGroup?.addEventListener("change", () => {
    activeLoginGroupId = elements.loginGroup.value;
    updateLoginSpecialEntries();
    populateLoginUsers();
    elements.loginPassword.value = "";
  });
  elements.superAdminPanel.addEventListener("click", (event) => {
    const approveGroup = event.target.closest("[data-approve-group-request]");
    if (approveGroup) approveGroupRequest(approveGroup.dataset.approveGroupRequest);
    const rejectGroup = event.target.closest("[data-reject-group-request]");
    if (rejectGroup) rejectGroupRequest(rejectGroup.dataset.rejectGroupRequest);
    const approveAccount = event.target.closest("[data-approve-account-request]");
    if (approveAccount) approveAccountRequest(approveAccount.dataset.approveAccountRequest);
    const rejectAccount = event.target.closest("[data-reject-account-request]");
    if (rejectAccount) rejectAccountRequest(rejectAccount.dataset.rejectAccountRequest);
    const resetPassword = event.target.closest("[data-reset-password]");
    if (resetPassword) resetUserPassword(resetPassword.dataset.resetPassword);
    const deleteAccount = event.target.closest("[data-delete-user]");
    if (deleteAccount) deleteUser(deleteAccount.dataset.deleteUser);
    const deleteGroupButton = event.target.closest("[data-delete-group]");
    if (deleteGroupButton) deleteGroup(deleteGroupButton.dataset.deleteGroup);
  });
  elements.taskForm.addEventListener("submit", handleTaskSubmit);
  elements.teamProgressList.addEventListener("click", (event) => {
    const deleteButton = event.target.closest("[data-delete-task]");
    if (deleteButton) {
      deleteTask(deleteButton.dataset.deleteTask);
      return;
    }
    const button = event.target.closest("[data-open-task]");
    if (button) openTaskWorkspace(button.dataset.openTask);
  });
  elements.teamProgressList.addEventListener("change", (event) => {
    const select = event.target.closest("[data-task-priority]");
    if (!select) return;
    updateTaskPriority(select.dataset.taskPriority, select.value);
  });
  elements.memberList.addEventListener("click", (event) => {
    const resetPassword = event.target.closest("[data-reset-password]");
    if (resetPassword) resetUserPassword(resetPassword.dataset.resetPassword);
    const deleteUserButton = event.target.closest("[data-delete-user]");
    if (deleteUserButton) deleteUser(deleteUserButton.dataset.deleteUser);
  });
  elements.adminAccountRequestList?.addEventListener("click", (event) => {
    const approveAccount = event.target.closest("[data-approve-account-request]");
    if (approveAccount) approveAccountRequest(approveAccount.dataset.approveAccountRequest);
    const rejectAccount = event.target.closest("[data-reject-account-request]");
    if (rejectAccount) rejectAccountRequest(rejectAccount.dataset.rejectAccountRequest);
  });
  elements.adminFilter.addEventListener("change", () => {
    submissionPage = 1;
    renderAdminSubmissions();
  });
  elements.submissionPagination.addEventListener("click", (event) => {
    const button = event.target.closest("[data-submission-page]");
    if (!button) return;
    submissionPage = Number(button.dataset.submissionPage);
    renderAdminSubmissions();
  });
  elements.driveSyncEnabled.addEventListener("change", async () => {
    state.driveSync.enabled = elements.driveSyncEnabled.checked;
    state.driveSync.folderName = getDriveFolderName();
    state.driveSync.updatedAt = new Date().toISOString();
    if (state.driveSync.enabled && !state.driveSync.lastSyncAt) {
      await recordDriveArchive({ automatic: true });
    } else {
      saveState();
      postDriveSnapshot();
    }
    renderDataRepository();
  });
  elements.driveFolderName.addEventListener("change", () => {
    state.driveSync.folderName = getDriveFolderName();
    state.driveSync.updatedAt = new Date().toISOString();
    saveState();
    renderDriveSyncPanel();
  });
  elements.driveConnect.addEventListener("click", async () => {
    try {
      const response = await fetch("/api/drive/auth-url", { headers: getAuthHeaders() });
      const data = await response.json();
      if (!response.ok || !data.authUrl) {
        throw new Error(data.error || "无法生成 Google 登录链接。");
      }
      window.location.href = data.authUrl;
    } catch (error) {
      window.alert(`Google Drive 登录入口不可用：${error.message}`);
    }
  });
  elements.driveDisconnect.addEventListener("click", async () => {
    const confirmed = window.confirm("确定断开 Google Drive 连接吗？");
    if (!confirmed) return;
    await fetch("/api/drive/logout", { method: "POST", headers: getAuthHeaders() });
    refreshDriveAuthStatus();
  });
  elements.driveSyncNow.addEventListener("click", async () => {
    elements.driveSyncNow.disabled = true;
    await recordDriveArchive({ automatic: false });
    elements.driveSyncNow.disabled = false;
    renderDataRepository();
  });
  elements.driveDownloadManifest.addEventListener("click", () => {
    const now = new Date();
    const folderName = getDriveFolderName();
    downloadMarkdown(buildDriveMarkdown(folderName), getDriveArchiveFileName(now));
  });
  [elements.repoTaskFilter, elements.repoTypeFilter, elements.repoDateFilter, elements.repoTagFilter].forEach((select) => {
    select.addEventListener("change", renderDataRepository);
  });
  elements.dataRepository?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-delete-attachment]");
    if (!button) return;
    const [reportId, attachmentId] = String(button.dataset.deleteAttachment || "").split(":");
    deleteAttachmentFromReport(reportId, attachmentId);
  });
  elements.adminSubmissions.addEventListener("click", (event) => {
    const button = event.target.closest("[data-open-task]");
    if (button) openTaskWorkspace(button.dataset.openTask);
  });
  elements.studentFilters.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    currentFilter = button.dataset.filter;
    $$("#studentFilters .segment").forEach((segment) => {
      segment.classList.toggle("active", segment === button);
    });
    renderStudentTasks();
  });
  elements.studentTasks.addEventListener("click", (event) => {
    const ackButton = event.target.closest("[data-ack-guidance]");
    if (ackButton) {
      acknowledgeGuidance(ackButton.dataset.ackGuidance);
      return;
    }
    const workspaceButton = event.target.closest("[data-open-task]");
    if (workspaceButton) {
      openTaskWorkspace(workspaceButton.dataset.openTask);
      return;
    }
    const button = event.target.closest("[data-report]");
    if (button) openReportDialog(button.dataset.report);
  });
  elements.reportProgress.addEventListener("input", () => {
    elements.reportProgressOutput.textContent = `${elements.reportProgress.value}%`;
  });
  elements.reportFiles.addEventListener("change", () => {
    const files = [...elements.reportFiles.files];
    if (files.length && !addReportFiles(files)) {
      elements.reportFiles.value = "";
      syncAttachmentTagInput();
      return;
    }
    elements.reportFiles.value = "";
    syncAttachmentTagInput();
    if (files.length) {
      showAttachmentTagPicker();
    }
  });
  elements.reportAttachmentList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-report-file]");
    if (!button) return;
    selectedReportFiles = selectedReportFiles.filter((_, index) => index !== Number(button.dataset.removeReportFile));
    syncAttachmentTagInput();
  });
  elements.reportAttachmentList.addEventListener("change", (event) => {
    const select = event.target.closest("[data-report-file-tag]");
    if (!select) return;
    const entry = selectedReportFiles[Number(select.dataset.reportFileTag)];
    if (!entry) return;
    entry.tag = select.value;
    if (entry.tag !== "custom") {
      entry.customTag = "";
    }
    renderSelectedAttachments();
  });
  elements.reportAttachmentList.addEventListener("input", (event) => {
    const input = event.target.closest("[data-report-file-custom-tag]");
    if (!input) return;
    const entry = selectedReportFiles[Number(input.dataset.reportFileCustomTag)];
    if (!entry) return;
    entry.customTag = input.value;
    input.setCustomValidity("");
  });
  elements.closeReportDialog.addEventListener("click", () => {
    elements.reportDialog.close();
  });
  elements.closePasswordDialog.addEventListener("click", closePasswordDialog);
  elements.passwordDialog.addEventListener("click", (event) => {
    if (event.target === elements.passwordDialog) {
      closePasswordDialog();
    }
  });
  elements.passwordForm.addEventListener("submit", handlePasswordSubmit);
  const closeTaskWorkspace = () => {
    elements.taskWorkspaceDialog.close();
    activeTaskWorkspaceId = "";
  };
  elements.closeTaskWorkspace.addEventListener("click", closeTaskWorkspace);
  elements.taskWorkspaceDialog.addEventListener("click", (event) => {
    if (event.target === elements.taskWorkspaceDialog) {
      closeTaskWorkspace();
    }
  });
  elements.reportForm.addEventListener("submit", (event) => {
    handleReportSubmit(event);
  });
  elements.taskWorkspaceForm.addEventListener("submit", handleTaskWorkspaceSubmit);
  $("[data-action='home']").addEventListener("click", () => {
    if (getCurrentUser()) renderApp();
  });
}

function startAmbientCanvas() {
  const canvas = $("#ambientCanvas");
  const context = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let frame = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function drawRibbon(y, colorA, colorB, offset, amplitude) {
    const gradient = context.createLinearGradient(0, y - amplitude, width, y + amplitude);
    gradient.addColorStop(0, colorA);
    gradient.addColorStop(1, colorB);
    context.beginPath();
    context.moveTo(0, y);
    for (let x = 0; x <= width + 24; x += 24) {
      const wave = Math.sin((x + frame * 0.55 + offset) / 180) * amplitude;
      const smallWave = Math.cos((x - frame * 0.38 + offset) / 92) * (amplitude * 0.28);
      context.lineTo(x, y + wave + smallWave);
    }
    context.lineTo(width, height);
    context.lineTo(0, height);
    context.closePath();
    context.fillStyle = gradient;
    context.fill();
  }

  function draw() {
    context.clearRect(0, 0, width, height);
    drawRibbon(height * 0.58, "rgba(240, 112, 154, 0.18)", "rgba(82, 184, 207, 0.12)", 0, 42);
    drawRibbon(height * 0.7, "rgba(120, 180, 118, 0.12)", "rgba(143, 123, 232, 0.13)", 90, 34);
    frame += 1;
    requestAnimationFrame(draw);
  }

  window.addEventListener("resize", resize);
  resize();
  draw();
}

async function initializeApp() {
  setDefaultDueDate();
  bindEvents();
  startAmbientCanvas();
  if (canUseServerState() && !authToken) {
    clearAuthSession();
  }
  await loadStateFromServer({ render: false, silent: true });
  renderApp();
  startServerStatePolling();
}

initializeApp();
window.openTaskWorkspace = openTaskWorkspace;
