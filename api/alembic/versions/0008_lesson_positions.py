"""lesson positions

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-18 16:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0008"
down_revision: str | Sequence[str] | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # extra feature "Resume where you left off": one row per student and lesson
    op.create_table(
        "lesson_positions",
        sa.Column("student_id", sa.BigInteger(), nullable=False),
        sa.Column("lesson_id", sa.BigInteger(), nullable=False),
        sa.Column("position_seconds", sa.Integer(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "position_seconds BETWEEN 0 AND 21600",
            name=op.f("lesson_positions_position_seconds_check"),
        ),
        sa.ForeignKeyConstraint(
            ["lesson_id"],
            ["lessons.id"],
            name=op.f("lesson_positions_lesson_id_fkey"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["student_id"],
            ["students.id"],
            name=op.f("lesson_positions_student_id_fkey"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("student_id", "lesson_id", name=op.f("lesson_positions_pkey")),
    )
    op.create_index(
        op.f("lesson_positions_lesson_id_idx"), "lesson_positions", ["lesson_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("lesson_positions_lesson_id_idx"), table_name="lesson_positions")
    op.drop_table("lesson_positions")
