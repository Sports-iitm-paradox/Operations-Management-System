"""Serialized inventory assets and condition photos."""
from alembic import op
import sqlalchemy as sa
revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table("inventory_assets",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("item_id", sa.String(36), sa.ForeignKey("inventory_items.id"), nullable=False),
        sa.Column("serial_number", sa.String(120), nullable=False),
        sa.Column("condition", sa.String(30), nullable=False),
        sa.Column("notes", sa.Text), sa.Column("created_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("item_id", "serial_number", name="uq_inventory_asset_serial"),
        sa.CheckConstraint("condition in ('GOOD','DAMAGED','MISSING','UNDER_REPAIR')", name="ck_inventory_asset_condition"))
    op.create_index("ix_inventory_assets_item_id", "inventory_assets", ["item_id"])
    op.create_table("inventory_asset_photos",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("asset_id", sa.String(36), sa.ForeignKey("inventory_assets.id"), nullable=False),
        sa.Column("uploader_id", sa.String(36), sa.ForeignKey("users.id")),
        sa.Column("filename", sa.String(200), nullable=False),
        sa.Column("content_type", sa.String(60), nullable=False),
        sa.Column("size", sa.Integer, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True)),
        sa.Column("data", sa.LargeBinary, nullable=False))
    op.create_index("ix_inventory_asset_photos_asset_id", "inventory_asset_photos", ["asset_id"])

def downgrade():
    op.drop_table("inventory_asset_photos")
    op.drop_table("inventory_assets")
