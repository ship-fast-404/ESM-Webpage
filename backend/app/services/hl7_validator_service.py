"""HL7 FHIR reference validator with the ABDM package ``ndhm.in#6.5.0`` (White Paper 3.2.2, Stage 1a).

Runs the official ``validator_cli.jar`` in a subprocess against FHIR R4 (4.0.1) and the pinned ABDM
implementation-guide package. Every record that reaches the gate is validated; ``fatal > 0`` blocks,
and all other validator output is kept for diagnosis.

Privacy: records are written to a private temporary directory (mode 0700) that is deleted as soon as
the validator exits. The terminology server is disabled by default (``-tx n/a``), so no part of a
record leaves the machine. Results are cached in memory by SHA-256 of the record text.
"""
from __future__ import annotations

import json
import logging
import shutil
import subprocess
import tempfile
import threading
from collections import OrderedDict
from dataclasses import dataclass, field
from pathlib import Path

from ..models.validation_models import ValidationIssue
from ..utils.hashing import sha256_text

logger = logging.getLogger("esm.hl7validator")
PACKAGE = "ndhm.in#6.5.0"
FHIR_VERSION = "4.0.1"
FILE_EXTENSION = "http://hl7.org/fhir/StructureDefinition/operationoutcome-file"
JAVA_CANDIDATES = ("/opt/homebrew/opt/openjdk@21/bin/java", "/opt/homebrew/opt/openjdk/bin/java",
                   "/usr/local/opt/openjdk@21/bin/java", "/usr/local/opt/openjdk/bin/java")


class ValidatorUnavailable(RuntimeError):
    """The HL7 validator is required but cannot be run (message is safe to show)."""


@dataclass
class ValidatorReport:
    fatal: int = 0
    error: int = 0
    warning: int = 0
    information: int = 0
    issues: list[ValidationIssue] = field(default_factory=list)
    cached: bool = False

    @property
    def summary(self) -> str:
        return f"fatal: {self.fatal}, error: {self.error}, warning: {self.warning}, information: {self.information}"


def _issue_text(issue: dict) -> str:
    details = issue.get("details") or {}
    return str(details.get("text") or issue.get("diagnostics") or issue.get("code") or "Validator message")


def parse_operation_outcome(outcome: dict) -> ValidatorReport:
    """Turn one OperationOutcome into counts and issues."""
    report = ValidatorReport()
    for issue in outcome.get("issue") or []:
        severity = str(issue.get("severity", "information")).lower()
        text = _issue_text(issue)
        if severity == "information" and text.strip().lower() in ("all ok", "no issues detected during validation"):
            continue
        if severity not in ("fatal", "error", "warning", "information"):
            severity = "information"
        setattr(report, severity, getattr(report, severity) + 1)
        location = "; ".join(issue.get("expression") or issue.get("location") or []) or None
        report.issues.append(ValidationIssue(
            severity="blocking" if severity == "fatal" else severity,          # type: ignore[arg-type]
            code=f"HL7:{issue.get('code', severity)}", message=text[:600], location=location))
    return report


class Hl7Validator:
    def __init__(self, jar: Path, ig: str, java: str = "", tx: str = "n/a", timeout: int = 300, cache_size: int = 256) -> None:
        self.jar, self.ig, self.tx, self.timeout = Path(jar), ig, tx, timeout
        self.java = java or next((c for c in JAVA_CANDIDATES if Path(c).exists()), "") or (shutil.which("java") or "")
        self._cache: OrderedDict[str, ValidatorReport] = OrderedDict()
        self._cache_size = cache_size
        self._lock = threading.Lock()          # one JVM at a time
        self._problem: str | None = None
        self._checked = False

    # -- availability ------------------------------------------------------
    def problem(self) -> str | None:
        """Why the validator cannot run, or ``None`` if it can."""
        if self._checked:
            return self._problem
        problem = None
        if not self.jar.is_file():
            problem = f"validator_cli.jar was not found at {self.jar}."
        elif not self.java:
            problem = "No Java runtime was found (Java 17 or newer is needed)."
        else:
            try:
                done = subprocess.run([self.java, "-version"], capture_output=True, timeout=30)
                if done.returncode != 0:
                    problem = "The Java runtime could not be started."
            except (OSError, subprocess.SubprocessError):
                problem = "The Java runtime could not be started."
        if problem is None and not self.ig.startswith("ndhm.in") and not Path(self.ig).is_file():
            problem = f"The ABDM package file was not found at {self.ig}."
        self._problem, self._checked = problem, True
        return problem

    @property
    def description(self) -> str:
        source = "local package file" if Path(self.ig).is_file() else "package registry"
        tx = "terminology server disabled" if self.tx == "n/a" else f"terminology server {self.tx}"
        return f"HL7 FHIR validator, FHIR R4 {FHIR_VERSION}, {PACKAGE} ({source}; {tx})"

    # -- validation ----------------------------------------------------------
    def validate_many(self, texts: list[str]) -> list[ValidatorReport]:
        """Validate several records in one validator run. Returns one report per input, in order."""
        problem = self.problem()
        if problem:
            raise ValidatorUnavailable(problem)
        keys = [sha256_text(t) for t in texts]
        with self._lock:
            pending = {k: t for k, t in zip(keys, texts) if k not in self._cache}
            if pending:
                for key, report in self._run(pending).items():
                    self._cache[key] = report
                    while len(self._cache) > self._cache_size:
                        self._cache.popitem(last=False)
            out = []
            for key in keys:
                report = self._cache[key]
                self._cache.move_to_end(key)
                out.append(ValidatorReport(report.fatal, report.error, report.warning, report.information,
                                           list(report.issues), cached=key not in pending))
            return out

    def _run(self, pending: dict[str, str]) -> dict[str, ValidatorReport]:
        workdir = Path(tempfile.mkdtemp(prefix="esm-validate-"))          # 0700, removed in finally
        try:
            names = {}
            for index, (key, text) in enumerate(pending.items()):
                name = f"record-{index:03d}.json"
                (workdir / name).write_text(text, encoding="utf-8")
                names[name] = key
            output = workdir / "outcome.json"
            command = [self.java, "-Xmx2g", "-jar", str(self.jar), *[str(workdir / n) for n in names],
                       "-version", FHIR_VERSION, "-ig", self.ig, "-tx", self.tx, "-output", str(output)]
            try:
                done = subprocess.run(command, capture_output=True, timeout=self.timeout, cwd=workdir)
            except subprocess.TimeoutExpired as exc:
                raise ValidatorUnavailable(f"The HL7 validator did not finish within {self.timeout} seconds.") from exc
            except OSError as exc:
                raise ValidatorUnavailable("The HL7 validator could not be started.") from exc
            if not output.is_file():
                logger.error("validator produced no output (exit %s): %s", done.returncode,
                             done.stdout.decode("utf-8", "replace")[-400:].replace(str(workdir), "<tmp>"))
                raise ValidatorUnavailable("The HL7 validator ran but produced no result.")
            result = json.loads(output.read_text(encoding="utf-8"))
            outcomes = ([e.get("resource") or {} for e in result.get("entry") or []]
                        if result.get("resourceType") == "Bundle" else [result])
            reports: dict[str, ValidatorReport] = {}
            ordered = list(names)
            for position, outcome in enumerate(outcomes):
                file_name = next((Path(str(ext.get("valueString", ""))).name for ext in outcome.get("extension") or []
                                  if ext.get("url") == FILE_EXTENSION), None)
                name = file_name if file_name in names else (ordered[position] if position < len(ordered) else None)
                if name:
                    reports[names[name]] = parse_operation_outcome(outcome)
            missing = [k for k in pending if k not in reports]
            if missing:
                raise ValidatorUnavailable("The HL7 validator did not return a result for every record.")
            logger.info("validated %d record(s) with %s", len(pending), PACKAGE)
            return reports
        finally:
            shutil.rmtree(workdir, ignore_errors=True)
