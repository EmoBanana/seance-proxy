"""Note selection: the right file, split by heading, never more than 4,000 characters."""

from __future__ import annotations

from pathlib import Path

from backend.notes import MAX_CHARS, keywords, select_notes, split_sections


def test_picks_the_release_notes_for_a_release_question(data_dir: Path) -> None:
    notes = data_dir / "notes"
    (notes / "lunch.md").write_text("# Lunch\nPizza on Wednesdays, salad bar on Fridays.\n")
    text, chosen = select_notes(notes, "Is the Client X 4.2 release on track?", "release_status")
    assert chosen, "something was selected"
    assert chosen[0].file == "client-x-release.md"
    assert "lunch.md" not in {s.file for s in chosen}
    assert "Planned go-live 12 Dec" in text
    assert len(text) <= MAX_CHARS


def test_picks_team_status_for_an_availability_question(data_dir: Path) -> None:
    text, chosen = select_notes(data_dir / "notes", "When is Wenn reachable on Thursday? Workshops?", "availability")
    assert chosen[0].file == "team-status.md"
    assert chosen[0].heading == "Team status (sample notes)"
    assert "reachable after 2 pm" in text


def test_stays_under_4000_characters_with_large_notes(tmp_path: Path) -> None:
    notes = tmp_path / "notes"
    notes.mkdir()
    filler = "Release status update for Client X: blockers, QA, go-live, risk. " * 40
    for i in range(12):
        (notes / f"release-{i:02}.md").write_text(f"# Release notes {i}\n{filler}\n\n## Client X detail {i}\n{filler}\n")
    (notes / "huge.txt").write_text("release client status " * 2000)
    text, chosen = select_notes(notes, "Is the Client X release on track?", "release_status")
    assert len(chosen) >= 2
    assert 3000 < len(text) <= MAX_CHARS


def test_no_keywords_selects_nothing(data_dir: Path) -> None:
    assert select_notes(data_dir / "notes", "is it?", "") == ("", [])


def test_reads_txt_and_skips_hidden_and_other_files(tmp_path: Path) -> None:
    notes = tmp_path / "notes"
    (notes / ".secret").mkdir(parents=True)
    (notes / ".secret" / "release.md").write_text("# Release\nhidden release")
    (notes / "release.csv").write_text("release,status")
    (notes / "release.txt").write_text("Release status: on schedule.")
    _, chosen = select_notes(notes, "release status?", "release_status")
    assert [s.file for s in chosen] == ["release.txt"]


def test_split_by_heading() -> None:
    sections = split_sections("a.md", "intro line\n# One\nfirst\n## Two\nsecond\n")
    assert [(s.heading, s.body) for s in sections] == [("a.md", "intro line"), ("One", "first"), ("Two", "second")]


def test_keywords_keep_versions_and_drop_stopwords() -> None:
    assert keywords("Is the Client X 4.2 release on track?", "release_status") == {"client", "4.2", "release", "track", "status"}
