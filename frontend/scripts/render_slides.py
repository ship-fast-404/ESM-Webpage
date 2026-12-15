#!/usr/bin/env python3
"""Renders presentation slides to JPEG for the Overview walkthrough.

Re-run when the presentation PDF changes:  pip install pymupdf && python3 frontend/scripts/render_slides.py
The embedded PDF viewer on /resources still shows the real PDF; these images are only for the slideshow.
"""
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[1]
SLIDES = [2, 4, 5, 7, 8, 12, 9, 11]          # the slides used by lib/presentation.ts
doc = pymupdf.open(ROOT / "public" / "documents" / "EMR_Evaluation_Metric_v1.3.pdf")
out = ROOT / "public" / "images" / "slides"
out.mkdir(parents=True, exist_ok=True)
for number in SLIDES:
    page = doc[number - 1]
    pix = page.get_pixmap(matrix=pymupdf.Matrix(1600 / page.rect.width, 1600 / page.rect.width), alpha=False)
    pix.save(out / f"slide-{number:02d}.jpg", jpg_quality=86)
    print(f"slide {number}: {pix.width}x{pix.height}")
