// Two pages of results: the stock test and the ten-year timeline.

import { data } from "./data.js";

const BLUE = "#2f3fd1", RED = "#c4431f", GRAY = "#8d93b5";
const signed = v => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`;
const read = async path => { const r = await fetch(path); if (!r.ok) throw new Error("The results did not load"); return r.json(); };
const nice = x => { const p = 10 ** Math.floor(Math.log10(x)); return [1, 2, 5, 10].map(k => k * p).find(k => k >= x); };

function scale(values, from, to) {
    const top = Math.max(...values, 0), low = Math.min(...values, 0), step = nice((top - low) / 5 || 1);
    const a = Math.floor(low / step) * step, b = Math.ceil(top / step) * step, ticks = [];
    for (let v = a; v <= b + step / 9; v += step) ticks.push(Math.round(v * 100) / 100);
    return { at: v => from + (v - a) / (b - a) * (to - from), ticks };
}

// One tip for all charts: hover, tap or tab to a mark that has data-tip.
export function tips(box) {
    const tip = Object.assign(document.createElement("div"), { className: "chart-tip", hidden: true });
    box.append(tip);
    const show = event => {
        const mark = event.target.closest?.("[data-tip]");
        tip.hidden = !mark;
        if (!mark) return;
        tip.textContent = mark.dataset.tip;
        const m = mark.getBoundingClientRect(), b = box.getBoundingClientRect();
        tip.style.left = `${Math.min(Math.max(0, m.left + m.width / 2 - b.left - tip.offsetWidth / 2), b.width - tip.offsetWidth)}px`;
        tip.style.top = `${m.top - b.top - tip.offsetHeight - 8}px`;
    };
    for (const kind of ["pointerover", "pointerdown", "focusin"]) box.addEventListener(kind, show);
    for (const kind of ["pointerleave", "focusout"]) box.addEventListener(kind, () => { tip.hidden = true; });
}

/* The stock test */

const NAMES = ["Rewrote the most", "Second", "Middle", "Fourth", "Rewrote the least"];

function fifthsChart(fifths, days) {
    const W = 416, row = 38, left = 128, s = scale(fifths.flatMap(f => [f.low, f.high]), left, W - 14), H = row * 5 + 30;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${NAMES.map((n, i) => `${n}: ${signed(fifths[i].mean)}`).join(". ")}">
        ${s.ticks.map(t => `<line x1="${s.at(t)}" x2="${s.at(t)}" y1="4" y2="${row * 5}" class="${t === 0 ? "zero" : "grid"}"/><text x="${s.at(t)}" y="${H - 8}" class="tick" text-anchor="middle">${t > 0 ? "+" : t < 0 ? "−" : ""}${Math.abs(t)}%</text>`).join("")}
        ${fifths.map((f, i) => {
            const y = row * i + row / 2 + 2, color = i === 0 ? RED : i === 4 ? BLUE : GRAY;
            return `<g tabindex="0" data-tip="${signed(f.mean)} against the market over ${days} trading days. Likely between ${signed(f.low)} and ${signed(f.high)}.">
                <rect x="0" y="${y - row / 2}" width="${W}" height="${row}" fill="transparent"/>
                <text x="0" y="${y + 4.5}" class="name">${NAMES[i]}</text>
                <line x1="${s.at(f.low)}" x2="${s.at(f.high)}" y1="${y}" y2="${y}" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
                <circle cx="${s.at(f.mean)}" cy="${y}" r="6" fill="${color}" stroke="#fbfbfe" stroke-width="2"/></g>`;
        }).join("")}</svg>`;
}

function yearsChart(years) {
    const W = 416, H = 200, s = scale(years.map(y => y.gap), H - 34, 14), step = (W - 40) / years.length, bar = Math.min(24, step - 6);
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${years.map(y => `${y.year}: ${signed(y.gap)}`).join(". ")}">
        ${s.ticks.map(t => `<line x1="40" x2="${W}" y1="${s.at(t)}" y2="${s.at(t)}" class="${t === 0 ? "zero" : "grid"}"/><text x="34" y="${s.at(t) + 4}" class="tick" text-anchor="end">${t > 0 ? "+" : t < 0 ? "−" : ""}${Math.abs(t)}%</text>`).join("")}
        ${years.map((y, i) => {
            const x = 40 + step * i + (step - bar) / 2, a = s.at(0), b = s.at(y.gap), tall = Math.max(1, Math.abs(b - a)), r = Math.min(4, tall);
            const shape = y.gap >= 0 ? `M${x} ${a}V${b + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${a}Z` : `M${x} ${a}V${b - r}q0 ${r} ${r} ${r}h${bar - 2 * r}q${r} 0 ${r} ${-r}V${a}Z`;
            return `<g tabindex="0" data-tip="${y.year}: ${signed(y.gap)}, from ${y.n} reports"><rect x="${40 + step * i}" y="0" width="${step}" height="${H - 22}" fill="transparent"/><path d="${shape}" fill="${y.gap < 0 ? RED : BLUE}"/>
                <text x="${x + bar / 2}" y="${H - 8}" class="tick" text-anchor="middle">${years.length > 8 ? `’${String(y.year).slice(2)}` : y.year}</text></g>`;
        }).join("")}</svg>`;
}

const ANSWER = {
    worse: ["Yes, on average. Not every year.", "The likely range is entirely below zero, which matches the study."],
    better: ["No. They did better.", "The likely range is entirely above zero, the opposite of what the study found."],
    none: ["No clear difference.", "The likely range includes zero, so these reports cannot show that rewriting them matters for the stock."]
};
const when = r => r.days < 0 ? `The ${-r.days} trading days before the report` : `${r.days} trading days after`;
const what = r => `${when(r)}${r.against === "industry" ? ", against the same industry" : ""}${r.score === "jaccard" ? ", with the second change score" : ""}`;

export async function testPage(panel, still) {
    panel.innerHTML = `<h1>Does it matter for the stock?</h1><p class="lead" role="status">Loading the results.</p>`;
    const t = await read("data/test.json");
    if (!still()) return;
    const m = t.main, [title, why] = ANSWER[m.answer], bad = m.years.filter(y => y.gap < 0).length;
    panel.innerHTML = `<h1>When a company rewrites its risks, does the stock fall?</h1>
        <p class="lead">A 2020 study said yes, using reports from 1995 to 2014. This checks ${m.reports.toLocaleString("en-US")} newer reports from ${m.companies} S&amp;P 500 companies.</p>
        <h2>${title}</h2>
        <p>Over the next year, the fifth that rewrote the most ended <b>${Math.abs(m.gap).toFixed(1)} percentage points</b> ${m.gap < 0 ? "behind" : "ahead of"} the fifth that rewrote the least. ${why} That range is ${signed(m.low)} to ${signed(m.high)}.</p>
        <div class="figure"><h3>Average stock move in the next year, compared with the market</h3>${fifthsChart(m.fifths, m.days)}<p class="small">Each line shows the likely range around the dot.</p></div>
        <div class="figure"><h3>Most rewritten minus least rewritten, by year the report came out</h3>${yearsChart(m.years)}<p class="small">Below zero, the companies that rewrote more did worse. That happened in ${bad} of ${m.years.length} years.</p></div>
        <h2>Checked other ways</h2>
        <table class="results"><thead><tr><th>Test</th><th>Gap</th><th>Likely range</th></tr></thead><tbody>${[m, ...t.checks].map(r => `<tr><td>${what(r)}</td><td>${signed(r.gap)}</td><td>${signed(r.low)} to ${signed(r.high)}</td></tr>`).join("")}</tbody></table>
        <h2>Where it is weak</h2>
        <p>The gap leans on a few years. These two harder checks were added after the result was known, to see if it would break.</p>
        <table class="results"><thead><tr><th>Harder check</th><th>Gap</th><th>Likely range</th></tr></thead><tbody>${t.added.map(r => `<tr><td>${r.what}</td><td>${signed(r.gap)}</td><td>${signed(r.low)} to ${signed(r.high)}</td></tr>`).join("")}</tbody></table>
        ${t.added.some(r => r.answer === "none") ? `<p>${t.added.every(r => r.answer === "none") ? "Both ranges reach" : "One range reaches"} zero, so ${m.years.length} years is not enough to be sure. It is a pattern worth watching, not a rule.</p>` : ""}
        <div class="text"><h2>How it was done</h2><p>The rules were written down before any data was collected, so the test could not be adjusted to get a better answer. <a href="https://github.com/ericarmijos/RiskWatch/blob/main/docs/stock-test.md" target="_blank" rel="noopener">Read the plan</a>.</p>
        <ul><li>The clock starts at the first closing price after the report came out.</li><li>The market's own move is taken off every number.</li><li>Only companies in the index today are included. Ones that failed or were dropped are missing.</li><li>This tests one idea. It is not investment advice.</li></ul></div>`;
    tips(panel);
}

/* The ten-year timeline */

function small(subject, years, companies) {
    const W = 196, H = 92, x = i => 4 + i * (W - 40) / (years.length - 1), y = v => H - 20 - v / 100 * (H - 34);
    const points = subject.share.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`), last = subject.share.length - 1;
    return `<div class="figure"><h3>${subject.name}</h3><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${years.map((v, i) => `${v}: ${subject.share[i]}%`).join(". ")}">
        <line x1="4" x2="${x(last)}" y1="${y(0)}" y2="${y(0)}" class="zero"/><path d="M${points.join("L")}L${x(last)},${y(0)}L4,${y(0)}Z" fill="${BLUE}" opacity=".12"/>
        <polyline points="${points.join(" ")}" fill="none" stroke="${BLUE}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
        <circle cx="${x(last)}" cy="${y(subject.share[last])}" r="4" fill="${BLUE}" stroke="#fbfbfe" stroke-width="2"/>
        <text x="${x(last) + 8}" y="${y(subject.share[last]) + 4}" class="value">${Math.round(subject.share[last])}%</text>
        <text x="4" y="${H - 4}" class="tick">${years[0]}</text><text x="${x(last)}" y="${H - 4}" class="tick" text-anchor="end">${years[last]}</text>
        ${years.map((v, i) => `<rect tabindex="0" x="${x(i) - (W - 40) / years.length / 2}" y="0" width="${(W - 40) / years.length}" height="${H - 16}" fill="transparent" data-tip="${v}: ${subject.share[i]}% of ${companies[i]} companies"/>`).join("")}</svg></div>`;
}

export async function yearsPage(panel, still) {
    panel.innerHTML = `<h1>Ten years of worry</h1><p class="lead" role="status">Loading the results.</p>`;
    const t = await read("data/years.json");
    if (!still()) return;
    const jump = s => s.share.at(-1) - s.share[0], order = [...t.subjects].sort((a, b) => jump(b) - jump(a)), top = order[0], n = t.years.length - 1;
    panel.innerHTML = `<h1>What big companies started worrying about</h1>
        <p class="lead">The share of S&amp;P 500 companies whose risk section mentions each subject, ${t.years[0]} to ${t.years[n]}. The biggest jump is ${/^(Russia|Taiwan)/.test(top.name) ? top.name : top.name.toLowerCase()}, from ${Math.round(top.share[0])}% to ${Math.round(top.share[n])}%.</p>
        <div class="grid">${order.map(s => small(s, t.years, t.companies)).join("")}</div>
        <p class="small" style="margin-top:18px">A mention is a plain word match, counted once per company. ${t.years[n]} covers the ${t.companies[n]} companies that have reported.</p>
        <details><summary>See the numbers</summary><div class="scroll"><table class="results"><thead><tr><th>Subject</th>${t.years.map(y => `<th>${y}</th>`).join("")}</tr></thead><tbody>${order.map(s => `<tr><td>${s.name}</td>${s.share.map(v => `<td>${Math.round(v)}%</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
    tips(panel);
}

export const has = name => (data.results || []).includes(name);
