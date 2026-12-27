import {test} from "node:test"
import assert from "node:assert/strict"
import {compose, grounded} from "../lib/flan.ts"
import {ask, defaults} from "../lib/search.ts"
import {parseFile, sampleName, sampleText} from "../lib/documents.ts"

const doc = await parseFile(new File([sampleText], sampleName))
const question = "When does the pilot launch?"
const evidence = "14 September 2026"
const answer = "The Orion pilot launches on 14 September 2026 in Hyderabad."

test("the model must preserve the extracted answer, quantities and polarity", () => {
  assert.equal(grounded(answer,doc.parts[0].text,evidence),true)
  assert.equal(grounded("The budget is ₹18 lakh.","The budget is ₹12 lakh."),false)
  assert.equal(grounded("The budget is $12 lakh.","The budget is ₹12 lakh."),false)
  assert.equal(grounded("The pilot launched.","The pilot has not launched."),false)
  assert.equal(grounded(answer.replace("Hyderabad","London"),answer,evidence),false)
  assert.equal(grounded("The pilot launches in Hyderabad.",answer,evidence),false)
})

test("default mode uses the built-in generator and cites the evidence", async t => {
  const call = t.mock.method(globalThis,"fetch",async () => Response.json({answer, provider:"FLAN-T5", evidence}))
  const r = await ask([doc],question,defaults,doc.id)
  assert.equal(call.mock.callCount(),1)
  const [url, opts] = call.mock.calls[0].arguments
  assert.equal(url,"/api/generate")
  const body = JSON.parse(opts.body)
  assert.deepEqual(Object.keys(body).sort(),["passages","question","summary"])
  assert.equal(body.summary,false)
  assert.ok(body.passages[0].includes(evidence))
  assert.equal(r.provider,"FLAN-T5")
  assert.equal(r.answer,answer)
  assert.equal(r.evidence,evidence)
  assert.equal(r.sources.length,1)
  assert.equal(r.sources[0].docId,doc.id)
  assert.ok(r.sources[0].text.includes(evidence))
})

test("invalid evidence falls back to an independently extracted answer",async t => {
  const call = t.mock.method(globalThis,"fetch",async url => Response.json(url === "/api/generate"
    ? {answer:"Mars",evidence:"Mars",provider:"FLAN-T5"} : {answer:evidence}))
  const r = await ask([doc],question,defaults,doc.id)
  assert.deepEqual(call.mock.calls.map(c => c.arguments[0]),["/api/generate","/api/answer"])
  assert.equal(r.provider,"DistilBERT")
  assert.equal(r.answer,evidence)
})

test("summaries use at most three passages and local mode never sends text",async t => {
  const call = t.mock.method(globalThis,"fetch",async () => Response.json({answer:"[1] "+answer,provider:"FLAN-T5"}))
  const r = await ask([doc],"Summarize the document",{...defaults,count:5},doc.id)
  assert.equal(r.mode,"Summary")
  assert.equal(r.provider,"FLAN-T5")
  assert.equal(r.sources.length,3)
  const body = JSON.parse(call.mock.calls[0].arguments[1].body)
  assert.equal(body.summary,true)
  assert.deepEqual(body.passages,r.sources.map(s=>s.text))
  for (const prompt of [question,"Summarize the document"]) {
    const local = await ask([doc],prompt,{...defaults,local:true},doc.id)
    assert.equal(local.provider,undefined)
  }
  assert.equal(call.mock.callCount(),1)
})

test("real FLAN-T5 produces a supported answer from a short English passage", async () => {
  const result = await compose("Where was the Aurora workshop held?",
    "The Aurora workshop was held in Chennai. A total of 42 delegates attended the event.","Chennai")
  assert.match(result,/Chennai/)
})
