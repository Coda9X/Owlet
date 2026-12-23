"""Shared text normalization for single-line fields."""

import re

_LINE_BREAKS = re.compile(r"[\r\n\v\f\x1c-\x1e\x85\u2028\u2029]+")


def single_line(value: str) -> str:
    """Remove line separators while preserving the remaining text."""
    return _LINE_BREAKS.sub("", value)
