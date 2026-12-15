"""Terminology lookups for rule M1.

``TerminologyService`` is the interface the matcher depends on. The shipped
implementation, ``LocalSubsetTerminology``, reads a small hand-built SNOMED CT
subset (config/terminology/snomed_subset.json) so the synthetic cases run with
no licensed terminology server. A production deployment should replace it with
a client for a pinned SNOMED CT release (White Paper A4.2).
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Protocol

SUBSET_PATH = Path(__file__).resolve().parents[1] / "config" / "terminology" / "snomed_subset.json"


class TerminologyService(Protocol):
    release: str

    def is_resolvable(self, code: str) -> bool: ...
    def display(self, code: str) -> str | None: ...
    def ancestor_level(self, descendant: str, ancestor: str) -> int | None:
        """Shortest number of is-a steps from ``descendant`` up to ``ancestor`` (None if unrelated)."""


class LocalSubsetTerminology:
    def __init__(self, path: Path = SUBSET_PATH) -> None:
        with path.open(encoding="utf-8") as handle:
            data = json.load(handle)
        self.release: str = data["release"]
        self.disclaimer: str = data["disclaimer"]
        self._concepts = {c["code"]: c for c in data["concepts"]}

    def is_resolvable(self, code: str) -> bool:
        return code in self._concepts

    def display(self, code: str) -> str | None:
        concept = self._concepts.get(code)
        return concept["display"] if concept else None

    def ancestor_level(self, descendant: str, ancestor: str) -> int | None:
        frontier, seen, level = {descendant}, {descendant}, 0
        while frontier:
            level += 1
            nxt: set[str] = set()
            for code in frontier:
                for parent in self._concepts.get(code, {}).get("parents", []):
                    if parent == ancestor:
                        return level
                    if parent not in seen:
                        seen.add(parent)
                        nxt.add(parent)
            frontier = nxt
        return None

    def concepts(self) -> list[dict]:
        return list(self._concepts.values())


@lru_cache
def get_terminology_service() -> LocalSubsetTerminology:
    return LocalSubsetTerminology()
