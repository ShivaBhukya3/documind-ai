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
