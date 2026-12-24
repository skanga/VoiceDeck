"""Create the public smoke fixture or load an authenticated private test in memory."""

import argparse
import hashlib
import io
import os
from pathlib import Path
import urllib.request
import wave
import zipfile

from cryptography.fernet import Fernet
from pptx import Presentation

M9_ENDS = [8442, 14649, 23646, 36009, 44211, 53430]
M9_SHA = "59b313c9e50f516e84b7a07d1865027ca120f1e1265e9b05ac9ad36c261ea845"
LIMIT = 48 * 1024**2


def smoke():
    deck = Presentation()
    for n in range(1, 8):
        slide = deck.slides.add_slide(deck.slide_layouts[0])
        slide.shapes.title.text = f"Audience check {n}"
        slide.notes_slide.notes_text_frame.text = (
            f"Private presenter note for page {n}."
        )
    buf = io.BytesIO()
    deck.save(buf)
    return buf.getvalue(), []


def validate(mode, deck, audio):
    if len(Presentation(io.BytesIO(deck)).slides) != 7:
        raise ValueError("Expected seven slides")
    if len(audio) != (1 if mode == "continuous" else 7):
        raise ValueError("Wrong number of recordings")
    if mode == "continuous" and hashlib.sha256(audio[0]).hexdigest() != M9_SHA:
        raise ValueError("M9 WAV checksum mismatch")
    for clip in audio:
        with wave.open(io.BytesIO(clip)) as w:
            if (w.getnchannels(), w.getframerate(), w.getsampwidth()) != (1, 16000, 2):
                raise ValueError("Expected mono 16 kHz 16-bit PCM")
            if not 0 < w.getnframes() <= 16000 * 120:
                raise ValueError("Unexpected duration")
    return deck, audio


def unpack(blob, key, mode):
    with zipfile.ZipFile(io.BytesIO(Fernet(key).decrypt(blob))) as z:
        names = ["deck.pptx"] + [
            f"{i}.wav" for i in range(1 if mode == "continuous" else 7)
        ]
        if (
            sorted(z.namelist()) != sorted(names)
            or sum(x.file_size for x in z.infolist()) > LIMIT
        ):
            raise ValueError("Unexpected fixture archive")
        return validate(mode, z.read(names[0]), [z.read(n) for n in names[1:]])


def load(mode, paths):
    if mode == "smoke":
        if paths:
            raise ValueError("Smoke mode takes no private inputs")
        return smoke()
    if paths:
        return validate(
            mode, paths[0].read_bytes(), [p.read_bytes() for p in paths[1:]]
        )
    url = os.environ.pop("VD_FIXTURE_URL", "")
    key = os.environ.pop("VD_FIXTURE_KEY", "")
    if not key or not url.startswith("https://"):
        raise ValueError("Missing private fixture secrets")
    with urllib.request.urlopen(url, timeout=60) as response:
        if not response.url.startswith("https://"):
            raise ValueError("HTTPS required")
        blob = response.read(2 * LIMIT + 1)
    if len(blob) > 2 * LIMIT:
        raise ValueError("Oversized fixture")
    return unpack(blob, key, mode)


if __name__ == "__main__":
    arg = argparse.ArgumentParser(
        description="Pack an encrypted diagnostic fixture outside the checkout."
    )
    arg.add_argument("mode", choices=["continuous", "restart"])
    arg.add_argument("destination", type=Path)
    arg.add_argument("files", nargs="+", type=Path)
    args = arg.parse_args()
    if args.destination.resolve().is_relative_to(Path(__file__).resolve().parents[3]):
        arg.error("Use a private directory outside the repository")
    deck, audio = load(args.mode, args.files)
    if len(deck) + sum(map(len, audio)) > LIMIT:
        arg.error("Maximum combined input size is 48 MiB")
    raw = io.BytesIO()
    with zipfile.ZipFile(raw, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("deck.pptx", deck)
        for i, clip in enumerate(audio):
            z.writestr(f"{i}.wav", clip)
    key = Fernet.generate_key()
    args.destination.mkdir(mode=0o700, parents=True, exist_ok=False)
    with (args.destination / "key").open("xb") as f:
        os.chmod(f.name, 0o600)
        f.write(key)
    (args.destination / "fixture.enc").write_bytes(Fernet(key).encrypt(raw.getvalue()))
