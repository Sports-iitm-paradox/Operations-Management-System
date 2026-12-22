from alembic import op
import sqlalchemy as sa

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("documents", sa.Column("drive_url", sa.Text(), nullable=True))

def downgrade():
    op.drop_column("documents", "drive_url")
