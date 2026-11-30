from sympy import Eq, Expr, FiniteSet, S, solve, solveset, symbols

x = symbols("x")


def solve_roots(expr: Expr):
    """Return the roots SymPy's ``solve`` finds (fast, may be incomplete)."""
    return solve(Eq(expr, 0), x)


def solve_real_set(expr: Expr):
    """Return the full real solution set, or ``None`` if it cannot be computed.

    Unlike ``solve``, ``solveset`` represents infinite families correctly, e.g.
    ``sin(x) = 0`` becomes ``{n*pi | n in Integers}`` instead of ``[0, pi]``.
    """
    try:
        return solveset(expr, x, domain=S.Reals)
    except Exception:
        return None


def finite_real_roots(expr: Expr):
    """Return ``(sorted_roots, set)`` when the real solution set is finite.

    ``roots`` is an empty list when the expression has no real solutions,
    ``None`` for infinite or unknown solution sets; ``set`` is the SymPy set
    object (or ``None`` when solving failed).
    """
    result = solve_real_set(expr)
    if result is S.EmptySet:
        return [], S.EmptySet
    if isinstance(result, FiniteSet):
        ordered = sorted(result, key=lambda r: float(r.evalf()))
        return ordered, result
    return None, result
