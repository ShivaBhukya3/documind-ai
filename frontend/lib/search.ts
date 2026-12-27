import type { Doc, Passage } from "./documents"

export type Source = Passage & { docId: string; name: string }
export type Reply = {
  question: string; answer: string; sources: Source[]; mode: "AI answer" | "Passages" | "Summary" | "No match"
  time: number; duration: number; scope: string; fallback?: boolean
}
export type Options = { local: boolean; count: number }
export const defaults: Options = { local: false, count: 3 }

const ignored = new Set(("a an the and or in at of to on by from about for with as that this it these those their its there " +
  "are am will does can has have was were is be do did had would could should what when who whose where where's which why how " +
  "many much me my tell give list please show explain find name provide document file text pdf according says say mentioned").split(" "))
function terms(text: string) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter(w => !ignored.has(w)).map(w => w.length > 4 ? w.replace(/(ing|ed|ches|shes|sses|s)$/, x => x.length === 4 ? x.slice(0,2) : "") : w)
}
const overview = /\b(summar[iy][sz]?e?|summaries|overview|key (points|takeaways|ideas)|main points|tl;?dr|what is (this|the) (file|document|text) about)\b/i

// Rank passages by BM25, with exact text retained for auditable citations.
export function retrieve(docs: Doc[], question: string, count: number) {
  const summary = overview.test(question)
  const query = [...new Set(terms(question))]
  const frequency = new Map<string, number>()
  const passages = docs.flatMap(doc => doc.parts.map(part => {
    const words = terms(part.text)
    const counts = new Map<string, number>()
    for (const word of words) counts.set(word, (counts.get(word) || 0) + 1)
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
  const enough = covered > 0 && covered >= Math.ceil(query.length / 2)
  return {summary, sources: enough ? selected.map(r => r.source) : []}
}

export async function ask(docs: Doc[], question: string, options: Options, scope: string): Promise<Reply> {
  const time = Date.now()
  const {summary, sources} = retrieve(docs, question, options.count)
  function reply(mode: Reply["mode"], answer: string, fallback = false): Reply {
    return {question, answer, mode, time, scope, duration: Date.now() - time, sources, fallback}
  }
  if (!sources.length) return reply("No match", "I couldn’t find support for that in the selected documents. Try a different keyword or select another file.")
  const highlights = sources.map(({text}, i) => {
    const excerpt = summary ? text.split(/(?<=[.!?])\s+/)[0] : text
    return "[" + (i + 1) + "] " + (excerpt.length > 340 ? excerpt.slice(0,337) + "…" : excerpt)
  }).join("\n\n")
  if (summary) return reply("Summary", highlights)
  if (options.local) return reply("Passages", highlights)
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
        return reply("AI answer", answer)
      }
    }
  } catch { /* Offline, busy and cold-start failures retain the local matches. */ }
  return reply("Passages", highlights, true)
}
