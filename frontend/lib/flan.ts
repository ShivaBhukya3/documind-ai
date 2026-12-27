import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { Tokenizer } from "@huggingface/tokenizers"
import * as ort from "onnxruntime-web"

const weights = (file: string) => join(process.cwd(), ".model", file)
async function session(file: string) {
  const bytes = await readFile(weights(file))
  return ort.InferenceSession.create(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    { executionProviders: ["wasm"] })
}

async function load() {
  ort.env.wasm.numThreads = 1
  const [vocab, config] = await Promise.all([
    readFile(weights("flan-tokenizer.json"), "utf8"),
    readFile(weights("flan-config.json"), "utf8"),
  ])
  const tokenizer = new Tokenizer(JSON.parse(vocab), JSON.parse(config))
  const encoder = await session("flan-encoder.onnx")
  try {
    const decoder = await session("flan-decoder.onnx")
    return { tokenizer, encoder, decoder }
  } catch (error) {
    await encoder.release()
    throw error
  }
}
let engine: ReturnType<typeof load> | undefined

const ids = (values: number[]) =>
  new ort.Tensor("int64", BigInt64Array.from(values, BigInt), [1, values.length])

// Greedy decoding for the pinned FLAN-T5 Small merged decoder. Keep cross-attention
// from the first token and replace self-attention after each subsequent token.
export async function generateText(prompt: string, limit = 48) {
  engine ??= load().catch(e => {engine = undefined; throw e})
  const {tokenizer, encoder, decoder} = await engine
  const input = tokenizer.encode(prompt.replaceAll("₹", "INR ")).ids
  if (input.length > 512) input.splice(511, input.length - 511, 1)
  const mask = ids(new Array(input.length).fill(1))
  const encoded = await encoder.run({input_ids: ids(input), attention_mask: mask})
  const feeds: Record<string, ort.Tensor> = {
    encoder_hidden_states: encoded.last_hidden_state, encoder_attention_mask: mask,
  }
  const cache = decoder.inputNames.filter(k => k.startsWith("past_key_values."))
  for (const name of cache) feeds[name] = new ort.Tensor("float32", new Float32Array(0), [1, 6, 0, 64])
  const result: number[] = []
  for (let step = 0; step < limit; step++) {
    feeds.input_ids = ids([result.at(-1) ?? 0])
    feeds.use_cache_branch = new ort.Tensor("bool", Uint8Array.of(step ? 1 : 0), [1])
    const output = await decoder.run(feeds)
    const scores = output.logits.data as Float32Array
    let next = 0
    for (let i = 1; i < scores.length; i++) if (scores[i] > scores[next]) next = i
    if (next === 1) break
    result.push(next)
    if (step >= 5 && result.slice(-3).every((v, i) => v === result[result.length - 6 + i])) return ""
    for (const name of cache) {
      if (!step || name.includes(".decoder.")) feeds[name] = output[name.replace("past_key_values.", "present.")]
    }
  }
  return tokenizer.decode(result, {skip_special_tokens:true}).replace(/INR\s*(?=\d)/g,"₹").trim()
}

const clean = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim()
const words = (s: string): string[] => clean(s).match(/[\p{L}\p{N}]+/gu) ?? []
const neutral = new Set("a the an for of at by to is be was were will has it on in and as that are this with from".split(" "))
const root = (word: string) => word.length > 4 ? word.replace(/(ing|ed|es|s)$/, "") : word

// Conservative acceptance test, not a guarantee of semantic equivalence. Never use a
// generated claim that changes the selected answer or introduces unsupported facts.
export function grounded(text: string, source: string, evidence?: string) {
  if (!text || text.length > 520 || text.endsWith("?") || /(?:https?:|<[^>]*>)/i.test(text)) return false
  if (evidence && !clean(text).includes(clean(evidence))) return false
  const input = new Set(words(source).map(root))
  const meaningful = words(text).filter(w => !neutral.has(w))
  if (!meaningful.length || meaningful.some(w => !input.has(root(w)))) return false
  if (new Set(meaningful).size < meaningful.length * 0.7) return false
  const quantities = (s: string): string[] => s.match(/[₹$€£]?\d+(?:[.,]\d+)*%?/g) ?? []
  if (quantities(text).some(n => !quantities(source).includes(n))) return false
  const negative = /\b(no|not|never|without|cannot|neither|nor|none)\b|n['’]t\b/i
  if (negative.test(text) !== negative.test(source)) return false
  return true
}

export function evidenceSentence(context: string, answer: string) {
  return context.split(/(?<=[.!?])\s+|\n+/).find(line => line.includes(answer)) ?? answer
}

export async function compose(question: string, context: string, evidence: string) {
  const sentence = evidenceSentence(context, evidence)
  const candidate = await generateText("Answer this question using the text. " + question + "\n\n" + sentence, 48)
  return grounded(candidate, sentence, evidence) ? candidate : ""
}

export async function summarize(passages: string[]) {
  // Generate each point separately so every line has a verifiable source and numbers
  // from different sections cannot be mixed. Keep a literal excerpt on weak output.
  const lines: string[] = []
  let generated = 0
  for (const passage of passages.slice(0,3)) {
    const first = passage.split(/(?<=[.!?])\s+|\n+/)[0].trim()
    const candidate = await generateText("Summarize in one sentence: " + first, 42)
    const supported = candidate.length >= 15 && grounded(candidate, first)
      && /[.!?]$/.test(candidate) && words(candidate).length >= Math.min(5, words(first).length)
    if (supported) generated++
    const line = supported ? candidate : first.length > 330 ? first.slice(0,327) + "…" : first
    lines.push("[" + (lines.length + 1) + "] " + line)
  }
  return {answer: lines.join("\n\n"), generated}
}
