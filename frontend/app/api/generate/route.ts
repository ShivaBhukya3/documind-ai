import { compose, summarize } from "@/lib/flan"
import { extract } from "@/lib/model"

export const runtime = "nodejs"
export const maxDuration = 45
const json = (data: object, status = 200) => Response.json(data, {
  status, headers: {"Cache-Control":"private, no-store"},
})
const fail = (status: number) => json({error:"Generation unavailable"}, status)
let active = 0

export async function POST(request: Request) {
  const origin = request.headers.get("origin")
  if (!origin || URL.parse(origin)?.host !== (request.headers.get("host") ?? new URL(request.url).host)) return fail(403)
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return fail(415)
  if (Number(request.headers.get("content-length")) > 24000) return fail(413)
  const {question, passages, summary} = await request.json().catch(() => null) ?? {}
  if (typeof question !== "string" || !question.trim() || question.length > 600 ||
      typeof summary !== "boolean" || !Array.isArray(passages) || !passages.length || passages.length > 5 ||
      !passages.every(p => typeof p === "string" && p.trim() && p.length <= 900)) return fail(400)
  if (active >= 2) return fail(429)
  active++
  try {
    if (summary) {
      const {answer, generated} = await summarize(passages)
      return json({answer, generated, provider: generated ? "FLAN-T5" : "Passages"})
    }
    const context = passages.join("\n\n").slice(0,2000)
    const {answer: evidence} = await extract(question, context)
    if (!evidence || !passages.some(p => p.includes(evidence))) return fail(422)
    const answer = await compose(question, context, evidence).catch(() => "")
    if (!answer) return json({answer:evidence, evidence, provider:"DistilBERT"})
    return json({answer, evidence, provider:"FLAN-T5"})
  } catch {
    return fail(503)
  } finally {
    active--
  }
}
