"""Config precedence (Crew app config, then env, then defaults) and the port."""

from __future__ import annotations

from pathlib import Path

import pytest

from backend import server
from backend.config import ConfigError, apply_update, resolve


def test_defaults(tmp_path: Path) -> None:
    cfg = resolve({}, tmp_path, env={})
    assert cfg.public() == {
        "exchangeUrl": "http://localhost:3000",
        "jack": "@wenn",
        "notesDir": str(tmp_path / "notes"),
        "ollamaHost": "http://127.0.0.1:11434",
        "ollamaModel": "gemma4:26b",
        "pollSeconds": 2,
        "tokenSet": False,
        "fallbackModel": "gemma4:12b",
    }


def test_crew_config_wins_over_env_and_env_fills_the_gaps(tmp_path: Path) -> None:
    env = {"FAMILIAR_EXCHANGE_URL": "http://env.test", "FAMILIAR_TOKEN": "env-token", "FAMILIAR_POLL_SECONDS": "5"}
    cfg = resolve({"exchangeUrl": "https://seance.example.com/"}, tmp_path, env=env)
    assert cfg.exchangeUrl == "https://seance.example.com"
    assert cfg.familiarToken == "env-token"
    assert cfg.pollSeconds == 5


def test_a_bad_saved_value_falls_back(tmp_path: Path) -> None:
    assert resolve({"jack": "not a jack"}, tmp_path, env={"FAMILIAR_JACK": "@ana"}).jack == "@ana"


@pytest.mark.parametrize(
    ("field", "value"),
    [("exchangeUrl", "ftp://x"), ("exchangeUrl", "localhost:3000"), ("jack", "wenn"), ("pollSeconds", 120), ("pollSeconds", True), ("ollamaModel", "gemma 4"), ("notesDir", ""), ("other", 1)],
)
def test_bad_updates_are_refused(tmp_path: Path, field: str, value) -> None:
    with pytest.raises(ConfigError) as err:
        apply_update(resolve({}, tmp_path, env={}), {field: value})
    assert err.value.field == field


def test_the_port_comes_from_the_gateway_with_8787_as_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[int] = []
    monkeypatch.setattr("uvicorn.run", lambda app, host, port, **_: seen.append(port))
    monkeypatch.delenv("PORT", raising=False)
    server.main()
    monkeypatch.setenv("PORT", "41234")
    server.main()
    assert seen == [8787, 41234]
