"""Independently verify the renderer-only ZIP using Python's ZIP reader."""

import io
import subprocess
import zipfile


class Stream(io.BytesIO):
    def seek(self, *args):
        raise io.UnsupportedOperation


def project(source):
    return subprocess.check_output(
        [
            "node",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
            """
import { openPackage } from './src/lib/decks/package.ts'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const input = readFileSync(0)
const copy = Buffer.from(input)
const preview = openPackage(input).preview()
assert.deepEqual(input, copy)
if (preview) process.stdout.write(new Uint8Array(await preview.arrayBuffer()))
""",
        ],
        input=source,
    )


for factory in [io.BytesIO, Stream]:
    for media in [False, True]:
        output = factory()
        parts = {
            "ppt/media/图.png": b"poster",
            "ppt/slides/_rels/slide1.xml.rels": b"relationships",
            "ppt/notesSlides/notesSlide1.xml": b"speaker notes",
        }
        if media:
            parts.update(
                {"ppt/media/movie.MP4": bytes(256000), "ppt/media/audio.mp3": b"sound"}
            )
        with zipfile.ZipFile(output, "w") as z:
            for i, (path, data) in enumerate(parts.items()):
                info = zipfile.ZipInfo(path)
                info.comment = b"comment"
                info.extra = b"\xfe\xca\x00\x00"
                z.writestr(
                    info, data, zipfile.ZIP_DEFLATED if i % 2 else zipfile.ZIP_STORED
                )
        result = project(output.getvalue())
        if not media:
            assert not result
            continue
        with zipfile.ZipFile(io.BytesIO(result)) as preview:
            assert preview.namelist() == list(parts)
            for path, data in parts.items():
                assert preview.read(path) == (
                    b"" if path.endswith((".MP4", ".mp3")) else data
                )
print("Static preview package checks passed")
