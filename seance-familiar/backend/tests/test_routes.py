"""Routes: HMAC-verified (401 and no change otherwise), token never returned, config validation."""

from __future__ import annotations

import json
import time
from pathlib import Path

import pytest

from backend import crew
from backend.familiar import PENDING, Familiar
from backend.server import SAMPLE_NOTES, prepare_data_dir

from conftest import SECRET, TOKEN, Api, FakeExchange, FakeOllama, make_call

pytestmark = pytest.mark.anyio

PROTECTED = [
    ("GET", "/status", None),
    ("GET", "/calls", None),
    ("POST", "/calls/call-1/approve", {"value": "ON_TRACK"}),
    ("POST", "/calls/call-1/deny", None),
    ("POST", "/pull-plugs", None),
    ("POST", "/resume", None),
    ("GET", "/config", None),
    ("PUT", "/config", {"exchangeUrl": "https://evil.example.com"}),
    ("POST", "/test-model", None),
]


async def queued(familiar: Familiar, exchange: FakeExchange) -> None:
    exchange.queue = [make_call()]
    await familiar.poll_once()
    await familiar.drain()
    assert familiar.calls["call-1"].status == PENDING


async def test_health_needs_no_signature(api: Api) -> None:
    for path in ("/health", "/api/health"):
        response = await api.request("GET", path, sign=False)
        assert (response.status_code, response.json()) == (200, {"ok": True})


@pytest.mark.parametrize("prefix", ["", "/api"])
@pytest.mark.parametrize(("method", "path", "body"), PROTECTED)
async def test_an_unsigned_request_gets_401_and_changes_nothing(api: Api, familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama, method, path, body, prefix) -> None:
    await queued(familiar, exchange)
    before = (familiar.calls["call-1"].status, familiar.paused, familiar.config)
    chat_calls = ollama.chat.call_count
    response = await api.request(method, prefix + path, body, sign=False)
    assert response.status_code == 401
    assert response.json() == {"error": "unauthorized"}
    assert (familiar.calls["call-1"].status, familiar.paused, familiar.config) == before
    assert exchange.answer.call_count == 0
    assert exchange.pull_plugs.call_count == 0
    assert ollama.chat.call_count == chat_calls


@pytest.mark.parametrize(
    "header",
    [
        "",
        "garbage",
        f"{int(time.time())}:{'0' * 64}",  # wrong signature
        crew.sign("some-other-secret", "POST", "/calls/call-1/approve", b'{"value": "ON_TRACK"}'),  # wrong key
        crew.sign(SECRET, "POST", "/calls/call-1/approve", b'{"value": "ON_TRACK"}', ts=int(time.time()) - 120),  # stale
        crew.sign(SECRET, "POST", "/calls/call-1/approve", b'{"value": "AT_RISK"}'),  # signed a different body
        crew.sign(SECRET, "POST", "/calls/call-2/approve", b'{"value": "ON_TRACK"}'),  # signed a different path
        crew.sign(SECRET, "GET", "/calls/call-1/approve", b'{"value": "ON_TRACK"}'),  # signed a different method
    ],
)
async def test_an_hmac_failure_returns_401_and_sends_nothing(api: Api, familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama, header: str) -> None:
    await queued(familiar, exchange)
    response = await api.client.post(
        "/calls/call-1/approve",
        content=b'{"value": "ON_TRACK"}',
        headers={crew.PROXY_HEADER: header, "content-type": "application/json"},
    )
    assert response.status_code == 401
    assert familiar.calls["call-1"].status == PENDING
    assert exchange.answer.call_count == 0


async def test_no_secret_means_every_request_fails(api: Api, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.delenv("KIROCREW_PROXY_SECRET")
    monkeypatch.setenv("KIROCREW_HOME", str(tmp_path / "no-crew"))
    assert (await api.request("GET", "/status")).status_code == 401


async def test_a_signed_approve_sends_one_answer(api: Api, familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    await queued(familiar, exchange)
    response = await api.request("POST", "/api/calls/call-1/approve", {"value": "LATE"})
    assert response.status_code == 200
    assert response.json()["call"]["status"] == "SENT"
    assert exchange.answers() == [{"callId": "call-1", "value": "LATE"}]
    again = await api.request("POST", "/api/calls/call-1/approve", {"value": "LATE"})
    assert again.status_code == 409
    assert exchange.answer.call_count == 1


async def test_approve_refuses_a_value_that_is_not_allowed(api: Api, familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    await queued(familiar, exchange)
    for value in ("on_track", "3 blockers", 3):
        response = await api.request("POST", "/calls/call-1/approve", {"value": value})
        assert response.status_code == 400
    assert exchange.answer.call_count == 0


async def test_calls_lists_pending_and_recent(api: Api, familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    await queued(familiar, exchange)
    body = (await api.request("GET", "/calls")).json()
    assert [c["callId"] for c in body["pending"]] == ["call-1"]
    assert body["pending"][0]["draft"] == "AT_RISK"
    assert body["recent"] == []
    await api.request("POST", "/calls/call-1/deny")
    body = (await api.request("GET", "/calls")).json()
    assert body["pending"] == []
    assert body["recent"][0]["status"] == "DENIED"


async def test_status_never_returns_the_token(api: Api, familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    await familiar.poll_once()
    response = await api.request("GET", "/status")
    body = response.json()
    assert TOKEN not in response.text
    assert body["connected"] is True
    assert body["jack"] == "@wenn"
    assert body["model"] == "gemma4:26b"
    assert body["ollamaReachable"] is True
    assert body["tokenSet"] is True
    assert isinstance(body["lastPoll"], float)
    config = await api.request("GET", "/config")
    assert TOKEN not in config.text
    assert config.json()["tokenSet"] is True


async def test_put_config_validates_and_keeps_the_token_write_only(api: Api, familiar: Familiar, data_dir: Path, ollama: FakeOllama) -> None:
    bad = await api.request("PUT", "/config", {"pollSeconds": 0})
    assert (bad.status_code, bad.json()["field"]) == (400, "pollSeconds")
    unknown = await api.request("PUT", "/config", {"notes": "x"})
    assert unknown.status_code == 400
    ok = await api.request("PUT", "/config", {"jack": "@Wenn", "ollamaModel": "gemma4:12b", "familiarToken": ""})
    assert ok.status_code == 200
    assert ok.json()["jack"] == "@wenn"
    assert familiar.config.familiarToken == TOKEN  # empty token keeps the stored one
    saved = json.loads((data_dir / "config.json").read_text())
    assert saved["ollamaModel"] == "gemma4:12b"
    new = await api.request("PUT", "/config", {"familiarToken": "a-new-token"})
    assert "a-new-token" not in new.text
    assert familiar.config.familiarToken == "a-new-token"


async def test_pull_plugs_route_pauses_and_resume_unpauses(api: Api, familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    response = await api.request("POST", "/pull-plugs")
    assert response.json() == {"paused": True, "closed": ["line-ana-wenn", "line-ben-wenn"]}
    assert familiar.paused is True
    assert (await api.request("GET", "/status")).json()["paused"] is True
    assert (await api.request("POST", "/resume")).json() == {"paused": False}
    assert familiar.paused is False


async def test_test_model_makes_one_schema_forced_call(api: Api, ollama: FakeOllama) -> None:
    from conftest import reply

    ollama.default = reply("AWAKE", "high")
    body = (await api.request("POST", "/test-model")).json()
    assert body["ok"] is True and body["answer"] == "AWAKE" and body["model"] == "gemma4:26b"
    [request] = ollama.requests()
    assert request["format"]["properties"]["answer"]["enum"] == ["AWAKE", "ASLEEP"]
    assert request["options"] == {"temperature": 0}


def test_startup_seeds_notes_and_logs(tmp_path: Path) -> None:
    prepare_data_dir(tmp_path)
    assert sorted(p.name for p in (tmp_path / "notes").iterdir()) == sorted(p.name for p in SAMPLE_NOTES.iterdir())
    assert (tmp_path / "logs").is_dir()
    (tmp_path / "notes" / "mine.md").write_text("# Mine")
    prepare_data_dir(tmp_path)  # an existing notes folder is left alone
    assert (tmp_path / "notes" / "mine.md").exists()
