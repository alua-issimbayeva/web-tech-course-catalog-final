"""lower-case e-mails, rate events

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-18 01:40:34.160094

FR-03: an e-mail is stored in lower case, and the database enforces it, so that
A@x.kz and a@x.kz can never be two accounts. Existing rows are lowered first.
SEC-03: rate_events counts failed sign-ins (and later AI requests) per key.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0004"
down_revision: str | Sequence[str] | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("UPDATE students SET email = lower(email) WHERE email <> lower(email)")
    op.execute("UPDATE users SET email = lower(email) WHERE email <> lower(email)")
    op.create_check_constraint(op.f("students_email_lower_check"), "students", "email = lower(email)")
    op.create_check_constraint(op.f("users_email_lower_check"), "users", "email = lower(email)")

    op.create_table(
        "rate_events",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("rate_events_pkey")),
    )
    op.create_index(
        op.f("rate_events_key_created_at_idx"), "rate_events", ["key", "created_at"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("rate_events_key_created_at_idx"), table_name="rate_events")
    op.drop_table("rate_events")
    op.drop_constraint(op.f("users_email_lower_check"), "users", type_="check")
    op.drop_constraint(op.f("students_email_lower_check"), "students", type_="check")
