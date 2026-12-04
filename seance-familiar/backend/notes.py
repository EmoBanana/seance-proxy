"""Pick the parts of the owner's notes that matter for one question.

The selected text goes to the local model only. It is never logged, sent to the
exchange or returned by any route.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

MAX_CHARS = 4000
MAX_FILE_BYTES = 512 * 1024
MAX_FILES = 500
SUFFIXES = {".md", ".txt"}

_HEADING = re.compile(r"^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$")
_WORD = re.compile(r"[a-z0-9]+(?:\.[0-9]+)*")
STOPWORDS = frozenset(
    """
    the and for are was were with that this from what when where which who whom why how
    you your yours our ours their them they she her his him its it's not but can could
    would should will shall may might must have has had does did doing done any all some
    into onto over under than then there here about above below again just only very also
    too out off yet now still today please tell give need needs know let get got been being
    """.split()
)


@dataclass(frozen=True)
class Section:
    file: str
    heading: str
    body: str
    order: int


def keywords(*texts: str) -> set[str]:
    """Lower-case keywords: 3+ letters, or anything with a digit (`4.2`), minus stopwords."""
    words: set[str] = set()
    for text in texts:
        for word in _WORD.findall(re.sub(r"[_\-]", " ", (text or "").lower())):
            if word in STOPWORDS:
                continue
            if len(word) >= 3 or any(ch.isdigit() for ch in word):
                words.add(word)
    return words


def _files(notes_dir: Path) -> list[Path]:
    if not notes_dir.is_dir():
        return []
    found: list[Path] = []
    for path in sorted(notes_dir.rglob("*")):
        rel = path.relative_to(notes_dir)
        if any(part.startswith(".") for part in rel.parts):
            continue
        if path.suffix.lower() not in SUFFIXES or not path.is_file():
            continue
        try:
            if path.stat().st_size > MAX_FILE_BYTES:
                continue
        except OSError:
            continue
        found.append(path)
        if len(found) >= MAX_FILES:
            break
    return found


def split_sections(name: str, text: str, start_order: int = 0) -> list[Section]:
    """Split by Markdown heading lines. Text before the first heading is titled by the file name."""
    sections: list[Section] = []
    heading = name
    lines: list[str] = []
    started = False  # a heading has been seen, so even an empty section is kept

    def flush() -> None:
        body = "\n".join(lines).strip()
        if body or started:
            sections.append(Section(name, heading, body, start_order + len(sections)))

    for line in text.splitlines():
        match = _HEADING.match(line)
        if match:
            flush()
            heading, lines, started = match.group(1).strip() or name, [], True
        else:
            lines.append(line)
    flush()
    return sections


def read_sections(notes_dir: Path) -> list[Section]:
    sections: list[Section] = []
    for path in _files(notes_dir):
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        sections.extend(split_sections(path.relative_to(notes_dir).as_posix(), text, len(sections)))
    return sections


def score(section: Section, words: set[str]) -> int:
    body = keywords(section.body)
    title = keywords(section.heading, Path(section.file).stem)
    return sum(1 for w in words if w in body) + sum(2 for w in words if w in title)


def render(section: Section) -> str:
    return f"## {section.file} · {section.heading}\n{section.body}".rstrip()


def select_notes(notes_dir: Path, question: str, topic: str, limit: int = MAX_CHARS) -> tuple[str, list[Section]]:
    """The best sections, joined, at most `limit` characters; and which sections they were."""
    words = keywords(question, topic)
    if not words:
        return "", []
    scored = [(score(s, words), s) for s in read_sections(notes_dir)]
    ranked = sorted((pair for pair in scored if pair[0] > 0), key=lambda p: (-p[0], p[1].order))
    parts: list[str] = []
    chosen: list[Section] = []
    used = 0
    for _, section in ranked:
        sep = 2 if parts else 0
        room = limit - used - sep
        if room <= 0:
            break
        text = render(section)
        if len(text) > room:
            if room < 80:  # too little room to be useful
                break
            text = text[:room].rstrip()
        parts.append(text)
        chosen.append(section)
        used += sep + len(text)
    joined = "\n\n".join(parts)
    return joined[:limit], chosen
