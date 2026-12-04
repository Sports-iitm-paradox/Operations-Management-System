"""Department vertical membership and event accountability assignments.

Revision ID: 0005
Revises: 0004
"""
from alembic import op
import sqlalchemy as sa
revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table("vertical_members",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("vertical_id", sa.String(36), sa.ForeignKey("verticals.id"), nullable=False),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("responsibility", sa.String(80), nullable=False, server_default="MEMBER"),
        sa.Column("assigned_by", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("vertical_id", "user_id", name="uq_vertical_member"),
        sa.CheckConstraint("responsibility in ('LEAD','DEPUTY_LEAD','MEMBER')", name="ck_vertical_member_responsibility"))
    op.create_index("ix_vertical_members_vertical_id", "vertical_members", ["vertical_id"])
    op.create_index("ix_vertical_members_user_id", "vertical_members", ["user_id"])
    op.create_table("event_assignments",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("event_id", sa.String(36), sa.ForeignKey("events.id"), nullable=False),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("assignment_role", sa.String(60), nullable=False),
        sa.Column("vertical_id", sa.String(36), sa.ForeignKey("verticals.id"), nullable=True),
        sa.Column("assigned_by", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("event_id", "user_id", "assignment_role", name="uq_event_assignment_role_user"))
    op.create_index("ix_event_assignments_event_id", "event_assignments", ["event_id"])
    op.create_index("ix_event_assignments_user_id", "event_assignments", ["user_id"])

def downgrade():
    op.drop_index("ix_event_assignments_user_id", table_name="event_assignments")
    op.drop_index("ix_event_assignments_event_id", table_name="event_assignments")
    op.drop_table("event_assignments")
    op.drop_index("ix_vertical_members_user_id", table_name="vertical_members")
    op.drop_index("ix_vertical_members_vertical_id", table_name="vertical_members")
    op.drop_table("vertical_members")
