"""lessons and progress

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-18 09:46:41.470200

"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = '0006'
down_revision: str | Sequence[str] | None = '0005'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # VID-01: lessons (a draft has no video) and the completed-lesson marks
    op.create_table('lessons',
    sa.Column('id', sa.BigInteger(), sa.Identity(always=True), nullable=False),
    sa.Column('course_id', sa.Text(), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('title', sa.Text(), nullable=False),
    sa.Column('description', sa.Text(), server_default=sa.text("''"), nullable=False),
    sa.Column('duration_seconds', sa.Integer(), nullable=False),
    sa.Column('is_preview', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('video_key', sa.Text(), nullable=True),
    sa.Column('video_type', sa.Text(), nullable=True),
    sa.Column('video_size', sa.BigInteger(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("video_type IN ('mp4', 'webm')", name=op.f('lessons_video_type_check')),
    sa.CheckConstraint('(video_key IS NULL AND video_type IS NULL AND video_size IS NULL) OR (video_key IS NOT NULL AND video_type IS NOT NULL AND video_size IS NOT NULL)', name=op.f('lessons_video_all_or_none_check')),
    sa.CheckConstraint('duration_seconds BETWEEN 1 AND 21600', name=op.f('lessons_duration_check')),
    sa.CheckConstraint('length(description) <= 2000', name=op.f('lessons_description_length_check')),
    sa.CheckConstraint('length(title) BETWEEN 3 AND 120', name=op.f('lessons_title_length_check')),
    sa.CheckConstraint('position >= 1', name=op.f('lessons_position_check')),
    sa.CheckConstraint('video_size > 0', name=op.f('lessons_video_size_check')),
    sa.ForeignKeyConstraint(['course_id'], ['courses.id'], name=op.f('lessons_course_id_fkey'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('lessons_pkey')),
    sa.UniqueConstraint('video_key', name=op.f('lessons_video_key_key'))
    )
    op.create_index(op.f('lessons_course_id_position_id_idx'), 'lessons', ['course_id', 'position', 'id'], unique=False)
    op.create_table('lesson_progress',
    sa.Column('student_id', sa.BigInteger(), nullable=False),
    sa.Column('lesson_id', sa.BigInteger(), nullable=False),
    sa.Column('completed_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['lesson_id'], ['lessons.id'], name=op.f('lesson_progress_lesson_id_fkey'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['student_id'], ['students.id'], name=op.f('lesson_progress_student_id_fkey'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('student_id', 'lesson_id', name=op.f('lesson_progress_pkey'))
    )
    op.create_index(op.f('lesson_progress_lesson_id_idx'), 'lesson_progress', ['lesson_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('lesson_progress_lesson_id_idx'), table_name='lesson_progress')
    op.drop_table('lesson_progress')
    op.drop_index(op.f('lessons_course_id_position_id_idx'), table_name='lessons')
    op.drop_table('lessons')
