// Mirrors festops/models.py roles (security.py RANK) and core entities used
// across the app: auth, events/sessions, duties, issues, notifications,
// escalations, audit, reports.

export type Role = "CORE" | "DEPUTY_CORE" | "SUPER_COORDINATOR" | "COORDINATOR" | "VOLUNTEER";

export interface User {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role: Role;
  active: boolean;
  reports_to_id: string | null;
}

export interface LoginResponse {
  access_token: string;
  user: User;
}

export type DutyKind = "POC" | "BACKUP" | "COORDINATOR";
export type DutyStatus = "ASSIGNED" | "ACKNOWLEDGED" | "CHECKED_IN" | "COMPLETED" | "CANCELLED";

export interface Duty {
  id: string;
  session_id: string;
  user_id: string;
  kind: DutyKind;
  status: DutyStatus;
  starts_at: string;
  ends_at: string;
  assigned_by: string | null;
  ack_at: string | null;
  checked_in_at: string | null;
  checked_out_at: string | null;
  late_minutes?: number;
  // "my-duties" enriches each row with its session/event context.
  stage?: string;
  event_name?: string;
  meet_url?: string | null;
  stream_url?: string | null;
}

export type IssueSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type IssueStatus =
  | "REPORTED"
  | "TRIAGED"
  | "NEEDS_INFORMATION"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "RESOLUTION_SUBMITTED"
  | "VERIFIED"
  | "CLOSED"
  | "REOPENED"
  | "CANCELLED";

export interface Issue {
  id: string;
  ref: string;
  title: string;
  description: string;
  event_id: string;
  session_id: string | null;
  reporter_id: string | null;
  owner_id: string | null;
  category: string;
  severity: IssueSeverity;
  status: IssueStatus;
  created_at: string;
  respond_by: string;
  resolve_by: string;
  first_response_at: string | null;
  resolution: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  verified_by: string | null;
  verified_at: string | null;
  closed_at: string | null;
  /** Statuses this user is allowed to move the issue to right now (server-computed). */
  allowed: IssueStatus[];
}

// ---------- extension modules: Verticals, Tasks, Readiness, Documents, Registration ----------

export interface Vertical {
  id: string;
  name: string;
  description: string | null;
  lead_user_id: string | null;
  created_at: string;
}

export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type TaskStatus = "OPEN" | "IN_PROGRESS" | "BLOCKED" | "DONE" | "CANCELLED";

export interface OpsTask {
  id: string;
  title: string;
  description: string;
  event_id: string | null;
  vertical_id: string | null;
  assigned_to: string | null;
  assigned_by: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  deadline: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface TaskComment {
  id: string;
  task_id: string;
  author_id: string | null;
  comment: string;
  created_at: string;
}

export const MILESTONE_KINDS = [
  "RULEBOOK", "FAQ", "REQUIREMENTS", "MULTIMEDIA",
  "VENUE", "REFEREE", "REGISTRATION", "DATA_SUBMISSION",
] as const;
export type MilestoneKind = typeof MILESTONE_KINDS[number];

export interface ReadinessMilestone {
  kind: MilestoneKind;
  completed: boolean;
  completed_at: string | null;
}

export interface Readiness {
  event_id: string;
  score: number;
  milestones: ReadinessMilestone[];
}

export type DocumentKind = "RULEBOOK" | "FAQ" | "GUIDELINE" | "DESCRIPTION" | "WEBSITE_CONTENT" | "OPERATIONAL" | "OTHER";
export type DocumentStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export interface OpsDocument {
  id: string;
  event_id: string | null;
  kind: DocumentKind;
  title: string;
  content: string;
  version: number;
  status: DocumentStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentVersionEntry {
  id: string;
  document_id: string;
  content: string;
  version: number;
  edited_by: string | null;
  created_at: string;
}

export interface Team {
  id: string;
  event_id: string;
  name: string;
  created_at: string;
}

export interface Participant {
  id: string;
  event_id: string;
  team_id: string | null;
  name: string;
  details: Record<string, unknown> | null;
  registered_at: string;
}

export interface Winner {
  id: string;
  event_id: string;
  category: string;
  team_id: string | null;
  participant_id: string | null;
  position: number | null;
  created_at: string;
}

export interface IssueHistoryEntry {
  id: string;
  issue_id: string;
  actor_id: string | null;
  from_status: IssueStatus | null;
  to_status: IssueStatus;
  note: string | null;
  at: string;
}

export type EventStatus = "DRAFT" | "PUBLISHED" | "ACTIVE" | "COMPLETED" | "ARCHIVED";

export interface EventSummary {
  id: string;
  code: string;
  name: string;
  department: string | null;
  status: EventStatus;
  meet_url: string | null;
  stream_url: string | null;
  created_by: string | null;
}

export interface EventSession {
  id: string;
  event_id: string;
  stage: string;
  starts_at: string;
  ends_at: string;
  status: string;
}

export interface CalendarStaffEntry {
  duty_id: string;
  user_id: string;
  name: string | null;
  kind: DutyKind;
  status: DutyStatus;
  checked_in: boolean;
}

export interface CalendarSession {
  id: string;
  event_id: string;
  stage: string;
  starts_at: string;
  ends_at: string;
  status: string;
  event_name: string;
  event_code: string;
  event_status: EventStatus;
  meet_url: string | null;
  stream_url: string | null;
  staff: CalendarStaffEntry[];
  missing: DutyKind[];
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  body: string | null;
  created_at: string;
  read_at: string | null;
}

export interface Escalation {
  id: string;
  issue_id: string;
  kind: "RESPONSE" | "RESOLUTION";
  level: string;
  created_at: string;
  acknowledged_by: string | null;
  issue_ref: string;
  severity: IssueSeverity;
  title: string;
}

export interface AuditLogEntry {
  id: number;
  at: string;
  actor_id: string | null;
  actor_name?: string;
  action: string;
  entity: string;
  entity_id: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
}

export interface WorkloadRow {
  user_id: string;
  user_name?: string;
  POC: number;
  BACKUP: number;
  COORDINATOR: number;
  hours: number;
}

export interface DashboardSummary {
  definitions: string;
  sessions_today: number;
  duties_scheduled: number;
  duties_checked_in: number;
  duties_missing_checkin: number;
  sessions_without_poc: number;
  open_issues_by_severity: Record<IssueSeverity, number>;
  overdue_issues: number;
  median_resolution_minutes: number | null;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    detail?: unknown;
    fields?: { loc: unknown; msg: string }[];
  };
}
