"""Versioned configuration for ESM v1.3 (proposed).

Single source of truth for every table the metric uses: ResourceType and
Section importance scores (White Paper Tables 4 and 5), the evaluatable field
catalogue, unit aliases, the free-text lexicon and the explicit conventions.
No other module hardcodes a weight; they all receive an ``EsmConfig``.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

CONFIG_DIR = Path(__file__).resolve().parent
ESM_VERSION = "1.3"
ARTIFACT = "OPConsultRecord"
SUPPORTED_ARTIFACTS = ("OPConsultRecord",)


def _load(name: str) -> dict[str, Any]:
    with (CONFIG_DIR / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def normalise_title(title: str) -> str:
    """Lower-case a Section title and collapse punctuation/whitespace."""
    return re.sub(r"[^a-z0-9]+", " ", (title or "").lower()).strip()


@dataclass(frozen=True)
class FieldSpec:
    name: str
    paths: tuple[str, ...]
    datatype: str
    comparator: str
    collapse_group: str | None = None


@dataclass(frozen=True)
class ResourceTypeSpec:
    resource_type: str
    identifying_code: tuple[str, ...]
    fields: tuple[FieldSpec, ...]


@dataclass(frozen=True)
class SectionSpec:
    key: str
    title: str
    weight: float
    codes: tuple[str, ...]
    aliases: tuple[str, ...]
    typical_resource_types: tuple[str, ...]
    rationale: str


@dataclass(frozen=True)
class EsmConfig:
    version: str
    artifact: str
    resource_type_weights: dict[str, float]
    sections: dict[str, SectionSpec]
    catalogue: dict[str, ResourceTypeSpec]
    unit_aliases: dict[str, str]
    lexicon: dict[str, Any]
    conventions: dict[str, Any]
    unknown_section_weight: float = 1.0
    strict_terminology: bool = False
    raw: dict[str, Any] = field(default_factory=dict, compare=False, hash=False)

    # -- lookups ---------------------------------------------------------
    def resource_weight(self, resource_type: str) -> float | None:
        return self.resource_type_weights.get(resource_type)

    def section_weight(self, key: str) -> float:
        spec = self.sections.get(key)
        return spec.weight if spec else self.unknown_section_weight

    def section_title(self, key: str, fallback: str = "") -> str:
        spec = self.sections.get(key)
        return spec.title if spec else (fallback or key)

    def resolve_section_key(self, title: str | None, codes: list[str]) -> tuple[str, bool]:
        """Map a Composition.section to a Table 5 key.

        Returns ``(key, known)``. Title is tried first (the paper names
        Sections by title), then the section code. Unknown Sections get a
        key derived from their title.
        """
        norm = normalise_title(title or "")
        for spec in self.sections.values():
            if norm and (norm == normalise_title(spec.title) or norm in {normalise_title(a) for a in spec.aliases}):
                return spec.key, True
        for spec in self.sections.values():
            if any(code in spec.codes for code in codes):
                return spec.key, True
        if norm:
            return "unknown:" + norm.replace(" ", "_"), False
        if codes:
            return "unknown:code_" + codes[0], False
        return "unknown:untitled", False

    def convention(self, convention_id: str) -> Any:
        return self.conventions[convention_id]["value"]


@lru_cache(maxsize=4)
def load_config(strict_terminology: bool = False) -> EsmConfig:
    rt = _load("resource_type_weights.json")
    sec = _load("section_weights.json")
    cat = _load("field_catalogue.json")
    units = _load("unit_aliases.json")
    lexicon = _load("free_text_lexicon.json")
    conv = _load("conventions.json")

    comparator_of = cat["datatype_to_comparator"]
    catalogue: dict[str, ResourceTypeSpec] = {}
    for rtype, spec in cat["resource_types"].items():
        catalogue[rtype] = ResourceTypeSpec(
            resource_type=rtype,
            identifying_code=tuple(spec["identifying_code"]),
            fields=tuple(
                FieldSpec(
                    name=f["name"],
                    paths=tuple(f["paths"]),
                    datatype=f["datatype"],
                    comparator=comparator_of[f["datatype"]],
                    collapse_group=f.get("collapse_group"),
                )
                for f in spec["fields"]
            ),
        )

    alias_map: dict[str, str] = {}
    for canonical, aliases in units["aliases"].items():
        for alias in aliases:
            alias_map[alias.lower().strip()] = canonical
        alias_map[canonical.lower()] = canonical

    conventions = {c["id"]: c for c in conv["conventions"]}
    if strict_terminology:
        conventions = dict(conventions)
        conventions["exact_code_match_without_resolution"] = {
            **conventions["exact_code_match_without_resolution"], "value": False}

    return EsmConfig(
        version=ESM_VERSION,
        artifact=ARTIFACT,
        resource_type_weights={w["resource_type"]: float(w["weight"]) for w in rt["weights"]},
        sections={
            s["key"]: SectionSpec(
                key=s["key"], title=s["title"], weight=float(s["weight"]),
                codes=tuple(s.get("codes", [])), aliases=tuple(s.get("aliases", [])),
                typical_resource_types=tuple(s.get("typical_resource_types", [])),
                rationale=s.get("rationale", ""),
            )
            for s in sec["sections"]
        },
        catalogue=catalogue,
        unit_aliases=alias_map,
        lexicon=lexicon,
        conventions=conventions,
        strict_terminology=strict_terminology,
        raw={"resource_type_weights": rt, "section_weights": sec, "field_catalogue": cat,
             "unit_aliases": units, "free_text_lexicon": lexicon, "conventions": conv},
    )
