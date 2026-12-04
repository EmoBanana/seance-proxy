"""Séance Familiar backend (FastAPI). Started by the Kiro Crew gateway; reverse-proxied and HMAC-signed.

Run locally: `python backend/server.py` (port from PORT, else 8787).
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

if __package__ in (None, ""):  # started as a script: make `backend` importable
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.responses import JSONResponse

from backend import crew
from backend.config import Config, ConfigError, apply_update, resolve
from backend.familiar import Familiar, FamiliarError
from backend.model import skill_instructions

APP_NAME = "seance-familiar"
APP_ROOT = Path(__file__).resolve().parent.parent
SKILL_PATH = APP_ROOT / "skills" / "answer-a-summons" / "SKILL.md"
SAMPLE_NOTES = APP_ROOT / "notes"
DEFAULT_PORT = 8787

log = logging.getLogger("seance-familiar")


def prepare_data_dir(data_dir: Path) -> None:
    """Make sure notes/ (seeded from the repo's sample notes) and logs/ exist."""
    notes = data_dir / "notes"
    if not notes.exists():
        if SAMPLE_NOTES.is_dir():
            shutil.copytree(SAMPLE_NOTES, notes)
        else:
            notes.mkdir(parents=True)
    (data_dir / "logs").mkdir(parents=True, exist_ok=True)


async def load_config(data_dir: Path) -> Config:
    return resolve(await crew.get_app_config(), data_dir)


async def require_proxy(request: Request) -> None:
    """Every route but /health must come signed from the Crew gateway."""
    if not await crew.verify_proxy_request(request, APP_NAME):
        raise _Unauthorized()


class _Unauthorized(Exception):
    pass


def _error(exc: FamiliarError, **extra: Any) -> JSONResponse:
    return JSONResponse({"error": exc.code, "message": exc.message, **extra}, status_code=exc.status)


def create_app(familiar: Familiar | None = None, *, start_polling: bool = True) -> FastAPI:
    """The FastAPI app. Tests pass their own Familiar and turn the poller off."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if app.state.familiar is None:
            data_dir = crew.get_app_data_dir()
            prepare_data_dir(data_dir)
            config = await load_config(data_dir)
            app.state.familiar = Familiar(config, data_dir=data_dir, instructions=skill_instructions(SKILL_PATH))
        if start_polling:
            app.state.familiar.start()
        try:
            yield
        finally:
            await app.state.familiar.stop()

    app = FastAPI(title="Séance Familiar", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.familiar = familiar

    @app.exception_handler(_Unauthorized)
    async def unauthorized(_: Request, __: _Unauthorized) -> JSONResponse:
        return JSONResponse({"error": "unauthorized"}, status_code=401)

    def fam(request: Request) -> Familiar:
        return request.app.state.familiar

    async def health() -> dict[str, bool]:
        return {"ok": True}

    app.add_api_route("/health", health, methods=["GET"])
    app.add_api_route("/api/health", health, methods=["GET"])

    router = APIRouter(dependencies=[Depends(require_proxy)])

    @router.get("/status")
    async def status(request: Request) -> dict[str, Any]:
        return await fam(request).status()

    @router.get("/calls")
    async def calls(request: Request) -> dict[str, Any]:
        f = fam(request)
        return {"pending": [r.public() for r in f.pending()], "recent": [r.public() for r in f.recent()]}

    @router.post("/calls/{call_id}/approve")
    async def approve(call_id: str, request: Request) -> Any:
        body = await _json_body(request)
        value = body.get("value") if isinstance(body, dict) else None
        if value is not None and not isinstance(value, str):
            return JSONResponse({"error": "NOT_ALLOWED", "message": "That answer is not allowed for this call."}, status_code=400)
        try:
            record = await fam(request).approve(call_id, value)
        except FamiliarError as exc:
            return _error(exc)
        return {"call": record.public()}

    @router.post("/calls/{call_id}/deny")
    async def deny(call_id: str, request: Request) -> Any:
        try:
            record = await fam(request).deny(call_id)
        except FamiliarError as exc:
            return _error(exc)
        return {"call": record.public()}

    @router.post("/pull-plugs")
    async def pull_plugs(request: Request) -> Any:
        try:
            closed = await fam(request).pull_plugs()
        except FamiliarError as exc:
            return _error(exc, paused=True)
        return {"paused": True, "closed": closed}

    @router.post("/resume")
    async def resume(request: Request) -> dict[str, bool]:
        fam(request).resume()
        return {"paused": False}

    @router.get("/config")
    async def get_config(request: Request) -> dict[str, Any]:
        return fam(request).config.public()

    @router.put("/config")
    async def put_config(request: Request) -> Any:
        f = fam(request)
        body = await _json_body(request)
        try:
            updated = apply_update(f.config, body)
        except ConfigError as exc:
            return JSONResponse({"error": "BAD_SETTING", "field": exc.field, "message": str(exc)}, status_code=400)
        await crew.set_app_config(updated.stored())
        await f.update_config(updated)
        return updated.public()

    @router.post("/test-model")
    async def test_model(request: Request) -> dict[str, Any]:
        return await fam(request).test_model()

    app.include_router(router)
    app.include_router(router, prefix="/api")
    return app


async def _json_body(request: Request) -> Any:
    raw = await request.body()
    if not raw.strip():
        return {}
    try:
        return json.loads(raw)
    except ValueError:
        return None


app = create_app()


def main() -> None:
    import uvicorn

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    port = int(os.environ.get("PORT") or DEFAULT_PORT)
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="info")


if __name__ == "__main__":
    main()
