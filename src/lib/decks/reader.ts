import { DOMParser, onErrorStopParsing, type Element } from "@xmldom/xmldom"
import { openPackage, resolvePart, requirePart, ImportIssue } from "./package"

export type Warning =
  | "Hidden"
  | "No notes"
  | "Notes unavailable"
  | "Animation"
  | "Transition"
  | "SmartArt"
  | "Media"
export interface Slide {
  id: string
  number: number
  notes: string
  warnings: Warning[]
}
export interface Manifest {
  ratio: number
  slides: Slide[]
}

const rel =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const strictRel = "http://purl.oclc.org/ooxml/officeDocument/relationships"
const invalid = "Invalid PowerPoint structure. Try exporting the file again."
const all = (root: Element, name: string, ns: string | null = "*") =>
  Array.from(root.getElementsByTagNameNS(ns, name))

function body(root: Element) {
  const p = root.namespaceURI
  const a = p?.startsWith("http://purl.")
    ? "http://purl.oclc.org/ooxml/drawingml/main"
    : "http://schemas.openxmlformats.org/drawingml/2006/main"
  return all(root, "sp", p)
    .filter(shape =>
      all(shape, "ph", p).some(ph => ph.getAttribute("type") === "body"),
    )
    .flatMap(shape => all(shape, "txBody", p))
    .flatMap(frame => all(frame, "p", a))
    .map(paragraph =>
      all(paragraph, "*", a)
        .map(node => {
          switch (node.localName) {
            case "t":
              return node.textContent ?? ""
            case "br":
              return "\n"
            case "tab":
              return node.parentNode === paragraph ? "\t" : ""
            default:
              return ""
          }
        })
        .join(""),
    )
    .join("\n")
}

export function readDeck(bytes: Uint8Array): Manifest {
  const pkg = openPackage(bytes)
  function xml(path: string, expected: string) {
    const text = pkg.read(path)
    const root = new DOMParser({ onError: onErrorStopParsing }).parseFromString(
      text,
      "application/xml",
    ).documentElement
    requirePart(root && root.localName === expected, invalid)
    if (["sld", "notes", "presentation"].includes(expected)) {
      requirePart(
        [
          "http://schemas.openxmlformats.org/presentationml/2006/main",
          "http://purl.oclc.org/ooxml/presentationml/main",
        ].includes(root.namespaceURI ?? ""),
        invalid,
      )
    }
    return root
  }
  function relationships(owner: string) {
    const path = owner
      ? owner.replace(/[^/]+$/, "_rels/$&.rels")
      : "_rels/.rels"
    if (!pkg.has(path)) return []
    const ids = new Set<string>()
    return all(xml(path, "Relationships"), "Relationship").map(el => {
      const id = el.getAttribute("Id")
      requirePart(id && !ids.has(id), invalid)
      ids.add(id)
      const type = el.getAttribute("Type") ?? ""
      return {
        id,
        kind: type.split("/").pop(),
        target: () => {
          requirePart(
            el.getAttribute("TargetMode") !== "External",
            "External slide or notes links are unsupported.",
          )
          return resolvePart(owner, el.getAttribute("Target") ?? "")
        },
      }
    })
  }
  const types = xml("[Content_Types].xml", "Types")
  requirePart(
    !/macroenabled|vbaproject/i.test(types.toString()),
    "Save this macro-enabled file as a standard .pptx.",
  )
  const main = relationships("")
    .find(r => r.kind === "officeDocument")
    ?.target()
  requirePart(
    main &&
      all(types, "Override").some(
        x =>
          x.getAttribute("PartName") === "/" + main &&
          x.getAttribute("ContentType") ===
            "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml",
      ),
    invalid,
  )
  const pres = xml(main, "presentation")
  const list = all(pres, "sldIdLst", pres.namespaceURI)[0]
  requirePart(list, "This presentation has no slides.")
  const ids = all(list, "sldId", pres.namespaceURI)
  requirePart(
    ids.length && ids.length <= 300,
    "Choose a presentation with 1–300 slides.",
  )
  const links = new Map(
    relationships(main)
      .filter(r => r.kind === "slide")
      .map(r => [r.id, r]),
  )
  const seen = new Set<string>()
  const slides = ids.map((el, index): Slide => {
    const rid =
      el.getAttributeNS(rel, "id") || el.getAttributeNS(strictRel, "id")
    const id = rid && links.get(rid)?.target()
    requirePart(id && !seen.has(id), invalid)
    seen.add(id)
    const slide = xml(id, "sld")
    const warnings: Warning[] = []
    if (["false", "0", "off"].includes(slide.getAttribute("show") ?? ""))
      warnings.push("Hidden")
    if (all(slide, "timing").length) warnings.push("Animation")
    if (all(slide, "transition").length) warnings.push("Transition")
    if (all(slide, "relIds").length) warnings.push("SmartArt")
    if (
      ["videoFile", "audioFile", "media", "wavAudioFile"].some(
        tag => all(slide, tag).length,
      )
    )
      warnings.push("Media")
    const notesLinks = relationships(id).filter(r => r.kind === "notesSlide")
    let notes = ""
    if (notesLinks.length > 1) warnings.push("Notes unavailable")
    else if (notesLinks.length) {
      const path = notesLinks[0].target()
      if (!pkg.has(path)) warnings.push("Notes unavailable")
      else {
        try {
          notes = body(xml(path, "notes"))
        } catch (e) {
          if (e instanceof ImportIssue) throw e
          warnings.push("Notes unavailable")
        }
      }
    }
    if (!notes.trim() && !warnings.includes("Notes unavailable"))
      warnings.push("No notes")
    return { id, number: index + 1, notes, warnings }
  })
  const size = all(pres, "sldSz", pres.namespaceURI)[0]
  const ratio =
    Number(size?.getAttribute("cx")) / Number(size?.getAttribute("cy"))
  return { slides, ratio: ratio > 0 && Number.isFinite(ratio) ? ratio : 4 / 3 }
}
