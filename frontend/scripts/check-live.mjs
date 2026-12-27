// Use the same headers as the chat UI. A successful page load alone doesn't verify inference.
import assert from "node:assert/strict"
const { origin } = new URL(process.argv[2] || "http://localhost:3000")
async function post(body, source = origin) {
  return fetch(origin + "/api/answer", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: source },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(35000),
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

const url = origin + "/api/groq"
const status = await fetch(url)
assert.equal(status.status, 200)
const {configured, model} = await status.json()
assert.equal(typeof configured, "boolean")
const groq = await fetch(url, {
  method:"POST", headers: {"Content-Type":"application/json", Origin:origin},
  body:JSON.stringify({question:example.question, passages:[example.context]}),
  signal:AbortSignal.timeout(20000),
})
if (!configured) {
  assert.equal(groq.status,503)
  assert.equal((await groq.json()).error,"configuration")
  console.log("Groq key absent. DistilBERT is available.")
} else {
  assert.equal(groq.status,200)
  const answer = await groq.json()
  assert.equal(answer.provider,"Groq")
  assert.equal(answer.model,model)
  assert.match(answer.answer,/Chennai/i)
  assert.deepEqual(answer.sources,[1])
  console.log("Verified Groq inference and citation on",origin)
}
