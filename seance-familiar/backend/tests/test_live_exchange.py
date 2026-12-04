"""Live run: the real familiar backend against a running Séance Proxy exchange. Only Ollama is mocked.

Skipped unless SEANCE_LIVE_URL is set. Start the exchange locally first, for example from the
seance-proxy repo root:

    MODE=local LLM_PROVIDER=rules DB_PATH=$(mktemp -d)/seance.db FAMILIAR_TOKEN_WENN=live-test-token \\
      npm run build && npm start
    SEANCE_LIVE_URL=http://localhost:3000 SEANCE_LIVE_TOKEN=live-test-token python -m pytest -q backend/tests/test_live_exchange.py

The token defaults to FAMILIAR_TOKEN_WENN. The exchange must run in MODE=local, where the
`x-seance-viewer` header picks who is acting. Use a fresh database: each run spends bits on two lines.
The lines it needs are set up through the exchange's own API, never by editing its data.
"""

from __future__ import annotations

import asyncio
import json
import os
import uuid
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx

from backend.exchange import Exchange
from backend.familiar import PENDING, SENT, Familiar
from backend.model import skill_instructions
from backend.server import SKILL_PATH

from conftest import OLLAMA, Api, make_config, reply

LIVE_URL = os.environ.get("SEANCE_LIVE_URL", "").rstrip("/")
LIVE_TOKEN = os.environ.get("SEANCE_LIVE_TOKEN") or os.environ.get("FAMILIAR_TOKEN_WENN", "")

pytestmark = [
    pytest.mark.anyio,
    pytest.mark.skipif(not LIVE_URL, reason="set SEANCE_LIVE_URL to run against a live exchange"),
]

WAIT_SECONDS = 20.0


def as_viewer(jack: str) -> dict[str, str]:
    return {"x-seance-viewer": jack, "content-type": "application/json"}


async def ensure_line(ex: httpx.AsyncClient, frm: str, topic: str, allowed: list[str], ask_first: bool) -> dict[str, Any]:
    """An open line from `frm` to @wenn on `topic` with the given ask-first setting, opened by @wenn if missing."""
    lines = (await ex.get("/api/lines", headers=as_viewer("@wenn"))).raise_for_status().json()["lines"]
    for line in lines:
        if line["from"] == frm and line["to"] == "@wenn" and line["status"] == "OPEN" and topic in line["topics"]:
            if line["askFirst"] == ask_first:
                return line
            if ask_first:  # owners may only tighten, and turning ask-first on is tightening
                patched = await ex.patch(f"/api/lines/{line['id']}", headers=as_viewer("@wenn"), json={"askFirst": True})
                return patched.raise_for_status().json()["line"]
            pytest.fail(f"{line['id']} asks first and cannot be loosened; use a fresh exchange database")
    created = await ex.post(
        "/api/lines",
        headers=as_viewer("@wenn"),
        json={"from": frm, "to": "@wenn", "topics": [topic], "allowedAnswers": allowed, "budgetBits": 12, "askFirst": ask_first},
    )
    return created.raise_for_status().json()["line"]


async def ring(ex: httpx.AsyncClient, caller: str, text: str) -> dict[str, Any]:
    response = await ex.post(
        "/api/calls",
        headers=as_viewer(caller),
        json={"callerJack": caller, "text": text, "source": "web", "sourceRef": f"familiar-live-{uuid.uuid4()}", "wait": True},
    )
    [result] = response.raise_for_status().json()["results"]
    return result


async def exchange_result(ex: httpx.AsyncClient, call_id: str, viewer: str) -> dict[str, Any]:
    return (await ex.get(f"/api/calls/{call_id}", headers=as_viewer(viewer))).raise_for_status().json()["result"]


async def wait_for(check, what: str) -> Any:
    deadline = asyncio.get_running_loop().time() + WAIT_SECONDS
    while True:
        value = await check()
        if value:
            return value
        if asyncio.get_running_loop().time() > deadline:
            pytest.fail(f"timed out waiting for {what}")
        await asyncio.sleep(0.25)


class Recording(httpx.AsyncHTTPTransport):
    """The familiar's real transport to the exchange, recording every request it sends.

    (respx's own call log counts a passed-through request twice, so it can't count sends.)
    """

    def __init__(self) -> None:
        super().__init__()
        self.sent: list[httpx.Request] = []

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        await request.aread()
        self.sent.append(request)
        return await super().handle_async_request(request)

    def answers(self, call_id: str) -> list[dict[str, Any]]:
        bodies = [json.loads(r.content) for r in self.sent if r.url.path == "/api/familiar/answer"]
        return [b for b in bodies if b["callId"] == call_id]


def fake_ollama(request: httpx.Request) -> httpx.Response:
    """The local model, mocked: AT_RISK for release questions, NO for yes/no ones."""
    allowed = json.loads(request.content)["format"]["properties"]["answer"]["enum"]
    for answer in ("AT_RISK", "NO"):
        if answer in allowed:
            return reply(answer, "high")
    return reply(allowed[0], "high")


async def test_live_exchange_round_trip(data_dir: Path) -> None:
    assert LIVE_TOKEN, "set SEANCE_LIVE_TOKEN (or FAMILIAR_TOKEN_WENN) to the exchange's FAMILIAR_TOKEN_WENN"
    with respx.mock(assert_all_called=False, assert_all_mocked=True) as router:
        router.post(f"{OLLAMA}/api/chat").mock(side_effect=fake_ollama)
        router.get(f"{OLLAMA}/api/tags").mock(return_value=httpx.Response(200, json={"models": []}))
        router.route(url__startswith=LIVE_URL).pass_through()

        wire = Recording()
        familiar = Familiar(
            make_config(data_dir, exchangeUrl=LIVE_URL, familiarToken=LIVE_TOKEN, pollSeconds=1),
            data_dir=data_dir,
            instructions=skill_instructions(SKILL_PATH),
            exchange_factory=lambda c: Exchange(c.exchangeUrl, c.familiarToken, transport=wire),
        )
        api = Api(familiar)
        ex = httpx.AsyncClient(base_url=LIVE_URL, timeout=30)
        try:
            ana_line = await ensure_line(ex, "@ana", "release_status", ["ON_TRACK", "AT_RISK", "LATE"], ask_first=True)
            ben_line = await ensure_line(ex, "@ben", "availability", ["YES", "NO", "NEEDS_REVIEW"], ask_first=False)

            familiar.start()  # the real poll loop: heartbeat + calls every second

            async def familiar_online() -> bool:
                state = (await ex.get("/api/state", headers=as_viewer("@wenn"))).json()
                return state["status"]["familiar"].get("@wenn") is True

            await wait_for(familiar_online, "the exchange to show @wenn's familiar online")

            # 1. Ana's ask-first call waits as PENDING with a draft; nothing is sent.
            ana = await ring(ex, "@ana", "@wenn Is the Client X 4.2 release on track?")
            assert (ana["decision"], ana["status"], ana["lineId"]) == ("CONNECT", "PENDING", ana_line["id"])
            ana_id = ana["id"]

            async def ana_pending() -> dict[str, Any] | None:
                body = (await api.request("GET", "/api/calls")).json()
                return next((c for c in body["pending"] if c["callId"] == ana_id and c["status"] == PENDING), None)

            card = await wait_for(ana_pending, "Ana's call to wait for approval")
            assert card["askFirst"] is True
            assert card["draft"] == "AT_RISK"
            assert card["allowedAnswers"] == ["ON_TRACK", "AT_RISK", "LATE"]
            await asyncio.sleep(2.5)  # a few more polls: still nothing sent
            assert wire.answers(ana_id) == []
            assert (await exchange_result(ex, ana_id, "@ana"))["status"] == "PENDING"

            # 2. Approve sends exactly one value, and the exchange reports it delivered.
            approved = await api.request("POST", f"/api/calls/{ana_id}/approve", {})
            assert approved.status_code == 200, approved.text
            assert approved.json()["call"]["status"] == SENT
            await asyncio.sleep(2.5)
            assert wire.answers(ana_id) == [{"callId": ana_id, "value": "AT_RISK"}]
            delivered = await exchange_result(ex, ana_id, "@ana")
            assert (delivered["decision"], delivered["status"], delivered["value"]) == ("DELIVERED", "ANSWERED", "AT_RISK")
            assert delivered["agent"] == "familiar:@wenn"

            # 3. Ben's call on a line that doesn't ask first is sent at once.
            ben = await ring(ex, "@ben", "@wenn are you available Thursday morning for a workshop?")
            assert (ben["status"], ben["lineId"]) == ("PENDING", ben_line["id"])
            ben_id = ben["id"]

            async def ben_delivered() -> dict[str, Any] | None:
                result = await exchange_result(ex, ben_id, "@ben")
                return result if result["status"] == "ANSWERED" else None

            ben_done = await wait_for(ben_delivered, "Ben's call to be answered")
            assert (ben_done["decision"], ben_done["value"], ben_done["agent"]) == ("DELIVERED", "NO", "familiar:@wenn")
            assert familiar.calls[ben_id].status == SENT
            await asyncio.sleep(2.5)
            assert wire.answers(ben_id) == [{"callId": ben_id, "value": "NO"}]
            heartbeats = sum(1 for r in wire.sent if r.url.path == "/api/familiar/heartbeat")
            assert heartbeats >= 5

            # The call log holds both, with the answer sent.
            log = [json.loads(line) for line in (data_dir / "logs" / "summons-log.jsonl").read_text().splitlines()]
            by_id = {e["callId"]: e for e in log}
            assert (by_id[ana_id]["answer"], by_id[ana_id]["decision"]) == ("AT_RISK", "DELIVERED")
            assert (by_id[ben_id]["answer"], by_id[ben_id]["decision"]) == ("NO", "DELIVERED")
            print(f"\nlive: ana {ana_id} -> AT_RISK DELIVERED after approval; ben {ben_id} -> NO DELIVERED at once; answer POSTs: {len(wire.answers(ana_id)) + len(wire.answers(ben_id))}, heartbeats: {heartbeats}")
        finally:
            await familiar.stop()
            await api.close()
            await ex.aclose()
