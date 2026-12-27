import { unzipSync, strFromU8 } from "fflate"

export type Passage = { text: string; label: string }
export type Doc = { id: string; name: string; size: number; added: number; parts: Passage[] }
export const accept = ".pdf,.docx,.pptx,.txt,.csv,.md"
export const limit = 15 * 1024 * 1024
const maxChars = 1000000
const tooLong = "Split this document into smaller files first."
export const sampleName = "Orion project brief.txt"
export const sampleText = [
  "The Orion pilot launches on 14 September 2026 in Hyderabad. Asha Rao leads the project. The approved budget is ₹12 lakh.",
  "The team will install solar charging stations at 12 libraries. The pilot aims to cut grid electricity use by 30 percent during the first six months.",
  "The team must complete safety inspections by 1 September 2026. Each library will train two volunteers to maintain the stations.",
  "The main risk is a delay in battery deliveries. The team has selected a second supplier to reduce this risk.",
  "The operations team will review energy use every Friday. The final report is due on 31 March 2027.",
].join("\n\n")

function office(bytes: Uint8Array, slides: boolean) {
  let bytesLeft = 20_000_000, filesLeft = 500
  const files = unzipSync(bytes, {
    filter(entry) {
      if (!(slides ? /^ppt\/slides\/slide\d+\.xml$/ : /^word\/document\.xml$/).test(entry.name)) return false
      bytesLeft -= entry.originalSize
      if (bytesLeft < 0 || --filesLeft < 0) throw new Error(tooLong)
      return true
    },
  })
  return Object.keys(files).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((name, i) => {
    const xml = new DOMParser().parseFromString(strFromU8(files[name]), "application/xml")
    if (xml.querySelector("parsererror")) throw new Error("The document contains broken XML.")
    const text = Array.from(xml.getElementsByTagNameNS("*", "p"), paragraph =>
      Array.from(paragraph.getElementsByTagNameNS("*", "t"), t => t.textContent).join("")
    ).join("\n")
    return { text, label: slides ? "Slide " + (i + 1) : "" }
  })
}

async function pdfPages(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs")
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs"
  const task = pdfjs.getDocument({
    data: bytes, isEvalSupported: false, useSystemFonts: true, isOffscreenCanvasSupported: false,
    cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, standardFontDataUrl: "/pdfjs/standard_fonts/",
  })
  try {
    const pdf = await task.promise
    if (pdf.numPages > 500) throw new Error(tooLong)
    const pages: Passage[] = []
    let length = 0
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const { items } = await page.getTextContent()
      const text = items.map(t => "str" in t ? t.str + (t.hasEOL ? "\n" : " ") : "").join("")
      if ((length += text.length) > maxChars) throw new Error(tooLong)
      pages.push({text, label: "Page " + i})
      page.cleanup()
    }
    return pages
  } finally {
    await task.destroy()
  }
}

function csv(text: string) {
  const result: Passage[] = []
  let fields: string[] = [], head: string[] = [], value = "", quoted = false
  for (let i = 0; i <= text.length; i++) {
    const char = text[i] ?? "\n"
    if (char === '"') {
      if (quoted && text[i+1] === '"') { value += '"'; i++ }
      else quoted = !quoted
    } else if (!quoted && (char === "," || char === "\n")) {
      fields.push(value.trim())
      value = ""
      if (char === "\n") {
        if (!head.length) head = fields
        else if (fields.some(Boolean)) result.push({
          label: "Row " + (result.length + 2),
          text: fields.map((v, k) => (head[k] || "Column " + (k+1)) + ": " + v).join(" · "),
        })
        if (result.length > 10000) throw new Error(tooLong)
        fields = []
      }
    } else value += char
  }
  if (quoted) throw new Error("Check the quotation marks in your CSV.")
  return result
}

export async function parseFile(file: File): Promise<Doc> {
  if (file.size > limit) throw new Error("Choose a file under 15 MB.")
  const ext = file.name.toLowerCase().match(/\.\w+$/)?.[0] ?? ""
  if (!accept.split(",").includes(ext)) throw new Error("Choose PDF, DOCX, PPTX, TXT, Markdown or CSV.")
  const bytes = new Uint8Array(await file.arrayBuffer())
  let pages: Passage[]
  try {
    if (ext === ".pdf") pages = await pdfPages(bytes)
    else if (ext === ".pptx" || ext === ".docx") pages = office(bytes, ext === ".pptx")
    else {
      if (bytes.length > 4 * maxChars) throw new Error(tooLong)
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
      if (text.length > maxChars) throw new Error(tooLong)
      pages = ext === ".csv" ? csv(text) : [{label: "", text}]
    }
  } catch (err) {
    if (err instanceof Error && err.message === tooLong) throw err
    throw new Error("Couldn’t read this file. Check its format and remove any password.")
  }
  let size = 0
  const parts: Passage[] = []
  for (const page of pages) {
    const clean = page.text.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim()
    if ((size += clean.length) > maxChars) throw new Error(tooLong)
    // Preserve page references and break long sections near sentence boundaries.
    for (const paragraph of clean.split(/\n\s*\n+/)) {
      let rest = paragraph.trim()
      while (rest) {
        let end = rest.length
        if (end > 850) {
          end = rest.lastIndexOf(". ", 845) + 1
          if (end < 300) end = rest.lastIndexOf(" ", 845)
          if (end < 300) end = 845
        }
        parts.push({ text: rest.slice(0, end), label: page.label || "Section " + (parts.length + 1) })
        if (parts.length > 10000) throw new Error(tooLong)
        rest = rest.slice(end).trimStart()
      }
    }
  }
  if (!parts.length) throw new Error("No readable text found. For a scan, run text recognition (OCR) first.")
  return {id: crypto.randomUUID(), name: file.name, size: file.size, added: Date.now(), parts}
}
