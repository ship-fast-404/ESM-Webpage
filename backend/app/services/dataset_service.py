"""Read-only access to the synthetic case library (synthetic_dataset/catalogue.json)."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any


class DatasetError(LookupError):
    """Raised for unknown cases or variants (message is safe to show)."""


class DatasetService:
    def __init__(self, root: Path) -> None:
        self.root = root.resolve()

    def _catalogue(self) -> dict[str, Any]:
        path = self.root / "catalogue.json"
        if not path.exists():
            return {"cases": [], "notice": "No synthetic dataset has been built yet."}
        return json.loads(path.read_text(encoding="utf-8"))

    def _read(self, relative: str) -> str:
        path = (self.root / relative).resolve()
        if self.root not in path.parents or not path.is_file():        # no path traversal
            raise DatasetError("Record file is not available.")
        return path.read_text(encoding="utf-8")

    def list_cases(self) -> dict[str, Any]:
        catalogue = self._catalogue()
        cases = []
        for case in catalogue.get("cases", []):
            public = {k: v for k, v in case.items() if k != "ground_truth_file"}
            public["variants"] = [{k: v for k, v in variant.items() if k != "file"} for variant in case["variants"]]
            cases.append(public)
        categories = sorted({v["perturbation_category"] for c in cases for v in c["variants"]})
        return {"notice": catalogue.get("notice", ""), "cases": cases, "perturbation_categories": categories}

    def get_case(self, case_id: str) -> dict[str, Any]:
        for case in self._catalogue().get("cases", []):
            if case["case_id"] == case_id:
                return case
        raise DatasetError(f"Unknown case '{case_id}'.")

    def get_variant(self, case_id: str, variant_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
        case = self.get_case(case_id)
        for variant in case["variants"]:
            if variant["variant_id"] == variant_id:
                return case, variant
        raise DatasetError(f"Unknown variant '{variant_id}' for case '{case_id}'.")

    def load_pair(self, case_id: str, variant_id: str) -> tuple[dict[str, Any], dict[str, Any], str, str]:
        """Return (case, variant, ground-truth text, generated text). Text is raw: it may be invalid JSON."""
        case, variant = self.get_variant(case_id, variant_id)
        return case, variant, self._read(case["ground_truth_file"]), self._read(variant["file"])
