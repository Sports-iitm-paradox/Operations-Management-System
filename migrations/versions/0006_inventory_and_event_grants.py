"""Inventory custody ledger and event-level permission grants.
Revision ID: 0006
Revises: 0005
"""
from alembic import op
import sqlalchemy as sa
revision="0006"; down_revision="0005"; branch_labels=None; depends_on=None

def upgrade():
    op.create_table("inventory_items",sa.Column("id",sa.String(36),primary_key=True),sa.Column("code",sa.String(60),nullable=False,unique=True),sa.Column("name",sa.String(200),nullable=False),sa.Column("category",sa.String(80),nullable=False),sa.Column("unit",sa.String(30),nullable=False),sa.Column("tracking_mode",sa.String(20),nullable=False),sa.Column("total_quantity",sa.Integer,nullable=False),sa.Column("active",sa.Boolean,nullable=False),sa.Column("notes",sa.Text),sa.Column("created_by",sa.String(36),sa.ForeignKey("users.id")),sa.Column("created_at",sa.DateTime(timezone=True)),sa.CheckConstraint("total_quantity >= 0",name="ck_inventory_total_nonnegative"),sa.CheckConstraint("tracking_mode in ('QUANTITY','SERIALIZED')",name="ck_inventory_tracking"))
    op.create_table("inventory_transactions",sa.Column("id",sa.String(36),primary_key=True),sa.Column("item_id",sa.String(36),sa.ForeignKey("inventory_items.id"),nullable=False),sa.Column("event_id",sa.String(36),sa.ForeignKey("events.id")),sa.Column("action",sa.String(20),nullable=False),sa.Column("quantity",sa.Integer,nullable=False),sa.Column("event_poc_id",sa.String(36),sa.ForeignKey("users.id")),sa.Column("handed_by_id",sa.String(36),sa.ForeignKey("users.id")),sa.Column("received_by_id",sa.String(36),sa.ForeignKey("users.id")),sa.Column("condition",sa.String(30)),sa.Column("note",sa.Text),sa.Column("happened_at",sa.DateTime(timezone=True)),sa.Column("recorded_by_id",sa.String(36),sa.ForeignKey("users.id")),sa.CheckConstraint("quantity > 0",name="ck_inventory_tx_quantity_positive"),sa.CheckConstraint("action in ('ISSUE','RETURN','CONSUME','DAMAGE','ADJUST')",name="ck_inventory_tx_action"))
    op.create_index("ix_inventory_transactions_item_id","inventory_transactions",["item_id"]); op.create_index("ix_inventory_transactions_event_id","inventory_transactions",["event_id"])
    op.create_table("event_permission_grants",sa.Column("id",sa.String(36),primary_key=True),sa.Column("user_id",sa.String(36),sa.ForeignKey("users.id"),nullable=False),sa.Column("event_id",sa.String(36),sa.ForeignKey("events.id"),nullable=False),sa.Column("permission",sa.String(60),nullable=False),sa.Column("granted_by_id",sa.String(36),sa.ForeignKey("users.id"),nullable=False),sa.Column("created_at",sa.DateTime(timezone=True)),sa.UniqueConstraint("user_id","event_id","permission",name="uq_event_permission_grant"))
    op.create_index("ix_event_permission_grants_user_id","event_permission_grants",["user_id"]); op.create_index("ix_event_permission_grants_event_id","event_permission_grants",["event_id"])
def downgrade():
    op.drop_table("event_permission_grants"); op.drop_table("inventory_transactions"); op.drop_table("inventory_items")
