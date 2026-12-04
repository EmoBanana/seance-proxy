"""Shared fixtures: a temp app data dir, a mocked exchange and a mocked Ollama (both with respx)."""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx

from backend import crew
from backend.config import resolve
from backend.familiar import Familiar
from backend.model import skill_instructions
from backend.server import SAMPLE_NOTES, SKILL_PATH, create_app

EXCHANGE = "http://exchange.test"
OLLAMA = "http://ollama.test"
TOKEN = "familiar-test-token-7f3a"
SECRET = "proxy-test-secret"


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def data_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    for name in ("FAMILIAR_EXCHANGE_URL", "FAMILIAR_JACK", "FAMILIAR_TOKEN", "FAMILIAR_NOTES_DIR", "OLLAMA_HOST", "FAMILIAR_OLLAMA_MODEL", "FAMILIAR_POLL_SECONDS"):
        monkeypatch.delenv(name, raising=False)
    data = tmp_path / "data"
    monkeypatch.setenv("FAMILIAR_DATA_DIR", str(data))
    monkeypatch.setenv("KIROCREW_PROXY_SECRET", SECRET)
    monkeypatch.setenv("KIROCREW_APP_NAME", "seance-familiar")
    data.mkdir()
    shutil.copytree(SAMPLE_NOTES, data / "notes")
    (data / "logs").mkdir()
    return data


def make_config(data_dir: Path, **overrides: Any):
    saved = {
        "exchangeUrl": EXCHANGE,
        "familiarToken": TOKEN,
        "ollamaHost": OLLAMA,
        "notesDir": str(data_dir / "notes"),
        **overrides,
    }
    return resolve(saved, data_dir, env={})


@pytest.fixture
def familiar(data_dir: Path) -> Familiar:
    return Familiar(make_config(data_dir), data_dir=data_dir, instructions=skill_instructions(SKILL_PATH))


@pytest.fixture
def mock() -> respx.MockRouter:
    with respx.mock(assert_all_called=False, assert_all_mocked=True) as router:
        yield router


class FakeExchange:
    """Routes for the exchange's familiar API, with a settable queue."""

    def __init__(self, router: respx.MockRouter) -> None:
        self.queue: list[dict[str, Any]] = []
        self.answer_status = 200
        self.heartbeat = router.post(f"{EXCHANGE}/api/familiar/heartbeat").mock(return_value=httpx.Response(200, json={"ok": True, "jack": "@wenn"}))
        self.calls = router.get(f"{EXCHANGE}/api/familiar/calls").mock(side_effect=self._calls)
        self.answer = router.post(f"{EXCHANGE}/api/familiar/answer").mock(side_effect=self._answer)
        self.pull_plugs = router.post(f"{EXCHANGE}/api/familiar/pull-plugs").mock(
            return_value=httpx.Response(200, json={"jack": "@wenn", "closed": ["line-ana-wenn", "line-ben-wenn"]})
        )

    def _calls(self, request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"jack": request.url.params.get("jack"), "calls": self.queue})

    def _answer(self, request: httpx.Request) -> httpx.Response:
        if self.answer_status == 404:
            return httpx.Response(404, json={"error": "NOT_QUEUED"})
        body = json.loads(request.content)
        return httpx.Response(200, json={"result": {"id": "res-1", "decision": "DELIVERED", "value": body["value"], "bits": "1.4 of 8"}})

    def answers(self) -> list[dict[str, Any]]:
        return [json.loads(c.request.content) for c in self.answer.calls]


class FakeOllama:
    """`POST /api/chat` and `GET /api/tags`. `replies` maps a model name to a response or exception."""

    def __init__(self, router: respx.MockRouter) -> None:
        self.replies: dict[str, Any] = {}
        self.default: Any = reply("AT_RISK", "high")
        self.chat = router.post(f"{OLLAMA}/api/chat").mock(side_effect=self._chat)
        self.tags = router.get(f"{OLLAMA}/api/tags").mock(return_value=httpx.Response(200, json={"models": []}))

    def _chat(self, request: httpx.Request) -> httpx.Response:
        model = json.loads(request.content)["model"]
        out = self.replies.get(model, self.default)
        if isinstance(out, BaseException) or (isinstance(out, type) and issubclass(out, BaseException)):
            raise out
        return out

    def requests(self) -> list[dict[str, Any]]:
        return [json.loads(c.request.content) for c in self.chat.calls]


def reply(answer: Any, confidence: Any = "high", raw: str | None = None) -> httpx.Response:
    content = raw if raw is not None else json.dumps({"answer": answer, "confidence": confidence})
    return httpx.Response(
        200,
        json={"model": "gemma4:26b", "created_at": "2026-12-04T09:00:00Z", "message": {"role": "assistant", "content": content}, "done": True},
    )


@pytest.fixture
def exchange(mock: respx.MockRouter) -> FakeExchange:
    return FakeExchange(mock)


@pytest.fixture
def ollama(mock: respx.MockRouter) -> FakeOllama:
    return FakeOllama(mock)


def make_call(**overrides: Any) -> dict[str, Any]:
    return {
        "callId": "call-1",
        "caller": "Ana",
        "topic": "release_status",
        "question": "Is the Client X 4.2 release on track?",
        "allowedAnswers": ["ON_TRACK", "AT_RISK", "LATE", "NEEDS_REVIEW"],
        "askFirst": True,
        "bitsLeft": "2.4 of 8",
        "queuedAt": 1_796_000_000_000,
        **overrides,
    }


def signed_headers(method: str, target: str, body: bytes = b"", secret: str = SECRET, ts: int | None = None) -> dict[str, str]:
    return {crew.PROXY_HEADER: crew.sign(secret, method, target, body, ts), "content-type": "application/json"}


class Api:
    """Signed requests to the backend, through ASGI (no network)."""

    def __init__(self, familiar: Familiar) -> None:
        self.app = create_app(familiar, start_polling=False)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app), base_url="http://familiar.local")

    async def request(self, method: str, target: str, body: Any = None, *, sign: bool = True, headers: dict[str, str] | None = None) -> httpx.Response:
        content = b"" if body is None else json.dumps(body).encode()
        hdrs = signed_headers(method, target, content) if sign else {"content-type": "application/json"}
        hdrs.update(headers or {})
        return await self.client.request(method, target, content=content, headers=hdrs)

    async def close(self) -> None:
        await self.client.aclose()


@pytest.fixture
async def api(familiar: Familiar, mock: respx.MockRouter):
    client = Api(familiar)
    yield client
    await client.close()
