"""Additional operational modules.

Revision ID: 0003
Revises: 0002
"""
from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("verticals",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(150), nullable=False, unique=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("lead_user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True))
    op.create_table("tasks",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("title", sa.String(250), nullable=False), sa.Column("description", sa.Text(), nullable=False),
        sa.Column("event_id", sa.String(36), sa.ForeignKey("events.id"), nullable=True),
        sa.Column("vertical_id", sa.String(36), sa.ForeignKey("verticals.id"), nullable=True),
        sa.Column("assigned_to", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("assigned_by", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("priority", sa.String(10), nullable=False), sa.Column("status", sa.String(20), nullable=False),
        sa.Column("deadline", sa.DateTime(timezone=True), nullable=True), sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("priority in ('LOW','MEDIUM','HIGH','CRITICAL')", name="ck_task_priority"),
        sa.CheckConstraint("status in ('OPEN','IN_PROGRESS','BLOCKED','DONE','CANCELLED')", name="ck_task_status"))
    for name, cols in [("ix_tasks_event_id",["event_id"]),("ix_tasks_vertical_id",["vertical_id"]),("ix_tasks_assigned_to",["assigned_to"]),("ix_tasks_status",["status"]),("ix_tasks_assignee_status",["assigned_to","status"])]:
        op.create_index(name,"tasks",cols)
    op.create_table("task_dependencies",
        sa.Column("task_id",sa.String(36),sa.ForeignKey("tasks.id"),primary_key=True),
        sa.Column("depends_on_task_id",sa.String(36),sa.ForeignKey("tasks.id"),primary_key=True))
    op.create_table("task_comments",
        sa.Column("id",sa.String(36),primary_key=True),sa.Column("task_id",sa.String(36),sa.ForeignKey("tasks.id"),nullable=False),
        sa.Column("author_id",sa.String(36),sa.ForeignKey("users.id"),nullable=True),sa.Column("comment",sa.Text(),nullable=False),
        sa.Column("created_at",sa.DateTime(timezone=True),nullable=True))
    op.create_index("ix_task_comments_task_id","task_comments",["task_id"])
    op.create_table("event_milestones",
        sa.Column("id",sa.String(36),primary_key=True),sa.Column("event_id",sa.String(36),sa.ForeignKey("events.id"),nullable=False),
        sa.Column("kind",sa.String(30),nullable=False),sa.Column("completed",sa.Boolean(),nullable=False),
        sa.Column("completed_at",sa.DateTime(timezone=True),nullable=True),
        sa.UniqueConstraint("event_id","kind",name="uq_milestone_event_kind"),
        sa.CheckConstraint("kind in ('RULEBOOK','FAQ','REQUIREMENTS','MULTIMEDIA','VENUE','REFEREE','REGISTRATION','DATA_SUBMISSION')",name="ck_milestone_kind"))
    op.create_index("ix_event_milestones_event_id","event_milestones",["event_id"])
    op.create_table("documents",
        sa.Column("id",sa.String(36),primary_key=True),sa.Column("event_id",sa.String(36),sa.ForeignKey("events.id"),nullable=True),
        sa.Column("kind",sa.String(30),nullable=False),sa.Column("title",sa.String(250),nullable=False),sa.Column("content",sa.Text(),nullable=False),
        sa.Column("version",sa.Integer(),nullable=False),sa.Column("status",sa.String(20),nullable=False),
        sa.Column("created_by",sa.String(36),sa.ForeignKey("users.id"),nullable=True),sa.Column("created_at",sa.DateTime(timezone=True),nullable=True),
        sa.Column("updated_at",sa.DateTime(timezone=True),nullable=True),
        sa.CheckConstraint("kind in ('RULEBOOK','FAQ','GUIDELINE','DESCRIPTION','WEBSITE_CONTENT','OPERATIONAL','OTHER')",name="ck_doc_kind"),
        sa.CheckConstraint("status in ('DRAFT','PUBLISHED','ARCHIVED')",name="ck_doc_status"))
    op.create_index("ix_documents_event_id","documents",["event_id"])
    op.create_table("document_versions",
        sa.Column("id",sa.String(36),primary_key=True),sa.Column("document_id",sa.String(36),sa.ForeignKey("documents.id"),nullable=False),
        sa.Column("content",sa.Text(),nullable=False),sa.Column("version",sa.Integer(),nullable=False),
        sa.Column("edited_by",sa.String(36),sa.ForeignKey("users.id"),nullable=True),sa.Column("created_at",sa.DateTime(timezone=True),nullable=True))
    op.create_index("ix_document_versions_document_id","document_versions",["document_id"])
    op.create_table("teams",
        sa.Column("id",sa.String(36),primary_key=True),sa.Column("event_id",sa.String(36),sa.ForeignKey("events.id"),nullable=False),
        sa.Column("name",sa.String(200),nullable=False),sa.Column("created_at",sa.DateTime(timezone=True),nullable=True),
        sa.UniqueConstraint("event_id","name",name="uq_team_event_name"))
    op.create_index("ix_teams_event_id","teams",["event_id"])
    op.create_table("participants",
        sa.Column("id",sa.String(36),primary_key=True),sa.Column("event_id",sa.String(36),sa.ForeignKey("events.id"),nullable=False),
        sa.Column("team_id",sa.String(36),sa.ForeignKey("teams.id"),nullable=True),sa.Column("name",sa.String(200),nullable=False),
        sa.Column("details",sa.JSON(),nullable=True),sa.Column("registered_at",sa.DateTime(timezone=True),nullable=True))
    op.create_index("ix_participants_event_id","participants",["event_id"])
    op.create_table("winners",
        sa.Column("id",sa.String(36),primary_key=True),sa.Column("event_id",sa.String(36),sa.ForeignKey("events.id"),nullable=False),
        sa.Column("category",sa.String(100),nullable=False),sa.Column("team_id",sa.String(36),sa.ForeignKey("teams.id"),nullable=True),
        sa.Column("participant_id",sa.String(36),sa.ForeignKey("participants.id"),nullable=True),sa.Column("position",sa.Integer(),nullable=True),
        sa.Column("created_at",sa.DateTime(timezone=True),nullable=True))
    op.create_index("ix_winners_event_id","winners",["event_id"])


def downgrade():
    for idx, tbl in [("ix_winners_event_id","winners"),("ix_participants_event_id","participants"),("ix_teams_event_id","teams"),
                      ("ix_document_versions_document_id","document_versions"),("ix_documents_event_id","documents"),
                      ("ix_event_milestones_event_id","event_milestones"),("ix_task_comments_task_id","task_comments")]:
        op.drop_index(idx,table_name=tbl)
    op.drop_table("winners"); op.drop_table("participants"); op.drop_table("teams"); op.drop_table("document_versions")
    op.drop_table("documents"); op.drop_table("event_milestones"); op.drop_table("task_comments"); op.drop_table("task_dependencies")
    for idx in ["ix_tasks_assignee_status","ix_tasks_status","ix_tasks_assigned_to","ix_tasks_vertical_id","ix_tasks_event_id"]:
        op.drop_index(idx,table_name="tasks")
    op.drop_table("tasks"); op.drop_table("verticals")
