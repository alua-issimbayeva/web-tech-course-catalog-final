"""python reindex.py: compute missing and outdated course embeddings (AI-05).

Outdated means another text (content_hash) or another model. The entrypoint runs
it after the migrations; a failure (for example AI_MODE=live without a key) is
reported and the API starts anyway, with search waiting for the next run.
"""

import sys

from assistant import refresh_embeddings
from db import SessionLocal
from errors import ServiceError


def main() -> int:
    with SessionLocal() as db:
        try:
            count = refresh_embeddings(db)
        except ServiceError as error:
            print(f"reindex: skipped, {error.message}", file=sys.stderr)
            return 1
    print(f"reindex: {count} course embedding(s) updated")
    return 0


if __name__ == "__main__":
    sys.exit(main())
