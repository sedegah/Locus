import io

import numpy as np
from sympy import S, diff, latex, symbols
from sympy.calculus.util import continuous_domain

from math_engine.parser import parse_user_equation
from symbolic.integrals import integral
from symbolic.solver import finite_real_roots, solve_roots

x = symbols("x")


def _create_math_image(math_text: str, fontsize=12) -> "Image.Image":
    """Create an image from LaTeX math text using matplotlib's mathtext with dark theme.

    matplotlib and Pillow are imported lazily so the web server (server.py) does
    not need them installed. Only the desktop UI calls this helper.
    """
    import matplotlib.pyplot as plt
    from PIL import Image

    fig, ax = plt.subplots(figsize=(8, 0.8), dpi=100)
    fig.patch.set_facecolor('#181B26')
    ax.set_facecolor('#181B26')
    ax.text(0.5, 0.5, f'${math_text}$', fontsize=fontsize, color='#FFC72C',
            ha='center', va='center', transform=ax.transAxes)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis('off')

    # Save to bytes buffer
    buf = io.BytesIO()
    plt.savefig(buf, format='png', bbox_inches='tight', pad_inches=0.1,
                facecolor='#181B26', edgecolor='none')
    buf.seek(0)
    plt.close(fig)

    return Image.open(buf)


def _real_domain_latex(expr) -> str:
    """LaTeX for the real domain of continuity of ``expr``.

    ``continuous_domain`` correctly excludes holes (1/x), restricts roots
    (sqrt(x)) and removes poles (tan(x)).
    """
    try:
        return latex(continuous_domain(expr, x, S.Reals))
    except Exception:
        return r"\mathbb{R}"


def _roots_summary(expr):
    """Return ``(finite_roots_or_None, latex_solution_set)``.

    Infinite families (e.g. sin(x) = 0) come back as a general set instead of a
    misleading truncated list.
    """
    roots, root_set = finite_real_roots(expr)
    if root_set is not None:
        return roots, latex(root_set)
    fallback = solve_roots(expr)
    return fallback, latex(fallback)


def summarize_expression(user_input: str) -> str:
    try:
        expr = parse_user_equation(user_input)
    except Exception as e:
        return f"Error parsing expression: {e}"

    derivative = diff(expr, x)
    second_derivative = diff(derivative, x)
    _roots, roots_latex = _roots_summary(expr)
    _critical, critical_latex = _roots_summary(derivative)

    lines = [
        f"f(x) = {expr}",
        f"f'(x) = {derivative}",
        f"f''(x) = {second_derivative}",
        f"roots: {roots_latex}",
        f"critical points: {critical_latex}",
        f"indefinite integral: {integral(expr)}",
        f"domain (assumed real): {_real_domain_latex(expr)}",
    ]
    return "\n".join(lines)


def get_math_analysis_data(user_input: str) -> dict:
    """Return analysis data with LaTeX strings for proper rendering."""
    try:
        expr = parse_user_equation(user_input)
    except Exception as e:
        return {"error": f"Error parsing expression: {e}"}

    derivative = diff(expr, x)
    second_derivative = diff(derivative, x)

    real_roots, real_roots_latex = _roots_summary(expr)
    critical_points, critical_points_latex = _roots_summary(derivative)
    inflection_points, inflection_points_latex = _roots_summary(second_derivative)

    # Complex roots only make sense for finite solution sets.
    all_roots = solve_roots(expr)
    imaginary_roots = [r for r in all_roots if r.is_real is False]
    if imaginary_roots:
        imaginary_roots_latex = "\\left\\{" + ", ".join(latex(r) for r in imaginary_roots) + "\\right\\}"
    else:
        imaginary_roots_latex = "\\emptyset"

    # Concavity at each real critical point (skipped for infinite families).
    concavity_latex_parts = []
    if critical_points is not None:
        for cp in critical_points:
            if cp.is_real is False:
                continue
            try:
                second_deriv_val = second_derivative.subs(x, cp).evalf()
                if second_deriv_val > 0:
                    concavity_latex_parts.append(f"{latex(cp)}: \\text{{concave up (local minimum)}}")
                elif second_deriv_val < 0:
                    concavity_latex_parts.append(f"{latex(cp)}: \\text{{concave down (local maximum)}}")
                else:
                    concavity_latex_parts.append(f"{latex(cp)}: \\text{{test inconclusive}}")
            except Exception:
                continue

    if concavity_latex_parts:
        concavity_latex = " \\\\ ".join(concavity_latex_parts)
    elif critical_points is None:
        concavity_latex = "\\text{Infinitely many critical points}"
    else:
        concavity_latex = "\\text{No real critical points}"

    return {
        "original": latex(expr),
        "derivative": latex(derivative),
        "second_derivative": latex(second_derivative),
        "roots": real_roots_latex,
        "real_roots": real_roots_latex,
        "imaginary_roots": imaginary_roots_latex,
        "critical_points": critical_points_latex,
        "inflection_points": inflection_points_latex,
        "concavity": concavity_latex,
        "integral": latex(integral(expr)),
        "domain": _real_domain_latex(expr),
    }
