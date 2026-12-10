import hashlib
from typing import Any


def chunk_segments(
    segments: list[dict[str, Any]],
    chunk_words: int = 450,
    overlap_words: int = 75,
) -> list[dict[str, Any]]:
    """
    Split document segments into ~400-600 token chunks with 60-100 token overlap,
    preserving provenance metadata (page_number, sheet_name, row_number).
    """
    chunks: list[dict[str, Any]] = []
    chunk_idx = 0

    for seg in segments:
        text = (seg.get("text") or "").strip()
        if not text:
            continue
        words = text.split()
        meta = {
            "page_number": seg.get("page_number"),
            "sheet_name": seg.get("sheet_name"),
            "row_number": seg.get("row_number"),
        }
        if len(words) <= chunk_words:
            h = hashlib.sha256(text.encode("utf-8")).hexdigest()
            chunks.append({
                "chunk_index": chunk_idx,
                "chunk_hash": h,
                "content": text,
                "metadata": meta,
            })
            chunk_idx += 1
            continue

        step = max(1, chunk_words - overlap_words)
        start = 0
        while start < len(words):
            end = min(len(words), start + chunk_words)
            part = " ".join(words[start:end])
            h = hashlib.sha256(part.encode("utf-8")).hexdigest()
            chunks.append({
                "chunk_index": chunk_idx,
                "chunk_hash": h,
                "content": part,
                "metadata": meta,
            })
            chunk_idx += 1
            if end >= len(words):
                break
            start += step

    return chunks
