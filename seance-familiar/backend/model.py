"""Ask the local model (Ollama) for exactly one allowed answer, and check its reply."""

from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

import httpx
import ollama

from .config import FALLBACK_MODEL

TIMEOUT_SECONDS = 30.0
CONFIDENCES = ("high", "medium", "low")
NEEDS_REVIEW = "NEEDS_REVIEW"

log = logging.getLogger("seance-familiar.model")


@dataclass(frozen=True)
class Draft:
    answer: str
    confidence: str
    model: str


@dataclass(frozen=True)
class NoDraft:
    """No usable answer. reason: ollama_unreachable, model_failed or invalid_reply."""

    reason: str
    model: str | None = None


def skill_instructions(skill_path: Path) -> str:
    """The SKILL.md body below its YAML front matter."""
    text = skill_path.read_text(encoding="utf-8")
    if text.startswith("---"):
        end = text.find("\n---", 3)
        if end != -1:
            text = text[end + 4 :]
    return text.strip()


def answer_schema(allowed: Sequence[str]) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "answer": {"type": "string", "enum": list(allowed)},
            "confidence": {"type": "string", "enum": list(CONFIDENCES)},
        },
        "required": ["answer", "confidence"],
        "additionalProperties": False,
    }


def call_card(caller: str, topic: str, question: str, allowed: Sequence[str], notes: str) -> str:
    return "\n".join(
        [
            f"FROM: {caller}",
            f"TOPIC: {topic}",
            f"QUESTION: {question}",
            f"ALLOWED ANSWERS: {' | '.join(allowed)}",
            "NOTES:",
            notes.strip() or "(no matching notes)",
        ]
    )


def validate_reply(content: Any, allowed: Sequence[str]) -> tuple[str, str] | None:
    """(answer, confidence) when the reply is exactly one allowed answer; None otherwise.

    Low confidence becomes NEEDS_REVIEW when that answer is allowed.
    """
    if isinstance(content, (bytes, bytearray)):
        content = content.decode("utf-8", "replace")
    if isinstance(content, str):
        try:
            content = json.loads(content)
        except ValueError:
            return None
    if not isinstance(content, dict) or set(content) != {"answer", "confidence"}:
        return None
    answer, confidence = content["answer"], content["confidence"]
    if not isinstance(answer, str) or answer not in list(allowed):
        return None
    if not isinstance(confidence, str) or confidence not in CONFIDENCES:
        return None
    if confidence == "low" and NEEDS_REVIEW in allowed:
        answer = NEEDS_REVIEW
    return answer, confidence


def _content(response: Any) -> Any:
    try:
        return response["message"]["content"]
    except (KeyError, TypeError):
        message = getattr(response, "message", None)
        return getattr(message, "content", None)


class LocalModel:
    """Schema-forced chat with a fallback model. One call at a time."""

    def __init__(self, host: str, model: str, instructions: str, fallback: str = FALLBACK_MODEL, timeout: float = TIMEOUT_SECONDS) -> None:
        self.host = host
        self.model = model
        self.fallback = fallback
        self.instructions = instructions
        self.timeout = timeout
        self._lock = asyncio.Lock()

    def _client(self) -> ollama.AsyncClient:
        return ollama.AsyncClient(host=self.host, timeout=self.timeout + 5)

    async def _chat(self, model: str, user: str, allowed: Sequence[str]) -> Any:
        client = self._client()
        try:
            response = await asyncio.wait_for(
                client.chat(
                    model=model,
                    messages=[
                        {"role": "system", "content": self.instructions},
                        {"role": "user", "content": user},
                    ],
                    format=answer_schema(allowed),
                    think=False,
                    options={"temperature": 0},
                ),
                self.timeout,
            )
        finally:
            close = getattr(client, "close", None)
            if close is not None:
                await close()
        return _content(response)

    async def draft(self, user: str, allowed: Sequence[str]) -> Draft | NoDraft:
        models = [self.model] + ([self.fallback] if self.fallback and self.fallback != self.model else [])
        async with self._lock:
            last = NoDraft("model_failed")
            for index, model in enumerate(models):
                try:
                    content = await self._chat(model, user, allowed)
                except ConnectionError:
                    return NoDraft("ollama_unreachable")
                except (asyncio.TimeoutError, httpx.TimeoutException):
                    log.warning("model %s timed out", model)
                    last = NoDraft("model_failed", model)
                    continue
                except ollama.ResponseError as exc:
                    if exc.status_code == 404 and index + 1 < len(models):
                        log.warning("model %s is missing; trying %s", model, models[index + 1])
                        last = NoDraft("model_failed", model)
                        continue
                    log.warning("model %s failed with status %s", model, exc.status_code)
                    return NoDraft("model_failed", model)
                except httpx.HTTPError as exc:
                    log.warning("model %s request failed: %s", model, type(exc).__name__)
                    return NoDraft("ollama_unreachable")
                checked = validate_reply(content, allowed)
                if checked is None:
                    return NoDraft("invalid_reply", model)
                return Draft(checked[0], checked[1], model)
            return last

    async def reachable(self, timeout: float = 1.5) -> bool:
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.get(f"{self.host.rstrip('/')}/api/tags")
            return response.status_code == 200
        except httpx.HTTPError:
            return False
