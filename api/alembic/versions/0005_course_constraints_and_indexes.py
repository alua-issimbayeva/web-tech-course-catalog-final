"""course constraints and indexes

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-18 09:44:56.340003

"""
from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = '0005'
down_revision: str | Sequence[str] | None = '0004'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # FR-07, API-06: the course rules in the database, not only in Pydantic
    op.create_check_constraint(op.f("courses_id_slug_check"), "courses", "id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(id) <= 64")
    op.create_check_constraint(op.f("courses_title_length_check"), "courses", "length(title) BETWEEN 3 AND 120")
    op.create_check_constraint(op.f("courses_description_length_check"), "courses", "length(description) <= 2000")
    op.create_check_constraint(op.f("courses_level_check"), "courses", "level IN ('beginner', 'intermediate', 'advanced')")
    op.create_index(op.f('courses_is_elective_idx'), 'courses', ['is_elective'], unique=False)
    op.create_index(op.f('courses_level_idx'), 'courses', ['level'], unique=False)
    op.create_index(op.f('courses_likes_idx'), 'courses', ['likes'], unique=False)
    op.create_index(op.f('courses_title_idx'), 'courses', ['title'], unique=False)


def downgrade() -> None:
    op.drop_constraint(op.f("courses_id_slug_check"), "courses", type_="check")
    op.drop_constraint(op.f("courses_title_length_check"), "courses", type_="check")
    op.drop_constraint(op.f("courses_description_length_check"), "courses", type_="check")
    op.drop_constraint(op.f("courses_level_check"), "courses", type_="check")
    op.drop_index(op.f('courses_title_idx'), table_name='courses')
    op.drop_index(op.f('courses_likes_idx'), table_name='courses')
    op.drop_index(op.f('courses_level_idx'), table_name='courses')
    op.drop_index(op.f('courses_is_elective_idx'), table_name='courses')
