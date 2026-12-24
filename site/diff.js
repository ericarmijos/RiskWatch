// Marks the words that changed between two versions of a paragraph.

const escape = text => text.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);
export { escape };

export function diff(before, after) {
    const a = before.split(/\s+/), b = after.split(/\s+/);
    // Longest run of words both versions share, in order (the classic LCS table).
    const width = b.length + 1, table = new Uint16Array((a.length + 1) * width);
    for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
            table[i * width + j] = a[i] === b[j] ? table[(i + 1) * width + j + 1] + 1
                : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
        }
    }
    const parts = [];
    const add = (kind, word) => { const last = parts.at(-1); last && last.kind === kind ? last.words.push(word) : parts.push({ kind, words: [word] }); };
    let i = 0, j = 0;
    while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) { add("same", a[i]); i++; j++; }
        else if (i < a.length && (j === b.length || table[(i + 1) * width + j] >= table[i * width + j + 1])) add("del", a[i++]);
        else add("ins", b[j++]);
    }
    return parts;
}

// Long stretches with no change are shortened so the eye goes to what moved.
export function show(before, after, whole = false) {
    const parts = diff(before, after);
    return parts.map(({ kind, words }, n) => {
        if (kind !== "same") return `<${kind}>${escape(words.join(" "))}</${kind}>`;
        const keep = 14, first = n === 0, last = n === parts.length - 1;
        if (whole || words.length <= keep * 2 + 6) return escape(words.join(" "));
        const head = first ? "" : escape(words.slice(0, keep).join(" ")) + " ";
        const tail = last ? "" : " " + escape(words.slice(-keep).join(" "));
        return `${head}<span class="gap">[${words.length - (first ? 0 : keep) - (last ? 0 : keep)} words unchanged]</span>${tail}`;
    }).join(" ");
}
