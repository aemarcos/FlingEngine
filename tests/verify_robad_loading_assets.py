#!/usr/bin/env python3
"""Validate the original image-backed Robad loading assets before Android packaging."""
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
ASSETS = {
    "spinner": ROOT / "app/src/main/res/drawable-nodpi/robad_lan_spinner.webp",
    "join panel": ROOT / "app/src/main/res/drawable-nodpi/robad_join_black_panel.webp",
}

def fail(message: str) -> None:
    raise SystemExit(f"Loading asset validation failed: {message}")

def validate_webp(label: str, path: Path, require_alpha: bool = False) -> None:
    if not path.is_file():
        fail(f"{label} is missing: {path}")
    data = path.read_bytes()
    if len(data) < 30 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        fail(f"{label} is not a complete WebP file")
    declared_size = int.from_bytes(data[4:8], "little")
    if declared_size != len(data) - 8:
        fail(f"{label} is truncated: RIFF declares {declared_size + 8} bytes, found {len(data)}")
    cursor = 12
    first_chunk = data[12:16]
    saw_image_chunk = False
    while cursor < len(data):
        if cursor + 8 > len(data):
            fail(f"{label} has a truncated chunk header")
        chunk_name = data[cursor:cursor + 4]
        chunk_size = int.from_bytes(data[cursor + 4:cursor + 8], "little")
        chunk_end = cursor + 8 + chunk_size
        if chunk_end > len(data):
            fail(f"{label} has a truncated {chunk_name!r} chunk")
        if chunk_name in (b"VP8 ", b"VP8L"):
            saw_image_chunk = True
        cursor = chunk_end + (chunk_size & 1)
        if cursor > len(data):
            fail(f"{label} has invalid RIFF padding")
    if cursor != len(data) or not saw_image_chunk:
        fail(f"{label} has an invalid WebP chunk layout")
    if require_alpha:
        if first_chunk != b"VP8X" or not (data[20] & 0x10):
            fail(f"{label} must be an extended WebP with alpha transparency")
    result = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-frames:v", "1", "-f", "null", "-"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        fail(f"{label} cannot be decoded: {result.stderr.strip()}")
    print(f"OK: {label} decodes ({len(data)} bytes)")

def main() -> None:
    validate_webp("blue loading ring", ASSETS["spinner"], require_alpha=True)
    validate_webp("black join panel", ASSETS["join panel"])
    print("Robad loading image assets are complete and decodable.")

if __name__ == "__main__":
    main()
