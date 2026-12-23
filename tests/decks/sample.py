"""Optional public third-party deck with native SmartArt, separate from shape diagrams."""

from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile
import sys
from fixtures import OUT

REVISION = "1a46ed139b2f7f4419b5ba4cb85149568875efa6"
SOURCE = f"https://raw.githubusercontent.com/meshesha/PPTXjs/{REVISION}/test/fixtures/Sample_12.pptx"
DIGEST = "e6a0f19b16d3a4d00e872e593054ab5ff76977465185cdbe3e88b4fa9dd30225"

if __name__ == "__main__":
    if len(sys.argv) > 1:
        data = Path(sys.argv[1]).read_bytes()
    else:
        with urlopen(SOURCE, timeout=90) as response:
            data = response.read(25 * 1024 * 1024)
    if sha256(data).hexdigest() != DIGEST:
        raise ValueError("Unexpected sample digest")
    OUT.mkdir(exist_ok=True)
    target = OUT / "smartart.pptx"
    target.write_bytes(data)
    with ZipFile(target) as archive:
        assert "ppt/diagrams/data1.xml" in archive.namelist()
