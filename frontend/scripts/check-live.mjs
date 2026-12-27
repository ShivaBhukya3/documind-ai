// Use the same headers as the chat UI. A successful page load alone doesn't verify inference.
import assert from "node:assert/strict"
const { origin } = new URL(process.argv[2] || "http://localhost:3000")
async function post(body, source = origin, route = "/api/answer") {
  return fetch(origin + route, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: source },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(50000),
  })
}
const example = {
  question: "Where was the Aurora workshop held?",
  context: "The Aurora workshop was held in Chennai. A total of 42 delegates attended the event.",
}
const result = await post(example)
assert.equal(result.status, 200)
assert.deepEqual(await result.json(), {answer: "Chennai", model: "DistilBERT"})
assert.equal((await post({})).status, 400)
assert.equal((await post(example, "https://unrelated.invalid")).status, 403)
console.log("Verified inference, validation and origin checks on", origin)

const prompt = {question:example.question, passages:[example.context], summary:false}
const generate = (body, source) => post(body, source, "/api/generate")
assert.equal((await generate({...prompt, passages:[]})).status,400)
assert.equal((await generate(prompt,"https://unrelated.invalid")).status,403)
const response = await generate(prompt)
assert.equal(response.status,200)
const reply = await response.json()
assert.equal(reply.provider,"FLAN-T5")
assert.equal(reply.evidence,"Chennai")
assert.match(reply.answer,/Chennai/)
console.log("Verified FLAN-T5 answer and evidence on",origin)

const url = origin + "/api/grok"
const status = await fetch(url)
assert.equal(status.status, 200)
const {configured, model} = await status.json()
assert.equal(typeof configured, "boolean")
if (configured && !process.argv.includes("--test-grok")) {
  console.log("Skipping optional xAI request. Pass --test-grok to test the configured service.")
  process.exit(0)
}
const grok = await fetch(url, {
  method:"POST", headers: {"Content-Type":"application/json", Origin:origin},
  body:JSON.stringify({question:example.question, passages:[example.context]}),
  signal:AbortSignal.timeout(20000),
})
if (!configured) {
  assert.equal(grok.status,503)
  assert.equal((await grok.json()).error,"configuration")
  console.log("Grok key absent. Built-in models are available.")
} else {
  assert.equal(grok.status,200)
  const answer = await grok.json()
  assert.equal(answer.provider,"Grok")
  assert.equal(answer.model,model)
  assert.match(answer.answer,/Chennai/i)
  assert.deepEqual(answer.sources,[1])
  console.log("Verified Grok inference and citation on",origin)
}
