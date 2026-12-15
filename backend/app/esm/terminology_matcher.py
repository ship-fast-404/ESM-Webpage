"""Rule M1 (White Paper Table 3a, page 7): do two codes denote the same concept?

    MATCH           c(g) = c(a), or c(a) is an ancestor of c(g) at most two
                    levels up the SNOMED CT is-a hierarchy
    MISMATCH        c(a) is more specific than c(g), is unrelated, or is more
                    than two levels above c(g)
    NOT COMPUTABLE  either code cannot be resolved

The rule is deliberately asymmetric: a more generic *generated* code is
accepted against a specific ground truth, never the reverse.
Independent of every other module so it can be unit-tested alone.
"""
from __future__ import annotations

from ..models.matching_models import CodeInfo, M1Decision
from ..services.terminology_service import TerminologyService

MAX_GENERALISATION_LEVELS = 2
_RELATION = {1: "parent", 2: "grandparent"}


def _norm_system(system: str | None) -> str:
    system = (system or "").lower().rstrip("/")
    return "snomed" if "snomed" in system else system


def m1(c_g: CodeInfo | None, c_a: CodeInfo | None, terminology: TerminologyService,
       *, accept_unresolved_exact: bool = True) -> M1Decision:
    """Evaluate M1(g, a) for the ground-truth code ``c_g`` and generated code ``c_a``."""
    if c_g is None or not c_g.code:
        return M1Decision(result="NOT_COMPUTABLE", reason="Ground-truth entity has no resolvable code.")
    if c_a is None or not c_a.code:
        return M1Decision(result="NOT_COMPUTABLE", reason="Generated entity has no resolvable code (text only).")

    g_ok, a_ok = terminology.is_resolvable(c_g.code), terminology.is_resolvable(c_a.code)

    if c_g.code == c_a.code and _norm_system(c_g.system) == _norm_system(c_a.system):
        if g_ok:
            return M1Decision(result="MATCH", relation="exact", level=0, verified=True,
                              reason=f"Identical code {c_g.code} on both sides.")
        if accept_unresolved_exact:
            return M1Decision(result="MATCH", relation="exact", level=0, verified=False,
                              reason=(f"Identical code {c_g.code} on both sides; the code is not in the local "
                                      "terminology subset, so the match is unverified."))
        return M1Decision(result="NOT_COMPUTABLE",
                          reason=f"Code {c_g.code} cannot be resolved in the terminology release.")

    if not g_ok or not a_ok:
        missing = c_g.code if not g_ok else c_a.code
        return M1Decision(result="NOT_COMPUTABLE",
                          reason=f"Code {missing} cannot be resolved, so its is-a relation cannot be checked.")

    up = terminology.ancestor_level(c_g.code, c_a.code)        # is c(a) above c(g)?
    if up is not None:
        if up <= MAX_GENERALISATION_LEVELS:
            return M1Decision(result="MATCH", relation=_RELATION[up], level=up, verified=True,
                              reason=(f"Generalisation: generated code {c_a.code} is the {_RELATION[up]} "
                                      f"of ground-truth code {c_g.code}."))
        return M1Decision(result="MISMATCH",
                          reason=f"Generated code {c_a.code} is {up} levels above {c_g.code} (more than two).")
    if terminology.ancestor_level(c_a.code, c_g.code) is not None:
        return M1Decision(result="MISMATCH",
                          reason=f"Generated code {c_a.code} is more specific than ground-truth code {c_g.code}.")
    return M1Decision(result="MISMATCH", reason=f"Codes {c_g.code} and {c_a.code} are unrelated.")
