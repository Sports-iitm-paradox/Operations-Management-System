from alembic import op
import sqlalchemy as sa

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("event_sessions", sa.Column("venue", sa.String(length=200), nullable=True))

def downgrade():
    op.drop_column("event_sessions", "venue")
