import {test} from "node:test"
import assert from "node:assert/strict"
import { parseFile, sampleText, sampleName } from "../lib/documents.ts"
import { ask, defaults as initialOptions, retrieve } from "../lib/search.ts"
import { extract } from "../lib/model.ts"

const defaults = {...initialOptions,generate:false}
const doc = await parseFile(new File([sampleText], sampleName))
test("question ranking, summaries and absent facts", async () => {
  const result = retrieve([doc], "When does the pilot launch?", 2)
  assert.match(result.sources[0].text, /14 September 2026/)
  assert.equal(result.sources[0].label, "Section 1")
  assert.equal(retrieve([doc], "What is the name of the CEO?", 3).sources.length, 0)
  assert.equal(retrieve([doc], "What is the capital of France?", 3).sources.length, 0)
  assert.equal((await ask([doc], "Summarize the document", defaults, "")).mode, "Summary")
  assert.equal((await ask([doc], "Who leads the project?", {...defaults, local:true}, "")).mode, "Passages")
})
test("CSV handles quoted commas and has row references", async () => {
  const file = await parseFile(new File(['City,Office\nHyderabad,"Hills, West"\nPune,Park'], "towns.csv"))
  const [source] = retrieve([doc,file], "Hyderabad office", 1).sources
  assert.equal(source.label, "Row 2")
  assert.match(source.text, /Hills, West/)
  assert.equal(source.docId, file.id)
})
test("rejects empty and unsupported documents", async () => {
  await assert.rejects(parseFile(new File([" \n "], "empty.md")), /No readable/)
  await assert.rejects(parseFile(new File(["hello"], "unknown.exe")), /Choose PDF/)
})
test("backend outages show local excerpts without labeling them AI", async t => {
  t.mock.method(globalThis,"fetch",async () => new Response("", {status:503}))
  const result = await ask([doc], "What is the budget?", defaults, doc.id)
  assert.equal(result.mode, "Passages")
  assert.equal(result.fallback, true)
  assert.match(result.answer, /₹12 lakh/)
})
test("real model extracts literal evidence and cites its file", async t => {
  t.mock.method(globalThis,"fetch",async (url, {body}) => {
    assert.equal(url,"/api/answer")
    const {question, context} = JSON.parse(body)
    return Response.json(await extract(question, context))
  })
  for (const [question, expected] of [
    ["When does the pilot launch?", "14 September 2026"], ["Who leads the project?", "Asha Rao"], ["What is the budget?", "₹12 lakh"],
  ]) {
    const result = await ask([doc],question,defaults,doc.id)
    assert.equal(result.mode, "AI answer")
    assert.equal(result.answer, expected)
    assert.equal(result.sources[0].docId, doc.id)
    assert.ok(result.sources[0].text.includes(expected))
  }
})
test("find dates across passages without inventing roles from matching project names", async () => {
  const result = await ask([doc], "What dates are mentioned?", defaults, "")
  assert.equal(result.mode, "Passages")
  assert.match(result.answer, /14 September 2026/)
  assert.match(result.answer, /31 March 2027/)
  assert.equal(retrieve([doc], "Who is the CEO of the Orion project?", 3).sources.length, 0)
  assert.match(retrieve([doc], "Which library?", 1).sources[0].text, /librar/i)
})
