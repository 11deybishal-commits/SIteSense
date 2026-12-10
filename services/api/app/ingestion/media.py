import io
import subprocess
import tempfile
from pathlib import Path
from typing import Any
from PIL import ExifTags, Image
import imagehash

from app.core.logging import get_logger

logger = get_logger(__name__)


def process_image_bytes(data: bytes, max_working_dim: int = 1280, thumb_dim: int = 320) -> dict[str, Any]:
    """
    Validate image dimensions, extract untrusted EXIF metadata, compute perceptual hash,
    and generate resized working copy + thumbnail.
    """
    with Image.open(io.BytesIO(data)) as img:
        width, height = img.size
        exif_data: dict[str, Any] = {}
        raw_exif = img.getexif()
        if raw_exif:
            for tag_id, val in raw_exif.items():
                tag_name = ExifTags.TAGS.get(tag_id, str(tag_id))
                if tag_name in ("DateTimeOriginal", "DateTime", "Make", "Model"):
                    exif_data[tag_name] = str(val)

        rgb = img.convert("RGB")
        phash = str(imagehash.phash(rgb))

        working = rgb.copy()
        working.thumbnail((max_working_dim, max_working_dim), Image.Resampling.LANCZOS)
        working_buf = io.BytesIO()
        working.save(working_buf, format="JPEG", quality=85)

        thumb = rgb.copy()
        thumb.thumbnail((thumb_dim, thumb_dim), Image.Resampling.LANCZOS)
        thumb_buf = io.BytesIO()
        thumb.save(thumb_buf, format="JPEG", quality=80)

    return {
        "width": width,
        "height": height,
        "phash": phash,
        "exif": exif_data,
        "working_bytes": working_buf.getvalue(),
        "thumbnail_bytes": thumb_buf.getvalue(),
    }


def convert_audio_to_wav_16k(data: bytes, source_ext: str) -> bytes:
    """Convert uploaded audio to 16 kHz mono WAV using FFmpeg when available."""
    with tempfile.TemporaryDirectory() as tmpdir:
        in_path = Path(tmpdir) / f"input{source_ext}"
        out_path = Path(tmpdir) / "output.wav"
        in_path.write_bytes(data)
        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(in_path),
            "-ac",
            "1",
            "-ar",
            "16000",
            str(out_path),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        if proc.returncode != 0 or not out_path.exists():
            logger.warning("FFmpeg audio conversion failed; returning original bytes")
            return data
        return out_path.read_bytes()


def sample_video_frames(
    data: bytes,
    interval_seconds: int = 5,
    max_frames: int = 12,
) -> list[dict[str, Any]]:
    """
    Sample frames from an MP4 video using FFmpeg and deduplicate near-identical frames
    via perceptual hashing.
    """
    frames: list[dict[str, Any]] = []
    with tempfile.TemporaryDirectory() as tmpdir:
        in_path = Path(tmpdir) / "video.mp4"
        in_path.write_bytes(data)
        out_pattern = Path(tmpdir) / "frame_%03d.jpg"
        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(in_path),
            "-vf",
            f"fps=1/{max(1, interval_seconds)}",
            "-frames:v",
            str(max_frames),
            "-q:v",
            "3",
            str(out_pattern),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
        if proc.returncode != 0:
            logger.warning(f"FFmpeg video sampling failed: {proc.stderr[:300]}")
            return frames

        seen_hashes: list[imagehash.ImageHash] = []
        for idx, frame_path in enumerate(sorted(Path(tmpdir).glob("frame_*.jpg"))):
            raw = frame_path.read_bytes()
            with Image.open(io.BytesIO(raw)) as im:
                h = imagehash.phash(im.convert("RGB"))
            # Deduplicate near-identical frames (hamming distance <= 4)
            if any(h - prev <= 4 for prev in seen_hashes):
                continue
            seen_hashes.append(h)
            frames.append({
                "frame_index": idx,
                "timestamp_seconds": float(idx * interval_seconds),
                "phash": str(h),
                "bytes": raw,
            })
    return frames
