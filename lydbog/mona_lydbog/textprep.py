"""Rens tekst fra scanning/OCR og del den op i bidder, som TTS kan klare."""
from __future__ import annotations
import re

_DA_WORDS = {"og", "det", "at", "en", "den", "til", "er", "som", "på", "de", "med",
             "han", "af", "for", "ikke", "der", "var", "mig", "sig", "men", "et",
             "har", "om", "vi", "min", "havde", "ham", "hun", "nu", "over", "da", "fra"}
_EN_WORDS = {"the", "and", "of", "to", "a", "in", "is", "that", "it", "was", "he",
             "for", "on", "are", "as", "with", "his", "they", "at", "be", "this",
             "have", "from", "or", "had", "by", "not", "but", "she", "you", "her"}


def guess_language(text: str) -> str:
    """Simpelt gæt på dansk eller engelsk ud fra almindelige ord og æøå."""
    words = re.findall(r"[a-zæøåA-ZÆØÅ]+", text[:20000].lower())
    da = sum(w in _DA_WORDS for w in words) + 3 * len(re.findall(r"[æøå]", text[:20000].lower()))
    en = sum(w in _EN_WORDS for w in words)
    return "da" if da >= en else "en"


def clean_text(text: str) -> str:
    """Typiske OCR-fejl: orddeling over linjeskift, sidetal, hårde linjeskift."""
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("­", "")
    # Orddeling: "for-\nfatter" -> "forfatter" (kun når næste linje starter med lille bogstav)
    text = re.sub(r"(\w)-\n\s*([a-zæøå])", r"\1\2", text)
    # Linjer der kun er et sidetal
    text = re.sub(r"(?m)^\s*(?:-\s*)?\d{1,4}(?:\s*-)?\s*$", "", text)
    # Afsnit = tom linje. Enkelte linjeskift inde i et afsnit bliver til mellemrum.
    paragraphs = re.split(r"\n\s*\n", text)
    paragraphs = [re.sub(r"\s*\n\s*", " ", p).strip() for p in paragraphs]
    paragraphs = [re.sub(r"[ \t]{2,}", " ", p) for p in paragraphs if p]
    return "\n\n".join(paragraphs)


_SENT_SPLIT = re.compile(r"(?<=[.!?…:;»\"”])\s+")


def split_chunks(text: str, max_chars: int = 2500) -> list[str]:
    """Del tekst i bidder på højst max_chars, helst ved afsnit og sætninger."""
    chunks: list[str] = []
    buf = ""

    def push(piece: str):
        nonlocal buf
        if not piece:
            return
        if len(buf) + len(piece) + 1 <= max_chars:
            buf = f"{buf} {piece}".strip() if buf else piece
        else:
            if buf:
                chunks.append(buf)
            buf = piece

    for para in text.split("\n\n"):
        para = para.strip()
        if len(para) <= max_chars:
            push(para)
            continue
        for sent in _SENT_SPLIT.split(para):
            while len(sent) > max_chars:  # nødløsning: meget lang sætning
                cut = sent.rfind(" ", 0, max_chars)
                cut = cut if cut > 0 else max_chars
                push(sent[:cut])
                sent = sent[cut:].strip()
            push(sent)
    if buf:
        chunks.append(buf)
    return chunks
