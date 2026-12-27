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
const flan = "https://huggingface.co/Xenova/flan-t5-small/resolve/311454e83bc784267fd7eef5940ee854144abbec/"
const hash = data => createHash("sha256").update(data).digest("hex")
await mkdir(".model", { recursive: true })
async function prepare(filename, remote, checksum, base = root) {
  const target = ".model/" + filename
  const existing = await readFile(target).catch(() => null)
  if (existing && hash(existing) === checksum) return
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(base + remote, {signal: AbortSignal.timeout(165000)})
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
  prepare("flan-encoder.onnx", "onnx/encoder_model_quantized.onnx", "968ce399b8dcdfd4c36833db51e9f78f327f7272ee9e2777fc2b3c8693208e90", flan),
  prepare("flan-decoder.onnx", "onnx/decoder_model_merged_quantized.onnx", "73e2e942503221d7844715a8d824f68d8a2e878483f1c923849c177f0c441df1", flan),
  prepare("flan-tokenizer.json", "tokenizer.json", "d7af4599a1914d04aaf44839418757f40ccca4c78033edeba369484978378335", flan),
  prepare("flan-config.json", "tokenizer_config.json", "8463612fde6595bf924e405f08192e1c58887e71332db2b9b287052dd3e180e1", flan),
  prepare("model.onnx", "onnx/model_quantized.onnx", "6394ab8110b83faf8ebb38d9366552ec430922b5b8c7513f41134be3aa3dea24"),
  prepare("vocab.txt", "vocab.txt", "07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3")
])
