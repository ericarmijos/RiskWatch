// Search by meaning: turn the question into numbers, then find the closest risks.

import { data, rank, searchFiles } from "./data.js";

let worker, onProgress = () => {}, next = 0;
const waiting = new Map();

function embed(text) {
    if (!worker) {
        worker = new Worker(new URL("ai-worker.js", import.meta.url), { type: "module" });
        worker.onmessage = ({ data: message }) => {
            if (message.progress) return onProgress(message.progress);
            const { resolve, reject } = waiting.get(message.id);
            waiting.delete(message.id);
            message.error ? reject(new Error(message.error)) : resolve(message.vector);
        };
        worker.onerror = () => {
            waiting.forEach(({ reject }) => reject(new Error("Search by meaning could not start in this browser.")));
            waiting.clear();
            worker = undefined;
        };
    }
    return new Promise((resolve, reject) => {
        waiting.set(++next, { resolve, reject });
        worker.postMessage({ id: next, text });
    });
}

export async function search(text, limit, progress) {
    onProgress = progress;
    const [vector, { small, center, axes }] = await Promise.all([embed(text), searchFiles()]);
    const query = new Float32Array(data.size);
    for (let k = 0; k < data.size; k++) {
        for (let i = 0; i < 384; i++) query[k] += (vector[i] - center[i]) * axes[k * 384 + i];
    }
    const length = Math.hypot(...query);
    return rank(small, query.map(v => v / length), limit);
}
