#!/usr/bin/env python3
"""Render stand-in phonics clips with eSpeak NG.

Each at_sound_ and at_syl_ row becomes public/audio/standin/<id>.wav.
The IPA is spoken, so a bare vowel is the sound and not the letter name.
Real recordings in public/assets/audio/ still win at runtime.
"""

from __future__ import annotations

import json
import struct
import subprocess
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "audio" / "standin"
PARTS = sorted((ROOT / "data").glob("at_manifest_*.json"))

VOWELS = set("a0EIV@3iIuU")
MAP = {
    "æ": "a",
    "ɑ": "0",
    "ɛ": "E",
    "ɪ": "I",
    "ʌ": "V",
    "ɡ": "g",
    "ɹ": "r",
    "ʒ": "Z",
}


def espeak_phonemes(ipa: str) -> str:
    body = ipa.strip().strip("/")
    body = body.replace("dʒ", "dZ").replace("tʃ", "tS").replace("ʃ", "S")
    phones = "".join(MAP.get(ch, ch) for ch in body)
    out: list[str] = []
    stressed = False
    for ch in phones:
        if not stressed and ch in VOWELS:
            out.append("'")
            stressed = True
        out.append(ch)
    if not stressed:
        raise SystemExit(f"no vowel in {ipa}")
    return "[[" + "".join(out) + "]]"


def trim_and_peak(path: Path) -> None:
    with wave.open(str(path), "rb") as handle:
        channels = handle.getnchannels()
        width = handle.getsampwidth()
        rate = handle.getframerate()
        frames = handle.readframes(handle.getnframes())
    if width != 2 or channels != 1:
        raise SystemExit(f"unexpected wav layout {path}")
    count = len(frames) // 2
    samples = list(struct.unpack("<" + "h" * count, frames))
    peak = max(1, max(abs(sample) for sample in samples))
    if peak < 200:
        raise SystemExit(f"silent clip {path}")
    scale = 28000 / peak
    samples = [max(-32767, min(32767, int(sample * scale))) for sample in samples]
    pad = int(rate * 0.04)
    start = 0
    end = len(samples)
    while start < end and abs(samples[start]) < 500:
        start += 1
    while end > start and abs(samples[end - 1]) < 500:
        end -= 1
    start = max(0, start - pad)
    end = min(len(samples), end + pad)
    body = samples[start:end]
    if len(body) < rate // 5:
        raise SystemExit(f"clip too short {path}")
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(struct.pack("<" + "h" * len(body), *body))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    rows: list[tuple[str, str]] = []
    for path in PARTS:
        data = json.loads(path.read_text())
        for entry in data.get("entries") or []:
            if entry.get("type") not in ("sound", "syllable"):
                continue
            if entry["id"] == "at_syl_as":
                raise SystemExit("refusing the banned syllable")
            rows.append((entry["id"], entry["ipa"]))
    for asset_id, ipa in rows:
        phonemes = espeak_phonemes(ipa)
        dest = OUT / f"{asset_id}.wav"
        subprocess.run(
            ["espeak-ng", "-v", "en-us", "-s", "138", "-a", "200", "-w", str(dest), phonemes],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        trim_and_peak(dest)
    index = {asset_id: ipa for asset_id, ipa in rows}
    (OUT / "index.json").write_text(json.dumps(index, indent=1, ensure_ascii=False) + "\n")
    print(f"wrote {len(rows)} stand-in clips")


if __name__ == "__main__":
    main()
