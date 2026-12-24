// Loads the files that pipeline/analyze.py writes into data/.

export const GROUPS = [
    { name: "Technology", bright: "#58d5ff", deep: "#0a7ea8", topics: ["Artificial intelligence", "Cybersecurity", "Privacy", "Intellectual property", "Outages and disasters"] },
    { name: "Money", bright: "#ffc94d", deep: "#a86f00", topics: ["Economy", "Credit and interest rates", "Bank rules and capital", "Tax", "Stock and ownership"] },
    { name: "World", bright: "#ff8466", deep: "#c4431f", topics: ["Trade and tariffs", "Supply chain", "Global operations"] },
    { name: "Law", bright: "#b9a1ff", deep: "#6444cf", topics: ["Regulation", "Lawsuits and investigations"] },
    { name: "Planet", bright: "#6be39b", deep: "#12834a", topics: ["Climate and environment", "Energy and commodity prices"] },
    { name: "Business", bright: "#ff9ad5", deep: "#b32a85", topics: ["Competition", "People", "Deals and restructuring", "Reputation and brand", "Drugs and healthcare"] },
    { name: "Other", bright: "#a5aede", deep: "#626996", topics: ["Other"] }
];

export const data = {};

async function read(path, kind) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Could not load ${path}`);
    return response[kind]();
}

export async function load() {
    const [index, map] = await Promise.all([read("data/index.json", "json"), read("data/map.bin", "arrayBuffer")]);
    Object.assign(data, index);

    const view = new DataView(map);
    const n = data.count = map.byteLength / 6;
    data.x = new Float32Array(n); data.y = new Float32Array(n);
    data.topic = new Uint8Array(n); data.peers = new Uint8Array(n); data.owner = new Uint16Array(n);
    for (let i = 0; i < n; i++) {
        data.x[i] = view.getUint16(i * 6, true) / 65535;
        data.y[i] = view.getUint16(i * 6 + 2, true) / 65535;
        data.topic[i] = view.getUint8(i * 6 + 4);
        data.peers[i] = view.getUint8(i * 6 + 5);
    }
    data.companies.forEach((c, k) => data.owner.fill(k, c.from, c.to));
    data.byTicker = new Map(data.companies.map((c, k) => [c.t, k]));
    data.group = data.topics.map(t => GROUPS.findIndex(g => g.topics.includes(t)));
}

const pages = new Map();
export function company(ticker) {
    if (!pages.has(ticker)) pages.set(ticker, read(`data/c/${encodeURIComponent(ticker)}.json`, "json"));
    return pages.get(ticker);
}

// One risk by its position on the map: { id, company, title, text, topic, peers, near }
export async function risk(id) {
    const c = data.companies[data.owner[id]];
    const [title, text, topic, peers, near] = (await company(c.t)).risks[id - c.from];
    return { id, company: c, title, text, topic, peers, near };
}

let vectors;
export function searchFiles() {
    vectors ||= Promise.all([read("data/search.bin", "arrayBuffer"), read("data/axes.bin", "arrayBuffer")]).then(([a, b]) => ({
        small: new Int8Array(a), center: new Float32Array(b, 0, 384), axes: new Float32Array(b, 384 * 4)
    }));
    return vectors;
}

// The closest risks to a query vector that has already been shortened to data.size numbers.
export function rank(small, query, limit, skip = -1) {
    const size = data.size, scores = new Float32Array(data.count);
    for (let i = 0; i < data.count; i++) {
        let sum = 0;
        for (let k = 0; k < size; k++) sum += small[i * size + k] * query[k];
        scores[i] = i === skip ? -9 : sum / 127;
    }
    const order = Array.from(scores.keys()).sort((a, b) => scores[b] - scores[a]).slice(0, limit);
    return order.map(id => ({ id, score: scores[id] }));
}

export async function similarTo(id, limit) {
    const { small } = await searchFiles();
    const query = Float32Array.from(small.subarray(id * data.size, (id + 1) * data.size), v => v / 127);
    return rank(small, query, limit, id);
}
