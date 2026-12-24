"""Step 4: turn every paragraph into a 384-number vector with a small language model.

The model is all-MiniLM-L6-v2. Two paragraphs that mean the same thing get
vectors that point the same way, even when the wording is different. The web
page runs the same model on what a visitor types, so search works on meaning.
"""
import hashlib
import pathlib
import re
import sys
import time
import unicodedata

import numpy as np
import onnxruntime

from pipeline.compare import words
from pipeline.store import read

MODEL_DIR = pathlib.Path(__file__).parent.parent / "model"      # the web page loads these same files
MAX_TOKENS = 256
MIN_WORDS = 8             # the comparison needs a vector for these
MAP_WORDS = 20            # and the map needs one for these


class Tokenizer:
    """Splits text into the word pieces the model knows. ai.js has the same steps in JavaScript."""

    def __init__(self, vocab_file):
        lines = pathlib.Path(vocab_file).read_text(encoding="utf8").split("\n")
        self.ids = {piece: i for i, piece in enumerate(lines) if piece}

    def pieces(self, word):
        out, start = [], 0
        while start < len(word):
            for end in range(len(word), start, -1):
                piece = ("##" if start else "") + word[start:end]
                if piece in self.ids:
                    out.append(self.ids[piece])
                    start = end
                    break
            else:
                return [self.ids["[UNK]"]]
        return out

    def __call__(self, text):
        text = "".join(c for c in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(c) != "Mn")
        ids = []
        for word in re.findall(r"[^\W_]+|[^\w\s]|_", text):
            ids += self.pieces(word)
            if len(ids) >= MAX_TOKENS - 2:
                break
        return [self.ids["[CLS]"]] + ids[:MAX_TOKENS - 2] + [self.ids["[SEP]"]]


class Embedder:
    def __init__(self, folder=MODEL_DIR):
        self.tokenize = Tokenizer(folder / "vocab.txt")
        self.session = onnxruntime.InferenceSession(str(folder / "minilm-int8.onnx"),
                                                    providers=["CPUExecutionProvider"])

    def __call__(self, texts, batch=32, log=False):
        """Unit-length vectors, one row per text."""
        order = sorted(range(len(texts)), key=lambda i: len(texts[i]))   # similar lengths together: less padding
        out, started = np.zeros((len(texts), 384), np.float32), time.time()
        for at in range(0, len(order), batch):
            pick = order[at:at + batch]
            tokens = [self.tokenize(texts[i]) for i in pick]
            longest = max(map(len, tokens))
            ids = np.array([t + [0] * (longest - len(t)) for t in tokens], np.int64)
            mask = np.array([[1] * len(t) + [0] * (longest - len(t)) for t in tokens], np.int64)
            hidden = self.session.run(None, {"input_ids": ids, "attention_mask": mask,
                                             "token_type_ids": np.zeros_like(ids)})[0]
            mean = (hidden * mask[:, :, None]).sum(1) / mask.sum(1, keepdims=True)
            out[pick] = mean / np.linalg.norm(mean, axis=1, keepdims=True)
            if log and at % (batch * 50) == 0:
                print(f"{at}/{len(order)} {time.time() - started:.0f}s", flush=True)
        return out


def unique_paragraphs(companies):
    """Each distinct paragraph from the two newest reports, once, in a fixed order."""
    seen = {}
    for company in companies:
        for report in company["reports"][:2]:
            for text in report["paragraphs"]:
                if len(words(text)) >= MIN_WORDS or len(text.split()) >= MAP_WORDS:
                    seen.setdefault(text, len(seen))
    return list(seen)


def fingerprint(texts):
    """Changes if any paragraph changes or moves."""
    return hashlib.sha256("\n".join(texts).encode("utf8")).hexdigest()


def save(path, texts, vectors):
    np.savez(path, vectors=np.round(vectors * 127).astype(np.int8), made_from=fingerprint(texts))


def load(path, texts):
    """Vectors only make sense next to the exact paragraphs they were made from, in the same order."""
    with np.load(path) as saved:
        if str(saved["made_from"]) != fingerprint(texts):
            raise SystemExit("The vectors were made from different paragraphs. Run pipeline.embed again.")
        vectors = saved["vectors"].astype(np.float32)
    return vectors / np.linalg.norm(vectors, axis=1, keepdims=True)


if __name__ == "__main__":
    source, target = sys.argv[1:3]
    texts = unique_paragraphs(read(source))
    print(len(texts), "unique paragraphs", flush=True)
    save(target, texts, Embedder()(texts, log=True))
