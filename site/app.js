import { company, data, GROUPS, load, risk, similarTo } from "./data.js";
import { search } from "./ai.js";
import { escape, show } from "./diff.js";
import { has, testPage, yearsPage } from "./findings.js";
import * as map from "./map.js";
import * as store from "./store.js";

const panel = document.getElementById("panel");
const tip = document.getElementById("tip");
const $ = (selector, root = panel) => root.querySelector(selector);
const $$ = (selector, root = panel) => [...root.querySelectorAll(selector)];
const many = (n, one, more = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
const day = text => new Date(text + "T12:00").toLocaleDateString("en-US", { month: "short", year: "numeric" });
const deep = topic => GROUPS[data.group[topic]].deep;
const dot = topic => `<span class="dot" style="--d:${deep(topic)}"><i></i>${data.topics[topic]}</span>`;
const link = c => `<a href="#/c/${c.t}">${escape(c.n)}</a>`;
let screen = 0;                       // goes up on every page change, so late results are dropped

const EXAMPLES = ["chips cannot be sold to China", "AI gives customers wrong answers", "a key supplier goes bankrupt", "hackers steal customer records", "hot summers and power grid failures"];

function peersLine(count) {
    const others = data.companies.length - 1;
    if (count === 0) return `None of the other ${others} companies says anything close to this`;
    return `${many(count, "other company says", "other companies say")} something very close`;
}

function riskRow(r, { named = true } = {}) {
    const near = r.near.map(k => data.companies[k]);
    return `<article class="risk" data-id="${r.id}">
        <div class="who">${named ? link(r.company) : ""}${dot(r.topic)}</div>
        ${r.title ? `<h3>${escape(r.title.replace(/^[•\s]+/, ""))}</h3>` : ""}
        <p class="words cut">${escape(r.text)}</p>
        <p class="small" style="margin-top:8px">${peersLine(r.peers)}${near.length ? `, including ${near.map(link).join(", ")}` : ""}.</p>
        <div class="acts"><button type="button" data-act="read">Read it all</button><button type="button" data-act="like">Find similar risks</button></div>
    </article>`;
}

async function listRisks(target, ids, options) {
    const mine = screen, rows = await Promise.all(ids.map(risk));
    if (mine === screen && target.isConnected) target.innerHTML = rows.map(r => riskRow(r, options)).join("");
}

function askBox(value = "") {
    return `<form class="ask" role="search"><label for="q">Describe a risk in your own words</label>
        <div><input id="q" name="q" autocomplete="off" value="${escape(value)}" placeholder="or type a company, like Nvidia"><button>Search</button></div>
        <div class="guess" hidden></div></form>`;
}

function wireAsk() {
    const form = $(".ask"), input = $("#q"), guess = $(".guess");
    const find = text => {
        const q = text.trim().toLowerCase();
        return q ? data.companies.filter(c => c.t.toLowerCase() === q || c.n.toLowerCase().startsWith(q) || (q.length > 2 && c.n.toLowerCase().includes(q))).slice(0, 5) : [];
    };
    input.addEventListener("input", () => {
        const found = find(input.value);
        guess.hidden = !found.length;
        guess.innerHTML = found.map(c => `<a href="#/c/${c.t}"><b>${escape(c.n)}</b><span>${escape(c.i)}</span></a>`).join("");
    });
    input.addEventListener("blur", () => setTimeout(() => { guess.hidden = true; }, 180));
    form.addEventListener("submit", event => {
        event.preventDefault();
        const text = input.value.trim(), exact = find(text).find(c => c.t.toLowerCase() === text.toLowerCase() || c.n.toLowerCase() === text.toLowerCase());
        if (exact) location.hash = `#/c/${exact.t}`;
        else if (store.hasServer && /^[A-Z]{1,5}$/.test(text)) location.hash = `#/c/${text}`;
        else if (text) location.hash = `#/search/${encodeURIComponent(text)}`;
    });
}

/* Pages */

const coverage = () => {
    const foreign = data.companies.filter(c => c.f).length;
    return `${data.companies.length - foreign} S&amp;P 500 companies${foreign ? ` and ${foreign} foreign ones` : ""}`;
};

const findings = () => {
    const { gap, ai } = data.headlines || {};
    if (gap === undefined && !ai) return "";
    return `<h2>What the reports show</h2><ul class="found">
        ${gap === undefined ? "" : `<li><a href="#/test">On average, companies that rewrote their risks the most ${gap < 0 ? "trailed" : "beat"} the ones that changed the least by ${Math.abs(gap).toFixed(1)} points over the next year</a></li>`}
        ${ai ? `<li><a href="#/years">AI went from ${Math.round(ai[1])}% of companies in ${ai[0]} to ${Math.round(ai[3])}% in ${ai[2]}</a></li>` : ""}</ul>`;
};

const pages = {
    home() {
        map.highlight(null);
        panel.innerHTML = `<h1>What are America's biggest companies afraid of?</h1>
            <p class="lead">Every dot is one risk from an annual report. AI read ${data.paragraphs.toLocaleString("en-US")} of them from ${coverage()} and put similar ones next to each other.</p>
            ${askBox()}
            <div class="tries">${EXAMPLES.map(e => `<button type="button">${e}</button>`).join("")}</div>
            ${findings()}
            <h2>What sets each company apart</h2>
            <p class="small">How much more a company writes about a topic than others in its industry.</p>
            <ul class="more" style="margin-top:8px">${data.companies.flatMap(c => c.more.slice(0, 1).map(([k, r]) => ({ c, k, r }))).sort((a, b) => b.r - a.r).slice(0, 8)
                .map(({ c, k, r }) => `<li><strong>${r}x</strong><span>${link(c)}<br>${dot(k)}</span></li>`).join("")}</ul>
            <p style="margin-top:14px"><a href="#/companies">See all ${data.companies.length} companies</a></p>`;
        wireAsk();
        $$(".tries button").forEach(b => b.addEventListener("click", () => { location.hash = `#/search/${encodeURIComponent(b.textContent)}`; }));
    },

    async search(text) {
        const mine = screen;
        panel.innerHTML = `<a class="back" href="#/">Back to the map</a><h1>${escape(text)}</h1>${askBox(text)}
            <div class="progress" role="status">Getting the search model ready. The first search downloads about 30 MB, then it runs on your device.<div><i></i></div></div><div id="hits"></div>`;
        wireAsk();
        try {
            const hits = await search(text, 40, p => { const bar = $(".progress i"); if (bar) bar.style.width = `${p * 100}%`; });
            if (mine !== screen) return;
            const good = hits.filter(h => h.score > Math.max(.3, hits[0].score * .72));
            $(".progress").remove();
            if (!good.length) { $("#hits").innerHTML = `<p class="lead">No company here describes a risk like that. Try other words or a broader idea.</p>`; map.highlight([], false); return; }
            const firms = new Set(good.map(h => data.owner[h.id]));
            map.highlight(good.map(h => h.id));
            $("#hits").innerHTML = `<p class="lead" style="margin-bottom:16px">Closest ${good.length === 1 ? "match" : `${good.length} matches`}, from ${many(firms.size, "company", "companies")}. Best match first.</p><div class="rows"></div>`;
            await listRisks($("#hits .rows"), good.slice(0, 20).map(h => h.id));
        } catch (error) {
            if (mine === screen) $(".progress").innerHTML = `${escape(error.message)} You can still search by company name or explore the map.`;
        }
    },

    async similar(id) {
        id = Number(id);
        const mine = screen, r = await risk(id), hits = (await similarTo(id, 25)).filter(h => data.owner[h.id] !== data.owner[id]).slice(0, 12);
        if (mine !== screen) return;
        map.highlight([id, ...hits.map(h => h.id)]);
        map.mark(id, hits.map(h => h.id));
        panel.innerHTML = `<a class="back" href="#/c/${r.company.t}">All risks from ${escape(r.company.n)}</a>
            <h1>Risks like this one</h1><div class="first">${riskRow(r)}</div><h2>Closest risks at other companies</h2><div class="rows"></div>`;
        $(".first .risk").classList.add("on");
        $(".first .words").classList.remove("cut");
        $$(".first .acts").forEach(a => a.remove());
        await listRisks($(".rows"), hits.map(h => h.id));
    },

    companies() {
        map.highlight(null);
        const sectors = [...new Set(data.companies.map(c => c.s))].sort();
        panel.innerHTML = `<h1>Companies</h1><p class="lead">The colored bar shows what each company worries about.</p>
            <div class="tools"><input class="field" id="name" type="search" placeholder="Filter by name" aria-label="Filter by name">
            <select id="sector" aria-label="Industry"><option value="">All industries</option>${sectors.map(s => `<option>${escape(s)}</option>`).join("")}</select>
            <select id="order" aria-label="Sort by"><option value="n">Name</option><option value="count">Most risks</option><option value="rare">Most unusual</option></select></div><div class="rows"></div>`;
        const draw = () => {
            const q = $("#name").value.toLowerCase(), s = $("#sector").value, o = $("#order").value, size = c => c.to - c.from;
            const rows = data.companies.filter(c => (!s || c.s === s) && (c.n.toLowerCase().includes(q) || c.t.toLowerCase().includes(q)))
                .sort(o === "n" ? (a, b) => a.n.localeCompare(b.n) : o === "count" ? (a, b) => size(b) - size(a) : (a, b) => b.rare / size(b) - a.rare / size(a));
            $(".rows").innerHTML = rows.map(c => `<a class="co" href="#/c/${c.t}"><b>${escape(c.n)}</b><span class="small">${many(size(c), "risk")}</span>${bar(c)}
                <span class="small">${o === "rare" ? `${Math.round(100 * c.rare / size(c))}% of its risks have no close match here` : c.more.length ? `Stands out on ${data.topics[c.more[0][0]].toLowerCase()}` : escape(c.i)}</span></a>`).join("")
                || `<p class="lead">No company matches. Clear the filter to see all ${data.companies.length}.</p>`;
            map.highlight(rows.length === data.companies.length ? null : rows.flatMap(c => range(c)), false);
        };
        $$(".tools > *").forEach(el => el.addEventListener("input", draw));
        draw();
    },

    async c(ticker, tab = "risks") {
        const mine = screen, c = data.companies[data.byTicker.get(ticker.toUpperCase())];
        if (!c) {
            if (store.hasServer) return liveCompany(ticker.toUpperCase());
            panel.innerHTML = `<h1>${escape(ticker)} is not on the map yet</h1><p class="lead">${data.skipped.some(s => s.t === ticker.toUpperCase()) ? "Its risk section is in a separate document or could not be read." : `The map covers ${coverage()}.`}</p><p style="margin-top:20px"><a class="btn" href="#/companies">See the companies</a></p>`;
            return map.highlight(null);
        }
        map.highlight(range(c));
        document.title = `${c.n} | RiskWatch`;
        const detail = await company(c.t), saved = (await store.watched()).includes(c.t);
        if (mine !== screen) return;
        panel.innerHTML = `<h1>${escape(c.n)}</h1><p class="lead">${escape(c.i)}. Annual report for the year ending ${day(c.period)}. <a href="${c.url}" target="_blank" rel="noopener">Read it at the SEC</a></p>
            <dl class="facts"><div><dt>risks</dt><dd>${c.to - c.from}</dd></div><div><dt>no other company here says</dt><dd>${c.rare}</dd></div>${c.pair ? `<div><dt>added since ${day(c.pair.period)}</dt><dd>${c.pair.new}</dd></div>` : ""}</dl>
            ${c.more.length ? `<h2>Writes about this more than its industry</h2><ul class="more">${c.more.map(([k, r]) => `<li><strong>${r}x</strong>${dot(k)}</li>`).join("")}</ul>` : ""}
            <p style="margin-top:20px"><button type="button" class="btn" id="save">${saved ? "Remove from saved" : "Save this company"}</button></p>
            <div class="tabs"><a href="#/c/${c.t}" ${tab === "risks" ? 'aria-current="page"' : ""}>Risks</a>${c.pair ? `<a href="#/c/${c.t}/changes" ${tab === "changes" ? 'aria-current="page"' : ""}>What changed</a>` : ""}${detail.notices.length ? `<a href="#/c/${c.t}/news" ${tab === "news" ? 'aria-current="page"' : ""}>Since then</a>` : ""}</div><div id="tab"></div>`;
        let on = saved;
        $("#save").addEventListener("click", async e => { on = !on; await store.setWatched(c.t, c.n, on); e.target.textContent = on ? "Remove from saved" : "Save this company"; });
        if (tab === "changes" && c.pair) changesTab(c, detail);
        else if (tab === "news") $("#tab").innerHTML = `<p class="small" style="margin:14px 0">Notices filed with the SEC (Form 8-K) after this annual report.</p>` + detail.notices.map(n => `<div class="risk"><b>${n.what.join(", ")}</b><p class="small">${day(n.filed)}. <a href="${n.url}" target="_blank" rel="noopener">Read the notice</a></p></div>`).join("");
        else risksTab(c, detail);
    },

    changes() {
        map.highlight(null);
        const pairs = data.companies.filter(c => c.pair).sort((a, b) => b.pair.new - a.pair.new);
        panel.innerHTML = `<h1>What companies quietly changed</h1><p class="lead">Most of a risk section is copied from an earlier report. These pages show only the parts that were added, removed or reworded. A paragraph that was only moved or split does not count.</p><h2>Reports compared</h2>` +
            pairs.map(c => `<a class="co" href="#/c/${c.t}/changes"><b>${escape(c.n)}</b><span class="small">${many(c.pair.new, "new risk")}</span><span class="small">${day(c.pair.period)} to ${day(c.period)}: ${c.pair.removed} removed, ${c.pair.edited} reworded, ${c.pair.same} unchanged</span></a>`).join("") +
            (pairs.length < data.companies.length ? `<p class="small" style="margin-top:18px">The other ${data.companies.length - pairs.length} companies have one report loaded so far. A comparison needs two.</p>` : "");
    },

    async test() {
        const mine = screen;
        map.highlight(null);
        await testPage(panel, () => mine === screen);
    },

    async years() {
        const mine = screen;
        map.highlight(null);
        await yearsPage(panel, () => mine === screen);
    },

    async saved() {
        const mine = screen, [list, notes] = await Promise.all([store.watched(), store.notes()]);
        if (mine !== screen) return;
        const found = list.map(t => data.companies[data.byTicker.get(t)]).filter(Boolean);
        map.highlight(found.length ? found.flatMap(range) : null);
        panel.innerHTML = `<h1>Saved</h1><p class="lead">${store.hasServer ? "Kept in the RiskWatch database." : "Kept in this browser only."}</p><h2>Companies</h2>
            ${found.map(c => `<a class="co" href="#/c/${c.t}"><b>${escape(c.n)}</b><span class="small">${many(c.to - c.from, "risk")}</span>${bar(c)}</a>`).join("") || `<p>Open a company and choose "Save this company" to keep it here.</p>`}
            <h2>Notes</h2><form id="note"><label for="text">Write a note</label><textarea id="text" required></textarea><button class="btn" style="margin-top:10px">Save note</button></form>
            <div style="margin-top:16px">${notes.map(n => `<div class="risk"><p>${escape(n.text)}</p><button class="plain" data-drop="${n.id}">Delete</button></div>`).join("")}</div>`;
        $("#note").addEventListener("submit", async e => { e.preventDefault(); await store.addNote($("#text").value.trim()); route(); });
        $$("[data-drop]").forEach(b => b.addEventListener("click", async () => { await store.removeNote(Number(b.dataset.drop)); route(); }));
    },

    how() {
        map.highlight(null);
        panel.innerHTML = `<h1>How it works</h1><p class="lead">Public companies must list their biggest risks every year in a report called a 10-K, or a 20-F for foreign companies. RiskWatch reads those lists.</p>
            <ol class="steps" style="margin-top:24px">
                <li><b>1</b><span>Find the risk section in each report. Every company formats it differently, so this takes the most code.</span></li>
                <li><b>2</b><span>Turn each paragraph into 384 numbers with a small language model (all-MiniLM-L6-v2). Paragraphs that mean the same thing get similar numbers, even with different words.</span></li>
                <li><b>3</b><span>Use those numbers to sort risks by topic, place them on the map, and count how many other companies say something close.</span></li>
                <li><b>4</b><span>Match this year's paragraphs to an earlier report, half by shared words and half by meaning, then mark what changed.</span></li>
            </ol>
            <div class="text"><h2>Your search stays with you</h2><p>The model runs in your browser. What you type is never sent anywhere.</p>
            <h2>What to keep in mind</h2><ul>
                <li>The map covers ${coverage()}, using each one's newest annual report. "Unusual" means unusual among these companies.</li>
                <li>Topics are the model's best guess. Some paragraphs fit two topics and get one.</li>
                <li>Two paragraphs count as "very close" when their similarity is 0.70 or higher out of 1.</li>
                ${data.skipped.length ? `<li>Not included: ${data.skipped.map(s => s.t).join(", ")}, because the risk section is in a separate document or could not be read.</li>` : ""}
                <li>This is a reading tool, not investment advice.</li></ul>
            <h2>Who made it</h2><p>Eric Armijos builds RiskWatch. The first version was a class project with Charley Madlock and Cody Whalen. The <a href="https://github.com/ericarmijos/RiskWatch">code is on GitHub</a>, and the filings come from the <a href="https://www.sec.gov/edgar/search/" target="_blank" rel="noopener">SEC's public database</a>.</p></div>`;
    }
};

const range = c => Array.from({ length: c.to - c.from }, (_, i) => c.from + i);

function bar(c) {
    const sums = GROUPS.map((g, k) => c.topics.reduce((t, n, i) => t + (data.group[i] === k ? n : 0), 0));
    return `<span class="bar" role="img" aria-label="${GROUPS.map((g, k) => sums[k] ? `${g.name} ${sums[k]}` : "").filter(Boolean).join(", ")}">${GROUPS.map((g, k) => sums[k] ? `<i style="--d:${g.deep};--n:${sums[k]}"></i>` : "").join("")}</span>`;
}

function pickButtons(options) {
    return `<div class="picks">${options.map(([value, text], i) => `<button type="button" data-pick="${value}" aria-pressed="${i === 0}">${text}</button>`).join("")}</div>`;
}

function wirePicks(use) {
    $$("[data-pick]").forEach(b => b.addEventListener("click", () => {
        $$("[data-pick]").forEach(o => o.setAttribute("aria-pressed", o === b));
        use(b.dataset.pick);
    }));
}

function risksTab(c, detail) {
    const counts = c.topics.map((n, k) => [k, n]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
    const box = $("#tab");
    box.innerHTML = pickButtons([["rare", `Only ${escape(c.n)} says this (${c.rare})`], ["all", `All ${c.to - c.from}`], ...counts.slice(0, 7).map(([k, n]) => [k, `${data.topics[k]} (${n})`])]) + `<div class="rows"></div><p id="rest"></p>`;
    const use = (pick, limit = 15) => {
        const ids = range(c).filter(id => { const r = detail.risks[id - c.from]; return pick === "all" || (pick === "rare" ? r[3] === 0 : r[2] === Number(pick)); });
        map.highlight(pick === "rare" || pick === "all" ? range(c) : ids);
        listRisks($(".rows", box), ids.slice(0, limit), { named: false });
        $("#rest").innerHTML = ids.length > limit ? `<button type="button" class="btn">Show ${Math.min(30, ids.length - limit)} more</button>` : "";
        $("#rest button")?.addEventListener("click", () => use(pick, limit + 30));
    };
    wirePicks(use);
    use(c.rare ? "rare" : "all");
}

function changesTab(c, detail) {
    const box = $("#tab"), of = kind => detail.changes.filter(x => kind === "h" ? x.h : x.s === kind);
    const kinds = [["new", "Added"], ["edited", "Reworded"], ["removed", "Removed"], ["h", "Now says it happened"]].filter(([k]) => of(k).length);
    box.innerHTML = `<p class="small" style="margin-top:14px">${day(c.pair.period)} report compared with ${day(c.period)}. <a href="${c.pair.url}" target="_blank" rel="noopener">Older report</a></p>` +
        pickButtons(kinds.map(([k, name]) => [k, `${name} (${of(k).length})`])) + `<div class="rows"></div><p id="rest"></p>`;
    const use = (kind, limit = 20) => {
        const list = of(kind).sort((a, b) => b.w - a.w);
        $(".rows", box).innerHTML = list.slice(0, limit).map(x => `<article class="risk"><div class="who">${dot(x.k)}<span>${x.s === "edited" ? many(x.w, "word") + " changed" : many(x.w, "word")}</span></div>
            <p class="words">${x.s === "edited" ? show(x.old, x.new) : x.s === "new" ? `<ins>${escape(x.new)}</ins>` : `<del>${escape(x.old)}</del>`}</p>
            ${x.h ? `<p class="flag">The older report did not say this had already happened: "${escape(x.h)}"</p>` : ""}</article>`).join("");
        $("#rest").innerHTML = list.length > limit ? `<button type="button" class="btn">Show ${Math.min(30, list.length - limit)} more</button>` : "";
        $("#rest button")?.addEventListener("click", () => use(kind, limit + 30));
    };
    wirePicks(use);
    use(kinds[0][0]);
}

// With the Express server running, any other public company can be looked up at the SEC on the spot.
async function liveCompany(ticker) {
    const mine = screen;
    map.highlight(null);
    panel.innerHTML = `<h1>${escape(ticker)}</h1><p class="lead" role="status">Downloading its two newest annual reports from the SEC. This takes a few seconds.</p>`;
    const ask = async path => { const r = await fetch(path), body = await r.json(); if (!r.ok) throw new Error(body.error); return body; };
    try {
        const { company: name, filings } = await ask(`/api/sec/filings?ticker=${encodeURIComponent(ticker)}`);
        if (filings.length < 2) throw new Error("This company has fewer than two annual reports to compare");
        const { changes } = await ask(`/api/sec/compare?ticker=${encodeURIComponent(ticker)}&newer=${filings[0].year}&older=${filings[1].year}`);
        if (mine !== screen) return;
        const moved = changes.filter(x => x.status !== "unchanged");
        panel.innerHTML = `<h1>${escape(name)}</h1><p class="lead">${filings[1].year} report compared with ${filings[0].year}: ${many(moved.length, "change")}. This company is not on the map.</p><div style="margin-top:20px">` + moved.map(x =>
            `<article class="risk"><div class="who">${{ new: "Added", removed: "Removed", edited: "Reworded" }[x.status]}</div><p class="words">${x.status === "edited" ? show(x.oldText, x.newText) : x.status === "new" ? `<ins>${escape(x.newText)}</ins>` : `<del>${escape(x.oldText)}</del>`}</p></article>`).join("") + "</div>";
    } catch (error) {
        if (mine === screen) panel.innerHTML = `<h1>${escape(ticker)}</h1><p class="lead">${escape(error.message)}. Check the ticker and try again.</p><p style="margin-top:20px"><a class="btn" href="#/">Back to the map</a></p>`;
    }
}

/* Shared behavior */

panel.addEventListener("click", event => {
    const act = event.target.closest("[data-act]"), row = event.target.closest(".risk[data-id]");
    if (!act) return;
    if (act.dataset.act === "like") location.hash = `#/similar/${row.dataset.id}`;
    else { const cut = $(".words", row).classList.toggle("cut"); act.textContent = cut ? "Read it all" : "Show less"; }
});
panel.addEventListener("mouseover", event => { const row = event.target.closest(".risk[data-id]"); if (row && !location.hash.startsWith("#/similar")) map.mark(Number(row.dataset.id)); });
panel.addEventListener("mouseleave", () => { if (!location.hash.startsWith("#/similar")) map.mark(-1); });

let hovering = -1;
map.events.hover = async (id, x, y) => {
    if (id < 0) { hovering = -1; tip.hidden = true; return; }
    if (id !== hovering) {
        hovering = id;
        const r = await risk(id);
        if (hovering !== id) return;
        tip.innerHTML = `<b>${escape(r.company.n)}</b>${escape((r.title || r.text).replace(/^[•\s]+/, "").slice(0, 150))}${(r.title || r.text).length > 150 ? "..." : ""}`;
        tip.hidden = false;
    }
    const stage = tip.parentElement;
    tip.style.transform = `translate(${Math.min(x + 16, stage.clientWidth - tip.offsetWidth - 12)}px, ${y + tip.offsetHeight + 30 > stage.clientHeight ? y - tip.offsetHeight - 14 : y + 18}px)`;
};
map.events.pick = id => { tip.hidden = true; location.hash = `#/similar/${id}`; if (innerWidth <= 860) setTimeout(() => panel.scrollIntoView({ behavior: "smooth" }), 250); };

document.getElementById("zoom").addEventListener("click", e => { const b = e.target.closest("button"); if (b) map.zoom(Number(b.dataset.zoom)); });

function route() {
    const [name = "", ...rest] = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    screen++;
    map.mark(-1);
    document.title = "RiskWatch: a map of what big companies are afraid of";
    document.body.classList.toggle("wide", rest[1] === "changes");
    const tab = { "": "#/", search: "#/", similar: "#/", c: rest[1] === "changes" ? "#/changes" : "#/companies" }[name] ?? `#/${name}`;
    document.querySelectorAll("nav a").forEach(a => a.getAttribute("href") === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
    Promise.resolve((pages[name] || pages.home)(...rest)).catch(error => { panel.innerHTML = `<h1>This page did not load</h1><p class="lead">${escape(error.message)}. Refresh to try again.</p>`; });
    document.getElementById("sheet").scrollTop = 0;
}

try {
    await load();
    map.start();
    document.querySelectorAll("nav [data-needs]").forEach(a => { a.hidden = !has(a.dataset.needs); });
    const legend = document.getElementById("legend");
    legend.innerHTML = GROUPS.filter(g => g.name !== "Other").map((g, k) => `<button type="button" aria-pressed="true" data-group="${k}" style="--c:${g.bright}"><i></i>${g.name}</button>`).join("");
    legend.addEventListener("click", e => { const b = e.target.closest("button"); if (b) b.setAttribute("aria-pressed", map.toggle(Number(b.dataset.group))); });
    addEventListener("hashchange", route);
    route();
} catch (error) {
    panel.innerHTML = `<h1>The map did not load</h1><p class="lead">${escape(error.message)}. Refresh the page to try again.</p>`;
}
