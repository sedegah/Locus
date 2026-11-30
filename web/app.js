/**
 * Locus Math Engine — Web Client Application Logic
 */

// Application State
const state = {
    currentMode: '2D', // '2D', 'Derivative', 'Integral', 'Riemann', 'Parametric', 'Polar', '3D', 'Vector'
    currentEquation: 'y = x^3 - 3x^2 + x - 19',
    lastData: null,
    lastAnalysis: null,
    animation: {
        isPlaying: false,
        frame: 0,
        totalFrames: 100,
        speed: 1.0,
        mode: 'trace', // 'trace', 'tangent', 'riemann', 'sweep'
        timerId: null,
    },
    activeInput: null,
};

// UI Element References
const elements = {
    eq2D: document.getElementById('eq-2d'),
    paramX: document.getElementById('param-x'),
    paramY: document.getElementById('param-y'),
    polarR: document.getElementById('polar-r'),
    surfZ: document.getElementById('surf-z'),
    colormapSelect: document.getElementById('colormap-select'),
    vectorDx: document.getElementById('vector-dx'),
    vectorDy: document.getElementById('vector-dy'),
    riemannSlider: document.getElementById('riemann-slider'),
    riemannNVal: document.getElementById('riemann-n-val'),
    riemannMethod: document.getElementById('riemann-method'),
    equationDisplay: document.getElementById('equation-display'),
    analysisOutput: document.getElementById('analysis-output'),
    analysisSpinner: document.getElementById('analysis-spinner'),
    graphContainer: document.getElementById('graph-container'),
    animScrubber: document.getElementById('anim-scrubber'),
    frameCounter: document.getElementById('frame-counter'),
    btnPlay: document.getElementById('btn-anim-play'),
    btnReset: document.getElementById('btn-anim-reset'),
    btnStepFw: document.getElementById('btn-anim-step-fw'),
    btnStepBw: document.getElementById('btn-anim-step-bw'),
    animSpeed: document.getElementById('anim-speed'),
    animMode: document.getElementById('anim-mode'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    btnSnapshot: document.getElementById('btn-snapshot'),
};

// Carbon / Fog / Laser Lime palette
const PALETTE = {
    paper: '#D6DADD',
    ink: '#15171B',
    hot: '#7ACC00',
    grid: '#C3C8CC',
    muted: '#5B6167',
};

const FONT_UI = 'Space Grotesk, sans-serif';
const FONT_MONO = 'JetBrains Mono, monospace';

// Plotly layout matching the design reference
const plotlyLayout = {
    paper_bgcolor: PALETTE.paper,
    plot_bgcolor: PALETTE.paper,
    font: { family: FONT_MONO, color: PALETTE.ink, size: 12 },
    margin: { l: 58, r: 26, t: 34, b: 46 },
    xaxis: {
        gridcolor: PALETTE.grid,
        zerolinecolor: PALETTE.ink,
        zerolinewidth: 2.5,
        linecolor: PALETTE.ink,
        tickcolor: PALETTE.ink,
        ticks: 'outside',
        ticklen: 4,
        autorange: true,
    },
    yaxis: {
        gridcolor: PALETTE.grid,
        zerolinecolor: PALETTE.ink,
        zerolinewidth: 2.5,
        linecolor: PALETTE.ink,
        tickcolor: PALETTE.ink,
        ticks: 'outside',
        ticklen: 4,
        autorange: true,
    },
    hoverlabel: {
        bgcolor: PALETTE.ink,
        bordercolor: PALETTE.hot,
        font: { family: FONT_MONO, color: PALETTE.paper, size: 12 },
    },
    legend: {
        x: 0.02,
        y: 0.98,
        bgcolor: 'rgba(214, 218, 221, 0.92)',
        bordercolor: PALETTE.ink,
        borderwidth: 2,
        font: { family: FONT_UI, color: PALETTE.ink, size: 11 },
    },
    showlegend: true,
};

// Kept as an alias so older call sites keep working.
const darkPlotlyLayout = plotlyLayout;

const plotlyConfig = {
    responsive: true,
    displayModeBar: false,
};

// Ink outline + laser-lime core, the signature chart treatment from the mockup.
function curveTraces(x, y, { color = PALETTE.hot, width = 4, name = 'f(x)', dash } = {}) {
    return [
        {
            x, y,
            type: 'scatter',
            mode: 'lines',
            line: { color: PALETTE.ink, width: width + 6 },
            hoverinfo: 'skip',
            showlegend: false,
        },
        {
            x, y,
            type: 'scatter',
            mode: 'lines',
            name,
            line: { color, width, dash },
            hovertemplate: '<b>x:</b> %{x:.3f}<br><b>y:</b> %{y:.3f}<extra></extra>',
        },
    ];
}

function setMode(label) {
    const el = document.getElementById('plot-mode');
    if (el) el.textContent = label;
}

function setStatus(label, tone = 'ready') {
    const pill = document.getElementById('status-pill');
    const text = document.getElementById('status-label');
    if (text) text.textContent = label;
    if (!pill) return;
    pill.classList.toggle('is-busy', tone === 'busy');
    pill.classList.toggle('is-error', tone === 'error');
}

// API Helper
async function fetchAPI(endpoint, payload) {
    setStatus('WORKING', 'busy');
    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!res.ok || json.error) {
            throw new Error(json.error || 'Server request failed');
        }
        setStatus('READY');
        return json;
    } catch (err) {
        console.error(`API Error on ${endpoint}:`, err);
        setStatus('ERROR', 'error');
        showToast(`Error: ${err.message}`, true);
        return null;
    }
}

// 1. Plot 2D Cartesian
async function plot2D(equation) {
    state.currentMode = '2D';
    state.currentEquation = equation || elements.eq2D.value;
    pauseAnimation();
    setMode('2D & Calc');
    elements.equationDisplay.textContent = state.currentEquation;

    const data = await fetchAPI('/api/eval_2d', { equation: state.currentEquation });
    if (!data) return;
    state.lastData = data;

    let traces;

    // Implicit equations (e.g. x^2 + y^2 = 25) produce one branch per y solution.
    if (Array.isArray(data.branches)) {
        traces = [];
        data.branches.forEach((branch, i) => {
            const branchTraces = curveTraces(data.x, branch.y, {
                name: `y = ${branch.label}`,
                dash: ['solid', 'dash', 'dot'][i % 3],
            });
            traces.push(...branchTraces);
        });
        state.mainTraceIndex = 1;
    } else {
        traces = curveTraces(data.x, data.y, { name: `f(x) = ${data.equation_latex}` });
        state.mainTraceIndex = 1;
    }

    Plotly.react(elements.graphContainer, traces, {
        ...plotlyLayout,
        title: { text: `f(x) = ${data.equation_latex}`, font: { family: FONT_UI, color: PALETTE.ink, size: 14 } },
    }, plotlyConfig);

    // The plot and the analysis must describe the same expression.
    if (!state.lastAnalysis || state.lastAnalysis.equation !== state.currentEquation.trim()) {
        runAnalysis(state.currentEquation);
    }
}

// 2. Plot Derivative Overlay
async function plotDerivative() {
    state.currentMode = 'Derivative';
    pauseAnimation();
    setMode('Derivative');
    const equation = elements.eq2D.value;
    elements.equationDisplay.textContent = `f(x) & f'(x): ${equation}`;

    const data = await fetchAPI('/api/eval_derivative', { equation });
    if (!data) return;
    state.lastData = data;

    const traces = curveTraces(data.x, data.y, { name: 'f(x)' });

    traces.push({
        x: data.x,
        y: data.dy,
        type: 'scatter',
        mode: 'lines',
        name: `f'(x) = ${data.derivative_latex}`,
        line: { color: PALETTE.ink, width: 2.5, dash: 'dash' },
        hovertemplate: '<b>x:</b> %{x:.3f}<br><b>f\'(x):</b> %{y:.3f}<extra></extra>',
    });

    state.mainTraceIndex = 1;

    Plotly.react(elements.graphContainer, traces, {
        ...plotlyLayout,
        title: { text: `f'(x) = ${data.derivative_latex}`, font: { family: FONT_UI, color: PALETTE.ink, size: 14 } },
    }, plotlyConfig);
}

// 3. Plot Integral Area
async function plotIntegral() {
    state.currentMode = 'Integral';
    pauseAnimation();
    setMode('Integral');
    const equation = elements.eq2D.value;
    const a = -2.0, b = 2.0;
    elements.equationDisplay.textContent = `∫ [${a}, ${b}] of ${equation}`;

    const data = await fetchAPI('/api/eval_integral', { equation, a, b });
    if (!data) return;
    state.lastData = data;

    const traceFill = {
        x: data.x_fill,
        y: data.y_fill,
        type: 'scatter',
        mode: 'lines',
        fill: 'tozeroy',
        fillcolor: 'rgba(122, 204, 0, 0.35)',
        line: { color: PALETTE.ink, width: 2 },
        name: `Area [${a}, ${b}] ≈ ${data.exact_value ?? ''}`,
    };

    const traces = [traceFill, ...curveTraces(data.x, data.y, { name: 'f(x)' })];
    state.mainTraceIndex = 2;

    Plotly.react(elements.graphContainer, traces, {
        ...plotlyLayout,
        title: { text: `Integral Area [${a}, ${b}] = ${data.exact_value}`, font: { family: FONT_UI, color: PALETTE.ink, size: 14 } },
    }, plotlyConfig);
}

// 4. Plot Riemann Sum
async function plotRiemann() {
    state.currentMode = 'Riemann';
    pauseAnimation();
    setMode('Riemann');
    const equation = elements.eq2D.value;
    const n = parseInt(elements.riemannSlider.value, 10) || 12;
    const method = elements.riemannMethod.value;
    elements.equationDisplay.textContent = `Riemann Sum (N=${n}, ${method})`;

    const data = await fetchAPI('/api/eval_riemann', { equation, n, method });
    if (!data) return;
    state.lastData = data;

    const shapes = data.rectangles.map(rect => ({
        type: 'rect',
        x0: rect.x0,
        x1: rect.x1,
        y0: rect.y0,
        y1: rect.y1,
        fillcolor: 'rgba(122, 204, 0, 0.35)',
        line: { color: PALETTE.ink, width: 1.5 },
    }));

    const traces = curveTraces(data.x, data.y, { name: 'f(x)', width: 3.5 });
    state.mainTraceIndex = 1;

    Plotly.react(elements.graphContainer, traces, {
        ...plotlyLayout,
        shapes: shapes,
        title: { text: `Riemann Sum (${method}, N=${n}) · Area ≈ ${data.total_area}`, font: { family: FONT_UI, color: PALETTE.ink, size: 14 } },
    }, plotlyConfig);
}

// 5. Plot Parametric
async function plotParametric() {
    state.currentMode = 'Parametric';
    pauseAnimation();
    setMode('Parametric');
    const expr_x = elements.paramX.value;
    const expr_y = elements.paramY.value;
    elements.equationDisplay.textContent = `x(t)=${expr_x}, y(t)=${expr_y}`;

    const data = await fetchAPI('/api/eval_parametric', { expr_x, expr_y });
    if (!data) return;
    state.lastData = data;

    const traces = curveTraces(data.x, data.y, { name: 'x(t), y(t)' });
    state.mainTraceIndex = 1;

    Plotly.react(elements.graphContainer, traces, {
        ...plotlyLayout,
        yaxis: { ...plotlyLayout.yaxis, scaleanchor: 'x', scaleratio: 1 },
        title: { text: `x(t) = ${data.latex_x}   ·   y(t) = ${data.latex_y}`, font: { family: FONT_UI, color: PALETTE.ink, size: 14 } },
    }, plotlyConfig);
}

// 6. Plot Polar
async function plotPolar() {
    state.currentMode = 'Polar';
    pauseAnimation();
    setMode('Polar');
    const expr_r = elements.polarR.value;
    elements.equationDisplay.textContent = `r(θ) = ${expr_r}`;

    const data = await fetchAPI('/api/eval_polar', { expr_r });
    if (!data) return;
    state.lastData = data;

    const traceFill = {
        x: data.x,
        y: data.y,
        type: 'scatter',
        mode: 'lines',
        fill: 'toself',
        fillcolor: 'rgba(122, 204, 0, 0.15)',
        line: { color: PALETTE.ink, width: 2 },
        name: 'r(θ)',
    };

    const traces = [traceFill, ...curveTraces(data.x, data.y, { name: 'r(θ)' })];
    state.mainTraceIndex = 2;

    Plotly.react(elements.graphContainer, traces, {
        ...plotlyLayout,
        yaxis: { ...plotlyLayout.yaxis, scaleanchor: 'x', scaleratio: 1 },
        title: { text: `r(θ) = ${data.latex_r}`, font: { family: FONT_UI, color: PALETTE.ink, size: 14 } },
    }, plotlyConfig);
}

// 7. Plot 3D Surface
async function plot3D() {
    state.currentMode = '3D';
    pauseAnimation();
    setMode('3D Surface');
    const expr_z = elements.surfZ.value;
    const colormap = elements.colormapSelect.value;
    elements.equationDisplay.textContent = `z = ${expr_z}`;

    const data = await fetchAPI('/api/eval_3d', { expr_z });
    if (!data) return;
    state.lastData = data;

    const colorscales = {
        Laser: [
            [0, '#0B0D0F'],
            [0.35, '#2F3D12'],
            [0.7, '#7ACC00'],
            [1, '#EAF7C4'],
        ],
        Viridis: 'Viridis',
        Plasma: 'Plasma',
        Warm: 'Warm',
        Electric: 'Electric',
        Jet: 'Jet',
    };

    const trace3D = {
        x: data.x,
        y: data.y,
        z: data.z,
        type: 'surface',
        colorscale: colorscales[colormap] || colorscales.Laser,
        contours: {
            z: { show: true, usecolormap: true, highlightcolor: PALETTE.ink, project: { z: true } },
        },
        showscale: false,
    };

    const axis3D = {
        backgroundcolor: PALETTE.paper,
        gridcolor: PALETTE.grid,
        zerolinecolor: PALETTE.ink,
        linecolor: PALETTE.ink,
        color: PALETTE.ink,
        tickfont: { family: FONT_MONO, color: PALETTE.ink, size: 10 },
    };

    const layout3D = {
        paper_bgcolor: PALETTE.paper,
        font: { family: FONT_MONO, color: PALETTE.ink },
        margin: { l: 0, r: 0, t: 34, b: 0 },
        scene: {
            bgcolor: PALETTE.paper,
            xaxis: axis3D,
            yaxis: axis3D,
            zaxis: axis3D,
            camera: { eye: { x: 1.5, y: 1.5, z: 1.2 } },
        },
        title: { text: `z = ${data.latex_z}`, font: { family: FONT_UI, color: PALETTE.ink, size: 14 } },
    };

    Plotly.react(elements.graphContainer, [trace3D], layout3D, plotlyConfig);
}

// 8. Plot Vector Field
async function plotVectorField() {
    state.currentMode = 'Vector';
    pauseAnimation();
    setMode('Vector Field');
    const dx = elements.vectorDx.value;
    const dy = elements.vectorDy.value;
    elements.equationDisplay.textContent = `dx/dt=${dx}, dy/dt=${dy}`;

    const data = await fetchAPI('/api/eval_vector', { dx, dy });
    if (!data) return;
    state.lastData = data;

    // Build arrow shafts plus two head strokes per vector.
    const arrowX = [], arrowY = [];
    const scale = 0.28;

    data.vectors.forEach(v => {
        if (!(v.speed > 0)) return;
        const ux = (v.u / v.speed) * scale;
        const uy = (v.v / v.speed) * scale;
        const tipX = v.x + ux;
        const tipY = v.y + uy;

        arrowX.push(v.x, tipX, null);
        arrowY.push(v.y, tipY, null);

        const angle = Math.atan2(uy, ux);
        const head = scale * 0.34;
        for (const delta of [Math.PI - 0.5, Math.PI + 0.5]) {
            arrowX.push(tipX, tipX + head * Math.cos(angle + delta), null);
            arrowY.push(tipY, tipY + head * Math.sin(angle + delta), null);
        }
    });

    const traceVectors = {
        x: arrowX,
        y: arrowY,
        type: 'scatter',
        mode: 'lines',
        line: { color: PALETTE.ink, width: 1.6 },
        hoverinfo: 'skip',
        showlegend: false,
    };

    const traceOrigins = {
        x: data.vectors.map(v => v.x),
        y: data.vectors.map(v => v.y),
        type: 'scatter',
        mode: 'markers',
        marker: { color: PALETTE.hot, size: 3, line: { color: PALETTE.ink, width: 1 } },
        hoverinfo: 'skip',
        showlegend: false,
    };

    state.mainTraceIndex = 0;

    Plotly.react(elements.graphContainer, [traceVectors, traceOrigins], {
        ...plotlyLayout,
        title: { text: `Vector Field · dx/dt = ${data.latex_dx} · dy/dt = ${data.latex_dy}`, font: { family: FONT_UI, color: PALETTE.ink, size: 14 } },
    }, plotlyConfig);
}

// 9. Symbolic Analysis (KaTeX)
// Each request is tagged with a sequence id and with the expression it was
// computed for.  Responses that belong to a superseded expression are thrown
// away, so the panel can never present stale mathematics as current.
let analysisRequestId = 0;

function setAnalysisRailVisible(visible) {
    const rail = document.querySelector('.rail-right');
    if (rail) rail.classList.toggle('hidden', !visible);
}

function renderAnalysisMessage(message, isError = false) {
    const cls = isError ? 'analysis-empty analysis-error' : 'analysis-empty';
    elements.analysisOutput.innerHTML = `<div class="${cls}">${message}</div>`;
}

function analysisSetTex(d, key) {
    const value = d[key] || '\\emptyset';
    const approx = d[`${key}_approx`] || [];
    if (approx.length) {
        return `x \\in ${value} \\quad (x \\approx ${approx.join(',\\; ')})`;
    }
    if (value === '\\emptyset') {
        const summary = d[`${key}_summary`];
        return summary ? `\\text{${summary}}` : '\\emptyset';
    }
    return `x \\in ${value}`;
}

async function runAnalysis(equationOverride = null) {
    const equation = (equationOverride || elements.eq2D.value || '').trim();
    const requestId = ++analysisRequestId;

    if (!equation) {
        elements.analysisSpinner.classList.add('hidden');
        setAnalysisRailVisible(false);
        renderAnalysisMessage('Enter a function to analyze.', true);
        return;
    }

    elements.analysisSpinner.classList.remove('hidden');
    renderAnalysisMessage('Computing symbolic analysis…');

    const res = await fetchAPI('/api/analyze', { equation });

    // Drop out-of-order responses from an expression that is no longer active.
    if (requestId !== analysisRequestId) return;

    elements.analysisSpinner.classList.add('hidden');

    if (!res || !res.data) {
        state.lastAnalysis = null;
        setAnalysisRailVisible(true);
        renderAnalysisMessage('Analysis failed. Check the equation and try again.', true);
        return;
    }

    const d = res.data;
    state.lastAnalysis = { equation, data: d };
    setAnalysisRailVisible(true);

    const integralTex = d.integral_ok === false
        ? `\\int f(x)\\,dx = ${d.integral}`
        : `\\int f(x)\\,dx = ${d.integral} + C`;

    const items = [
        { label: 'Active expression', tex: `f(x) = ${d.original}`, tone: 'tone-ink' },
        { label: 'First derivative', tex: `f'(x) = ${d.derivative}`, tone: 'tone-hot-shadow' },
        { label: 'Second derivative', tex: `f''(x) = ${d.second_derivative}`, tone: '' },
        { label: 'Real roots', tex: analysisSetTex(d, 'real_roots'), tone: 'tone-ink' },
        { label: 'Inflection points', tex: analysisSetTex(d, 'inflection_points'), tone: 'tone-hot' },
        { label: 'Critical points', tex: analysisSetTex(d, 'critical_points'), tone: '' },
        { label: 'Concavity', tex: `\\begin{aligned}${d.concavity}\\end{aligned}`, tone: '' },
        { label: 'Indefinite integral', tex: integralTex, tone: '' },
        { label: 'Domain', tex: `D_f = ${d.domain}`, tone: '' },
    ];

    elements.analysisOutput.innerHTML = items.map(item => `
        <article class="analysis-card ${item.tone}">
            <div class="analysis-label">${item.label}</div>
            <div class="analysis-math"></div>
        </article>
    `).join('');

    // Render KaTeX for each card
    const containers = elements.analysisOutput.querySelectorAll('.analysis-math');
    items.forEach((item, i) => {
        if (window.katex && containers[i]) {
            try {
                katex.render(item.tex, containers[i], { throwOnError: false, displayMode: false, strict: false });
            } catch (e) {
                containers[i].textContent = item.tex;
            }
        } else if (containers[i]) {
            containers[i].textContent = item.tex;
        }
    });
}

// Animation Loop
function startAnimation() {
    if (state.animation.isPlaying) return;
    state.animation.isPlaying = true;
    elements.btnPlay.textContent = '⏸ PAUSE';
    elements.btnPlay.classList.add('playing');
    stepAnimation();
}

function pauseAnimation() {
    state.animation.isPlaying = false;
    elements.btnPlay.textContent = '▶ PLAY';
    elements.btnPlay.classList.remove('playing');
    if (state.animation.timerId) {
        clearTimeout(state.animation.timerId);
        state.animation.timerId = null;
    }
}

function stepAnimation() {
    if (!state.animation.isPlaying) return;

    state.animation.frame = (state.animation.frame + 1) % state.animation.totalFrames;
    updateAnimationFrame(state.animation.frame);

    const interval = Math.max(16, 40 / state.animation.speed);
    state.animation.timerId = setTimeout(stepAnimation, interval);
}

function updateAnimationFrame(frame) {
    elements.animScrubber.value = frame;
    elements.frameCounter.textContent = `${frame} / 100`;

    if (!state.lastData || !state.lastData.x) return;

    const mode = elements.animMode.value;
    const totalPts = state.lastData.x.length;

    if (mode === 'trace') {
        // Reveal curve up to current frame percentage
        const count = Math.max(2, Math.floor((frame / 100) * totalPts));
        const subX = state.lastData.x.slice(0, count);
        const subY = state.lastData.y ? state.lastData.y.slice(0, count) : null;

        if (subY) {
            Plotly.restyle(elements.graphContainer, { x: [subX], y: [subY] }, [state.mainTraceIndex ?? 1]);
        }
    } else if (mode === 'tangent' && state.lastData.y) {
        // Glide tangent line
        const idx = Math.min(totalPts - 2, Math.floor((frame / 100) * totalPts));
        const x0 = state.lastData.x[idx];
        const y0 = state.lastData.y[idx];
        const x1 = state.lastData.x[idx + 1];
        const y1 = state.lastData.y[idx + 1];
        if (y0 !== null && y1 !== null) {
            const slope = (y1 - y0) / (x1 - x0);
            const tanX = [x0 - 2, x0 + 2];
            const tanY = [y0 - 2 * slope, y0 + 2 * slope];

            const traceTan = {
                x: tanX,
                y: tanY,
                type: 'scatter',
                mode: 'lines+markers',
                marker: { size: [0, 9], color: PALETTE.hot, line: { color: PALETTE.ink, width: 2 } },
                line: { color: PALETTE.ink, width: 2, dash: 'dot' },
                name: 'Tangent',
            };
            Plotly.react(elements.graphContainer, [
                ...curveTraces(state.lastData.x, state.lastData.y, { name: 'f(x)', width: 3 }),
                traceTan,
            ], plotlyLayout, plotlyConfig);
        }
    } else if (mode === 'riemann') {
        // Animate N from 1 to 50
        const n = 1 + Math.floor((frame / 100) * 49);
        elements.riemannSlider.value = n;
        elements.riemannNVal.textContent = `N = ${n}`;
        plotRiemann();
    }
}

// Preset Loader
const PRESETS = {
    cubic: { tab: 'tab-2d', eq: 'y = x^3 - 3x^2 + x - 19', fn: () => plot2D('y = x^3 - 3x^2 + x - 19') },
    gaussian: { tab: 'tab-2d', eq: 'y = exp(-x^2 / 2) / sqrt(2*pi)', fn: () => plot2D('y = exp(-x^2 / 2) / sqrt(2*pi)') },
    damped: { tab: 'tab-2d', eq: 'y = exp(-0.3*x) * cos(3*x)', fn: () => plot2D('y = exp(-0.3*x) * cos(3*x)') },
    butterfly: { tab: 'tab-param', r: 'exp(cos(theta)) - 2*cos(4*theta) + sin(theta/12)^5', fn: () => { elements.polarR.value = 'exp(cos(theta)) - 2*cos(4*theta) + sin(theta/12)^5'; plotPolar(); } },
    saddle: { tab: 'tab-3d', z: 'x^2 - y^2', fn: () => { elements.surfZ.value = 'x^2 - y^2'; plot3D(); } },
    sombrero: { tab: 'tab-3d', z: 'sin(sqrt(x^2 + y^2)) / sqrt(x^2 + y^2 + 0.01)', fn: () => { elements.surfZ.value = 'sin(sqrt(x^2 + y^2)) / sqrt(x^2 + y^2 + 0.01)'; plot3D(); } },
    spiral: { tab: 'tab-3d', dx: 'y', dy: '-x - 0.2*y', fn: () => { elements.vectorDx.value = 'y'; elements.vectorDy.value = '-x - 0.2*y'; plotVectorField(); } },
    circle: { tab: 'tab-param', x: '5*cos(t)', y: '5*sin(t)', fn: () => { elements.paramX.value = '5*cos(t)'; elements.paramY.value = '5*sin(t)'; plotParametric(); } },
};

function loadPreset(key) {
    const p = PRESETS[key];
    if (!p) return;
    if (p.eq) elements.eq2D.value = p.eq;

    // Reveal the tab that owns the preset before plotting.
    const tabBtn = document.querySelector(`.tab-btn[data-tab="${p.tab}"]`);
    if (tabBtn) tabBtn.click();

    p.fn();
}

// UI Event Listeners
function setupEventListeners() {
    // Tab Switching
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            const targetId = btn.dataset.tab;
            document.getElementById(targetId)?.classList.add('active');
        });
    });

    // Virtual Math Keyboard
    document.querySelectorAll('.kb-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const ins = btn.dataset.insert;
            const targetInput = state.activeInput || elements.eq2D;
            const pos = targetInput.selectionStart || targetInput.value.length;
            targetInput.value = targetInput.value.slice(0, pos) + ins + targetInput.value.slice(pos);
            targetInput.focus();
            targetInput.setSelectionRange(pos + ins.length, pos + ins.length);
            // Programmatic edits must look like user edits so dependent panels refresh.
            targetInput.dispatchEvent(new Event('input', { bubbles: true }));
        });
    });

    // Track active focused input
    document.querySelectorAll('.math-input').forEach(inp => {
        inp.addEventListener('focus', () => { state.activeInput = inp; });
        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                if (inp === elements.eq2D) plot2D();
                else if (inp === elements.paramX || inp === elements.paramY) plotParametric();
                else if (inp === elements.polarR) plotPolar();
                else if (inp === elements.surfZ) plot3D();
                else if (inp === elements.vectorDx || inp === elements.vectorDy) plotVectorField();
            }
        });
    });

    // Keep the analysis panel synchronized with the expression being edited.
    let analysisDebounce = null;
    elements.eq2D.addEventListener('input', () => {
        state.lastAnalysis = null;
        clearTimeout(analysisDebounce);
        analysisDebounce = setTimeout(() => runAnalysis(), 700);
    });

    // 2D Tab Buttons
    document.getElementById('btn-plot-2d').addEventListener('click', () => plot2D());
    document.getElementById('btn-analyze').addEventListener('click', () => runAnalysis());
    document.getElementById('btn-derivative').addEventListener('click', plotDerivative);
    document.getElementById('btn-integral').addEventListener('click', plotIntegral);
    document.getElementById('btn-riemann').addEventListener('click', plotRiemann);

    elements.riemannSlider.addEventListener('input', (e) => {
        elements.riemannNVal.textContent = `N = ${e.target.value}`;
    });

    // Parametric & Polar Buttons
    document.getElementById('btn-plot-param').addEventListener('click', plotParametric);
    document.getElementById('btn-plot-polar').addEventListener('click', plotPolar);

    // 3D & Vector Buttons
    document.getElementById('btn-plot-3d').addEventListener('click', plot3D);
    elements.colormapSelect.addEventListener('change', plot3D);
    document.getElementById('btn-plot-vector').addEventListener('click', plotVectorField);

    // Presets
    document.querySelectorAll('.preset-card').forEach(card => {
        card.addEventListener('click', () => loadPreset(card.dataset.preset));
    });

    // Animation Controls
    elements.btnPlay.addEventListener('click', () => {
        if (state.animation.isPlaying) pauseAnimation();
        else startAnimation();
    });
    elements.btnReset.addEventListener('click', () => {
        pauseAnimation();
        state.animation.frame = 0;
        updateAnimationFrame(0);
    });
    elements.btnStepFw.addEventListener('click', () => {
        pauseAnimation();
        state.animation.frame = (state.animation.frame + 1) % 100;
        updateAnimationFrame(state.animation.frame);
    });
    elements.btnStepBw.addEventListener('click', () => {
        pauseAnimation();
        state.animation.frame = (state.animation.frame - 1 + 100) % 100;
        updateAnimationFrame(state.animation.frame);
    });
    elements.animScrubber.addEventListener('input', (e) => {
        pauseAnimation();
        state.animation.frame = parseInt(e.target.value, 10);
        updateAnimationFrame(state.animation.frame);
    });
    elements.animSpeed.addEventListener('change', (e) => {
        state.animation.speed = parseFloat(e.target.value);
    });

    // Snapshot & Fullscreen
    elements.btnSnapshot.addEventListener('click', () => {
        Plotly.downloadImage(elements.graphContainer, {
            format: 'png',
            width: 1600,
            height: 1000,
            filename: 'locus_plot',
        });
    });

    elements.btnFullscreen.addEventListener('click', () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else {
            document.exitFullscreen().catch(() => {});
        }
    });

    // Auto-resize Plotly on window resize
    window.addEventListener('resize', () => {
        Plotly.Plots.resize(elements.graphContainer);
    });
}

let toastTimer = null;

function showToast(msg, isError = false) {
    const el = document.getElementById('toast');
    if (!el) {
        console.log(`[Toast] ${msg}`);
        return;
    }
    el.textContent = msg;
    el.classList.toggle('error', isError);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3600);
}

// Initial Boot
window.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    // Analysis stays hidden until a valid result arrives for the active expression.
    setAnalysisRailVisible(false);
    plot2D();
});
