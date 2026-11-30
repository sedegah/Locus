"""Symbolic analysis built on the canonical expression model.

The analyzer does not parse user input itself: it delegates to
:class:`math_engine.model.CanonicalExpression`, which is also the source used
by the graph endpoints.  This guarantees that every displayed derivative,
root, concavity statement and integral belongs to the expression the user is
currently looking at.
"""

from math_engine.model import CanonicalExpression


def _create_math_image(math_text: str, fontsize=12) -> "Image.Image":
    """Create an image from LaTeX math text using matplotlib's mathtext with dark theme.

    matplotlib and Pillow are imported lazily so the web server (server.py) does
    not need them installed. Only the desktop UI calls this helper.
    """
    import io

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


def summarize_expression(user_input: str) -> str:
    """Human-readable plain-text summary (used by the desktop UI)."""
    try:
        payload = CanonicalExpression.parse(user_input).analysis_payload()
    except Exception as exc:
        return f"Error parsing expression: {exc}"

    lines = [
        f"f(x) = {payload['original']}",
        f"f'(x) = {payload['derivative']}",
        f"f''(x) = {payload['second_derivative']}",
        f"roots: {payload['real_roots']}",
        f"critical points: {payload['critical_points']}",
        f"inflection points: {payload['inflection_points']}",
        f"concavity: {payload['concavity']}",
        f"indefinite integral: {payload['integral']}",
        f"domain (assumed real): {payload['domain']}",
    ]
    return "\n".join(lines)


def get_math_analysis_data(user_input: str) -> dict:
    """Return analysis data with LaTeX strings for proper rendering.

    The returned ``expression`` field echoes the parsed input so the client can
    discard responses that belong to an older, no-longer-active expression.
    """
    try:
        return CanonicalExpression.parse(user_input).analysis_payload()
    except Exception as exc:
        return {"error": f"Error parsing expression: {exc}"}
