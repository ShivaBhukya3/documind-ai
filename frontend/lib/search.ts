import type { Doc, Passage } from "./documents"

export type Source = Passage & { docId: string; name: string }
export type Reply = {
  question: string; answer: string; sources: Source[]; mode: "AI answer" | "Passages" | "Summary" | "No match"
  provider?: "Grok" | "DistilBERT" | "FLAN-T5"; evidence?: string; grokFallback?: boolean
  time: number; duration: number; scope: string; fallback?: boolean
}
export type Options = { local: boolean; count: number; grok?: boolean; generate?: boolean }
export const defaults: Options = { local: false, count: 3, generate: true, grok: false }

const ignored = new Set(("a an the s all main and or in at of to on by from about for with as that this it these those their its there " +
  "are am will does can has have was were is be do did had would could should what when who whose where which why how " +
  "many much me my tell give list please show explain find name provide document file text pdf according says say mentioned").split(" "))
function terms(text: string) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter(w => !ignored.has(w)).map(w => {
      if (w.length <= 4) return w
      if (w.endsWith("ies")) return w.slice(0, -3) + "y"
      if (/(ches|shes|sses)$/.test(w)) return w.slice(0, -2)
      return w.replace(/(ing|ed|(?<!s)s)$/, "")
    })
}
const overview = /\b(summar[iy][sz]?e?|summaries|overview|key (points|takeaways|ideas)|main points|(?:explain|describe) (?:this|the) (?:document|file|text)|tl;?dr|what is (this|the|it)( (file|document|text))? about)\b/i

// Rank passages by BM25, with exact text retained for auditable citations.
export function retrieve(docs: Doc[], question: string, count: number) {
  const summary = overview.test(question)
  const query = [...new Set(terms(question))]
  const datesOnly = !summary && query.length === 1 && query[0] === "date"
  const datePattern = /\b(?:(?:19|20)\d\d|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2})\b/i
  if (datesOnly) {
    const sources: Source[] = []
    for (const doc of docs) {
      for (const part of doc.parts) {
        const dates = part.text.split(/(?<=[.!?])\s+|\n/).filter(sentence => datePattern.test(sentence))
        if (dates.length) sources.push({...part, text: dates.join(" "), name: doc.name, docId: doc.id})
        if (sources.length === count) return {summary, sources, datesOnly}
      }
    }
    return {summary, sources, datesOnly}
  }
  const frequency = new Map<string, number>()
  const passages = docs.flatMap(doc => doc.parts.map(part => {
    const words = terms(part.text)
    const counts = new Map<string, number>()
    for (const word of words) {
      if (summary || query.includes(word)) counts.set(word, (counts.get(word) || 0) + 1)
    }
    for (const word of counts.keys()) frequency.set(word, (frequency.get(word) || 0) + 1)
    const source: Source = {...part, name: doc.name, docId: doc.id}
    return { source, counts, length: words.length }
  }))
  const n = passages.length
  const avg = passages.reduce((sum, p) => sum + p.length, 0) / n || 1
  const ranked = passages.map(({source, counts, length}, i) => {
    let score = 0, hits = 0
    if (summary) {
      // Repeated topic words, position and sentence length favour representative passages.
      for (const word of counts.keys()) score += Math.log(1 + (frequency.get(word) || 0))
      score = score / Math.sqrt(length || 1) + 3 / (i + 1)
    } else {
      for (const word of query) {
        const tf = counts.get(word) || 0
        if (!tf) continue
        hits++
        const idf = Math.log((n + 1) / ((frequency.get(word) || 0) + 0.5))
        score += idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * length / avg))
      }
      score *= hits
    }
    return {source, score, i}
  }).filter(x => x.score > 0).sort((a,b) => b.score - a.score)

  const selected = ranked.slice(0, count)
  if (summary) {
    // Give each selected file a chance to appear in multi-file overviews.
    const seen = new Set<string>()
    const unique = ranked.filter(r => !seen.has(r.source.docId) && seen.add(r.source.docId))
    return {summary, sources: [...new Set([...unique, ...selected])].slice(0,count).sort((a,b) => a.i - b.i).map(x => x.source)}
  }
  const covered = query.filter(word => frequency.has(word)).length
  // A common topic alone (e.g. the project name) cannot establish an absent role like CEO.
  const identifiers = terms((question.match(/\b[A-Z]{2,}\b/g) || []).join(" "))
  const enough = covered > 0 && covered >= Math.ceil(query.length / 2)
    && identifiers.every(word => frequency.has(word))
  return {summary, sources: enough ? selected.map(r => r.source) : []}
}

async function grokAnswer(question: string, passages: Source[], previous?: string) {
  try {
    const response = await fetch("/api/grok", {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({question, passages: passages.map(s => s.text), previous}),
      signal: AbortSignal.timeout(14000),
    })
    if (!response.ok) return
    const data = await response.json()
    if (data.provider !== "Grok" || typeof data.answer !== "string" || !Array.isArray(data.sources)) return
    const numbers: number[] = data.sources
    if (numbers.some(n => !Number.isInteger(n) || n < 1 || n > passages.length)) return
    return {answer: data.answer as string, sources: numbers.map(n => passages[n - 1])}
  } catch { /* The existing extraction path remains available. */ }
}

export async function ask(docs: Doc[], question: string, options: Options, scope: string, last?: Reply): Promise<Reply> {
  const time = Date.now()
  const {summary, sources, datesOnly} = retrieve(docs, question, options.count)
  let grokFallback = false
  function reply(mode: Reply["mode"], answer: string, fallback = false): Reply {
    return {question, answer, mode, time, scope, duration: Date.now() - time, sources, fallback, grokFallback}
  }
  const missing = "I couldn’t find support for that in the selected documents. Try a different keyword or select another file."
  if (options.grok && !options.local && docs.length) {
    const followup = !summary && last?.scope === scope && last.provider === "Grok" && last.sources.length > 0
      && /\b(it|its|that|those|their|them|they|this|he|she|his|her|elaborate|more)\b|^(and|why|how so)\b/i.test(question)
    // A generative reader can understand synonyms even when lexical matching fails.
    // Limit its context to this selection and never include filenames or the stored conversation.
    const relevant = sources.length ? sources : retrieve(docs, "summary", options.count).sources
    const candidates = followup ? [...sources, ...last.sources, ...relevant] : relevant
    const passages = candidates.filter((s, i) => docs.some(d => d.id === s.docId)
      && candidates.findIndex(p => p.docId === s.docId && p.text === s.text) === i).slice(0, options.count)
    const result = await grokAnswer(question, passages, followup ? last.question : undefined)
    if (result) {
      if (!result.sources.length) return {...reply("No match", missing), sources: [], provider: "Grok"}
      if (result.answer.trim()) return {...reply("AI answer", result.answer), sources: result.sources, provider: "Grok"}
    }
    grokFallback = true
  }
  if (!sources.length) return reply("No match", missing)
  const highlights = sources.map(({text}, i) => {
    const excerpt = summary ? text.split(/(?<=[.!?])\s+/)[0] : text
    return "[" + (i + 1) + "] " + (excerpt.length > 340 ? excerpt.slice(0,337) + "…" : excerpt)
  }).join("\n\n")
  if (options.generate && !options.local && !options.grok && !datesOnly) {
    try {
      const selected = sources.slice(0,summary ? 3 : options.count)
      const result = await fetch("/api/generate", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({question, summary, passages: selected.map(s => s.text)}),
        signal: AbortSignal.timeout(38000),
      })
      if (result.ok) {
        const {provider, answer, evidence} = await result.json()
        if (typeof answer === "string" && answer.trim() && (provider === "FLAN-T5" || provider === "DistilBERT")) {
          if (summary) return {...reply("Summary", answer), provider, sources: selected}
          if (typeof evidence === "string" && evidence && answer.toLowerCase().includes(evidence.toLowerCase())) {
            const source = selected.find(s => s.text.includes(evidence))
            if (source) return {...reply("AI answer", answer), provider, evidence, sources:[source]}
          }
        }
      }
    } catch { /* Keep the independent extraction path available when generation fails. */ }
  }
  if (summary) return reply("Summary", highlights)
  if (options.local || datesOnly) return reply("Passages", highlights)
  try {
    const context = sources.map(p => p.text).join("\n\n").slice(0, 2000)
    const res = await fetch("/api/answer", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({question, context}), signal: AbortSignal.timeout(28000),
    })
    if (res.ok) {
      const {answer} = await res.json()
      const index = sources.findIndex(s => s.text.includes(answer))
      if (typeof answer === "string" && answer.trim() && index !== -1) {
        // Place the passage containing the exact predicted span first.
        sources.unshift(...sources.splice(index, 1))
        return {...reply("AI answer", answer), provider: "DistilBERT"}
      }
    }
  } catch { /* Offline, busy and cold-start failures retain the local matches. */ }
  return reply("Passages", highlights, true)
}
