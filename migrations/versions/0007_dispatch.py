"""Venue dispatch and immutable request activity feed. Revision 0007."""
from alembic import op
import sqlalchemy as sa
revision='0007';down_revision='0006';branch_labels=None;depends_on=None
def upgrade():
 op.create_table('dispatch_requests',sa.Column('id',sa.String(36),primary_key=True),sa.Column('event_id',sa.String(36),sa.ForeignKey('events.id'),nullable=False),sa.Column('venue',sa.String(160),nullable=False),sa.Column('title',sa.String(250),nullable=False),sa.Column('description',sa.Text,nullable=False),sa.Column('category',sa.String(60),nullable=False),sa.Column('priority',sa.String(20),nullable=False),sa.Column('status',sa.String(30),nullable=False),sa.Column('created_by',sa.String(36),sa.ForeignKey('users.id'),nullable=False),sa.Column('assigned_to',sa.String(36),sa.ForeignKey('users.id')),sa.Column('acknowledged_by',sa.String(36),sa.ForeignKey('users.id')),sa.Column('due_at',sa.DateTime(timezone=True)),sa.Column('resolution',sa.Text),sa.Column('created_at',sa.DateTime(timezone=True)),sa.Column('updated_at',sa.DateTime(timezone=True)))
 op.create_index('ix_dispatch_requests_event_id','dispatch_requests',['event_id']);op.create_index('ix_dispatch_requests_status','dispatch_requests',['status'])
 op.create_table('dispatch_updates',sa.Column('id',sa.String(36),primary_key=True),sa.Column('request_id',sa.String(36),sa.ForeignKey('dispatch_requests.id'),nullable=False),sa.Column('actor_id',sa.String(36),sa.ForeignKey('users.id'),nullable=False),sa.Column('action',sa.String(40),nullable=False),sa.Column('message',sa.Text,nullable=False),sa.Column('created_at',sa.DateTime(timezone=True)))
 op.create_index('ix_dispatch_updates_request_id','dispatch_updates',['request_id'])
def downgrade():
 op.drop_table('dispatch_updates');op.drop_table('dispatch_requests')
