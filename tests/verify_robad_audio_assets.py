#!/usr/bin/env python3
"""Decode Robad's bundled MP3 effects and measure their actual PCM signal.

This catches MP3s that pass a superficial ID3-header check but contain no
usable audio or are encoded at a level too low to hear.
"""
from pathlib import Path
import base64
import math
import struct
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
ASSETS = (
    ("action-jump.mp3.b64", "Action Jump"),
    ("fling-splat.mp3.b64", "Splat"),
    ("oof-death.mp3.b64", "Oof"),
)

def decode_to_pcm(asset: str) -> bytes:
    encoded = (ROOT / "app/src/main/assets" / asset).read_text(encoding="ascii").strip()
    mp3 = base64.b64decode(encoded, validate=True)
    if len(mp3) < 128:
        raise AssertionError(f"{asset}: MP3 is empty or truncated")
    with tempfile.NamedTemporaryFile(suffix=".mp3") as source:
        source.write(mp3)
        source.flush()
        result = subprocess.run(
            [
                "ffmpeg", "-nostdin", "-v", "error", "-i", source.name,
                "-f", "s16le", "-ac", "1", "-ar", "22050", "pipe:1",
            ],
            check=False, capture_output=True,
        )
    if result.returncode != 0:
        raise AssertionError(
            f"{asset}: FFmpeg could not decode the MP3: "
            + result.stderr.decode("utf-8", "replace")[:500]
        )
    if len(result.stdout) < 2205 * 2:
        raise AssertionError(f"{asset}: decoded audio is shorter than 0.1 seconds")
    return result.stdout

def measure(pcm: bytes):
    samples = struct.unpack("<" + "h" * (len(pcm) // 2), pcm[:len(pcm) // 2 * 2])
    peak = max(abs(value) for value in samples)
    rms = math.sqrt(sum(value * value for value in samples) / len(samples))
    active = sum(1 for value in samples if abs(value) >= 32) / len(samples)
    return len(samples) / 22050.0, peak, rms, active

failed = False
for asset, name in ASSETS:
    pcm = decode_to_pcm(asset)
    duration, peak, rms, active = measure(pcm)
    print(
        f"{name}: {duration:.3f}s, peak={peak}/32767, "
        f"RMS={rms:.1f}, active_samples={active * 100:.1f}%"
    )
    # Demand a real waveform, not only valid metadata or decoder output.
    if peak < 500 or rms < 40 or active < 0.005:
        failed = True
        print(f"ERROR: {name} is effectively silent or encoded too quietly.")
if failed:
    raise SystemExit(1)
print("All Robad gameplay MP3 assets decode to non-silent PCM.")
