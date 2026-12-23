"""Generate synthetic local fixtures, never copy a user's presentation."""

from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import json
import io
import re
from lxml import etree as ET
from pptx import Presentation
from pptx.util import Inches
from pptx.enum.shapes import MSO_SHAPE
from pptx.chart.data import ChartData
from pptx.enum.chart import XL_CHART_TYPE
from PIL import Image, ImageDraw

OUT = Path(__file__).with_name("generated")
P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"


def package(deck):
    data = io.BytesIO()
    deck.save(data)
    with ZipFile(data) as z:
        return {k: z.read(k) for k in z.namelist()}


def write(name, parts):
    with ZipFile(OUT / (name + ".pptx"), "w") as archive:
        for key, data in sorted(parts.items()):
            archive.writestr(ZipInfo(key), data, compress_type=ZIP_DEFLATED)


def variants():
    deck = Presentation()
    for number in range(1, 4):
        slide = deck.slides.add_slide(deck.slide_layouts[5])
        slide.shapes.title.text = f"Original slide {number}"
        if number == 1:
            continue
        if number == 2:
            slide.notes_slide.notes_text_frame.text = "Second\tpoint\n\n東京 & café"
        else:
            para = slide.notes_slide.notes_text_frame.paragraphs[0]
            para.add_run().text = "Re"
            para.add_run().text = "ordered <script>"
            para.add_line_break()
            para.add_run().text = "Next line"
    parts = package(deck)
    main = "ppt/presentation.xml"
    root = ET.fromstring(parts[main])
    slides = root.find(P + "sldIdLst")
    slides.insert(0, slides[-1])
    parts[main] = ET.tostring(root)
    first = "ppt/slides/slide1.xml"
    root = ET.fromstring(parts[first])
    root.set("show", "0")
    parts[first] = ET.tostring(root)
    note = "ppt/notesSlides/notesSlide1.xml"
    root = ET.fromstring(parts[note])
    # A non-body shape must never appear among the notes.
    for shape in root.iter(P + "sp"):
        ph = shape.find(".//" + P + "ph")
        if ph is not None and ph.get("type") == "sldNum":
            for node in shape.iter(A + "t"):
                node.text = "NOT_A_NOTE"
    parts[note] = ET.tostring(root)
    write("order", parts)
    expected = ["Reordered <script>\nNext line", "", "Second\tpoint\n\n東京 & café"]
    (OUT / "order.json").write_text(json.dumps(expected))
    write("broken-notes", {k: v for k, v in parts.items() if k != note})
    write("macro", {**parts, "ppt/vbaProject.bin": b""})
    write("oversized", {**parts, main: b" " * 4194305})
    write("duplicate", {**parts, "ppt/%70resentation.xml": parts[main]})
    write("escape", {**parts, "../escape.xml": b""})
    write("declaration", {**parts, main: b"<!DOCTYPE demo>" + parts[main]})
    write("malformed", {**parts, main: b"<presentation>"})
    write("missing", {k: v for k, v in parts.items() if k != first})
    path = "ppt/_rels/presentation.xml.rels"
    root = ET.fromstring(parts[path])
    r = next(x for x in root if x.get("Type").endswith("/slide"))
    r.set("TargetMode", "External")
    r.set("Target", "https://invalid.example/slide")
    write("external", {**parts, path: ET.tostring(root)})
    (OUT / "invalid.pptx").write_bytes(b"not a zip")


def business():
    deck = Presentation()
    deck.slide_width = Inches(13.333333)
    for number, title in enumerate(
        ["Launch plan", "Revenue", "Sales by team", "Pipeline"]
    ):
        slide = deck.slides.add_slide(deck.slide_layouts[5])
        slide.shapes.title.text = title
        slide.notes_slide.notes_text_frame.text = f"Slide {number+1}.\nExplain {title}."
        if number == 0:
            for i, label in enumerate(["Plan", "Build", "Ship"]):
                slide.shapes.add_shape(
                    MSO_SHAPE.CHEVRON,
                    Inches(1 + 3 * i),
                    Inches(3),
                    Inches(3),
                    Inches(1),
                ).text = label
        if number == 1:
            data = ChartData()
            data.categories = ["A", "B", "C"]
            data.add_series("2026", [5, 9, 12])
            slide.shapes.add_chart(
                XL_CHART_TYPE.COLUMN_CLUSTERED,
                Inches(1),
                Inches(2),
                Inches(10),
                Inches(4),
                data,
            )
        if number == 2:
            table = slide.shapes.add_table(
                3, 2, Inches(2), Inches(2), Inches(7), Inches(3)
            ).table
            table.cell(0, 0).merge(table.cell(0, 1))
            table.cell(0, 0).text = "Totals"
            table.cell(1, 0).text = "North"
            table.cell(1, 1).text = "18"
        if number == 3:
            for i in range(2):
                slide.shapes.add_connector(
                    1, Inches(2 + i * 3), Inches(3), Inches(5 + i * 3), Inches(4)
                )
    parts = package(deck)
    for i, kind in enumerate(["fade", "wipe"], 1):
        path = f"ppt/slides/slide{i}.xml"
        root = ET.fromstring(parts[path])
        ET.SubElement(ET.SubElement(root, P + "transition"), P + kind)
        parts[path] = ET.tostring(root)
    # Canonicalize dates inside the chart's nested workbook as well as the outer ZIP.
    for name in list(parts):
        if name.endswith(".xlsx"):
            buf = io.BytesIO()
            with ZipFile(io.BytesIO(parts[name])) as workbook, ZipFile(
                buf, "w"
            ) as fixed:
                for part in workbook.namelist():
                    data = workbook.read(part)
                    if part == "docProps/core.xml":
                        data = re.sub(
                            rb"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z",
                            b"2020-01-01T00:00:00Z",
                            data,
                        )
                    fixed.writestr(ZipInfo(part), data, compress_type=ZIP_DEFLATED)
            parts[name] = buf.getvalue()
    slide = ET.fromstring(parts["ppt/slides/slide1.xml"])
    slide.append(ET.parse(str(Path(__file__).with_name("entrance.xml"))).getroot())
    parts["ppt/slides/slide1.xml"] = ET.tostring(slide)
    write("business", parts)


def photo():
    deck = Presentation()
    pic = Image.new("RGB", (800, 600), "#162743")
    ImageDraw.Draw(pic).ellipse((50, 70, 540, 560), fill="#55ddaa")
    stream = io.BytesIO()
    pic.save(stream, "PNG")
    slide = deck.slides.add_slide(deck.slide_layouts[6])
    image = slide.shapes.add_picture(stream, Inches(1), Inches(1), Inches(6))
    image.crop_left = 0.15
    slide.notes_slide.notes_text_frame.text = "Describe the crop."
    write("image", package(deck))


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    variants()
    business()
    photo()
    (OUT / "talk.txt").write_text(
        "Welcome to the launch. Today we will review revenue and the pipeline."
    )
    hashes = {
        p.name: sha256(p.read_bytes()).hexdigest() for p in sorted(OUT.glob("*.pptx"))
    }
    (OUT / "hashes.json").write_text(json.dumps(hashes, indent=2))
