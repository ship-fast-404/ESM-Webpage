"""Composition / Section traversal.

Turns a parsed OPConsultRecord Bundle into the structure ESM scores:
Artifact -> Sections -> ResourceType entities (White Paper 2.4). Sections
*reference* entities; an entity referenced by two Sections is listed in both.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from ..config.esm_v1_3 import EsmConfig
from ..models.matching_models import CodeInfo, EntityField, EntityView
from .field_comparators import render_value
from .resource_parser import BundleIndex, describe_entity, extract_identifying_code, first_present, is_absent

OPCONSULT_PROFILE_MARKER = "OPConsultRecord"
OPCONSULT_TYPE_CODE = "371530004"   # Clinical consultation report (ABDM IG)


@dataclass
class Entity:
    uid: str
    side: str
    label: str
    resource_type: str
    resource_id: str
    resource: dict[str, Any]
    display: str
    code: CodeInfo | None
    section_keys: list[str] = field(default_factory=list)

    def view(self, config: EsmConfig, titles: dict[str, str]) -> EntityView:
        spec = config.catalogue.get(self.resource_type)
        fields = []
        for field_spec in (spec.fields if spec else ()):
            raw = first_present(self.resource, field_spec.paths)[0]
            if not is_absent(raw):
                fields.append(EntityField(field=field_spec.name, datatype=field_spec.datatype,
                                          value=render_value(raw, field_spec.datatype), raw=raw))
        return EntityView(
            fields=fields,
            uid=self.uid, side=self.side, label=self.label, resource_type=self.resource_type,
            resource_id=self.resource_id, display=self.display, code=self.code,
            section_keys=list(self.section_keys),
            section_titles=[titles.get(k, k) for k in self.section_keys],
            weight=config.resource_weight(self.resource_type),
        )


@dataclass
class SectionData:
    key: str
    title: str
    known: bool
    codes: list[str]
    entity_uids: list[str] = field(default_factory=list)
    unresolved_references: list[str] = field(default_factory=list)
    unscored: list[str] = field(default_factory=list)       # entries with no importance score
    mistyped_references: list[str] = field(default_factory=list)


@dataclass
class ParsedRecord:
    side: str
    bundle: dict[str, Any]
    index: BundleIndex
    composition: dict[str, Any]
    sections: dict[str, SectionData]
    entities: dict[str, Entity]
    notes: list[str] = field(default_factory=list)

    def section_titles(self) -> dict[str, str]:
        return {k: s.title for k, s in self.sections.items()}


def is_opconsult_composition(resource: dict[str, Any]) -> bool:
    if resource.get("resourceType") != "Composition":
        return False
    profiles = (resource.get("meta") or {}).get("profile") or []
    if any(isinstance(p, str) and OPCONSULT_PROFILE_MARKER in p for p in profiles):
        return True
    codings = ((resource.get("type") or {}).get("coding")) or []
    return any(isinstance(c, dict) and str(c.get("code")) == OPCONSULT_TYPE_CODE for c in codings)


def find_opconsult_compositions(index: BundleIndex) -> list[dict[str, Any]]:
    return [r for r in index.resources if is_opconsult_composition(r)]


def _section_codes(section: dict[str, Any]) -> list[str]:
    codings = ((section.get("code") or {}).get("coding")) or []
    return [str(c.get("code")) for c in codings if isinstance(c, dict) and c.get("code")]


def parse_record(bundle: dict[str, Any], composition: dict[str, Any], index: BundleIndex,
                 side: str, config: EsmConfig) -> ParsedRecord:
    """Build the Section -> entity structure for one side (``G`` or ``A``)."""
    prefix = "g" if side == "G" else "a"
    sections: dict[str, SectionData] = {}
    entities: dict[str, Entity] = {}
    by_resource: dict[int, Entity] = {}
    notes: list[str] = []

    for position, section in enumerate(composition.get("section") or []):
        if not isinstance(section, dict):
            continue
        title = section.get("title") if isinstance(section.get("title"), str) else None
        codes = _section_codes(section)
        key, known = config.resolve_section_key(title, codes)
        data = sections.get(key)
        if data is None:
            data = SectionData(key=key, title=config.section_title(key, title or f"Section {position + 1}"),
                               known=known, codes=codes)
            sections[key] = data
        else:
            notes.append(f"Section '{data.title}' appears more than once; its entries were merged.")
        if section.get("section"):
            notes.append(f"Section '{data.title}' has nested sections; nested content is not scored (OQ9).")

        for entry in section.get("entry") or []:
            reference = entry.get("reference") if isinstance(entry, dict) else None
            resource = index.resolve(reference)
            if resource is None:
                data.unresolved_references.append(str(reference))
                continue
            rtype = str(resource.get("resourceType"))
            if isinstance(reference, str) and "/" in reference and not reference.startswith("urn:"):
                declared = reference.split("/")[-2]
                if declared and declared[0].isupper() and declared != rtype:
                    data.mistyped_references.append(f"{reference} resolves to a {rtype}")
            if config.resource_weight(rtype) is None:
                data.unscored.append(f"{rtype}/{resource.get('id', '?')}")
                continue
            entity = by_resource.get(id(resource))
            if entity is None:
                code = extract_identifying_code(resource, config, index)
                label = f"{prefix}{len(entities) + 1}"
                entity = Entity(
                    uid=f"{side}:{rtype}/{resource.get('id', label)}", side=side, label=label,
                    resource_type=rtype, resource_id=str(resource.get("id", "")), resource=resource,
                    display=describe_entity(resource, code), code=code,
                )
                if entity.uid in entities:                       # duplicate ids inside one Bundle
                    entity.uid = f"{entity.uid}#{label}"
                entities[entity.uid] = entity
                by_resource[id(resource)] = entity
            if key not in entity.section_keys:
                entity.section_keys.append(key)
            if entity.uid not in data.entity_uids:
                data.entity_uids.append(entity.uid)

    return ParsedRecord(side=side, bundle=bundle, index=index, composition=composition,
                        sections=sections, entities=entities, notes=notes)
