"""Low-level FHIR helpers: JSON parsing, Bundle indexing, reference resolution,
path extraction and identifying-code extraction.

Nothing here scores anything; these are the traversal primitives the gate
(Stage 1) and the later stages share.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Iterable

from ..config.esm_v1_3 import EsmConfig
from ..models.matching_models import CodeInfo

SNOMED_SYSTEMS = ("http://snomed.info/sct", "http://snomed-ct", "snomed")


def parse_json(text: str) -> tuple[Any, str | None]:
    """Parse raw JSON text. Returns ``(value, None)`` or ``(None, safe_error)``.

    The error message contains only the parser position, never record content.
    """
    try:
        return json.loads(text), None
    except json.JSONDecodeError as exc:
        return None, f"JSON is not parseable: {exc.msg} at line {exc.lineno}, column {exc.colno}"
    except (TypeError, ValueError):
        return None, "JSON is not parseable"


def is_absent(value: Any) -> bool:
    """White Paper 3.2.1: a null or empty value is treated as absent."""
    if value is None:
        return True
    if isinstance(value, str):
        return value.strip() == ""
    if isinstance(value, (list, dict)):
        return len(value) == 0 or all(is_absent(v) for v in (value.values() if isinstance(value, dict) else value))
    return False


def is_snomed(system: str | None) -> bool:
    return bool(system) and any(system.lower().startswith(s) or s in system.lower() for s in SNOMED_SYSTEMS)


@dataclass
class BundleIndex:
    """Lookup of Bundle entries by fullUrl, ``Type/id`` and bare id."""
    resources: list[dict[str, Any]] = field(default_factory=list)
    _by_key: dict[str, dict[str, Any]] = field(default_factory=dict)

    @classmethod
    def build(cls, bundle: dict[str, Any]) -> "BundleIndex":
        index = cls()
        for entry in bundle.get("entry") or []:
            if not isinstance(entry, dict):
                continue
            resource = entry.get("resource")
            if not isinstance(resource, dict):
                continue
            index.resources.append(resource)
            full_url = entry.get("fullUrl")
            rtype, rid = resource.get("resourceType"), resource.get("id")
            if isinstance(full_url, str) and full_url:
                index._by_key.setdefault(full_url, resource)
            if isinstance(rtype, str) and isinstance(rid, str) and rid:
                index._by_key.setdefault(f"{rtype}/{rid}", resource)
                index._by_key.setdefault(f"urn:uuid:{rid}", resource)
                index._by_key.setdefault(rid, resource)
        return index

    def resolve(self, reference: Any) -> dict[str, Any] | None:
        if isinstance(reference, dict):
            reference = reference.get("reference")
        if not isinstance(reference, str) or not reference:
            return None
        if reference in self._by_key:
            return self._by_key[reference]
        tail = "/".join(reference.split("/")[-2:])   # absolute URL -> Type/id
        return self._by_key.get(tail)


def get_path(resource: Any, path: str) -> Any:
    """Extract a value with a tiny path language: ``a.b[*].c``.

    ``[*]`` flattens lists. A single hit is returned bare; several hits as a
    list; nothing (or only empty values) as ``None``.
    """
    current: list[Any] = [resource]
    for raw in path.split("."):
        flatten = raw.endswith("[*]")
        key = raw[:-3] if flatten else raw
        nxt: list[Any] = []
        for node in current:
            if not isinstance(node, dict) or key not in node:
                continue
            value = node[key]
            if flatten and isinstance(value, list):
                nxt.extend(value)
            else:
                nxt.append(value)
        current = nxt
    current = [v for v in current if not is_absent(v)]
    if not current:
        return None
    return current[0] if len(current) == 1 else current


def first_present(resource: dict[str, Any], paths: Iterable[str]) -> tuple[Any, str | None]:
    for path in paths:
        value = get_path(resource, path)
        if not is_absent(value):
            return value, path
    return None, None


def pick_coding(concept: Any) -> CodeInfo | None:
    """Choose the identifying coding of a CodeableConcept (SNOMED CT preferred)."""
    if isinstance(concept, list):
        concept = concept[0] if concept else None
    if not isinstance(concept, dict):
        return None
    codings = [c for c in (concept.get("coding") or []) if isinstance(c, dict) and c.get("code")]
    text = concept.get("text") if isinstance(concept.get("text"), str) else None
    chosen = next((c for c in codings if is_snomed(c.get("system"))), codings[0] if codings else None)
    if chosen is None:
        return CodeInfo(text=text) if text else None
    return CodeInfo(system=chosen.get("system"), code=str(chosen.get("code")),
                    display=chosen.get("display") or text, text=text)


def extract_identifying_code(resource: dict[str, Any], config: EsmConfig, index: BundleIndex) -> CodeInfo | None:
    """c(e): the identifying code of an entity, per the field catalogue."""
    spec = config.catalogue.get(resource.get("resourceType", ""))
    paths = spec.identifying_code if spec else ("code",)
    for path in paths:
        if "->" in path:                       # e.g. medicationReference->code
            ref_path, target_path = path.split("->", 1)
            target = index.resolve(get_path(resource, ref_path))
            info = pick_coding(get_path(target, target_path)) if target else None
        else:
            info = pick_coding(get_path(resource, path))
        if info is not None:
            return info
    return None


def describe_entity(resource: dict[str, Any], code: CodeInfo | None) -> str:
    """Short human label, e.g. ``Condition: Type 2 diabetes mellitus``."""
    name = (code.display or code.text or code.code) if code else None
    return f"{resource.get('resourceType', 'Resource')}: {name or 'uncoded'}"
