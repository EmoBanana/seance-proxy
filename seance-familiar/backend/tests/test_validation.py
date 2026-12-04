"""Reply validation: exactly one allowed answer, or nothing is sent."""

from __future__ import annotations

import json

import pytest

from backend.model import answer_schema, call_card, skill_instructions, validate_reply
from backend.server import SKILL_PATH

ALLOWED = ["ON_TRACK", "AT_RISK", "LATE", "NEEDS_REVIEW"]


def as_json(answer, confidence="high") -> str:
    return json.dumps({"answer": answer, "confidence": confidence})


@pytest.mark.parametrize("answer", ALLOWED[:3])
def test_an_allowed_answer_is_accepted(answer: str) -> None:
    assert validate_reply(as_json(answer), ALLOWED) == (answer, "high")
    assert validate_reply({"answer": answer, "confidence": "medium"}, ALLOWED) == (answer, "medium")


@pytest.mark.parametrize(
    "content",
    [
        as_json("on_track"),  # wrong case
        as_json("On_Track"),
        as_json("ON_TRACK because QA is nearly done"),  # extra text in the answer
        as_json(" ON_TRACK"),  # stray whitespace
        "ON_TRACK",  # not JSON at all
        "The answer is ON_TRACK",
        '{"answer": "ON_TRACK", "confidence": "high"} and more',  # trailing text
        as_json(3),  # a number
        as_json("3"),
        "3",
        as_json("RM50k"),
        as_json("QA found 3 blocking defects in the export module."),  # a quote from the notes
        as_json("Considering moving two engineers from Project Lantern to help with QA."),
        json.dumps({"answer": "ON_TRACK"}),  # no confidence
        as_json("ON_TRACK", "certain"),  # confidence outside the enum
        json.dumps({"answer": "ON_TRACK", "confidence": "high", "why": "QA found 3 blocking defects"}),  # extra key
        json.dumps(["ON_TRACK"]),
        "",
    ],
)
def test_anything_but_one_allowed_answer_is_rejected(content) -> None:
    assert validate_reply(content, ALLOWED) is None


def test_low_confidence_becomes_needs_review_when_allowed() -> None:
    assert validate_reply(as_json("ON_TRACK", "low"), ALLOWED) == ("NEEDS_REVIEW", "low")


def test_low_confidence_keeps_the_answer_when_needs_review_is_not_allowed() -> None:
    assert validate_reply(as_json("AT_RISK", "low"), ["ON_TRACK", "AT_RISK", "LATE"]) == ("AT_RISK", "low")


def test_schema_is_an_enum_of_the_allowed_answers() -> None:
    schema = answer_schema(["YES", "NO"])
    assert schema["properties"]["answer"]["enum"] == ["YES", "NO"]
    assert schema["properties"]["confidence"]["enum"] == ["high", "medium", "low"]
    assert schema["required"] == ["answer", "confidence"]
    assert schema["additionalProperties"] is False


def test_instructions_are_the_skill_body_without_front_matter() -> None:
    body = skill_instructions(SKILL_PATH)
    assert body.startswith("# Answering a summons")
    assert "triggers:" not in body


def test_call_card_matches_the_skill() -> None:
    card = call_card("Ana", "release_status", "Is it on track?", ["ON_TRACK", "AT_RISK"], "")
    assert card.splitlines()[:5] == [
        "FROM: Ana",
        "TOPIC: release_status",
        "QUESTION: Is it on track?",
        "ALLOWED ANSWERS: ON_TRACK | AT_RISK",
        "NOTES:",
    ]
    assert card.endswith("(no matching notes)")
