"""Remove unused recurring task schedules and task linkage fields.

Reusable task templates remain available for creating copies across events.
Existing tasks are retained; saved recurrence schedules and their optional
task linkage metadata are removed.
"""
from alembic import op
import sqlalchemy as sa


revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade():
    op.drop_index("uq_tasks_recurrence_occurrence", table_name="tasks")
    op.drop_constraint(
        "fk_tasks_recurrence_id_task_recurrences", "tasks", type_="foreignkey"
    )
    op.drop_column("tasks", "recurrence_due_at")
    op.drop_column("tasks", "recurrence_id")
    op.drop_index("ix_task_recurrences_active_next_run", table_name="task_recurrences")
    op.drop_index("ix_task_recurrences_template_id", table_name="task_recurrences")
    op.drop_table("task_recurrences")


def downgrade():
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
        sa.CheckConstraint(
            "interval_days >= 1 AND interval_days <= 365",
            name="ck_task_recurrence_interval",
        ),
    )
    op.create_index("ix_task_recurrences_template_id", "task_recurrences", ["template_id"])
    op.create_index(
        "ix_task_recurrences_active_next_run", "task_recurrences", ["active", "next_run_at"]
    )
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
