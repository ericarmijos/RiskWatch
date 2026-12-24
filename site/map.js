// The risk map. WebGL draws one soft dot per risk, so it stays smooth with 100,000 of them.

import { data, GROUPS } from "./data.js";

const canvas = document.getElementById("map");
const places = document.getElementById("places");
const lines = document.getElementById("lines");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const LEGEND = 60;                    // room kept free at the bottom for the color key

const VERTEX = `
attribute vec2 spot; attribute vec2 from; attribute vec3 color; attribute float was; attribute float now;
uniform vec2 scale; uniform vec2 shift; uniform float size; uniform float arrive; uniform float change;
varying vec3 tint; varying float lit;
void main() {
    lit = mix(was, now, change);
    float late = clamp(arrive * 1.7 - fract(from.x * 7.3) * .7, 0., 1.);
    late = 1. - pow(1. - late, 3.);
    vec2 at = mix(from, spot, late);
    gl_Position = vec4(at * scale + shift, 0., 1.);
    gl_PointSize = size * (0.55 + lit * 1.0);
    tint = color;
}`;
const FRAGMENT = `
precision mediump float;
varying vec3 tint; varying float lit;
void main() {
    float d = length(gl_PointCoord - .5) * 2.;
    float core = smoothstep(.62, .42, d);
    float halo = pow(max(0., 1. - d), 2.) * .55 * lit;
    float alpha = (core + halo) * (.10 + .90 * min(lit, 1.));
    gl_FragColor = vec4(mix(tint, vec3(1.), core * .08 * lit) * alpha, alpha);
}`;

let gl, flat, program, spots, buffers = {}, at = {};
let width = 0, height = 0, ratio = 1;
let view = { x: .5, y: .5, zoom: 1 }, goal = null;
let was, now, change = 1, arrive = still ? 1 : 0, frame = 0, last = 0;
let hidden = new Set(), picked = null, linked = [], focus = -1, labels = [];
export const events = { hover: () => {}, pick: () => {} };

function shader(kind, source) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
}

function fill(name, values, size) {
    buffers[name] ||= gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
    at[name] ??= gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at[name]);
    gl.vertexAttribPointer(at[name], size, gl.FLOAT, false, 0, 0);
}

export function start() {
    gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: true, alpha: true });
    flat = gl ? null : canvas.getContext("2d");      // computers without WebGL get the same map, drawn more simply
    if (flat) arrive = 1;
    const n = data.count;
    was = new Float32Array(n).fill(1);
    now = new Float32Array(n).fill(1);
    if (gl) {
        program = gl.createProgram();
        gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
        gl.linkProgram(program);
        gl.useProgram(program);
        spots = new Float32Array(n * 2);
        const from = new Float32Array(n * 2), color = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
            spots.set([data.x[i], data.y[i]], i * 2);
            const angle = i * 2.39996, r = .15 + 1.1 * Math.sqrt(i / n);
            from.set([.5 + Math.cos(angle) * r, .5 + Math.sin(angle) * r], i * 2);
            const hex = parseInt(GROUPS[data.group[data.topic[i]]].bright.slice(1), 16);
            color.set([(hex >> 16) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255], i * 3);
        }
        fill("spot", spots, 2); fill("from", from, 2); fill("color", color, 3); fill("was", was, 1); fill("now", now, 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    labels = data.topics.map((name, k) => {
        const total = data.companies.reduce((sum, c) => sum + c.topics[k], 0);
        const span = document.createElement("span");
        span.textContent = name;
        if (name !== "Other") places.append(span);
        return { span, k, total, x: data.places[k][0], y: data.places[k][1] };
    }).filter(l => data.topics[l.k] !== "Other").sort((a, b) => b.total - a.total);
    new ResizeObserver(resize).observe(canvas);
    resize();
    listen();
}

function resize() {
    ratio = Math.min(devicePixelRatio || 1, 2);
    width = canvas.clientWidth; height = canvas.clientHeight;
    if (!width || !height) return;
    canvas.width = width * ratio; canvas.height = height * ratio;
    labels.forEach(l => { l.w = l.span.offsetWidth; });
    draw();
}

// Pixels per map unit. The map keeps its shape on any screen.
const unit = () => Math.min(width / 1.08, (height - LEGEND) / 1.06) * view.zoom;
const middle = () => (height - LEGEND) / 2 + 6;
const toScreen = (x, y) => [width / 2 + (x - view.x) * unit() * stretch(), middle() - (y - view.y) * unit()];
const stretch = () => Math.min(1.45, Math.max(1, width / height));
const toMap = (sx, sy) => [view.x + (sx - width / 2) / unit() / stretch(), view.y - (sy - middle()) / unit()];

export function draw() {
    if (!frame) frame = requestAnimationFrame(paint);
}

function paint(time) {
    frame = 0;
    const step = Math.min(50, time - last || 16);
    last = time;
    let moving = false;
    if (arrive < 1) { arrive = Math.min(1, arrive + step / 1700); moving = true; }
    if (change < 1) { change = Math.min(1, still ? 1 : change + step / 380); moving = true; }
    if (goal) {
        const t = still ? 1 : 1 - Math.pow(.0025, step / 700);
        for (const key of ["x", "y"]) view[key] += (goal[key] - view[key]) * t;
        view.zoom *= Math.pow(goal.zoom / view.zoom, t);
        if (Math.abs(goal.x - view.x) + Math.abs(goal.y - view.y) < .0005 && Math.abs(goal.zoom / view.zoom - 1) < .002) goal = null;
        else moving = true;
    }
    if (gl && width) {
        const u = unit(), set = name => gl.getUniformLocation(program, name);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const sx = 2 * u * stretch() / width, sy = 2 * u / height;
        gl.uniform2f(set("scale"), sx, sy);
        gl.uniform2f(set("shift"), -view.x * sx, 1 - 2 * middle() / height - view.y * sy);
        const crowd = Math.min(1.25, Math.max(.45, Math.sqrt(5000 / data.count)));
        gl.uniform1f(set("size"), ratio * (width < 600 ? 6.5 : 9) * crowd * Math.pow(view.zoom, .55));
        gl.uniform1f(set("arrive"), arrive);
        gl.uniform1f(set("change"), change);
        gl.drawArrays(gl.POINTS, 0, data.count);
    }
    if (flat && width) paintFlat();
    placeLabels();
    drawLines();
    if (moving) draw();
}

function paintFlat() {
    flat.setTransform(ratio, 0, 0, ratio, 0, 0);
    flat.clearRect(0, 0, width, height);
    const size = (width < 600 ? 1.9 : 2.5) * Math.pow(view.zoom, .55);
    for (let i = 0; i < data.count; i++) {
        const lit = was[i] + (now[i] - was[i]) * change, [x, y] = toScreen(data.x[i], data.y[i]);
        if (x < -9 || y < -9 || x > width + 9 || y > height + 9) continue;
        flat.globalAlpha = .1 + .9 * Math.min(1, lit);
        flat.fillStyle = GROUPS[data.group[data.topic[i]]].bright;
        flat.beginPath();
        flat.arc(x, y, size * (.55 + lit * .75), 0, 7);
        flat.fill();
    }
    flat.globalAlpha = 1;
}

function placeLabels() {
    const taken = [];
    for (const l of labels) {
        const [x, y] = toScreen(l.x, l.y);
        const box = [x - l.w / 2 - 8, y - 14, x + l.w / 2 + 8, y + 14];
        const off = box[0] < 0 || box[2] > width || y < 14 || y > height - 60;
        const hit = taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);
        const show = arrive > .75 && !off && !hit && !hidden.has(data.group[l.k]) && (!picked || picked.topics.has(l.k));
        l.span.style.opacity = show ? 1 : 0;
        l.span.style.transform = `translate(${Math.round(x - l.w / 2)}px, ${Math.round(y - 10)}px)`;
        if (show) taken.push(box);
    }
}

function drawLines() {
    if (focus < 0) { if (lines.childNodes.length) lines.replaceChildren(); return; }
    const [x, y] = toScreen(data.x[focus], data.y[focus]);
    lines.innerHTML = linked.map(id => {
        const [a, b] = toScreen(data.x[id], data.y[id]);
        return `<line x1="${x}" y1="${y}" x2="${a}" y2="${b}"/>`;
    }).join("") + `<circle cx="${x}" cy="${y}" r="11"/>`;
}

function relight() {
    for (let i = 0; i < data.count; i++) was[i] += (now[i] - was[i]) * change;
    for (let i = 0; i < data.count; i++) {
        const show = !hidden.has(data.group[data.topic[i]]);
        now[i] = show ? (picked ? (picked.has(i) ? 1.15 : 0) : .85) : 0;
    }
    if (gl) { fill("was", was, 1); fill("now", now, 1); }
    change = 0;
    draw();
}

// Light up some risks and dim the rest. Pass null to light them all.
export function highlight(ids, frameThem = true) {
    if (!ids) { picked = null; }
    else {
        const set = new Set(ids);
        const counts = new Map();
        set.forEach(id => counts.set(data.topic[id], (counts.get(data.topic[id]) || 0) + 1));
        const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k]) => k);
        picked = { has: id => set.has(id), topics: new Set(top), size: set.size };
        if (frameThem && set.size) fit([...set]);
    }
    if (!ids && frameThem) goal = { x: .5, y: .5, zoom: 1 };
    relight();
}

function fit(ids) {
    const xs = ids.map(i => data.x[i]).sort((a, b) => a - b), ys = ids.map(i => data.y[i]).sort((a, b) => a - b);
    const cut = Math.floor(ids.length * .06), a = xs[cut], b = xs.at(-1 - cut), c = ys[cut], d = ys.at(-1 - cut);
    const room = Math.max((b - a) * 1.05, (d - c) * 1.1, .16);
    goal = { x: (a + b) / 2, y: (c + d) / 2, zoom: Math.min(4, Math.max(1, .86 / room)) };
}

// Ring one risk and draw lines to its closest matches.
export function mark(id, others = []) {
    focus = id; linked = others;
    draw();
}

export function toggle(group) {
    hidden.has(group) ? hidden.delete(group) : hidden.add(group);
    relight();
    return !hidden.has(group);
}

export function zoom(by, sx = width / 2, sy = middle()) {
    if (!by) { goal = { x: .5, y: .5, zoom: 1 }; return draw(); }
    const from = goal || view, zoomTo = Math.min(14, Math.max(.8, from.zoom * by));
    const [mx, my] = toMap(sx, sy), k = view.zoom / zoomTo;
    goal = { x: mx + (view.x - mx) * k, y: my + (view.y - my) * k, zoom: zoomTo };
    draw();
}

function nearest(sx, sy, reach) {
    let best = -1, close = reach * reach;
    const u = unit(), s = stretch();
    for (let i = 0; i < data.count; i++) {
        if (now[i] < .5) continue;
        const dx = width / 2 + (data.x[i] - view.x) * u * s - sx, dy = middle() - (data.y[i] - view.y) * u - sy;
        const d = dx * dx + dy * dy;
        if (d < close) { close = d; best = i; }
    }
    return best;
}

function listen() {
    const down = new Map();
    let moved = 0, gap = 0;
    const spot = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener("pointerdown", e => { down.set(e.pointerId, spot(e)); moved = 0; gap = 0; goal = null; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener("pointermove", e => {
        const p = spot(e), before = down.get(e.pointerId);
        if (!before) {
            const id = nearest(...p, 16);
            canvas.classList.toggle("over", id >= 0);
            return events.hover(id, ...p);
        }
        const dx = p[0] - before[0], dy = p[1] - before[1];
        moved += Math.abs(dx) + Math.abs(dy);
        down.set(e.pointerId, p);
        if (down.size === 2) {
            const [a, b] = [...down.values()], now = Math.hypot(a[0] - b[0], a[1] - b[1]);
            if (gap) { zoom(now / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); Object.assign(view, goal); goal = null; }
            gap = now;
        } else if (moved > 4) {
            canvas.classList.add("drag");
            events.hover(-1);
            view.x -= dx / unit() / stretch(); view.y += dy / unit();
        }
        draw();
    });
    const up = e => {
        const p = down.get(e.pointerId);
        down.delete(e.pointerId);
        canvas.classList.remove("drag");
        if (p && moved < 6 && e.type === "pointerup") { const id = nearest(...p, e.pointerType === "touch" ? 26 : 16); if (id >= 0) events.pick(id); }
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", () => events.hover(-1));
    canvas.addEventListener("wheel", e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .012 : .0022)), ...spot(e)); }, { passive: false });
}
