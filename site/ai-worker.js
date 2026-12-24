// Runs the language model in the visitor's browser, off the main thread.
// Nothing a visitor types leaves their computer.

import * as ort from "../vendor/ort.wasm.min.mjs";

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("../vendor/", import.meta.url).href;

const MODEL = new URL("../model/minilm-int8.onnx", import.meta.url).href;
const VOCAB = new URL("../model/vocab.txt", import.meta.url).href;
let ready;

async function download(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("The search model could not be downloaded.");
    const total = Number(response.headers.get("Content-Length")) || 23e6;
    const chunks = [];
    let got = 0;
    for (const reader = response.body.getReader(); ;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        postMessage({ progress: Math.min(0.99, got / Math.max(total, got)) });
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

async function start() {
    const [model, vocab] = await Promise.all([download(MODEL), fetch(VOCAB).then(r => r.text())]);
    const ids = new Map(vocab.split("\n").map((piece, i) => [piece, i]));
    const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
    return { ids, session };
}

// Same steps as Tokenizer in pipeline/embed.py, so both sides split words the same way.
export function tokenize(text, ids) {
    const words = text.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "").match(/[\p{L}\p{N}]+|[^\p{L}\p{N}\s]/gu) || [];
    const out = [];
    for (const word of words) {
        const pieces = [];
        for (let start = 0; start < word.length;) {
            let end = word.length;
            while (end > start && !ids.has((start ? "##" : "") + word.slice(start, end))) end--;
            if (end === start) { pieces.length = 0; pieces.push(ids.get("[UNK]")); break; }
            pieces.push(ids.get((start ? "##" : "") + word.slice(start, end)));
            start = end;
        }
        out.push(...pieces);
    }
    return [ids.get("[CLS]"), ...out.slice(0, 254), ids.get("[SEP]")];
}

onmessage = async ({ data: { id, text } }) => {
    try {
        ready ||= start();
        const { ids, session } = await ready;
        const tokens = BigInt64Array.from(tokenize(text, ids), BigInt);
        const tensor = values => new ort.Tensor("int64", values, [1, tokens.length]);
        const result = await session.run({
            input_ids: tensor(tokens),
            attention_mask: tensor(new BigInt64Array(tokens.length).fill(1n)),
            token_type_ids: tensor(new BigInt64Array(tokens.length))
        });
        const hidden = Object.values(result)[0].data;
        const vector = new Float32Array(384);
        for (let i = 0; i < hidden.length; i++) vector[i % 384] += hidden[i];
        const length = Math.hypot(...vector);
        postMessage({ id, vector: vector.map(v => v / length) });
    } catch (error) {
        ready = undefined;
        postMessage({ id, error: error.message });
    }
};
