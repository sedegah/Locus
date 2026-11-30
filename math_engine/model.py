"""Canonical mathematical expression model.

Every calculus/analysis surface in Locus derives from a single parsed
expression.  Parsing happens exactly once, in :meth:`CanonicalExpression.parse`,
so the graph and the analysis panel can never disagree about which function is
active.

The model is deliberately independent from the web layer: the server, the
desktop UI and the automated tests all consume the same object.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import cached_property
from typing import Iterable

import sympy as sp
from sympy import Expr, FiniteSet, S, latex, symbols
from sympy.calculus.util import continuous_domain

from math_engine.parser import parse_user_equation
from symbolic.integrals import integral as integrate_expr
from symbolic.solver import finite_real_roots

x = symbols("x")
y = symbols("y")


# ---------------------------------------------------------------------------
# Formatting helpers
# ---------------------------------------------------------------------------
def _format_number(value: float) -> str:
    """Stable, compact decimal representation used for approximate values."""
    text = f"{value:.15g}"
    return "0" if text == "-0" else text


def _approximate(roots: Iterable[Expr] | None) -> list[str]:
    """Return decimal strings for the real members of ``roots``."""
    if not roots:
        return []
    approx: list[str] = []
    for root in roots:
        try:
            value = complex(sp.N(root, 17))
        except Exception:
            continue
        if abs(value.imag) > 1e-12:
            continue
        approx.append(_format_number(value.real))
    return approx


def _roots_latex(roots: list[Expr] | None, root_set) -> str:
    """LaTeX for a finite root list, an empty set or an infinite family."""
    if roots is None:
        if root_set is None:
            return r"\text{unable to determine}"
        try:
            return latex(root_set)
        except Exception:
            return r"\text{unable to determine}"
    if not roots:
        return r"\emptyset"
    try:
        return latex(FiniteSet(*roots))
    except Exception:
        return r"\left\{" + ", ".join(latex(root) for root in roots) + r"\right\}"


def _summary(roots: list[Expr] | None, root_set, noun: str) -> str:
    """Human-readable summary used when a set is empty or infinite."""
    if roots is None:
        if root_set is not None and root_set is S.EmptySet:
            return f"No real {noun}"
        return f"Infinitely many {noun}"
    if not roots:
        return f"No real {noun}"
    if len(roots) == 1:
        return f"One real {noun}"
    return f"{len(roots)} real {noun}"


def _interval_latex(left: Expr | None, right: Expr | None) -> str:
    left_txt = r"-\infty" if left is None else latex(left)
    right_txt = r"\infty" if right is None else latex(right)
    return rf"\left({left_txt}, {right_txt}\right)"


def _as_float(value: Expr) -> float | None:
    try:
        number = complex(sp.N(value, 17))
    except Exception:
        return None
    if abs(number.imag) > 1e-12:
        return None
    return number.real


# ---------------------------------------------------------------------------
# Canonical model
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class CanonicalExpression:
    """A user expression parsed once and shared by every math surface."""

    source: str
    expr: Expr

    # -- construction -------------------------------------------------------
    @classmethod
    def parse(
        cls,
        user_input: str,
        *,
        allowed_symbols: set | None = None,
    ) -> "CanonicalExpression":
        """Parse ``user_input`` into the canonical model.

        ``allowed_symbols`` defaults to ``{x}`` for single-variable calculus.
        Pass ``{x, y}`` for endpoints that also support implicit equations.
        """
        text = (user_input or "").strip()
        if not text:
            raise ValueError("Please enter an equation.")

        expr = parse_user_equation(text)
        allowed = {x} if allowed_symbols is None else set(allowed_symbols)
        unexpected = sorted(str(sym) for sym in expr.free_symbols - allowed)
        if unexpected:
            if unexpected == ["y"]:
                raise ValueError(
                    "Implicit equations are only supported by the 2D plot. "
                    "Use an explicit form y = f(x) for derivatives, integrals and analysis."
                )
            joined = ", ".join(unexpected)
            raise ValueError(
                f"Unsupported variable(s): {joined}. "
                "Analysis requires a function of x."
            )
        return cls(source=text, expr=expr)

    @property
    def is_implicit(self) -> bool:
        return y in self.expr.free_symbols

    def require_explicit(self) -> None:
        if self.is_implicit:
            raise ValueError(
                "Implicit equations are only supported by the 2D plot. "
                "Use an explicit form y = f(x) for derivatives, integrals and analysis."
            )

    # -- calculus -----------------------------------------------------------
    @cached_property
    def derivative(self) -> Expr:
        return sp.diff(self.expr, x)

    @cached_property
    def second_derivative(self) -> Expr:
        return sp.diff(self.derivative, x)

    @cached_property
    def integral_expr(self) -> Expr:
        return integrate_expr(self.expr)

    # -- solution sets ------------------------------------------------------
    @cached_property
    def real_roots(self) -> tuple[list[Expr] | None, object]:
        return finite_real_roots(self.expr)

    @cached_property
    def critical_points(self) -> tuple[list[Expr] | None, object]:
        return finite_real_roots(self.derivative)

    @cached_property
    def inflection_points(self) -> tuple[list[Expr] | None, object]:
        return finite_real_roots(self.second_derivative)

    # -- domain -------------------------------------------------------------
    @cached_property
    def domain_set(self):
        try:
            return continuous_domain(self.expr, x, S.Reals)
        except Exception:
            return S.Reals

    @property
    def domain_latex(self) -> str:
        try:
            return latex(self.domain_set)
        except Exception:
            return r"\mathbb{R}"

    @property
    def domain_summary(self) -> str:
        return "All real numbers" if self.domain_set is S.Reals else self.domain_latex

    # -- concavity ----------------------------------------------------------
    def _domain_intervals(self) -> list[tuple[Expr | None, Expr | None]]:
        """Split the real domain into intervals (endpoints included)."""
        domain = self.domain_set
        if domain is S.Reals:
            return [(None, None)]

        if getattr(domain, "is_Interval", False):
            parts = (domain,)
        else:
            parts = getattr(domain, "args", (domain,))

        intervals: list[tuple[Expr | None, Expr | None]] = []
        for part in parts:
            if not getattr(part, "is_Interval", False):
                continue
            left = None if part.start is S.NegativeInfinity else part.start
            right = None if part.end is S.Infinity else part.end
            intervals.append((left, right))
        return intervals or [(None, None)]

    def _pick_probe(self, left: Expr | None, right: Expr | None):
        left_f = -sp.oo if left is None else sp.N(left)
        right_f = sp.oo if right is None else sp.N(right)
        if left is None and right is None:
            return sp.Integer(0)
        if left is None:
            return right_f - 1
        if right is None:
            return left_f + 1
        return (left_f + right_f) / 2

    def concavity_intervals(self) -> tuple[list[dict] | None, object]:
        """Return per-interval concavity, or ``(None, root_set)`` if infinite.

        Each entry is ``{"interval": latex, "direction": "up"|"down"}``.
        """
        points, root_set = self.inflection_points
        if points is None:
            return None, root_set

        ordered = sorted(points, key=lambda root: float(sp.N(root, 17)))
        intervals: list[dict] = []

        for domain_left, domain_right in self._domain_intervals():
            lo = -sp.oo if domain_left is None else sp.N(domain_left)
            hi = sp.oo if domain_right is None else sp.N(domain_right)

            cuts = []
            for point in ordered:
                value = _as_float(point)
                if value is None:
                    continue
                if float(lo) < value < float(hi):
                    cuts.append(point)

            bounds = [domain_left] + sorted(cuts, key=lambda r: float(sp.N(r, 17))) + [domain_right]
            for left, right in zip(bounds, bounds[1:]):
                probe = self._pick_probe(left, right)
                second = _as_float(self.second_derivative.subs(x, probe))
                if second is None or abs(second) < 1e-12:
                    continue
                intervals.append(
                    {
                        "interval": _interval_latex(left, right),
                        "direction": "up" if second > 0 else "down",
                        "probe": _format_number(float(sp.N(probe))),
                    }
                )

        return intervals, root_set

    @property
    def concavity_latex(self) -> str:
        intervals, root_set = self.concavity_intervals()
        if intervals is None:
            return r"\text{concavity alternates between up and down (infinitely many inflection points)}"
        if not intervals:
            return r"\text{unable to determine concavity}"
        lines = []
        for item in intervals:
            direction = "up" if item["direction"] == "up" else "down"
            lines.append(rf"\text{{concave {direction} on }} {item['interval']}")
        return r" \\ ".join(lines)

    def critical_point_details(self) -> list[dict]:
        """Classify each real critical point with the second-derivative test."""
        points, _ = self.critical_points
        if not points:
            return []
        details = []
        for point in points:
            label = latex(point)
            second = _as_float(self.second_derivative.subs(x, point))
            if second is None:
                kind = "inconclusive"
            elif second > 1e-12:
                kind = "local minimum"
            elif second < -1e-12:
                kind = "local maximum"
            else:
                kind = "inconclusive"
            details.append({"point": label, "classification": kind})
        return details

    # -- analysis payload ---------------------------------------------------
    def analysis_payload(self) -> dict:
        """Build the complete, analysis-only payload for the active expression."""
        self.require_explicit()

        roots, root_set = self.real_roots
        critical, critical_set = self.critical_points
        inflection, inflection_set = self.inflection_points

        roots_approx = _approximate(roots)
        critical_approx = _approximate(critical)
        inflection_approx = _approximate(inflection)

        try:
            integral_latex = latex(self.integral_expr)
            integral_ok = True
        except Exception:
            integral_latex = r"\text{unable to compute}"
            integral_ok = False

        intervals, _ = self.concavity_intervals()

        return {
            # Identity of the active expression (guards against stale results)
            "expression": self.source,
            "original": latex(self.expr),
            "expression_latex": latex(self.expr),
            # Derivatives
            "derivative": latex(self.derivative),
            "second_derivative": latex(self.second_derivative),
            # Roots
            "roots": _roots_latex(roots, root_set),
            "real_roots": _roots_latex(roots, root_set),
            "real_roots_approx": roots_approx,
            "real_roots_summary": _summary(roots, root_set, "roots"),
            "imaginary_roots": r"\emptyset",
            # Critical points
            "critical_points": _roots_latex(critical, critical_set),
            "critical_points_approx": critical_approx,
            "critical_points_summary": _summary(critical, critical_set, "critical points"),
            "critical_point_details": self.critical_point_details(),
            # Inflection points
            "inflection_points": _roots_latex(inflection, inflection_set),
            "inflection_points_approx": inflection_approx,
            "inflection_points_summary": _summary(
                inflection, inflection_set, "inflection points"
            ),
            # Concavity
            "concavity": self.concavity_latex,
            "concavity_intervals": intervals or [],
            # Integral and domain
            "integral": integral_latex,
            "integral_ok": integral_ok,
            "domain": self.domain_latex,
            "domain_summary": self.domain_summary,
        }

    # -- plotting -----------------------------------------------------------
    def sample(self, x_min: float, x_max: float, points: int):
        """Return ``(x_values, y_values)`` sampled from the canonical expr.

        Evaluation is delegated to the caller-provided numpy helpers in the
        server; this method only fixes the sampling grid so every consumer
        uses the same x values for a given range.
        """
        import numpy as np

        return np.linspace(x_min, x_max, points)
