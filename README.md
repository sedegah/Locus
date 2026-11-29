# Locus — Advanced Mathematical Visualization & Computational Engine

Locus ships two frontends on top of the same SymPy/NumPy math engine:

- **Desktop app** — CustomTkinter + Matplotlib (`main.py`)
- **Web app** — `server.py` serves `web/` and exposes the math engine as a JSON API

## Desktop

```bash
pip install customtkinter matplotlib sympy numpy scipy pillow
python main.py
```

## Web

```bash
pip install -r requirements.txt
python server.py
# open http://localhost:8080
```

The port can be overridden with the `PORT` environment variable.

### API

| Method | Path | Purpose |
|---|---|---|
| GET | `/healthz` | Health check |
| POST | `/api/analyze` | Symbolic analysis (derivative, roots, concavity, integral) |
| POST | `/api/eval_2d` | Cartesian curve sampling |
| POST | `/api/eval_derivative` | Curve + derivative |
| POST | `/api/eval_integral` | Definite integral shading |
| POST | `/api/eval_riemann` | Riemann rectangles |
| POST | `/api/eval_parametric` | Parametric curve |
| POST | `/api/eval_polar` | Polar curve |
| POST | `/api/eval_3d` | 3D surface mesh |
| POST | `/api/eval_vector` | Vector field |

## Deploy

### Render — must be a Web Service

This repository is **not** a static site. `web/app.js` calls `/api/*`, and those
routes only exist while `server.py` is running. Deploying it as a Render
*Static Site* serves the repo root, which has no `index.html`, so `/` returns
`404 Not Found` and no UI appears.

Use the included `render.yaml` blueprint, or create the service manually:

- Type: **Web Service** (not Static Site)
- Runtime: Python 3.12
- Build command: `pip install -r requirements.txt`
- Start command: `python server.py`
- Health check path: `/healthz`

### Docker

```bash
docker build -t locus .
docker run -p 8080:8080 locus
```

## Implemented in this revision

- Dark-themed desktop shell with sidebar + graph panel.
- Equation plotting with zoom/pan toolbar.
- Symbolic parser with implicit multiplication and caret power support.
- Analysis panel with derivative, second derivative, roots, critical points, integral, and domain summary.
- Graph actions for base plot, derivative overlay, and integral area shading.
- Expanded module structure toward algebra/trigonometry/numerical/symbolic separation.
