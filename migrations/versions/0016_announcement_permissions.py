"""Delegated announcement publishing permissions."""
from alembic import op
import sqlalchemy as sa
revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None
def upgrade():
    op.create_table("announcement_permissions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("can_department", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("can_vertical", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("can_individual", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("manage_all", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("granted_by", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("user_id", name="uq_announcement_permission_user"))
    op.create_index("ix_announcement_permissions_user_id", "announcement_permissions", ["user_id"])
def downgrade():
    op.drop_index("ix_announcement_permissions_user_id", table_name="announcement_permissions")
    op.drop_table("announcement_permissions")
