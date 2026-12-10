function decodeEntities(text) {
    return text
        .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
        .replace(/&#8217;|&rsquo;/gi, "'")
        .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/gi, '"')
        .replace(/&#8211;|&#8212;|&ndash;|&mdash;/gi, "-")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#(\d+);/g, (match, code) => String.fromCharCode(Number(code)))
        .replace(/&amp;/gi, "&");
}

function htmlToText(html) {
    const withBreaks = html
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
        .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, "\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, " ");

    return decodeEntities(withBreaks)
        .replace(/[ \t\u00a0]+/g, " ")
        .replace(/ *\n */g, "\n")
        .replace(/\n{2,}/g, "\n")
        .trim();
}

function extractRiskFactors(text) {
    const startPattern = /^[ \t]*item\s*1a[\s.:\-–—]*risk\s*factors/gim;
    const endPattern =
        /^[ \t]*item\s*(1b[\s.:\-–—]*unresolved|1c[\s.:\-–—]*cybersecurity|2[\s.:\-–—]*properties)/gim;

    let best = "";

    for (const startMatch of text.matchAll(startPattern)) {
        const start = startMatch.index;

        endPattern.lastIndex = start + startMatch[0].length;
        const endMatch = endPattern.exec(text);
        if (!endMatch) {
            continue;
        }

        const section = text.slice(start + startMatch[0].length, endMatch.index);
        if (section.length > best.length) {
            best = section;
        }
    }

    return best;
}

function splitParagraphs(section) {
    return section
        .split("\n")
        .map(line => line.trim())
        .filter(line => line.length >= 40);
}

function makeTitle(text) {
    const firstSentence = text.split(/(?<=[.!?])\s/)[0];
    return firstSentence.length > 100
        ? firstSentence.slice(0, 97).trimEnd() + "..."
        : firstSentence;
}

function tokenSet(text) {
    return new Set(
        text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean)
    );
}

function similarity(a, b) {
    if (a.size === 0 || b.size === 0) {
        return 0;
    }
    let shared = 0;
    for (const word of a) {
        if (b.has(word)) {
            shared += 1;
        }
    }
    return (2 * shared) / (a.size + b.size);
}

function compareParagraphs(oldParagraphs, newParagraphs) {
    const oldTokens = oldParagraphs.map(tokenSet);
    const used = new Set();
    const changes = [];

    newParagraphs.forEach(function (newText) {
        const newTokens = tokenSet(newText);
        let bestIndex = -1;
        let bestScore = 0;

        oldTokens.forEach(function (tokens, index) {
            if (used.has(index)) {
                return;
            }
            const score = similarity(newTokens, tokens);
            if (score > bestScore) {
                bestScore = score;
                bestIndex = index;
            }
        });

        if (bestIndex >= 0 && bestScore >= 0.5) {
            used.add(bestIndex);
            changes.push({
                status: bestScore >= 0.97 ? "unchanged" : "edited",
                title: makeTitle(newText),
                oldText: oldParagraphs[bestIndex],
                newText: newText
            });
        } else {
            changes.push({ status: "new", title: makeTitle(newText), oldText: "", newText: newText });
        }
    });

    oldParagraphs.forEach(function (oldText, index) {
        if (!used.has(index)) {
            changes.push({ status: "removed", title: makeTitle(oldText), oldText: oldText, newText: "" });
        }
    });

    return changes;
}

module.exports = { htmlToText, extractRiskFactors, splitParagraphs, compareParagraphs };
