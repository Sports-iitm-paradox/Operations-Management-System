"""New tables for the modules the original schema doesn't cover:
Verticals (Module 6), Tasks (Module 4), Documents (Module 2/8), and
Registration & Data Management (Module 7) — plus the milestone rows that
back the Event Readiness Tracker (Module 5).

Imports the same Base/helpers from festops.models so these tables share
the identical engine, session, and column-helper conventions as the rest
of the schema (PK/FK/S/D helpers, now()/uid() defaults).
"""
import datetime as dt
from sqlalchemy import Boolean, CheckConstraint, Index, Integer, JSON, LargeBinary, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .models import Base, D, FK, PK, S, now


class Vertical(Base):
    __tablename__ = "verticals"
    id: Mapped[str] = PK()
    name: Mapped[str] = S(150, unique=True)
    description: Mapped[str | None] = S(nullable=True)
    lead_user_id: Mapped[str | None] = FK("users.id", nullable=True)
    created_at = D(default=now)


# --- Module 4: Task Management -------------------------------------------

class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[str] = PK()
    title: Mapped[str] = S(250)
    description: Mapped[str] = S()
    # Both nullable: a task can be department-wide, event-scoped, vertical-
    # scoped, or both — matches the doc's "every operational activity...
    # represented as a task" while staying optional like Issue.session_id.
    event_id: Mapped[str | None] = FK("events.id", nullable=True, index=True)
    vertical_id: Mapped[str | None] = FK("verticals.id", nullable=True, index=True)
    assigned_to: Mapped[str | None] = FK("users.id", nullable=True, index=True)
    assigned_by: Mapped[str | None] = FK("users.id", nullable=True)
    recurrence_id: Mapped[str | None] = FK("task_recurrences.id", nullable=True)
    recurrence_due_at = D(nullable=True)
    priority: Mapped[str] = S(10, default="MEDIUM")
    status: Mapped[str] = S(20, default="OPEN", index=True)
    deadline = D(nullable=True)
    created_at = D(default=now)
    completed_at = D(nullable=True)
    __table_args__ = (
        CheckConstraint("priority in ('LOW','MEDIUM','HIGH','CRITICAL')", name="ck_task_priority"),
        CheckConstraint("status in ('OPEN','IN_PROGRESS','BLOCKED','DONE','CANCELLED')", name="ck_task_status"),
        Index("ix_tasks_assignee_status", "assigned_to", "status"),
        Index("uq_tasks_recurrence_occurrence", "recurrence_id", "recurrence_due_at", unique=True),
    )


class TaskDependency(Base):
    """Doc requirement: tasks support 'Dependencies'. Kept as a plain
    predecessor/successor edge — no cycle detection, matching how the rest
    of this schema favors simple constraints over heavy validation logic."""
    __tablename__ = "task_dependencies"
    task_id: Mapped[str] = FK("tasks.id", primary_key=True)
    depends_on_task_id: Mapped[str] = FK("tasks.id", primary_key=True)


class TaskComment(Base):
    __tablename__ = "task_comments"
    id: Mapped[str] = PK()
    task_id: Mapped[str] = FK("tasks.id", index=True)
    author_id: Mapped[str | None] = FK("users.id", nullable=True)
    comment: Mapped[str] = S()
    created_at = D(default=now)




class TaskReminderLog(Base):
    __tablename__ = "task_reminder_logs"
    id: Mapped[str] = PK()
    task_id: Mapped[str] = FK("tasks.id", index=True)
    kind: Mapped[str] = S(20)
    sent_at = D(default=now)
    __table_args__ = (UniqueConstraint("task_id", "kind", name="uq_task_reminder_task_kind"),)


class TaskTemplate(Base):
    __tablename__ = "task_templates"
    id: Mapped[str] = PK()
    name: Mapped[str] = S(160)
    title: Mapped[str] = S(250)
    description: Mapped[str] = S()
    priority: Mapped[str] = S(10, default="MEDIUM")
    deadline_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    event_id: Mapped[str | None] = FK("events.id", nullable=True)
    vertical_id: Mapped[str | None] = FK("verticals.id", nullable=True)
    created_by: Mapped[str | None] = FK("users.id", nullable=True)
    created_at = D(default=now)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    __table_args__ = (CheckConstraint("deadline_days IS NULL OR (deadline_days >= 0 AND deadline_days <= 365)", name="ck_task_template_deadline_days"),)


class TaskRecurrence(Base):
    __tablename__ = "task_recurrences"
    id: Mapped[str] = PK()
    template_id: Mapped[str] = FK("task_templates.id", index=True)
    assigned_to: Mapped[str | None] = FK("users.id", nullable=True)
    interval_days: Mapped[int] = mapped_column(Integer)
    next_run_at = D()
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by: Mapped[str | None] = FK("users.id", nullable=True)
    created_at = D(default=now)
    __table_args__ = (
        CheckConstraint("interval_days >= 1 AND interval_days <= 365", name="ck_task_recurrence_interval"),
        Index("ix_task_recurrences_active_next_run", "active", "next_run_at"),
    )


# --- Module 5: Event Readiness Tracker ------------------------------------

MILESTONE_KINDS = (
    "RULEBOOK", "FAQ", "REQUIREMENTS", "MULTIMEDIA",
    "VENUE", "REFEREE", "REGISTRATION", "DATA_SUBMISSION",
)


class EventMilestone(Base):
    """One row per (event, milestone kind). Readiness score = percentage of
    these marked completed — see services_ext.readiness_score()."""
    __tablename__ = "event_milestones"
    id: Mapped[str] = PK()
    event_id: Mapped[str] = FK("events.id", index=True)
    kind: Mapped[str] = S(30)
    completed: Mapped[bool] = mapped_column(Boolean, default=False)
    completed_at = D(nullable=True)
    __table_args__ = (
        UniqueConstraint("event_id", "kind", name="uq_milestone_event_kind"),
        CheckConstraint(
            "kind in ('RULEBOOK','FAQ','REQUIREMENTS','MULTIMEDIA','VENUE','REFEREE','REGISTRATION','DATA_SUBMISSION')",
            name="ck_milestone_kind",
        ),
    )


# --- Module 2 (rulebook/FAQ/description) + Module 8: Document Repository -

class Document(Base):
    """Covers the Event Workspace's rulebook/FAQs/description/website
    content AND the standalone Document Repository — one table, since both
    are "a titled body of text with a kind and a status" in this schema.
    event_id nullable = a department-wide document (guideline, etc.)."""
    __tablename__ = "documents"
    id: Mapped[str] = PK()
    event_id: Mapped[str | None] = FK("events.id", nullable=True, index=True)
    kind: Mapped[str] = S(30)
    title: Mapped[str] = S(250)
    content: Mapped[str] = S()
    drive_url: Mapped[str | None] = S(nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = S(20, default="DRAFT")
    created_by: Mapped[str | None] = FK("users.id", nullable=True)
    created_at = D(default=now)
    updated_at = D(default=now)
    __table_args__ = (
        CheckConstraint(
            "kind in ('RULEBOOK','FAQ','GUIDELINE','DESCRIPTION','WEBSITE_CONTENT','OPERATIONAL','OTHER')",
            name="ck_doc_kind",
        ),
        CheckConstraint("status in ('DRAFT','PUBLISHED','ARCHIVED')", name="ck_doc_status"),
    )


class DocumentAttachment(Base):
    __tablename__ = "document_attachments"
    id: Mapped[str] = PK()
    document_id: Mapped[str] = FK("documents.id", index=True)
    filename: Mapped[str] = S(255)
    content_type: Mapped[str] = S(120, default="application/octet-stream")
    size: Mapped[int] = mapped_column(Integer)
    data: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    uploaded_by: Mapped[str | None] = FK("users.id", nullable=True)
    created_at = D(default=now)


class DocumentVersion(Base):
    """Snapshot of a Document's content taken immediately before each edit
    — satisfies the doc's "version history... maintained to ensure
    traceability" without mutating the audit_logs table's shape."""
    __tablename__ = "document_versions"
    id: Mapped[str] = PK()
    document_id: Mapped[str] = FK("documents.id", index=True)
    content: Mapped[str] = S()
    version: Mapped[int] = mapped_column(Integer)
    edited_by: Mapped[str | None] = FK("users.id", nullable=True)
    created_at = D(default=now)


# --- Module 7: Registration & Data Management -----------------------------

class Team(Base):
    __tablename__ = "teams"
    id: Mapped[str] = PK()
    event_id: Mapped[str] = FK("events.id", index=True)
    name: Mapped[str] = S(200)
    created_at = D(default=now)
    __table_args__ = (UniqueConstraint("event_id", "name", name="uq_team_event_name"),)


class Participant(Base):
    __tablename__ = "participants"
    id: Mapped[str] = PK()
    event_id: Mapped[str] = FK("events.id", index=True)
    team_id: Mapped[str | None] = FK("teams.id", nullable=True)
    name: Mapped[str] = S(200)
    # Free-form registration fields (college, phone, category, etc.) vary
    # too much per sport to model as columns — same escape hatch the
    # original schema uses for Audit.before/after.
    details = mapped_column(JSON, nullable=True)
    registered_at = D(default=now)


class Winner(Base):
    __tablename__ = "winners"
    id: Mapped[str] = PK()
    event_id: Mapped[str] = FK("events.id", index=True)
    category: Mapped[str] = S(100)
    team_id: Mapped[str | None] = FK("teams.id", nullable=True)
    participant_id: Mapped[str | None] = FK("participants.id", nullable=True)
    position: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at = D(default=now)


class EventReadinessCheck(Base):
    """User-authored, event-specific readiness checklist entry."""
    __tablename__ = "event_readiness_checks"
    id: Mapped[str] = PK()
    event_id: Mapped[str] = FK("events.id", index=True)
    title: Mapped[str] = S(220)
    description: Mapped[str | None] = S(nullable=True)
    area: Mapped[str] = S(40, default="OPERATIONS")
    critical: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    completed: Mapped[bool] = mapped_column(Boolean, default=False)
    completed_at = D(nullable=True)
    completed_by: Mapped[str | None] = FK("users.id", nullable=True)
    created_by: Mapped[str | None] = FK("users.id", nullable=True)
    created_at = D(default=now)

class VerticalMember(Base):
    """Explicit membership/ownership for department verticals."""
    __tablename__ = "vertical_members"
    id: Mapped[str] = PK()
    vertical_id: Mapped[str] = FK("verticals.id", index=True)
    user_id: Mapped[str] = FK("users.id", index=True)
    responsibility: Mapped[str] = S(80, default="MEMBER")
    assigned_by: Mapped[str | None] = FK("users.id", nullable=True)
    created_at = D(default=now)
    __table_args__ = (UniqueConstraint("vertical_id", "user_id", name="uq_vertical_member"),
                      CheckConstraint("responsibility in ('LEAD','DEPUTY_LEAD','MEMBER')", name="ck_vertical_member_responsibility"))


class EventAssignment(Base):
    """Named accountability/POC assignment for an event, independent of task ownership."""
    __tablename__ = "event_assignments"
    id: Mapped[str] = PK()
    event_id: Mapped[str] = FK("events.id", index=True)
    user_id: Mapped[str] = FK("users.id", index=True)
    assignment_role: Mapped[str] = S(60)
    vertical_id: Mapped[str | None] = FK("verticals.id", nullable=True)
    assigned_by: Mapped[str | None] = FK("users.id", nullable=True)
    created_at = D(default=now)
    __table_args__ = (UniqueConstraint("event_id", "user_id", "assignment_role", name="uq_event_assignment_role_user"),)

# --- Inventory custody ledger ------------------------------------------------
class InventoryItem(Base):
    __tablename__ = "inventory_items"
    id: Mapped[str] = PK()
    code: Mapped[str] = S(60, unique=True)
    name: Mapped[str] = S(200)
    category: Mapped[str] = S(80)
    unit: Mapped[str] = S(30, default="piece")
    tracking_mode: Mapped[str] = S(20, default="QUANTITY") # QUANTITY or SERIALIZED
    total_quantity: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str | None] = S(nullable=True)
    created_by: Mapped[str | None] = FK("users.id", nullable=True)
    created_at = D(default=now)
    __table_args__ = (CheckConstraint("total_quantity >= 0", name="ck_inventory_total_nonnegative"),
                      CheckConstraint("tracking_mode in ('QUANTITY','SERIALIZED')", name="ck_inventory_tracking"))

class InventoryTransaction(Base):
    __tablename__ = "inventory_transactions"
    id: Mapped[str] = PK()
    item_id: Mapped[str] = FK("inventory_items.id", index=True)
    event_id: Mapped[str | None] = FK("events.id", nullable=True, index=True)
    action: Mapped[str] = S(20) # ISSUE, RETURN, CONSUME, DAMAGE, ADJUST, TRANSFER
    quantity: Mapped[int] = mapped_column(Integer)
    event_poc_id: Mapped[str | None] = FK("users.id", nullable=True)
    handed_by_id: Mapped[str | None] = FK("users.id", nullable=True)
    received_by_id: Mapped[str | None] = FK("users.id", nullable=True)
    condition: Mapped[str | None] = S(30, nullable=True)
    note: Mapped[str | None] = S(nullable=True)
    happened_at = D(default=now)
    recorded_by_id: Mapped[str | None] = FK("users.id", nullable=True)
    __table_args__ = (CheckConstraint("quantity > 0", name="ck_inventory_tx_quantity_positive"),
                      CheckConstraint("action in ('ISSUE','RETURN','CONSUME','DAMAGE','ADJUST')", name="ck_inventory_tx_action"))

class EventPermissionGrant(Base):
    __tablename__ = "event_permission_grants"
    id: Mapped[str] = PK()
    user_id: Mapped[str] = FK("users.id", index=True)
    event_id: Mapped[str] = FK("events.id", index=True)
    permission: Mapped[str] = S(60)
    granted_by_id: Mapped[str] = FK("users.id")
    created_at = D(default=now)
    __table_args__ = (UniqueConstraint("user_id", "event_id", "permission", name="uq_event_permission_grant"),)


class InventoryFullAccessGrant(Base):
    __tablename__ = "inventory_full_access_grants"
    id: Mapped[str] = PK()
    user_id: Mapped[str] = FK("users.id", index=True)
    granted_by_id: Mapped[str] = FK("users.id")
    created_at = D(default=now)
    __table_args__ = (UniqueConstraint("user_id", name="uq_inventory_full_access_user"),)


class InventoryAsset(Base):
    __tablename__ = "inventory_assets"
    id: Mapped[str] = PK()
    item_id: Mapped[str] = FK("inventory_items.id", index=True)
    serial_number: Mapped[str] = S(120)
    condition: Mapped[str] = S(30, default="GOOD")
    notes: Mapped[str | None] = S(nullable=True)
    created_at = D(default=now)
    __table_args__ = (UniqueConstraint("item_id", "serial_number", name="uq_inventory_asset_serial"),
                      CheckConstraint("condition in ('GOOD','DAMAGED','MISSING','UNDER_REPAIR')", name="ck_inventory_asset_condition"))

class InventoryAssetPhoto(Base):
    __tablename__ = "inventory_asset_photos"
    id: Mapped[str] = PK()
    asset_id: Mapped[str] = FK("inventory_assets.id", index=True)
    uploader_id: Mapped[str | None] = FK("users.id", nullable=True)
    filename: Mapped[str] = S(200)
    content_type: Mapped[str] = S(60)
    size: Mapped[int] = mapped_column(Integer)
    created_at = D(default=now)
    data = mapped_column(LargeBinary, deferred=True)


class InventoryItemPhoto(Base):
    __tablename__ = "inventory_item_photos"
    id: Mapped[str] = PK()
    item_id: Mapped[str] = FK("inventory_items.id", index=True)
    uploader_id: Mapped[str | None] = FK("users.id", nullable=True)
    filename: Mapped[str] = S(200)
    content_type: Mapped[str] = S(60)
    size: Mapped[int] = mapped_column(Integer)
    created_at = D(default=now)
    data = mapped_column(LargeBinary, deferred=True)
