"""Metadata for the two source documents and the page/slide references used in the UI.

The PDFs themselves are static assets served by the frontend
(frontend/public/documents). Page and slide numbers below were verified
against the supplied v1.3 PDFs (26 pages; 13 slides).
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

DOCUMENTS: list[dict[str, Any]] = [
    {
        "id": "white-paper", "title": "EMR Similarity Metric - White Paper v1.3",
        "file": "ESM_White_Paper_v1.3.pdf", "url": "/documents/ESM_White_Paper_v1.3.pdf",
        "kind": "White paper", "version": "1.3", "pages": 26, "unit": "page",
        "description": "Primary technical specification: the four stages, importance scores, open questions and appendices A1-A9.",
        "references": [
            {"label": "Introduction and motivation", "locator": "Section 1", "page": 1},
            {"label": "EMR structure and terminology", "locator": "Section 2", "page": 2},
            {"label": "Stage 1 · Gate", "locator": "Section 3.2.2", "page": 4},
            {"label": "Stage 2 · Resource matching and M1", "locator": "Section 3.2.3", "page": 6},
            {"label": "Stage 3 · Field comparison (M/S/D/I)", "locator": "Section 3.2.4", "page": 6},
            {"label": "Stage 4 · Hierarchical aggregation", "locator": "Section 3.2.5", "page": 6},
            {"label": "Running-example artifact scores", "locator": "Table 3g", "page": 10},
            {"label": "ResourceType importance scores", "locator": "Table 4", "page": 10},
            {"label": "Section importance scores", "locator": "Table 5", "page": 11},
            {"label": "Open questions OQ1-OQ10", "locator": "Section 4.1", "page": 10},
            {"label": "Feedback form", "locator": "Section 4.2", "page": 11},
            {"label": "Sensitivity analysis on synthetic perturbations", "locator": "Appendix A3", "page": 18},
            {"label": "Limitations and assumptions", "locator": "Appendix A4", "page": 22},
            {"label": "Leaf comparators Q1-Q4", "locator": "Appendix A6", "page": 24},
            {"label": "Reference pseudocode", "locator": "Appendix A7", "page": 25},
            {"label": "OPConsultRecord Sections and ResourceTypes", "locator": "Appendix A8", "page": 25},
            {"label": "Section aggregation equals pooling over entities", "locator": "Appendix A9", "page": 25},
        ],
    },
    {
        "id": "presentation", "title": "EMR Evaluation Metric - Presentation v1.3",
        "file": "EMR_Evaluation_Metric_v1.3.pdf", "url": "/documents/EMR_Evaluation_Metric_v1.3.pdf",
        "kind": "Presentation", "version": "1.3", "pages": 13, "unit": "slide",
        "description": "Voice to Medical Records (V2MR) initiative deck: motivation, the four-stage pipeline and the worked example.",
        "references": [
            {"label": "Motivation", "locator": "Slide 2", "page": 2},
            {"label": "EMR structure and terminology", "locator": "Slides 3-4", "page": 3},
            {"label": "Four-stage pipeline overview", "locator": "Slide 5", "page": 5},
            {"label": "Worked example · records", "locator": "Slide 6", "page": 6},
            {"label": "Worked example · resource matching", "locator": "Slide 7", "page": 7},
            {"label": "Worked example · field comparison", "locator": "Slide 8", "page": 8},
            {"label": "Worked example · Section aggregation", "locator": "Slide 9", "page": 9},
            {"label": "Worked example · Section normalised weights", "locator": "Slide 10", "page": 10},
            {"label": "Worked example · artifact-level ESM", "locator": "Slide 11", "page": 11},
            {"label": "Section and ResourceType importance scores", "locator": "Slide 12", "page": 12},
        ],
    },
]


def list_documents(documents_dir: Path) -> list[dict[str, Any]]:
    out = []
    for doc in DOCUMENTS:
        path = documents_dir / doc["file"]
        out.append({**doc, "available": path.is_file(),
                    "size_bytes": path.stat().st_size if path.is_file() else None})
    return out
