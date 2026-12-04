"""The familiar: polls the exchange, drafts answers from local notes, sends one allowed value per call."""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections import OrderedDict
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from .config import FALLBACK_MODEL, Config
from .exchange import Exchange, ExchangeError, NotQueued, Unauthorized
from .model import Draft, LocalModel, NoDraft, call_card
from .notes import select_notes

LOG_FILE = "summons-log.jsonl"
QUESTION_SHORT = 60
RECENT_LIMIT = 20
SEEN_LIMIT = 5000
REACHABLE_CACHE_SECONDS = 10.0

# Statuses
THINKING = "THINKING"
PENDING = "PENDING"
NEEDS_YOU = "NEEDS_YOU"
SENDING = "SENDING"
SENT = "SENT"
DENIED = "DENIED"
EXPIRED = "EXPIRED"
OPEN_STATUSES = (THINKING, PENDING, NEEDS_YOU, SENDING)
ANSWERABLE = (PENDING, NEEDS_YOU)

log = logging.getLogger("seance-familiar")


class FamiliarError(Exception):
    """A refused action, with the HTTP status the route should return."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


@dataclass
class CallRecord:
    callId: str
    caller: str
    topic: str
    question: str
    allowedAnswers: list[str]
    askFirst: bool
    bitsLeft: str
    queuedAt: float | None
    expiresAt: float | None
    status: str = THINKING
    draft: str | None = None
    confidence: str | None = None
    model: str | None = None
    value: str | None = None
    decision: str | None = None
    reason: str | None = None
    handledAt: float | None = None
    bitsCharged: str | None = None
    seenAt: float = field(default_factory=lambda: time.time() * 1000)

    def public(self) -> dict[str, Any]:
        return asdict(self)


def parse_call(raw: dict[str, Any]) -> CallRecord | None:
    """A CallRecord from the exchange's JSON, or None when it is malformed."""
    call_id = raw.get("callId")
    allowed = raw.get("allowedAnswers")
    if not isinstance(call_id, str) or not call_id or len(call_id) > 200:
        return None
    if not isinstance(allowed, list) or not allowed or not all(isinstance(a, str) and a for a in allowed):
        return None

    def text(key: str, limit: int) -> str:
        value = raw.get(key)
        return str(value)[:limit] if value is not None else ""

    def number(key: str) -> float | None:
        value = raw.get(key)
        return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None

    return CallRecord(
        callId=call_id,
        caller=text("caller", 200),
        topic=text("topic", 200),
        question=text("question", 2000),
        allowedAnswers=list(dict.fromkeys(allowed)),
        askFirst=raw.get("askFirst") is not False,  # anything but an explicit false asks first
        bitsLeft=text("bitsLeft", 100),
        queuedAt=number("queuedAt"),
        expiresAt=number("expiresAt"),
    )


def _seconds(stamp: float) -> float:
    """Exchange times are epoch milliseconds; accept seconds too."""
    return stamp / 1000 if stamp > 1e11 else stamp


def question_short(question: str) -> str:
    q = " ".join(question.split())
    return q if len(q) <= QUESTION_SHORT else q[: QUESTION_SHORT - 3].rstrip() + "..."


ExchangeFactory = Callable[[Config], Exchange]
ModelFactory = Callable[[Config], LocalModel]


class Familiar:
    def __init__(
        self,
        config: Config,
        *,
        data_dir: Path,
        instructions: str,
        exchange_factory: ExchangeFactory | None = None,
        model_factory: ModelFactory | None = None,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.data_dir = data_dir
        self.instructions = instructions
        self._exchange_factory = exchange_factory or (lambda c: Exchange(c.exchangeUrl, c.familiarToken))
        self._model_factory = model_factory or (lambda c: LocalModel(c.ollamaHost, c.ollamaModel, instructions, FALLBACK_MODEL))
        self.clock = clock
        self.config = config
        self.exchange = self._exchange_factory(config)
        self.model = self._model_factory(config)
        self.seen: OrderedDict[str, None] = OrderedDict()
        self.calls: dict[str, CallRecord] = {}
        self.paused = False
        self.connected = False
        self.last_poll: float | None = None
        self.last_error: str | None = None
        self._tasks: set[asyncio.Task[None]] = set()
        self._loop_task: asyncio.Task[None] | None = None
        self._wake = asyncio.Event()
        self._reachable: tuple[float, bool] | None = None

    # ── config ──

    async def update_config(self, config: Config) -> None:
        old = self.exchange
        self.config = config
        self.exchange = self._exchange_factory(config)
        self.model = self._model_factory(config)
        self._reachable = None
        self.connected = False
        self._wake.set()
        await old.close()

    # ── polling ──

    def _now_ms(self) -> float:
        return self.clock() * 1000

    def _remember(self, call_id: str) -> bool:
        """Mark a call id as seen. False when it was already seen."""
        if call_id in self.seen:
            return False
        self.seen[call_id] = None
        while len(self.seen) > SEEN_LIMIT:
            old_id, _ = self.seen.popitem(last=False)
            record = self.calls.get(old_id)
            if record is not None and record.status not in OPEN_STATUSES:
                self.calls.pop(old_id, None)
        return True

    async def poll_once(self) -> list[str]:
        """Heartbeat, fetch calls, start handling each new one. Returns the new call ids."""
        if self.paused:
            return []
        self.last_poll = self._now_ms()
        self.expire_overdue()
        if not self.config.familiarToken:
            self.connected = False
            self.last_error = "Add your familiar token in Settings."
            return []
        try:
            await self.exchange.heartbeat()
            calls = await self.exchange.fetch_calls(self.config.jack)
        except Unauthorized as exc:
            self.connected = False
            self.last_error = str(exc)
            return []
        except ExchangeError as exc:
            self.connected = False
            self.last_error = str(exc)
            return []
        if self.paused:  # pulled while this poll was in flight
            return []
        self.connected = True
        self.last_error = None
        new_ids: list[str] = []
        for raw in calls:
            call_id = raw.get("callId")
            if not isinstance(call_id, str) or not self._remember(call_id):
                continue
            record = parse_call(raw)
            if record is None:
                log.warning("skipped a malformed call")
                continue
            self.calls[record.callId] = record
            new_ids.append(record.callId)
            task = asyncio.create_task(self._handle(record))
            self._tasks.add(task)
            task.add_done_callback(self._tasks.discard)
        return new_ids

    async def drain(self) -> None:
        """Wait until every call being handled is done."""
        while self._tasks:
            await asyncio.gather(*list(self._tasks), return_exceptions=True)

    async def run(self) -> None:
        while True:
            try:
                await self.poll_once()
            except Exception:  # noqa: BLE001 - the loop must survive a bad poll
                log.exception("poll failed")
                self.connected = False
                self.last_error = "The last poll failed."
            self._wake.clear()
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=float(self.config.pollSeconds))
            except asyncio.TimeoutError:
                pass

    def start(self) -> None:
        if self._loop_task is None or self._loop_task.done():
            self._loop_task = asyncio.create_task(self.run())

    async def stop(self) -> None:
        if self._loop_task is not None:
            self._loop_task.cancel()
            try:
                await self._loop_task
            except asyncio.CancelledError:
                pass
            self._loop_task = None
        for task in list(self._tasks):
            task.cancel()
        await asyncio.gather(*list(self._tasks), return_exceptions=True)
        await self.exchange.close()

    # ── handling ──

    async def _handle(self, record: CallRecord) -> None:
        try:
            notes, _ = await asyncio.to_thread(select_notes, Path(self.config.notesDir), record.question, record.topic)
            card = call_card(record.caller, record.topic, record.question, record.allowedAnswers, notes)
            del notes  # the note text goes to the local model only
            outcome = await self.model.draft(card, record.allowedAnswers)
        except Exception:  # noqa: BLE001
            log.exception("drafting failed for a call")
            outcome = NoDraft("model_failed")
        if record.status != THINKING:  # denied or expired while the model was thinking
            return
        if isinstance(outcome, NoDraft):
            record.status = NEEDS_YOU
            record.reason = outcome.reason
            record.model = outcome.model
            return
        assert isinstance(outcome, Draft)
        record.draft = outcome.answer
        record.confidence = outcome.confidence
        record.model = outcome.model
        record.status = PENDING
        if record.askFirst:
            return
        if self.paused:
            record.reason = "paused"
            return
        try:
            await self._send(record, outcome.answer)
        except FamiliarError as exc:
            log.info("automatic send did not go through: %s", exc.code)

    async def _send(self, record: CallRecord, value: str) -> CallRecord:
        """The only place an answer leaves. Exactly one allowed value, never while paused."""
        if self.paused:
            raise FamiliarError(409, "PAUSED", "Your plugs are pulled. Resume first.")
        if record.status not in ANSWERABLE:
            raise FamiliarError(409, "NOT_OPEN", f"This call is {record.status.lower()}.")
        if value not in record.allowedAnswers:
            raise FamiliarError(400, "NOT_ALLOWED", "That answer is not allowed for this call.")
        previous = record.status
        record.status = SENDING
        try:
            result = await self.exchange.answer(record.callId, value)
        except NotQueued:
            record.status = EXPIRED
            record.decision = "NOT_QUEUED"
            record.reason = "not_queued"
            record.handledAt = self._now_ms()
            self._log(record, answer=None)
            raise FamiliarError(410, "NOT_QUEUED", "The call is no longer waiting.") from None
        except ExchangeError as exc:
            record.status = previous
            record.reason = "send_failed"
            self.connected = not isinstance(exc, Unauthorized) and self.connected
            raise FamiliarError(502, "EXCHANGE_ERROR", str(exc)) from None
        record.status = SENT
        record.value = value
        record.reason = None
        record.decision = str(result.get("decision") or "SENT")
        bits = result.get("bits")  # what this answer cost, not what is left
        if bits is not None:
            record.bitsCharged = str(bits)
        record.handledAt = self._now_ms()
        self._log(record, answer=value)
        return record

    def _get(self, call_id: str) -> CallRecord:
        record = self.calls.get(call_id)
        if record is None:
            raise FamiliarError(404, "UNKNOWN_CALL", "No such call.")
        return record

    async def approve(self, call_id: str, value: str | None = None) -> CallRecord:
        record = self._get(call_id)
        self.expire_overdue()
        if record.status not in ANSWERABLE:
            raise FamiliarError(409, "NOT_OPEN", f"This call is {record.status.lower()}.")
        chosen = value if value is not None else record.draft
        if chosen is None:
            raise FamiliarError(400, "PICK_ANSWER", "Pick one of the allowed answers first.")
        if not isinstance(chosen, str) or chosen not in record.allowedAnswers:
            raise FamiliarError(400, "NOT_ALLOWED", "That answer is not allowed for this call.")
        return await self._send(record, chosen)

    async def deny(self, call_id: str) -> CallRecord:
        record = self._get(call_id)
        if record.status not in ANSWERABLE and record.status != THINKING:
            raise FamiliarError(409, "NOT_OPEN", f"This call is {record.status.lower()}.")
        record.status = DENIED
        record.decision = "DENIED_BY_OWNER"
        record.handledAt = self._now_ms()
        self._log(record, answer=None)
        return record

    def expire_overdue(self) -> None:
        now = self.clock()
        for record in self.calls.values():
            if record.status in (THINKING, PENDING, NEEDS_YOU) and record.expiresAt is not None and now > _seconds(record.expiresAt):
                record.status = EXPIRED
                record.decision = "EXPIRED"
                record.handledAt = self._now_ms()
                self._log(record, answer=None)

    # ── kill switch ──

    async def pull_plugs(self) -> list[str]:
        """Pause first (so nothing else leaves), then close every line at the exchange."""
        self.paused = True
        try:
            return await self.exchange.pull_plugs()
        except ExchangeError as exc:
            raise FamiliarError(502, "EXCHANGE_ERROR", str(exc)) from None

    def resume(self) -> None:
        self.paused = False
        self._wake.set()

    # ── views ──

    def pending(self) -> list[CallRecord]:
        self.expire_overdue()
        open_calls = [r for r in self.calls.values() if r.status in OPEN_STATUSES]
        return sorted(open_calls, key=lambda r: r.queuedAt or r.seenAt)

    def recent(self, limit: int = RECENT_LIMIT) -> list[CallRecord]:
        done = [r for r in self.calls.values() if r.status not in OPEN_STATUSES]
        return sorted(done, key=lambda r: r.handledAt or 0, reverse=True)[:limit]

    async def ollama_reachable(self) -> bool:
        now = self.clock()
        if self._reachable is not None and now - self._reachable[0] < REACHABLE_CACHE_SECONDS:
            return self._reachable[1]
        ok = await self.model.reachable()
        self._reachable = (now, ok)
        return ok

    async def status(self) -> dict[str, Any]:
        cfg = self.config
        return {
            "connected": self.connected,
            "lastPoll": self.last_poll,
            "lastError": self.last_error,
            "paused": self.paused,
            "jack": cfg.jack,
            "exchangeUrl": cfg.exchangeUrl,
            "tokenSet": bool(cfg.familiarToken),
            "model": cfg.ollamaModel,
            "fallbackModel": FALLBACK_MODEL,
            "ollamaHost": cfg.ollamaHost,
            "ollamaReachable": await self.ollama_reachable(),
        }

    async def test_model(self) -> dict[str, Any]:
        started = time.monotonic()
        outcome = await self.model.draft(
            call_card("Séance Familiar", "self_test", "Is the familiar awake? Answer AWAKE.", ["AWAKE", "ASLEEP"], ""),
            ["AWAKE", "ASLEEP"],
        )
        ms = round((time.monotonic() - started) * 1000)
        self._reachable = None
        if isinstance(outcome, Draft):
            return {"ok": True, "model": outcome.model, "answer": outcome.answer, "ms": ms}
        return {"ok": False, "model": outcome.model, "reason": outcome.reason, "ms": ms}

    # ── log ──

    def _log(self, record: CallRecord, *, answer: str | None) -> None:
        entry = {
            "at": datetime.fromtimestamp(self.clock(), tz=timezone.utc).isoformat(timespec="seconds"),
            "callId": record.callId,
            "from": record.caller,
            "topic": record.topic,
            "questionShort": question_short(record.question),
            "answer": answer,
            "decision": record.decision,
            "bitsLeft": record.bitsLeft,
            "model": record.model,
        }
        logs = self.data_dir / "logs"
        logs.mkdir(parents=True, exist_ok=True)
        with (logs / LOG_FILE).open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
