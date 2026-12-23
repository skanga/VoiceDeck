import { inflateSync } from "fflate"

const MiB = 1024 * 1024
export const maxInput = 100 * MiB
export class ImportIssue extends Error {}
export function requirePart(ok: unknown, message: string): asserts ok {
  if (!ok) throw new ImportIssue(message)
}

const invalid = "Invalid or damaged PPTX. Export a new PowerPoint presentation."
const limit = "Deck exceeds import limits. Split it into smaller presentations."
const utf8 = new TextDecoder("utf-8", { fatal: true })

// Resolve OPC part names without letting URL normalization hide an escape.
export function resolvePart(owner: string, target: string) {
  const message = "Unsafe or external presentation relationship."
  requirePart(target && !/[?#]/.test(target), message)
  const path = target.startsWith("/") ? [] : owner.split("/").slice(0, -1)
  for (const segment of target.replace(/^\//, "").split("/")) {
    const name = decodeURIComponent(segment)
    requirePart(name && !/[\\/:\x00-\x1f]/.test(name), message)
    if (name === ".") continue
    if (name === "..") requirePart(path.pop(), message)
    else path.push(name)
  }
  return path.join("/")
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n
})
function checksum(bytes: Uint8Array) {
  let crc = -1
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return ~crc >>> 0
}

// Index the central directory first. Only inflate referenced XML, never media.
// Reject ZIP64, split volumes, encryption and unsupported compression.
export function openPackage(bytes: Uint8Array) {
  requirePart(bytes.length <= maxInput, limit)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = (i: number) => view.getUint16(i, true)
  const u32 = (i: number) => view.getUint32(i, true)
  requirePart(
    bytes.length >= 22 && u32(0) === 0x04034b50,
    "Choose an unencrypted .pptx file.",
  )
  let end = bytes.length - 22
  while (
    end >= Math.max(0, bytes.length - 65557) &&
    (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)
  )
    end--
  requirePart(
    end >= Math.max(0, bytes.length - 65557) &&
      u32(end + 4) === 0 &&
      u16(end + 8) === u16(end + 10),
    invalid,
  )
  const count = u16(end + 10),
    start = u32(end + 16)
  requirePart(count <= 10000, limit)
  requirePart(start + u32(end + 12) === end, invalid)
  const entries = new Map<
    string,
    {
      offset: number
      size: number
      packed: number
      method: number
      crc: number
    }
  >()
  const records: {
    header: number
    data: number
    length: number
    nameSize: number
    media: boolean
  }[] = []
  let total = 0,
    cursor = start
  for (let i = 0; i < count; i++) {
    requirePart(cursor + 46 <= end && u32(cursor) === 0x02014b50, invalid)
    const method = u16(cursor + 10),
      packed = u32(cursor + 20),
      size = u32(cursor + 24),
      offset = u32(cursor + 42)
    const len = u16(cursor + 28),
      name = utf8.decode(bytes.subarray(cursor + 46, cursor + 46 + len))
    const crc = u32(cursor + 16)
    requirePart(
      (u16(cursor + 8) & 1) === 0 && (method === 0 || method === 8),
      "Encrypted or unsupported ZIP compression.",
    )
    requirePart(
      offset + 30 <= start &&
        u32(offset) === 0x04034b50 &&
        !(u16(offset + 6) & 1) &&
        u16(offset + 8) === method,
      invalid,
    )
    requirePart(
      len === u16(offset + 26) &&
        utf8.decode(bytes.subarray(offset + 30, offset + 30 + len)) === name,
      invalid,
    )
    const data = offset + 30 + len + u16(offset + 28)
    requirePart(
      data + packed <= start && (method !== 0 || packed === size),
      invalid,
    )
    total += size
    requirePart(total <= 500 * MiB, limit)
    const header = cursor
    cursor += 46 + len + u16(cursor + 30) + u16(cursor + 32)
    requirePart(
      !name.startsWith("/") && !name.split("/").includes(".."),
      invalid,
    )
    if (name.endsWith("/")) continue
    const path = resolvePart("", name)
    requirePart(!entries.has(path), "Duplicate presentation part.")
    requirePart(
      !/vbaProject\.bin$/i.test(path),
      "Macro-enabled decks are unsupported.",
    )
    const media =
      /^ppt\/media\/.*\.(?:mp[234a]|m4[av]|wav|wma|wmv|mov|avi|webm|ogg|oga|ogv|flac|aac|mpeg|mpg|mkv|aiff?|mid|midi|3gp|asf)$/i.test(
        path,
      )
    records.push({
      header,
      data,
      length: media ? 0 : packed,
      nameSize: len,
      media,
    })
    entries.set(path, { offset: data, size, packed, method, crc })
  }
  requirePart(cursor === end, invalid)
  let expanded = 0
  return {
    // Static slides need posters and images, but never play audio or video.
    // Keep zero-length parts so relationship targets still exist. Copy packed
    // bytes directly and use the validated central sizes (no data descriptors).
    preview() {
      if (!records.some(r => r.media)) return undefined
      const localSize = records.reduce(
        (sum, r) => sum + 30 + r.nameSize + r.length,
        0,
      )
      const directorySize = records.reduce((sum, r) => sum + 46 + r.nameSize, 0)
      requirePart(localSize + directorySize + 22 <= maxInput, limit)
      const out = new Uint8Array(localSize + directorySize + 22)
      const dest = new DataView(out.buffer)
      let pos = 0,
        central = localSize
      for (const { header, data, length, nameSize, media } of records) {
        out.set(bytes.subarray(header, header + 46 + nameSize), central)
        dest.setUint16(central + 8, u16(header + 8) & 0x800, true)
        if (media) {
          dest.setUint16(central + 10, 0, true)
          out.fill(0, central + 16, central + 28)
        }
        // Discard optional extras, comments and disk numbers.
        out.fill(0, central + 30, central + 36)
        dest.setUint32(central + 42, pos, true)
        dest.setUint32(pos, 0x04034b50, true)
        out.set(out.subarray(central + 6, central + 30), pos + 4)
        out.set(out.subarray(central + 46, central + 46 + nameSize), pos + 30)
        pos += 30 + nameSize
        out.set(bytes.subarray(data, data + length), pos)
        pos += length
        central += 46 + nameSize
      }
      dest.setUint32(central, 0x06054b50, true)
      dest.setUint16(central + 8, records.length, true)
      dest.setUint16(central + 10, records.length, true)
      dest.setUint32(central + 12, directorySize, true)
      dest.setUint32(central + 16, localSize, true)
      return new Blob([out])
    },
    has: (name: string) => entries.has(name),
    read(name: string) {
      const entry = entries.get(name)
      requirePart(entry, "A required presentation part is missing.")
      const { offset, size, packed, method, crc } = entry
      expanded += size
      requirePart(size <= 4 * MiB && expanded <= 32 * MiB, limit)
      const input = bytes.subarray(offset, offset + packed)
      const data =
        method === 0
          ? input
          : inflateSync(input, { out: new Uint8Array(size + 1) })
      requirePart(data.length === size && checksum(data) === crc, invalid)
      const text = utf8.decode(data)
      requirePart(
        !/<!DOCTYPE|<!ENTITY/i.test(text),
        "Document type declarations are unsupported.",
      )
      return text
    },
  }
}
