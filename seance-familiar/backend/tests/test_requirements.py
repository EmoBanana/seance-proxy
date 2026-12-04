"""requirements.txt (what Crew installs) must match pyproject.toml's runtime dependencies."""

from __future__ import annotations

import tomllib
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parents[2]


def test_requirements_txt_matches_pyproject_dependencies() -> None:
    pyproject = tomllib.loads((APP_ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    expected = pyproject["project"]["dependencies"]
    lines = (APP_ROOT / "requirements.txt").read_text(encoding="utf-8").splitlines()
    actual = [line.strip() for line in lines if line.strip() and not line.strip().startswith("#")]
    assert actual == expected
