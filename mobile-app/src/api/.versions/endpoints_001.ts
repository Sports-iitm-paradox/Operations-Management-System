import { api, uploadBlob } from "./client";
import type {
  AuditLogEntry,
  CalendarSession,
  DashboardSummary,
  OpsDocument,
  DocumentVersionEntry,
  Duty,
  Escalation,
  EventSession,
  EventSummary,
  Issue,
  IssueHistoryEntry,
  IssueSeverity,
  LoginResponse,
  Notification,
  OpsTask,
  Participant,
  Readiness,
  Role,
  Team,
  TaskComment,
  TaskPriority,
  TaskStatus,
  User,
  Vertical,
  Winner,
  WorkloadRow,
} from "../../types";

// ---------- auth ----------
export const login = (email: string, password: string) =>
  api<LoginResponse>("/auth/login", { method: "POST", body: { email, password } });

export const fetchMe = () => api<User>("/auth/me");

// ---------- duties ----------
// Dedicated endpoint (not a filtered /duties list): already joined with the
// session + event, so each row includes stage/event_name/meet_url/stream_url.
export const fetchMyDuties = () => api<Duty[]>("/duties/my-duties");

// General duties list — server scopes a Volunteer to their own rows
// automatically; Coordinators/Super Coordinators/Core/Deputy Core see
// whatever their visible-events scope allows.
export const fetchDuties = (params: { session_id?: string; user_id?: string; limit?: number }) =>
  api<Duty[]>("/duties", { query: { limit: 100, ...params } });

export const acknowledgeDuty = (dutyId: string) =>
  api<Duty>(`/duties/${dutyId}/acknowledge`, { method: "POST" });

export const checkInDuty = (dutyId: string) =>
  api<Duty>(`/duties/${dutyId}/check-in`, { method: "POST" });

export const checkOutDuty = (dutyId: string) =>
  api<Duty>(`/duties/${dutyId}/check-out`, { method: "POST" });

// Assign a new duty to a session. The backend checks for scheduling
// conflicts for that user and 409s with the conflicting duties unless the
// caller is CORE/DEPUTY_CORE and supplies override_reason.
export const assignDuty = (body: {
  session_id: string;
  user_id: string;
  kind: "POC" | "BACKUP" | "COORDINATOR";
  override_reason?: string;
}) => api<Duty>("/duties", { method: "POST", body });

export const cancelDuty = (dutyId: string, reason: string) =>
  api<Duty>(`/duties/${dutyId}/cancel`, { method: "POST", body: { reason } });

// Cancels the old duty and creates a fresh one for the new person (keeps
// the audit trail honest rather than mutating user_id in place).
export const reassignDuty = (dutyId: string, userId: string, reason: string) =>
  api<Duty>(`/duties/${dutyId}/reassign`, { method: "POST", body: { user_id: userId, reason } });

export const correctAttendance = (dutyId: string, body: { checked_in_at?: string; checked_out_at?: string; reason: string }) =>
  api<Duty>(`/duties/${dutyId}/attendance-correction`, { method: "POST", body });

export const fetchSessionCoverage = (sessionId: string) =>
  api<{ session_id: string; assignments: Record<string, string[]>; missing: string[] }>("/duties/coverage", { query: { session_id: sessionId } });

// ---------- issues ----------
// Server wraps list results as { total, items } for pagination.
export const fetchIssues = (params: { event_id?: string; status?: string; severity?: string; q?: string; limit?: number }) =>
  api<{ total: number; items: Issue[] }>("/issues", { query: { limit: 50, ...params } });

export const fetchIssue = (issueId: string) => api<Issue>(`/issues/${issueId}`);

export const fetchIssueHistory = (issueId: string) =>
  api<IssueHistoryEntry[]>(`/issues/${issueId}/history`);

export const createIssue = (body: {
  title: string;
  description: string;
  event_id: string;
  session_id?: string;
  category: string;
  severity: IssueSeverity;
}) => api<Issue>("/issues", { method: "POST", body });

// Generic transition + the shortcut endpoints the backend exposes
// (verify/close/reopen/resolve). A note is REQUIRED by the backend for
// RESOLUTION_SUBMITTED, CANCELLED and REOPENED transitions.
export const transitionIssue = (issueId: string, to: string, note?: string) =>
  api<Issue>(`/issues/${issueId}/transition`, { method: "POST", body: { to, note } });

export const resolveIssue = (issueId: string, note: string) =>
  api<Issue>(`/issues/${issueId}/resolve`, { method: "POST", body: { note } });

export const reopenIssue = (issueId: string, note: string) =>
  api<Issue>(`/issues/${issueId}/reopen`, { method: "POST", body: { note } });

export const verifyIssue = (issueId: string, note?: string) =>
  api<Issue>(`/issues/${issueId}/verify`, { method: "POST", body: { note } });

export const closeIssue = (issueId: string, note?: string) =>
  api<Issue>(`/issues/${issueId}/close`, { method: "POST", body: { note } });

export const assignIssue = (issueId: string, ownerId: string) =>
  api<Issue>(`/issues/${issueId}/assign`, { method: "POST", body: { owner_id: ownerId } });

export const fetchOverdueIssues = () => api<Issue[]>("/issues/overdue");

// Raw-bytes upload (NOT multipart/form-data): backend sniffs magic bytes to
// determine content type and takes the display filename via query param.
export const uploadIssueAttachment = (issueId: string, blob: Blob, filename: string, contentType: string) =>
  uploadBlob(`/issues/${issueId}/attachments?filename=${encodeURIComponent(filename)}`, blob, contentType);

export const fetchIssueAttachments = (issueId: string) =>
  api<{ id: string; filename: string; content_type: string; size: number }[]>(`/issues/${issueId}/attachments`);

// ---------- events & sessions ----------
export const fetchEvents = () => api<EventSummary[]>("/events", { query: { limit: 100 } });

export const fetchEvent = (eventId: string) => api<EventSummary>(`/events/${eventId}`);

export const fetchEventSessions = (eventId: string) =>
  api<EventSession[]>(`/events/${eventId}/sessions`);

export const createEvent = (body: { code: string; name: string; department?: string; meet_url?: string; stream_url?: string }) =>
  api<EventSummary>("/events", { method: "POST", body });

export const updateEvent = (eventId: string, body: Partial<{ name: string; department: string; meet_url: string; stream_url: string }>) =>
  api<EventSummary>(`/events/${eventId}`, { method: "PATCH", body });

export const transitionEvent = (eventId: string, to: string) =>
  api<EventSummary>(`/events/${eventId}/transition`, { method: "POST", body: { to } });

export const createSession = (eventId: string, body: { stage: string; starts_at: string; ends_at: string }) =>
  api<EventSession>(`/events/${eventId}/sessions`, { method: "POST", body });

export const updateSession = (sessionId: string, body: Partial<{ stage: string; starts_at: string; ends_at: string }>) =>
  api<EventSession>(`/sessions/${sessionId}`, { method: "PATCH", body });

// ---------- calendar ----------
// start/end are ISO datetimes; backend returns sessions in [start, end)
// already joined with event + full duty roster per session.
export const fetchCalendar = (startIso: string, endIso: string) =>
  api<CalendarSession[]>("/calendar", { query: { start: startIso, end: endIso } });

// ---------- team / users ----------
export const fetchUsers = (params: { role?: string; limit?: number } = {}) =>
  api<User[]>("/users", { query: { limit: 100, ...params } });

// Server rejects a role >= the caller's own rank for anyone but CORE
// (security.py RANK order: VOLUNTEER < COORDINATOR < SUPER_COORDINATOR <
// DEPUTY_CORE < CORE), and requires a password of at least 12 characters.
export const createUser = (body: { email: string; name: string; phone?: string; role: Role; password: string; reports_to_id?: string }) =>
  api<User>("/users", { method: "POST", body });

export const updateUser = (userId: string, body: Partial<{ name: string; email: string; phone: string; reports_to_id: string }>) =>
  api<User>(`/users/${userId}`, { method: "PATCH", body });

// CORE only; a user cannot change their own role.
export const setUserRole = (userId: string, role: Role) =>
  api<User>(`/users/${userId}/roles`, { method: "POST", body: { role } });

export const deactivateUser = (userId: string) =>
  api<User>(`/users/${userId}/deactivate`, { method: "POST" });

// Requires a password already be set (via resetPassword) before a
// deactivated account can be reactivated.
export const activateUser = (userId: string) =>
  api<User>(`/users/${userId}/activate`, { method: "POST" });

export const resetUserPassword = (userId: string, password: string) =>
  api<User>(`/users/${userId}/reset-password`, { method: "POST", body: { password } });

// ---------- escalations ----------
export const fetchEscalations = () => api<Escalation[]>("/escalations");

export const acknowledgeEscalation = (escalationId: string) =>
  api<Escalation>(`/escalations/${escalationId}/acknowledge`, { method: "POST" });

// ---------- notifications ----------
export const fetchNotifications = () => api<Notification[]>("/notifications");

export const markNotificationRead = (notificationId: string) =>
  api<Notification>(`/notifications/${notificationId}/read`, { method: "POST" });

export const markAllNotificationsRead = () =>
  api<{ ok: boolean }>("/notifications/read-all", { method: "POST" });

// ---------- dashboard & reports ----------
export const fetchDashboardSummary = () => api<DashboardSummary>("/dashboard/summary");

export const fetchSessionsWithoutPoc = () =>
  api<{ session_id: string; event_id: string; event_name: string; stage: string; starts_at: string; ends_at: string }[]>(
    "/dashboard/sessions-without-poc"
  );

export const fetchWorkloadReport = () => api<WorkloadRow[]>("/reports/workload");

// ---------- audit ----------
export const fetchAuditLogs = (params: { action?: string; entity?: string; limit?: number; offset?: number } = {}) =>
  api<{ total: number; items: AuditLogEntry[] }>("/audit-logs", { query: { limit: 50, ...params } });

// ---------- verticals (Module 6) ----------
export const fetchVerticals = () => api<Vertical[]>("/verticals");

export const createVertical = (body: { name: string; description?: string; lead_user_id?: string }) =>
  api<Vertical>("/verticals", { method: "POST", body });

export const updateVertical = (verticalId: string, body: Partial<{ name: string; description: string; lead_user_id: string }>) =>
  api<Vertical>(`/verticals/${verticalId}`, { method: "PATCH", body });

// ---------- tasks (Module 4) ----------
export const fetchTasks = (params: { event_id?: string; vertical_id?: string; status?: TaskStatus; limit?: number } = {}) =>
  api<OpsTask[]>("/tasks", { query: { limit: 100, ...params } });

export const fetchTask = (taskId: string) => api<OpsTask>(`/tasks/${taskId}`);

export const createTask = (body: {
  title: string;
  description: string;
  event_id?: string;
  vertical_id?: string;
  assigned_to?: string;
  priority: TaskPriority;
  deadline?: string;
}) => api<OpsTask>("/tasks", { method: "POST", body });

export const updateTask = (taskId: string, body: Partial<{ title: string; description: string; assigned_to: string; priority: TaskPriority; deadline: string }>) =>
  api<OpsTask>(`/tasks/${taskId}`, { method: "PATCH", body });

export const setTaskStatus = (taskId: string, status: TaskStatus) =>
  api<OpsTask>(`/tasks/${taskId}/status`, { method: "POST", body: { status } });

export const fetchTaskComments = (taskId: string) => api<TaskComment[]>(`/tasks/${taskId}/comments`);

export const addTaskComment = (taskId: string, comment: string) =>
  api<TaskComment>(`/tasks/${taskId}/comments`, { method: "POST", body: { comment } });

export const fetchTaskDependencies = (taskId: string) => api<string[]>(`/tasks/${taskId}/dependencies`);

export const addTaskDependency = (taskId: string, dependsOnTaskId: string) =>
  api<{ task_id: string; depends_on_task_id: string }>(`/tasks/${taskId}/dependencies`, { method: "POST", body: { depends_on_task_id: dependsOnTaskId } });

// ---------- readiness tracker (Module 5) ----------
export const fetchReadiness = (eventId: string) => api<Readiness>(`/events/${eventId}/readiness`);

export const completeMilestone = (eventId: string, kind: string) =>
  api<Readiness>(`/events/${eventId}/milestones/${kind}/complete`, { method: "POST" });

// ---------- document repository (Modules 2 & 8) ----------
export const fetchDocuments = (params: { event_id?: string; kind?: string } = {}) =>
  api<OpsDocument[]>("/documents", { query: params });

export const fetchDocument = (documentId: string) => api<OpsDocument>(`/documents/${documentId}`);

export const createDocument = (body: { event_id?: string; kind: string; title: string; content: string }) =>
  api<OpsDocument>("/documents", { method: "POST", body });

export const updateDocument = (documentId: string, body: Partial<{ title: string; content: string; status: string }>) =>
  api<OpsDocument>(`/documents/${documentId}`, { method: "PATCH", body });

export const fetchDocumentVersions = (documentId: string) => api<DocumentVersionEntry[]>(`/documents/${documentId}/versions`);

// ---------- registration & data management (Module 7) ----------
export const fetchTeams = (eventId: string) => api<Team[]>(`/events/${eventId}/teams`);

export const createTeam = (eventId: string, name: string) =>
  api<Team>(`/events/${eventId}/teams`, { method: "POST", body: { name } });

export const fetchParticipants = (eventId: string) => api<Participant[]>(`/events/${eventId}/participants`);

export const createParticipant = (eventId: string, body: { name: string; team_id?: string; details?: Record<string, unknown> }) =>
  api<Participant>(`/events/${eventId}/participants`, { method: "POST", body });

export const fetchWinners = (eventId: string) => api<Winner[]>(`/events/${eventId}/winners`);

export const createWinner = (eventId: string, body: { category: string; team_id?: string; participant_id?: string; position?: number }) =>
  api<Winner>(`/events/${eventId}/winners`, { method: "POST", body });

// ---------- exports (binary — handled outside the JSON `api()` helper) ----------
export { API_BASE_URL, getToken } from "./client";
