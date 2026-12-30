"""Centralize event-level authorization in People & Access event scopes.

Existing event assignments and legacy inventory event grants are backfilled so
current users retain access after the authorization source is unified.
"""
from alembic import op
import sqlalchemy as sa

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade():
    # Event assignments historically implied event access in several modules.
    op.execute(sa.text("""
        INSERT INTO event_scopes (user_id, event_id)
        SELECT DISTINCT user_id, event_id FROM event_assignments
        ON CONFLICT (user_id, event_id) DO NOTHING
    """))
    # Preserve users who previously received only inventory-specific event access.
    op.execute(sa.text("""
        INSERT INTO event_scopes (user_id, event_id)
        SELECT DISTINCT user_id, event_id FROM event_permission_grants
        ON CONFLICT (user_id, event_id) DO NOTHING
    """))


def downgrade():
    # Access rows are intentionally retained. They may have been explicitly
    # edited in People & Access after this migration, so deleting them is unsafe.
    pass
