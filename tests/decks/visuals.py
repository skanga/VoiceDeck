"""Optional static reference generation using LibreOffice and PyMuPDF."""

import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import json
import fitz
from fixtures import OUT


def check_connectors(pdf):
    # Two 3-by-1 inch line segments on the last business slide.
    lines = [
        op
        for drawing in pdf[-1].get_drawings()
        for op in drawing["items"]
        if op[0] == "l"
    ]
    for x in (144, 360):
        start, end = fitz.Point(x, 216), fitz.Point(x + 216, 288)
        assert any(
            abs(a - start) < 2 and abs(b - end) < 2 for _, a, b in lines
        ), "Missing connector"


def render(folder):
    folder.mkdir(exist_ok=True)
    with TemporaryDirectory() as profile:
        subprocess.run(
            [
                "soffice",
                "-env:UserInstallation=" + Path(profile).as_uri(),
                "--headless",
                "--convert-to",
                "pdf",
                "--outdir",
                str(folder),
                *[str(OUT / (k + ".pptx")) for k in ("business", "image")],
            ],
            check=True,
        )
    with fitz.open(folder / "business.pdf") as pdf:
        assert len(pdf) == 4
        check_connectors(pdf)
        with fitz.open() as shorter:
            shorter.insert_pdf(pdf, from_page=0, to_page=2)
            shorter.save(folder / "mismatch.pdf")
        # Negative control for the visual test.
        with fitz.open() as empty:
            empty.new_page()
            try:
                check_connectors(empty)
            except AssertionError:
                pass
            else:
                raise AssertionError("Missing connector was not detected")
    for name in ("business", "image"):
        with fitz.open(folder / (name + ".pdf")) as doc:
            for index, page in enumerate(doc):
                scale = 960 / page.rect.width
                page.get_pixmap(matrix=fitz.Matrix(scale, scale)).save(
                    folder / f"{name}-{index+1}.png"
                )
    hashes = {
        file.name: sha256(file.read_bytes()).hexdigest()
        for file in sorted(folder.glob("*.png"))
    }
    (folder / "references.json").write_text(json.dumps(hashes, indent=2))


if __name__ == "__main__":
    render(OUT / "references")
