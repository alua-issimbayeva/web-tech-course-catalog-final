"""course embeddings

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-18 14:10:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from pgvector.sqlalchemy import Vector

from alembic import op
from config import settings

# revision identifiers, used by Alembic.
revision: str = "0007"
down_revision: str | Sequence[str] | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # AI-05: vectors live next to the data, in PostgreSQL with pgvector. The
    # dimension is EMBEDDING_DIMENSIONS at the time of this migration; changing it
    # later needs a new migration (and python reindex.py).
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    op.create_table(
        "course_embeddings",
        sa.Column("course_id", sa.Text(), nullable=False),
        sa.Column("model", sa.Text(), nullable=False),
        sa.Column("content_hash", sa.Text(), nullable=False),
        sa.Column("embedding", Vector(settings.embedding_dimensions), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("model <> ''", name=op.f("course_embeddings_model_not_empty_check")),
        sa.CheckConstraint(
            "content_hash ~ '^[0-9a-f]{64}$'",
            name=op.f("course_embeddings_content_hash_sha256_check"),
        ),
        sa.ForeignKeyConstraint(
            ["course_id"],
            ["courses.id"],
            name=op.f("course_embeddings_course_id_fkey"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("course_id", name=op.f("course_embeddings_pkey")),
    )


def downgrade() -> None:
    op.drop_table("course_embeddings")
    # the extension stays: other databases objects may use it
