from __future__ import annotations
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class Chapter:
    title: str
    text: str


@dataclass
class Book:
    title: str
    author: str = ""
    language: str = ""          # "da" eller "en" (gættes hvis tom)
    chapters: list[Chapter] = field(default_factory=list)
    cover: Optional[bytes] = None
    cover_ext: str = "jpg"
