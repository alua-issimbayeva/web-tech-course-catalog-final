"""The AI client: mock and live behind one interface (AI-01, AI-03, AI-04).

AI_MODE=mock (the default) answers deterministically with no network and no key,
so docker compose up and check_all.py need neither. Its vector is a hashed bag
of words: texts that share words get close vectors, so search can be checked
without a key. AI_MODE=live calls a model through the official OpenAI SDK: OpenAI
itself, or any provider with an OpenAI-compatible API (OPENAI_BASE_URL), such as
Google Gemini.

Every failure of the model reaches the caller as ServiceError ai-unavailable (503)
or ai-bad-response (502); the rest of the application keeps working.
"""

import hashlib
import logging
import math
import re
import time
from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel

from config import settings
from errors import ServiceError

log = logging.getLogger("catalog.ai")

PROMPTS = Path(__file__).parent / "prompts"
TIMEOUT_SECONDS = 20
# a limit on every answer; thinking models count their reasoning in it too
MAX_OUTPUT_TOKENS = 2000

Answer = TypeVar("Answer", bound=BaseModel)


def prompt(name: str) -> str:
    """A system instruction from api/prompts/, never assembled in code (AI-03)."""
    return (PROMPTS / f"{name}.md").read_text(encoding="utf-8")


def unavailable(reason: str) -> ServiceError:
    return ServiceError("ai-unavailable", f"The AI assistant is unavailable right now ({reason})")


# --- the mock: a hashed bag of words -------------------------------------------

# Words that say nothing about a course's topic: without them a question like
# "which course teaches React?" lands on React, not on every course.
STOP_WORDS = set(
    """a an and are as at be by can do does for from how i in into is it its me my of on or
    the their them there these this to was what when where which who why will with you your
    want would like learn learning teach teaches teaching course courses about any some
    show tell give need get know study start level""".split()
)


def words(text: str) -> list[str]:
    """Lower-case words without stop words, with a crude stem (plural, -ing)."""
    result = []
    for word in re.findall(r"[a-z0-9]+", text.lower()):
        if word in STOP_WORDS or len(word) < 2:
            continue
        if len(word) > 5 and word.endswith("ing"):
            word = word[:-3]  # testing -> test
        elif word.endswith("sses"):
            word = word[:-2]  # classes -> class
        elif len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "sis")):
            word = word[:-1]  # databases -> database, apis -> api; class, analysis stay
        result.append(word)
    return result


# Each word lands on a few signed positions instead of one: a shared word still
# counts in full, while two different words that collide add only small noise
# that tends to cancel, instead of one big accidental match.
POSITIONS_PER_WORD = 4


def mock_vector(text: str, dimensions: int) -> list[float]:
    vector = [0.0] * dimensions
    weight = 1 / math.sqrt(POSITIONS_PER_WORD)
    for word in words(text):
        digest = hashlib.blake2b(word.encode(), digest_size=3 * POSITIONS_PER_WORD).digest()
        for part in range(POSITIONS_PER_WORD):
            chunk = digest[3 * part : 3 * part + 3]
            index = int.from_bytes(chunk[:2], "big") % dimensions
            vector[index] += weight if chunk[2] % 2 == 0 else -weight
    norm = math.sqrt(sum(value * value for value in vector))
    if norm == 0:
        return [0.0] * (dimensions - 1) + [1.0]  # a text with no words: matches nothing
    return [value / norm for value in vector]


def shorten(vector: list[float], dimensions: int) -> list[float]:
    """The first `dimensions` numbers, normalized again to length 1."""
    if len(vector) < dimensions:
        raise ValueError(f"the vector has {len(vector)} numbers, fewer than {dimensions}")
    head = vector[:dimensions]
    norm = math.sqrt(sum(value * value for value in head)) or 1.0
    return [value / norm for value in head]


# --- the client -----------------------------------------------------------------


class Client:
    def __init__(self) -> None:
        self.mode = settings.ai_mode
        self.chat_model = "mock" if self.mode == "mock" else settings.openai_model
        self.embedding_model = (
            f"mock-bow-{settings.embedding_dimensions}"
            if self.mode == "mock"
            else settings.openai_embedding_model
        )
        self._openai = None

    def _sdk(self):
        """The OpenAI client, created on first use; without a key: ai-unavailable."""
        key = settings.openai_api_key.get_secret_value() if settings.openai_api_key else ""
        if not key:
            raise unavailable("no API key is configured")
        if self._openai is None:
            from openai import OpenAI

            # AI-04: at most 20 s per call and at most one retry by the SDK;
            # base_url None means OpenAI itself
            self._openai = OpenAI(
                api_key=key,
                base_url=settings.openai_base_url,
                timeout=TIMEOUT_SECONDS,
                max_retries=1,
            )
        return self._openai

    def embed(self, texts: list[str]) -> list[list[float]]:
        if self.mode == "mock":
            started = time.monotonic()
            vectors = [mock_vector(text, settings.embedding_dimensions) for text in texts]
            # the same line as in live, so the log can be shown without a key
            log.info(
                "embedding model=%s inputs=%d ms=%d tokens=0",
                self.embedding_model,
                len(texts),
                (time.monotonic() - started) * 1000,
            )
            return vectors
        import openai

        dimensions = settings.embedding_dimensions
        # OpenAI shortens the vector itself; another provider may not accept the
        # parameter, so its full vector is shortened here instead (both models
        # are trained so that the first N numbers keep the meaning)
        extra = {"dimensions": dimensions} if settings.openai_base_url is None else {}
        started = time.monotonic()
        try:
            result = self._sdk().embeddings.create(
                model=self.embedding_model, input=texts, **extra
            )
            vectors = [shorten(item.embedding, dimensions) for item in result.data]
        except openai.APIError as error:
            log.warning("embedding failed: %s", type(error).__name__)
            raise unavailable("the embedding service did not answer") from error
        except ValueError as error:  # a vector shorter than EMBEDDING_DIMENSIONS
            log.warning("embedding failed: %s", error)
            raise unavailable("the embedding model gives vectors of another size") from error
        # the model, the time and the tokens; never the text (AI-04, SEC-12)
        log.info(
            "embedding model=%s inputs=%d ms=%d tokens=%d",
            self.embedding_model,
            len(texts),
            (time.monotonic() - started) * 1000,
            result.usage.total_tokens if result.usage else 0,
        )
        return vectors

    def complete(self, system: str, messages: list[str], schema: type[Answer]) -> Answer:
        """One structured answer from the chat model (live mode only).

        `messages` are user messages: data, passed separately from the instruction,
        so text inside them cannot rewrite it (AI-03). The SDK checks the answer
        against `schema`; a malformed answer raises ai-bad-response.
        """
        import openai

        started = time.monotonic()
        try:
            # Chat Completions: the format that OpenAI and the compatible
            # providers (Gemini) share; the instruction is the system message
            response = self._sdk().chat.completions.parse(
                model=self.chat_model,
                messages=[
                    {"role": "system", "content": system},
                    *({"role": "user", "content": text} for text in messages),
                ],
                response_format=schema,
                max_tokens=MAX_OUTPUT_TOKENS,
            )
        except openai.APIError as error:
            log.warning("chat failed: model=%s error=%s", self.chat_model, type(error).__name__)
            raise unavailable("the model did not answer") from error
        except (
            ValueError,  # the answer did not match the schema
            openai.LengthFinishReasonError,  # cut off at max_output_tokens
            openai.ContentFilterFinishReasonError,
        ) as error:
            raise ServiceError("ai-bad-response", "The AI answer was malformed") from error
        usage = response.usage
        log.info(
            "chat model=%s ms=%d input_tokens=%s output_tokens=%s",
            self.chat_model,
            (time.monotonic() - started) * 1000,
            usage.prompt_tokens if usage else "?",
            usage.completion_tokens if usage else "?",
        )
        message = response.choices[0].message if response.choices else None
        if message is None or message.parsed is None:
            # empty, or the model refused (message.refusal)
            raise ServiceError("ai-bad-response", "The AI answer was empty")
        return message.parsed


client = Client()
