import { extract } from "@/lib/model"

export const runtime = "nodejs"
export const maxDuration = 30

const headers = { "Cache-Control": "private, no-store" }
const fail = (status: number) => Response.json({ error: "Answer unavailable" }, { status, headers })
let active = 0
export async function POST(request: Request) {
  const origin = request.headers.get("origin")
  // Next may normalize the loopback IP in request.url even when the browser used it.
  const host = request.headers.get("host") ?? new URL(request.url).host
  if (origin && host !== URL.parse(origin)?.host) return fail(403)
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return fail(415)
  if (Number(request.headers.get("content-length")) > 20000) return fail(413)
  const body = await request.json().catch(() => null)
  const { question, context } = body ?? {}
  if (typeof question !== "string" || !question.trim() || question.length > 600 ||
      typeof context !== "string" || !context.trim() || context.length > 2400) return fail(400)
  if (active >= 3) return fail(429)
  active++
  try {
    const { answer } = await extract(question, context)
    return Response.json({ answer, model: "DistilBERT" }, { headers })
  } catch (error) {
    console.error("Document inference failed", error instanceof Error ? error.name : "unknown")
    return fail(503)
  } finally {
    active--
  }
}
