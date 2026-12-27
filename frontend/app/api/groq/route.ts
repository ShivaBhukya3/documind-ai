import { configured, generate, model, validPrompt } from "@/lib/groq-server"

export const runtime = "nodejs"
export const maxDuration = 15
export const dynamic = "force-dynamic"
const reply = (body: object, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
})

export function GET() {
  return reply({configured: configured(), model})
}

// Bound concurrency and bursts per warm instance. Provider quotas apply across instances.
let active = 0, windowStart = Date.now(), requests = 0, pauseUntil = 0
const counts = new Map<string, number>()
function allow(request: Request) {
  const now = Date.now()
  if (now - windowStart >= 60000) {
    windowStart = now
    requests = 0
    counts.clear()
  }
  const address = request.headers.get("x-real-ip") || "local"
  const count = counts.get(address) || 0
  if (now < pauseUntil || active >= 3 || requests >= 24 || count >= 10) return false
  counts.set(address, count + 1)
  requests++
  return true
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin")
  const host = request.headers.get("host") ?? new URL(request.url).host
  if (!origin || URL.parse(origin)?.host !== host) return reply({error: "origin"}, 403)
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({error: "type"}, 415)
  if (Number(request.headers.get("content-length")) > 24000) return reply({error: "size"}, 413)
  const prompt = await request.json().catch(() => null)
  if (!validPrompt(prompt)) return reply({error: "invalid"}, 400)
  if (!configured()) return reply({error: "configuration"}, 503)
  if (!allow(request)) return reply({error: "busy"}, 429)
  active++
  try {
    const result = await generate(prompt)
    if ("error" in result) {
      if (result.error === "busy") pauseUntil = Date.now() + 30000
      return reply(result, result.error === "busy" ? 429 : 503)
    }
    return reply({...result, provider: "Groq", model})
  } finally {
    active--
  }
}
