"""Make recurring task generation idempotent and templates deadline-aware."""
from alembic import op
import sqlalchemy as sa

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("tasks", sa.Column("recurrence_id", sa.String(36), nullable=True))
    op.add_column("tasks", sa.Column("recurrence_due_at", sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key(
        "fk_tasks_recurrence_id_task_recurrences",
        "tasks", "task_recurrences", ["recurrence_id"], ["id"],
    )
    op.create_index(
        "uq_tasks_recurrence_occurrence", "tasks",
        ["recurrence_id", "recurrence_due_at"], unique=True,
    )
    op.add_column("task_templates", sa.Column("deadline_days", sa.Integer(), nullable=True))
    op.create_check_constraint(
        "ck_task_template_deadline_days", "task_templates",
        "deadline_days IS NULL OR (deadline_days >= 0 AND deadline_days <= 365)",
    )
    op.create_index(
        "ix_task_recurrences_active_next_run", "task_recurrences",
        ["active", "next_run_at"],
    )


def downgrade():
    op.drop_index("ix_task_recurrences_active_next_run", table_name="task_recurrences")
    op.drop_constraint("ck_task_template_deadline_days", "task_templates", type_="check")
    op.drop_column("task_templates", "deadline_days")
    op.drop_index("uq_tasks_recurrence_occurrence", table_name="tasks")
    op.drop_constraint("fk_tasks_recurrence_id_task_recurrences", "tasks", type_="foreignkey")
    op.drop_column("tasks", "recurrence_due_at")
    op.drop_column("tasks", "recurrence_id")
