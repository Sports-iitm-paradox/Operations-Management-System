"""Push subscriptions, announcements and idempotent duty reminder logs."""
from alembic import op
import sqlalchemy as sa

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table(
        "push_subscriptions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("endpoint", sa.String(2000), nullable=False),
        sa.Column("p256dh", sa.String(300), nullable=False),
        sa.Column("auth", sa.String(200), nullable=False),
        sa.Column("user_agent", sa.String(500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("endpoint", name="uq_push_endpoint"),
    )
    op.create_index("ix_push_subscriptions_user_id", "push_subscriptions", ["user_id"])
    op.create_table(
        "announcements",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("body", sa.String(4000), nullable=False),
        sa.Column("audience", sa.String(20), nullable=False),
        sa.Column("vertical_id", sa.String(36), sa.ForeignKey("verticals.id"), nullable=True),
        sa.Column("priority", sa.String(12), nullable=False, server_default="NORMAL"),
        sa.Column("created_by", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        "duty_reminder_logs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("duty_id", sa.String(36), sa.ForeignKey("duties.id"), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("duty_id", "kind", name="uq_duty_reminder_once"),
    )
    op.create_index("ix_duty_reminder_logs_duty_id", "duty_reminder_logs", ["duty_id"])
    op.create_table(
        "announcement_recipients",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("announcement_id", sa.String(36), sa.ForeignKey("announcements.id"), nullable=False),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.UniqueConstraint("announcement_id", "user_id", name="uq_announcement_recipient"),
    )
    op.create_index("ix_announcement_recipients_announcement_id", "announcement_recipients", ["announcement_id"])
    op.create_index("ix_announcement_recipients_user_id", "announcement_recipients", ["user_id"])

def downgrade():
    op.drop_index("ix_announcement_recipients_user_id", table_name="announcement_recipients")
    op.drop_index("ix_announcement_recipients_announcement_id", table_name="announcement_recipients")
    op.drop_table("announcement_recipients")
    op.drop_index("ix_duty_reminder_logs_duty_id", table_name="duty_reminder_logs")
    op.drop_table("duty_reminder_logs")
    op.drop_table("announcements")
    op.drop_index("ix_push_subscriptions_user_id", table_name="push_subscriptions")
    op.drop_table("push_subscriptions")
