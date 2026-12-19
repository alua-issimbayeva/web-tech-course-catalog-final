"""Settings: every parameter is an environment variable (Appendix A, DEP-04).

Local runs read ../.env (the root file that Docker Compose also uses) and then
api/.env, whose values win; inside a container the variables come from Compose.
"""

import sys
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, ValidationError, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# the sample key from .env.example: fine on a laptop, refused in production
EXAMPLE_SECRET_KEY = "dev-only-change-me-0123456789abcdef0123456789abcdef"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=("../.env", ".env"), extra="ignore")

    env: Literal["development", "production"] = "development"

    # required: without a database address the application refuses to start
    database_url: str
    # required, no default: 32 characters = 256 bits, the minimum for HS256 (RFC 7518, §3.2)
    secret_key: str = Field(min_length=32)
    access_token_minutes: int = Field(default=15, ge=1)

    # the frontend address: the only CORS origin and the expected Origin of a WebSocket
    frontend_origin: str = "http://localhost:3000"

    # GraphQL introspection; always off in production (SEC-09, SEC-11)
    graphql_introspection: bool = True

    # the first administrator in production (SEC-11)
    admin_email: str | None = None
    admin_password: SecretStr | None = None

    # AI (AI-01): mock works without a network and without a key
    ai_mode: Literal["mock", "live"] = "mock"
    openai_api_key: SecretStr | None = None
    # empty: OpenAI itself; or an OpenAI-compatible API, such as Google Gemini's
    openai_base_url: str | None = None
    openai_model: str = "gpt-4.1-mini"
    openai_embedding_model: str = "text-embedding-3-small"
    embedding_dimensions: int = Field(default=256, ge=8, le=3072)
    search_min_score: float = Field(default=0.3, ge=-1, le=1)

    # video files (VID-03, SEC-14)
    video_dir: Path = Path("/data/videos")
    max_video_mb: int = Field(default=50, ge=1)

    # print every SQL statement (only on your own machine)
    sql_echo: bool = False

    @property
    def is_production(self) -> bool:
        return self.env == "production"

    @property
    def introspection_enabled(self) -> bool:
        return self.graphql_introspection and not self.is_production

    @property
    def max_video_bytes(self) -> int:
        return self.max_video_mb * 1024 * 1024

    @model_validator(mode="after")
    def check_production(self) -> "Settings":
        if self.is_production:
            if self.secret_key == EXAMPLE_SECRET_KEY:
                raise ValueError("SECRET_KEY is the example from .env.example")
            if not self.admin_email or not self.admin_password:
                raise ValueError("ADMIN_EMAIL and ADMIN_PASSWORD are required")
        # an empty line in .env (OPENAI_BASE_URL=) means "not set": OpenAI itself
        if not (self.openai_base_url or "").strip():
            self.openai_base_url = None
        if self.frontend_origin.endswith("/"):
            raise ValueError("FRONTEND_ORIGIN must not end with a slash")
        return self


def load_settings() -> Settings:
    try:
        return Settings()
    except ValidationError as exc:
        # a short, clear message instead of a traceback; values are not printed
        lines = []
        for err in exc.errors():
            name = ".".join(str(part) for part in err["loc"]).upper() or "settings"
            lines.append(f"  {name}: {err['msg']}")
        sys.exit("Configuration error (see .env.example):\n" + "\n".join(lines))


settings = load_settings()
