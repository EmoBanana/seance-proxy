"""The seam between the familiar and Kiro Crew.

`kirocrew-client` is installed from a Kiro Crew checkout, not from PyPI, so the
app cannot list it as a dependency. This module uses it when it is importable
and otherwise falls back to local equivalents that follow the same rules:

- `verify_proxy_request(request, app_name)`: the gateway signs every proxied
  request with `X-KiroCrew-Proxy: <ts>:<hmac>`, an HMAC-SHA256 over
  `"<ts>:<METHOD>:<path[?query]>:<sha256(body)>"` keyed by the app secret, and the
  timestamp must be within 60 seconds.
- `get_app_data_dir()`: `<KIROCREW_HOME>/apps/<name>/data`.
- `get_app_config()` / `set_app_config(cfg)`: the gateway's app config, mirrored
  to `config.json` in the app data directory.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import logging
import os
import time
from pathlib import Path
from typing import Any

from starlette.requests import Request

APP_NAME = "seance-familiar"
PROXY_HEADER = "X-KiroCrew-Proxy"
MAX_SKEW_SECONDS = 60
_MAX_TS_DIGITS = 12
_CONFIG_FILE = "config.json"
_GATEWAY_TIMEOUT = 3.0

log = logging.getLogger("seance-familiar.crew")

try:  # pragma: no cover - depends on the machine
    import kirocrew_client as _kc  # type: ignore[import-not-found]
except Exception:  # noqa: BLE001 - any import failure means "not available"
    _kc = None


def _crew_home() -> Path:
    return Path(os.environ.get("KIROCREW_HOME", str(Path.home() / ".kiro" / "crew")))


def _app_secret(app_name: str) -> str:
    """The per-app proxy secret: the gateway's env var, else the legacy secret file."""
    env_secret = os.environ.get("KIROCREW_PROXY_SECRET", "").strip()
    env_app = os.environ.get("KIROCREW_APP_NAME")
    if env_secret and (env_app is None or env_app == app_name):
        return env_secret
    try:
        return (_crew_home() / "apps" / app_name / ".app_secret").read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def raw_target(request: Request) -> str:
    """The request-target exactly as it arrived: raw path plus `?query` when there is one."""
    raw_path = request.scope.get("raw_path")
    path = raw_path.decode("latin-1") if isinstance(raw_path, (bytes, bytearray)) else request.url.path
    query = request.scope.get("query_string", b"")
    query_str = query.decode("latin-1") if isinstance(query, (bytes, bytearray)) else str(query)
    return f"{path}?{query_str}" if query_str else path


def sign(secret: str, method: str, target: str, body: bytes, ts: int | None = None) -> str:
    """The header value the gateway would send. Used by tests and local tools."""
    stamp = str(int(time.time()) if ts is None else ts)
    body_hash = hashlib.sha256(body or b"").hexdigest()
    msg = f"{stamp}:{method}:{target}:{body_hash}"
    return f"{stamp}:{hmac.new(secret.encode(), msg.encode(), hashlib.sha256).hexdigest()}"


def verify_signature(header: str, *, method: str, target: str, body: bytes, secret: str, now: float | None = None) -> bool:
    """True only for a fresh, valid signature. Fails closed on anything odd."""
    if not secret or not header or ":" not in header:
        return False
    ts_str, _, sig = header.partition(":")
    if not (ts_str.isascii() and ts_str.isdigit()) or len(ts_str) > _MAX_TS_DIGITS or not sig:
        return False
    clock = time.time() if now is None else now
    if abs(clock - int(ts_str)) > MAX_SKEW_SECONDS:
        return False
    body_hash = hashlib.sha256(body or b"").hexdigest()
    msg = f"{ts_str}:{method}:{target}:{body_hash}"
    expected = hmac.new(secret.encode(), msg.encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected.encode("utf-8", "surrogatepass"), sig.encode("utf-8", "surrogatepass"))


async def verify_proxy_request(request: Request, app_name: str) -> bool:
    """Whether `request` was signed by the Crew gateway's reverse proxy for `app_name`."""
    body = await request.body()
    return verify_signature(
        request.headers.get(PROXY_HEADER, ""),
        method=request.method,
        target=raw_target(request),
        body=body,
        secret=_app_secret(app_name),
    )


def get_app_data_dir() -> Path:
    """The app's own data directory (created if missing)."""
    override = os.environ.get("FAMILIAR_DATA_DIR", "").strip()
    path = Path(override).expanduser() if override else _crew_home() / "apps" / APP_NAME / "data"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _local_config_path() -> Path:
    return get_app_data_dir() / _CONFIG_FILE


def _read_local_config() -> dict[str, Any]:
    try:
        data = json.loads(_local_config_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _write_local_config(cfg: dict[str, Any]) -> None:
    path = _local_config_path()
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(cfg, fh, indent=2, sort_keys=True)
    os.replace(tmp, path)
    os.chmod(path, 0o600)


def _crew_client_class() -> Any:
    if _kc is None:
        return None
    return getattr(_kc, "CrewClient", None) or getattr(_kc, "KiroCrewClient", None)


async def _gateway_config(op: str, cfg: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """Read or write the gateway's app config through kirocrew_client; None when unavailable."""
    cls = _crew_client_class()
    if cls is None or os.environ.get("FAMILIAR_DATA_DIR"):
        return None

    async def run() -> dict[str, Any] | None:
        async with cls(app_name=APP_NAME) as mc:
            if op == "get":
                data = await mc.get_app_config()
                return data if isinstance(data, dict) else {}
            await mc.set_app_config(cfg or {})
            return cfg

    try:
        return await asyncio.wait_for(run(), _GATEWAY_TIMEOUT)
    except Exception as exc:  # noqa: BLE001 - the local copy is the fallback
        log.info("Crew app config %s unavailable (%s); using the local copy", op, type(exc).__name__)
        return None


async def get_app_config() -> dict[str, Any]:
    """The saved app config: the gateway's when reachable, else the local copy."""
    remote = await _gateway_config("get")
    if remote is not None:
        config = remote.get("config") if isinstance(remote.get("config"), dict) else remote
        return dict(config)
    return _read_local_config()


async def set_app_config(cfg: dict[str, Any]) -> None:
    """Save the app config to the gateway (when reachable) and to the local copy."""
    _write_local_config(cfg)
    await _gateway_config("set", cfg)
