"""The call flow: poll, draft, ask first, send once, Ollama down, pull my plugs, the log."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
import pytest

from backend.familiar import DENIED, EXPIRED, NEEDS_YOU, PENDING, SENT, Familiar, FamiliarError
from backend.model import skill_instructions
from backend.server import SKILL_PATH

from conftest import TOKEN, FakeExchange, FakeOllama, make_call, make_config, reply

pytestmark = pytest.mark.anyio


async def poll(familiar: Familiar) -> list[str]:
    ids = await familiar.poll_once()
    await familiar.drain()
    return ids


async def test_ask_first_sends_nothing_before_approval_and_one_post_after(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    exchange.queue = [make_call(askFirst=True)]
    assert await poll(familiar) == ["call-1"]
    record = familiar.calls["call-1"]
    assert record.status == PENDING
    assert record.draft == "AT_RISK"
    assert exchange.answer.call_count == 0

    await poll(familiar)  # still nothing while it waits
    assert exchange.answer.call_count == 0

    approved = await familiar.approve("call-1")
    assert approved.status == SENT
    assert exchange.answers() == [{"callId": "call-1", "value": "AT_RISK"}]

    with pytest.raises(FamiliarError) as again:
        await familiar.approve("call-1")
    assert again.value.status == 409
    assert exchange.answer.call_count == 1


async def test_approve_can_switch_to_another_allowed_answer(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    exchange.queue = [make_call()]
    await poll(familiar)
    with pytest.raises(FamiliarError) as bad:
        await familiar.approve("call-1", "Fix ETA 5 Dec")
    assert bad.value.status == 400
    assert exchange.answer.call_count == 0
    await familiar.approve("call-1", "ON_TRACK")
    assert exchange.answers() == [{"callId": "call-1", "value": "ON_TRACK"}]


async def test_a_line_that_does_not_ask_first_is_answered_at_once(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    exchange.queue = [make_call(askFirst=False)]
    await poll(familiar)
    record = familiar.calls["call-1"]
    assert record.status == SENT
    assert record.decision == "DELIVERED"
    assert record.bitsCharged == "1.58"  # the exchange's result.bits is the charge
    assert record.bitsLeft == "2.4 of 8"  # bits left as the call reported them
    assert exchange.answers() == [{"callId": "call-1", "value": "AT_RISK"}]


async def test_duplicate_polls_are_handled_once(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    exchange.queue = [make_call(askFirst=False), make_call(askFirst=False)]  # repeated inside one poll too
    for _ in range(4):
        await poll(familiar)
    assert ollama.chat.call_count == 1
    assert exchange.answer.call_count == 1
    assert exchange.heartbeat.call_count == 4
    assert len([r for r in familiar.recent() if r.callId == "call-1"]) == 1


async def test_every_poll_sends_a_heartbeat_with_the_bearer_token(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    await poll(familiar)
    heartbeat = exchange.heartbeat.calls.last.request
    calls = exchange.calls.calls.last.request
    assert heartbeat.headers["authorization"] == f"Bearer {TOKEN}"
    assert calls.headers["authorization"] == f"Bearer {TOKEN}"
    assert calls.url.params["jack"] == "@wenn"
    assert familiar.connected is True


async def test_the_model_request_is_schema_forced_at_temperature_zero(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    exchange.queue = [make_call()]
    await poll(familiar)
    [body] = ollama.requests()
    assert body["model"] == "gemma4:26b"
    assert body["options"]["temperature"] == 0
    assert body["format"]["properties"]["answer"]["enum"] == ["ON_TRACK", "AT_RISK", "LATE", "NEEDS_REVIEW"]
    assert body["format"]["properties"]["confidence"]["enum"] == ["high", "medium", "low"]
    system, user = body["messages"]
    assert system == {"role": "system", "content": skill_instructions(SKILL_PATH)}
    assert user["role"] == "user"
    assert user["content"].startswith("FROM: Ana\nTOPIC: release_status\nQUESTION: Is the Client X 4.2 release on track?\nALLOWED ANSWERS: ON_TRACK | AT_RISK | LATE | NEEDS_REVIEW\nNOTES:\n## client-x-release.md")


async def test_the_model_request_turns_thinking_off(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    ollama.replies["gemma4:26b"] = httpx.Response(404, json={"error": 'model "gemma4:26b" not found'})
    exchange.queue = [make_call()]
    await poll(familiar)
    bodies = ollama.requests()
    assert [b["model"] for b in bodies] == ["gemma4:26b", "gemma4:12b"]
    assert all(b["think"] is False for b in bodies)


async def test_a_missing_model_falls_back_to_gemma4_12b(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    ollama.replies["gemma4:26b"] = httpx.Response(404, json={"error": "model 'gemma4:26b' not found"})
    ollama.replies["gemma4:12b"] = reply("LATE", "medium")
    exchange.queue = [make_call()]
    await poll(familiar)
    assert [b["model"] for b in ollama.requests()] == ["gemma4:26b", "gemma4:12b"]
    record = familiar.calls["call-1"]
    assert (record.draft, record.model) == ("LATE", "gemma4:12b")


async def test_a_timeout_falls_back_to_gemma4_12b(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    ollama.replies["gemma4:26b"] = httpx.ReadTimeout("slow")
    ollama.replies["gemma4:12b"] = reply("ON_TRACK", "high")
    exchange.queue = [make_call()]
    await poll(familiar)
    assert familiar.calls["call-1"].model == "gemma4:12b"


async def test_with_ollama_down_the_call_becomes_needs_you(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    ollama.default = httpx.ConnectError("connection refused")
    exchange.queue = [make_call(askFirst=False)]
    await poll(familiar)
    record = familiar.calls["call-1"]
    assert record.status == NEEDS_YOU
    assert record.reason == "ollama_unreachable"
    assert record.draft is None
    assert exchange.answer.call_count == 0

    with pytest.raises(FamiliarError) as no_value:
        await familiar.approve("call-1")
    assert no_value.value.status == 400
    await familiar.approve("call-1", "LATE")  # Wenn picks by hand
    assert exchange.answers() == [{"callId": "call-1", "value": "LATE"}]


async def test_an_invalid_reply_is_never_sent(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    ollama.default = reply(None, raw=json.dumps({"answer": "QA found 3 blocking defects", "confidence": "high"}))
    exchange.queue = [make_call(askFirst=False)]
    await poll(familiar)
    record = familiar.calls["call-1"]
    assert (record.status, record.reason) == (NEEDS_YOU, "invalid_reply")
    assert exchange.answer.call_count == 0


async def test_low_confidence_drafts_needs_review(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    ollama.default = reply("ON_TRACK", "low")
    exchange.queue = [make_call()]
    await poll(familiar)
    assert familiar.calls["call-1"].draft == "NEEDS_REVIEW"


async def test_pull_my_plugs_calls_the_kill_switch_and_stops_polling(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    await poll(familiar)
    assert exchange.heartbeat.call_count == 1
    closed = await familiar.pull_plugs()
    assert closed == ["line-ana-wenn", "line-ben-wenn"]
    assert exchange.pull_plugs.call_count == 1
    assert exchange.pull_plugs.calls.last.request.headers["authorization"] == f"Bearer {TOKEN}"

    exchange.queue = [make_call(askFirst=False)]
    for _ in range(3):
        assert await poll(familiar) == []
    assert exchange.heartbeat.call_count == 1
    assert exchange.calls.call_count == 1
    assert ollama.chat.call_count == 0

    familiar.resume()
    assert await poll(familiar) == ["call-1"]
    assert exchange.heartbeat.call_count == 2


async def test_nothing_is_sent_while_the_plugs_are_pulled(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    exchange.queue = [make_call()]
    await poll(familiar)
    await familiar.pull_plugs()
    with pytest.raises(FamiliarError) as paused:
        await familiar.approve("call-1")
    assert paused.value.status == 409
    assert exchange.answer.call_count == 0


async def test_a_call_no_longer_queued_expires(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    exchange.queue = [make_call()]
    exchange.answer_status = 404
    await poll(familiar)
    with pytest.raises(FamiliarError) as gone:
        await familiar.approve("call-1")
    assert gone.value.status == 410
    assert familiar.calls["call-1"].status == EXPIRED


async def test_deny_sends_nothing(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    exchange.queue = [make_call()]
    await poll(familiar)
    record = await familiar.deny("call-1")
    assert record.status == DENIED
    assert exchange.answer.call_count == 0


async def test_a_call_past_its_expiry_is_not_answerable(data_dir: Path, exchange: FakeExchange, ollama: FakeOllama) -> None:
    now = [1_796_000_000.0]
    familiar = Familiar(make_config(data_dir), data_dir=data_dir, instructions="x", clock=lambda: now[0])
    exchange.queue = [make_call(expiresAt=(now[0] + 180) * 1000)]
    await poll(familiar)
    now[0] += 181
    assert familiar.pending() == []
    with pytest.raises(FamiliarError):
        await familiar.approve("call-1")
    assert exchange.answer.call_count == 0


async def test_the_log_has_the_fields_and_no_note_content(familiar: Familiar, data_dir: Path, exchange: FakeExchange, ollama: FakeOllama) -> None:
    long_question = "Is the Client X 4.2 release on track, and should I tell the client end of next week or not?"
    exchange.queue = [make_call(question=long_question), make_call(callId="call-2", askFirst=False), make_call(callId="call-3")]
    await poll(familiar)
    await familiar.approve("call-1", "ON_TRACK")
    await familiar.deny("call-3")
    lines = (data_dir / "logs" / "summons-log.jsonl").read_text(encoding="utf-8").splitlines()
    entries = [json.loads(line) for line in lines]
    assert len(entries) == 3
    for entry in entries:
        assert set(entry) == {"at", "callId", "from", "topic", "questionShort", "answer", "decision", "bitsLeft", "model"}
        assert len(entry["questionShort"]) <= 60
    by_id = {e["callId"]: e for e in entries}
    assert by_id["call-1"]["answer"] == "ON_TRACK"
    assert by_id["call-1"]["decision"] == "DELIVERED"
    assert by_id["call-1"]["model"] == "gemma4:26b"
    assert by_id["call-1"]["from"] == "Ana"
    assert by_id["call-3"] == {**by_id["call-3"], "answer": None, "decision": "DENIED_BY_OWNER"}
    raw = "\n".join(lines)
    notes_text = "\n".join(p.read_text() for p in (data_dir / "notes").glob("*.md"))
    for phrase in ("Project Lantern", "Dentist", "blocking defects", "Bakelite", "go-live", "Ben is on leave"):
        assert phrase in notes_text
        assert phrase not in raw


async def test_a_bad_token_reports_not_connected(familiar: Familiar, exchange: FakeExchange, ollama: FakeOllama) -> None:
    exchange.heartbeat.mock(return_value=httpx.Response(401, json={"error": "unauthorized"}))
    await poll(familiar)
    assert familiar.connected is False
    assert familiar.last_error == "Séance Proxy refused the familiar token."
    assert exchange.calls.call_count == 0
