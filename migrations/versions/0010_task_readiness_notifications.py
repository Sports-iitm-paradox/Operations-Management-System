"""Task operations, structured readiness and notification metadata."""
from alembic import op
import sqlalchemy as sa

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table(
        "task_reminder_logs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("task_id", sa.String(36), sa.ForeignKey("tasks.id"), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("task_id", "kind", name="uq_task_reminder_task_kind"),
    )
    op.create_index("ix_task_reminder_logs_task_id", "task_reminder_logs", ["task_id"])
    op.create_table(
        "task_templates",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("title", sa.String(250), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("priority", sa.String(10), nullable=False, server_default="MEDIUM"),
        sa.Column("event_id", sa.String(36), sa.ForeignKey("events.id"), nullable=True),
        sa.Column("vertical_id", sa.String(36), sa.ForeignKey("verticals.id"), nullable=True),
        sa.Column("created_by", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.create_table(
        "task_recurrences",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("template_id", sa.String(36), sa.ForeignKey("task_templates.id"), nullable=False),
        sa.Column("assigned_to", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("interval_days", sa.Integer(), nullable=False),
        sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_by", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("interval_days >= 1 AND interval_days <= 365", name="ck_task_recurrence_interval"),
    )
    op.create_index("ix_task_recurrences_template_id", "task_recurrences", ["template_id"])
    op.add_column("event_readiness_checks", sa.Column("area", sa.String(40), nullable=False, server_default="OPERATIONS"))
    op.add_column("event_readiness_checks", sa.Column("critical", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("notifications", sa.Column("category", sa.String(30), nullable=False, server_default="GENERAL"))
    op.add_column("notifications", sa.Column("priority", sa.String(12), nullable=False, server_default="NORMAL"))
    op.create_index("ix_tasks_status_deadline", "tasks", ["status", "deadline"])
    op.create_index("ix_notifications_user_read_created", "notifications", ["user_id", "read_at", "created_at"])

def downgrade():
    op.drop_index("ix_notifications_user_read_created", table_name="notifications")
    op.drop_index("ix_tasks_status_deadline", table_name="tasks")
    op.drop_column("notifications", "priority")
    op.drop_column("notifications", "category")
    op.drop_column("event_readiness_checks", "critical")
    op.drop_column("event_readiness_checks", "area")
    op.drop_index("ix_task_recurrences_template_id", table_name="task_recurrences")
    op.drop_table("task_recurrences")
    op.drop_table("task_templates")
    op.drop_index("ix_task_reminder_logs_task_id", table_name="task_reminder_logs")
    op.drop_table("task_reminder_logs")
