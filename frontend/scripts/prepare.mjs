// Ship the pinned CPU model with the function. No model downloads on cold starts.
import { createHash } from "node:crypto"
import { readFile, mkdir, writeFile, copyFile, cp } from "node:fs/promises"

await mkdir("public/pdfjs", { recursive: true })
const pdf = "node_modules/pdfjs-dist/"
await copyFile(pdf + "legacy/build/pdf.worker.min.mjs", "public/pdfjs/pdf.worker.min.mjs")
for (const dir of ["cmaps", "standard_fonts"]) {
  await cp(pdf + dir, "public/pdfjs/" + dir, { recursive: true })
}

const root = "https://huggingface.co/Xenova/distilbert-base-uncased-distilled-squad/resolve/ac4f4e5e413ba923fd1a0091e2c2234d553d77fb/"
const hash = data => createHash("sha256").update(data).digest("hex")
await mkdir(".model", { recursive: true })
async function prepare(filename, remote, checksum) {
  const target = ".model/" + filename
  const existing = await readFile(target).catch(() => null)
  if (existing && hash(existing) === checksum) return
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(root + remote, {signal: AbortSignal.timeout(120000)})
      if (!response.ok) throw new Error("Model download failed, HTTP " + response.status)
      const data = new Uint8Array(await response.arrayBuffer())
      if (hash(data) !== checksum) throw new Error("Model checksum mismatch")
      await writeFile(target, data)
      return
    } catch (error) {
      if (attempt === 2) throw error
      await new Promise(resolve => setTimeout(resolve, 1500))
    }
  }
}
await Promise.all([
  prepare("model.onnx", "onnx/model_quantized.onnx", "6394ab8110b83faf8ebb38d9366552ec430922b5b8c7513f41134be3aa3dea24"),
  prepare("vocab.txt", "vocab.txt", "07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3")
])
