import math
from typing import Any
from sqlalchemy.orm import Session

from app.ai.providers.embedding_provider import get_embedding_provider
from app.ai.rag.chunker import chunk_segments
from app.db.models import Document, KnowledgeChunk


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


def index_document_chunks(
    db: Session,
    document: Document,
    segments: list[dict[str, Any]],
) -> int:
    """
    Chunk, embed with Gemini (gemini-embedding-001 at 384-dim with local fallback),
    deduplicate by chunk_hash, and store in knowledge_chunks.
    """
    chunks = chunk_segments(segments)
    if not chunks:
        return 0

    existing_hashes = {
        row[0]
        for row in db.query(KnowledgeChunk.chunk_hash)
        .filter(KnowledgeChunk.document_id == document.id)
        .all()
    }
    new_chunks = [c for c in chunks if c["chunk_hash"] not in existing_hashes]
    if not new_chunks:
        return 0

    embedder = get_embedding_provider()
    vectors = embedder.embed_texts([c["content"] for c in new_chunks])

    for c, vec in zip(new_chunks, vectors):
        meta = dict(c["metadata"])
        meta.update({
            "document_id": document.id,
            "filename": document.filename,
            "document_type": document.document_type,
            "revision": document.revision,
            "approval_status": document.approval_status,
            "zone_id": document.zone_id,
        })
        db.add(
            KnowledgeChunk(
                project_id=document.project_id,
                document_id=document.id,
                chunk_index=c["chunk_index"],
                chunk_hash=c["chunk_hash"],
                content=c["content"],
                metadata_json=meta,
                embedding=vec,
                is_active=(document.approval_status != "superseded"),
            )
        )
    db.commit()
    return len(new_chunks)


def mark_superseded_revisions(db: Session, project_id: str, document: Document) -> int:
    """Mark older revisions of the same filename/document_type as inactive rather than deleting."""
    older = (
        db.query(Document)
        .filter(
            Document.project_id == project_id,
            Document.id != document.id,
            Document.filename == document.filename,
            Document.approval_status != "superseded",
        )
        .all()
    )
    count = 0
    for old_doc in older:
        old_doc.approval_status = "superseded"
        db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == old_doc.id).update(
            {"is_active": False}
        )
        count += 1
    db.commit()
    return count


def retrieve_knowledge(
    db: Session,
    project_id: str,
    query: str,
    top_k: int = 6,
    zone_id: str | None = None,
    include_superseded: bool = False,
) -> list[dict[str, Any]]:
    """
    Metadata-filtered semantic + lexical hybrid retrieval.
    Uses pgvector on PostgreSQL or exact cosine similarity on SQLite.
    """
    embedder = get_embedding_provider()
    q_vec = embedder.embed_query(query)
    q_terms = {t.lower() for t in query.split() if len(t) > 2}

    q = (
        db.query(KnowledgeChunk, Document)
        .join(Document, KnowledgeChunk.document_id == Document.id)
        .filter(KnowledgeChunk.project_id == project_id)
    )
    if not include_superseded:
        q = q.filter(KnowledgeChunk.is_active.is_(True), Document.approval_status != "superseded")
    if zone_id:
        q = q.filter((Document.zone_id == zone_id) | (Document.zone_id.is_(None)))

    rows = q.all()
    scored: list[tuple[float, KnowledgeChunk, Document]] = []
    for chunk, doc in rows:
        vec = list(chunk.embedding) if chunk.embedding is not None else []
        sim = _cosine_similarity(q_vec, vec)
        # Lightweight lexical overlap boost
        content_lower = chunk.content.lower()
        lexical_hits = sum(1 for t in q_terms if t in content_lower)
        lexical_boost = min(0.15, lexical_hits * 0.03)
        total_score = sim + lexical_boost
        scored.append((total_score, chunk, doc))

    scored.sort(key=lambda x: x[0], reverse=True)
    results: list[dict[str, Any]] = []
    for score, chunk, doc in scored[:top_k]:
        results.append({
            "chunk_id": chunk.id,
            "document_id": doc.id,
            "document_name": doc.filename,
            "revision": doc.revision,
            "approval_status": doc.approval_status,
            "content": chunk.content,
            "score": round(float(score), 4),
            "metadata": chunk.metadata_json,
        })
    return results
