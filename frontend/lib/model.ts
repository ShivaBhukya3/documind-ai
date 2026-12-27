import { readFile } from "node:fs/promises"
import { join } from "node:path"
import * as ort from "onnxruntime-web"

// WordPiece with offsets in the original input so answers are always literal spans.
type Piece = { id: number; start: number; end: number; inside: boolean }
function encode(input: string, vocab: Map<string, number>, limit: number) {
  const pieces: Piece[] = []
  for (const match of input.matchAll(/[\p{L}\p{N}\p{M}]+|[^\s]/gu)) {
    const word = match[0].normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    const position = match.index!
    let i = 0
    const before = pieces.length
    while (i < word.length) {
      let j = word.length
      let id
      if (j <= 100) {
        for (; j > i; j--) {
          id = vocab.get((i ? "##" : "") + word.slice(i, j))
          if (id !== undefined) break
        }
      }
      if (id === undefined) {
        pieces.length = before
        pieces.push({ id: 100, start: position, end: position + match[0].length, inside: false })
        break
      }
      pieces.push({ id, start: position + i, end: position + j, inside: i > 0 })
      i = j
    }
    if (pieces.length >= limit) break
  }
  return pieces.slice(0, limit)
}

async function load() {
  ort.env.wasm.numThreads = 1
  const [model, dictionary] = await Promise.all([
    readFile(join(process.cwd(), ".model/model.onnx")),
    readFile(join(process.cwd(), ".model/vocab.txt"), "utf8"),
  ])
  const vocab = new Map(dictionary.split(/\r?\n/).map((word, i) => [word, i]))
  const session = await ort.InferenceSession.create(new Uint8Array(model), {executionProviders: ["wasm"]})
  return { session, vocab }
}
let engine: ReturnType<typeof load> | undefined

export async function extract(question: string, context: string) {
  engine ??= load().catch(error => { engine = undefined; throw error })
  const {session, vocab} = await engine
  const query = encode(question, vocab, 64)
  const offset = query.length + 2
  const passage = encode(context, vocab, 384 - offset - 1)
  const ids = [101, ...query.map(p => p.id), 102, ...passage.map(p => p.id), 102]
  const dims = [1, ids.length]
  const output = await session.run({
    input_ids: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), dims),
    attention_mask: new ort.Tensor("int64", new BigInt64Array(ids.length).fill(BigInt(1)), dims),
  })
  const starts = output.start_logits.data as Float32Array
  const ends = output.end_logits.data as Float32Array
  let score = -Infinity, answer = ""
  for (let i = 0; i < passage.length; i++) {
    if (passage[i].inside) continue
    for (let j = i; j < Math.min(i + 45, passage.length); j++) {
      if (passage[j + 1]?.inside) continue
      const value = starts[i + offset] + ends[j + offset]
      if (value > score) {
        score = value
        answer = context.slice(passage[i].start, passage[j].end).trim()
      }
    }
  }
  return { answer, score }
}
