"""Familiar settings: defaults, env fallbacks, validation and the token-free public view."""

from __future__ import annotations

import os
import re
from dataclasses import asdict, dataclass, replace
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

DEFAULT_MODEL = "gemma4:26b"
FALLBACK_MODEL = "gemma4:12b"

ENV_NAMES = {
    "exchangeUrl": "FAMILIAR_EXCHANGE_URL",
    "jack": "FAMILIAR_JACK",
    "familiarToken": "FAMILIAR_TOKEN",
    "notesDir": "FAMILIAR_NOTES_DIR",
    "ollamaHost": "OLLAMA_HOST",
    "ollamaModel": "FAMILIAR_OLLAMA_MODEL",
    "pollSeconds": "FAMILIAR_POLL_SECONDS",
}

_JACK = re.compile(r"^@[a-z0-9._-]{1,64}$")
_MODEL = re.compile(r"^[A-Za-z0-9._:/-]{1,128}$")


class ConfigError(ValueError):
    """A setting with a bad value. `field` names it for the UI."""

    def __init__(self, field: str, message: str) -> None:
        super().__init__(message)
        self.field = field


@dataclass(frozen=True)
class Config:
    exchangeUrl: str
    jack: str
    familiarToken: str
    notesDir: str
    ollamaHost: str
    ollamaModel: str
    pollSeconds: float

    def public(self) -> dict[str, Any]:
        """Everything except the token, which is write-only."""
        data = asdict(self)
        data.pop("familiarToken")
        data["tokenSet"] = bool(self.familiarToken)
        data["fallbackModel"] = FALLBACK_MODEL
        return data

    def stored(self) -> dict[str, Any]:
        return asdict(self)


def defaults(data_dir: Path) -> dict[str, Any]:
    return {
        "exchangeUrl": "http://localhost:3000",
        "jack": "@wenn",
        "familiarToken": "",
        "notesDir": str(data_dir / "notes"),
        "ollamaHost": "http://127.0.0.1:11434",
        "ollamaModel": DEFAULT_MODEL,
        "pollSeconds": 2,
    }


def _url(field: str, value: Any) -> str:
    if not isinstance(value, str) or len(value) > 2048:
        raise ConfigError(field, "Enter an http:// or https:// address.")
    text = value.strip().rstrip("/")
    parsed = urlparse(text)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ConfigError(field, "Enter an http:// or https:// address.")
    return text


def validate_value(field: str, value: Any) -> Any:
    """The cleaned value, or ConfigError."""
    if field in ("exchangeUrl", "ollamaHost"):
        return _url(field, value)
    if field == "jack":
        text = value.strip().lower() if isinstance(value, str) else ""
        if not _JACK.match(text):
            raise ConfigError(field, "A jack looks like @wenn.")
        return text
    if field == "familiarToken":
        if not isinstance(value, str) or len(value) > 512:
            raise ConfigError(field, "The token must be text of at most 512 characters.")
        return value.strip()
    if field == "notesDir":
        if not isinstance(value, str) or not value.strip() or len(value) > 4096:
            raise ConfigError(field, "Enter the path of your notes folder.")
        return str(Path(value.strip()).expanduser())
    if field == "ollamaModel":
        text = value.strip() if isinstance(value, str) else ""
        if not _MODEL.match(text):
            raise ConfigError(field, "Enter a model name such as gemma4:26b.")
        return text
    if field == "pollSeconds":
        try:
            number = float(value)
        except (TypeError, ValueError):
            raise ConfigError(field, "Poll every 1 to 60 seconds.") from None
        if isinstance(value, bool) or not 1 <= number <= 60:
            raise ConfigError(field, "Poll every 1 to 60 seconds.")
        return int(number) if number.is_integer() else number
    raise ConfigError(field, f"Unknown setting: {field}.")


def resolve(saved: dict[str, Any], data_dir: Path, env: dict[str, str] | None = None) -> Config:
    """Crew app config first, then env vars, then defaults. Bad saved values fall back too."""
    env = os.environ if env is None else env
    values = defaults(data_dir)
    for field, env_name in ENV_NAMES.items():
        for source in (saved.get(field), env.get(env_name)):
            if source is None or source == "":
                continue
            try:
                values[field] = validate_value(field, source)
                break
            except ConfigError:
                continue
    return Config(**values)


def apply_update(current: Config, update: dict[str, Any]) -> Config:
    """A new Config with the update applied. An empty or absent token keeps the stored one."""
    if not isinstance(update, dict):
        raise ConfigError("body", "Send a JSON object of settings.")
    changes: dict[str, Any] = {}
    for field, value in update.items():
        if field not in ENV_NAMES:
            raise ConfigError(field, f"Unknown setting: {field}.")
        if field == "familiarToken" and (value is None or value == ""):
            continue
        changes[field] = validate_value(field, value)
    return replace(current, **changes)
