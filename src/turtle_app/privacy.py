"""Removes contact details from resume text before it reaches the agent or the screen."""

import re

_PATTERNS = [
    # Emails.
    re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+"),
    # URLs and bare profile links (linkedin, github, portfolio sites).
    re.compile(r"\bhttps?://\S+", re.I),
    re.compile(r"\bwww\.\S+", re.I),
    re.compile(
        r"\b(?:linkedin|github|gitlab|twitter|x|leetcode|medium|behance|dribbble|kaggle)\.(?:com|io|in)/\S*",
        re.I,
    ),
]
# Phone-like runs; only those with 10+ digits are removed, so date ranges such as
# "2018 - 2021" survive.
_PHONE = re.compile(r"(?<!\w)\+?\(?\d[\d\s().-]{7,}\d(?!\w)")


def _phone(m: re.Match) -> str:
    return "[removed]" if sum(c.isdigit() for c in m.group()) >= 10 else m.group()


def redact(text: str) -> str:
    for pattern in _PATTERNS:
        text = pattern.sub("[removed]", text)
    return _PHONE.sub(_phone, text)


def redact_obj(value):
    """Redact every string inside a JSON-like value."""
    if isinstance(value, str):
        return redact(value)
    if isinstance(value, list):
        return [redact_obj(v) for v in value]
    if isinstance(value, dict):
        return {k: redact_obj(v) for k, v in value.items()}
    return value
