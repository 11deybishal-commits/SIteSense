import hashlib
from pathlib import Path
from fastapi import HTTPException, status

ALLOWED_EXTENSIONS = {
    ".jpg": ("image", "image/jpeg"),
    ".jpeg": ("image", "image/jpeg"),
    ".png": ("image", "image/png"),
    ".webp": ("image", "image/webp"),
    ".pdf": ("document", "application/pdf"),
    ".csv": ("document", "text/csv"),
    ".xlsx": ("document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    ".docx": ("document", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    ".mp3": ("audio", "audio/mpeg"),
    ".wav": ("audio", "audio/wav"),
    ".m4a": ("audio", "audio/mp4"),
    ".mp4": ("video", "video/mp4"),
}


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def verify_magic_bytes(ext: str, data: bytes) -> bool:
    if len(data) < 4:
        return ext == ".csv" and len(data) > 0

    head = data[:16]
    if ext in (".jpg", ".jpeg"):
        return head[:3] == b"\xff\xd8\xff"
    if ext == ".png":
        return head[:8] == b"\x89PNG\r\n\x1a\n"
    if ext == ".webp":
        return head[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if ext == ".pdf":
        return head[:5] == b"%PDF-"
    if ext in (".xlsx", ".docx"):
        return head[:4] in (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
    if ext == ".wav":
        return head[:4] == b"RIFF" and data[8:12] == b"WAVE"
    if ext == ".mp3":
        return head[:3] == b"ID3" or (head[0] == 0xFF and (head[1] & 0xE0) == 0xE0)
    if ext in (".m4a", ".mp4"):
        return data[4:8] == b"ftyp"
    if ext == ".csv":
        # Reject binary null bytes
        return b"\x00" not in data[:2048]
    return False


def validate_upload(filename: str, data: bytes, max_bytes: int) -> tuple[str, str, str]:
    """
    Validate uploaded file by size, extension, and actual content signature.
    Returns (evidence_type, canonical_mime_type, sha256).
    """
    if not filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Filename is required")
    if len(data) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file is not allowed")
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB",
        )

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    if not verify_magic_bytes(ext, data):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File content signature does not match extension '{ext}'",
        )

    evidence_type, mime_type = ALLOWED_EXTENSIONS[ext]
    sha256 = compute_sha256(data)
    return evidence_type, mime_type, sha256
