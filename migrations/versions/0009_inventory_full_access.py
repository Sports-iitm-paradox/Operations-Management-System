"""Grant full inventory-module access without granting Core role."""
from alembic import op
import sqlalchemy as sa
revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table(
        "inventory_full_access_grants",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("granted_by_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("user_id", name="uq_inventory_full_access_user"),
    )
    op.create_index("ix_inventory_full_access_grants_user_id", "inventory_full_access_grants", ["user_id"])

def downgrade():
    op.drop_index("ix_inventory_full_access_grants_user_id", table_name="inventory_full_access_grants")
    op.drop_table("inventory_full_access_grants")
