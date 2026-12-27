import { test } from "node:test"
import assert from "node:assert/strict"
import { generate, validPrompt, model } from "../lib/grok-server.ts"
import { ask, defaults } from "../lib/search.ts"
import { parseFile, sampleName, sampleText } from "../lib/documents.ts"

const doc = await parseFile(new File([sampleText], sampleName))
const options = {...defaults, grok:true}
const prompt = {question: "Where is the pilot?", passages: [doc.parts[0].text]}
const response = (answer, sources) => Response.json({
  status: "completed",
  output: [{type:"reasoning"}, {type:"message",content:[{type:"output_text",text:JSON.stringify({answer, sources})}]}],
})
// This file uses a fake server environment and intercepts every network call.
const mockKey = "only-for-isolated-tests"

test("server bounds the prompt and does not send anything without a key", async t => {
  delete process.env.XAI_API_KEY
  const network = t.mock.method(globalThis,"fetch",async () => {throw Error("unexpected network")})
  assert.ok(validPrompt(prompt))
  for (const p of [{}, {...prompt, passages:[]}, {...prompt,passages:Array(6).fill("text")}, {...prompt,question:" ".repeat(601)}, {...prompt,previous:9}])
    assert.equal(validPrompt(p),false)
  assert.deepEqual(await generate(prompt),{error:"configuration"})
  assert.equal(network.mock.callCount(),0)
})
test("server selects the fixed Grok model and returns only validated fields", async t => {
  process.env.XAI_API_KEY = mockKey
  const network = t.mock.method(globalThis,"fetch",async () => response("The pilot is in Hyderabad.",[1,1]))
  const result = await generate({...prompt, model:"untrusted", endpoint:"https://unused.invalid"})
  const [url, init] = network.mock.calls[0].arguments
  const body = JSON.parse(init.body)
  assert.equal(url, "https://api.grok.com/v1/responses")
  assert.equal(init.headers.Authorization, "Bearer "+mockKey)
  assert.equal(body.model,model)
  assert.equal(body.text.format.strict,true)
  assert.equal(body.store,false)
  assert.equal(body.input[1].role,"user")
  assert.equal(JSON.stringify(body).includes(mockKey),false)
  assert.deepEqual(result,{answer:"The pilot is in Hyderabad.",sources:[1]})
})
test("server hides key failures, provider messages, invalid citations and timeouts", async t => {
  process.env.XAI_API_KEY = mockKey
  const replies = [new Response(mockKey,{status:401}),new Response(mockKey,{status:429}),response("oops",[9]),new Response("bad-json")]
  t.mock.method(globalThis,"fetch",async () => {
    if (!replies.length) throw new Error("timeout")
    return replies.shift()
  })
  for (const error of ["configuration","busy","unavailable","unavailable","unavailable"]) {
    assert.deepEqual(await generate(prompt), {error})
  }
})
test("generated summaries keep valid citations and can support a same-scope follow-up", async t => {
  const network = t.mock.method(globalThis,"fetch",async () => Response.json({
    provider:"Grok",answer:"Orion is a pilot in Hyderabad.",sources:[1],
  }))
  const result = await ask([doc],"Summarize the document",options,doc.id)
  assert.equal(result.provider,"Grok")
  assert.equal(result.sources[0].docId,doc.id)
  assert.equal(result.sources.length,1)
  await ask([doc],"Where is it?",options,doc.id,result)
  await ask([doc],"Where is it?",options,"",result)
  const sent = network.mock.calls.map(({arguments:[url, init]})=>{
    assert.equal(url,"/api/grok")
    assert.ok(!init.body.includes(sampleName))
    return JSON.parse(init.body)
  })
  assert.equal(sent[1].previous,result.question)
  assert.equal(sent[2].previous,undefined)
})
test("an unsupported answer stays unsupported, local mode never sends and outages fall back", async t => {
  const network = t.mock.method(globalThis,"fetch",async url => url === "/api/grok" ?
    Response.json({answer:"",sources:[],provider:"Grok"}) : Response.json({answer:"Asha Rao"}))
  await ask([doc],"Who leads the project?",{...options,local:true},doc.id)
  assert.equal(network.mock.callCount(),0)
  const noMatch = await ask([doc],"Who leads the project?",options,doc.id)
  assert.equal(noMatch.mode,"No match")
  assert.equal(network.mock.callCount(),1)
  network.mock.mockImplementationOnce(async () => new Response("",{status:429}))
  const fallback = await ask([doc],"Who leads the project?",options,doc.id)
  assert.equal(fallback.provider,"DistilBERT")
  assert.equal(fallback.grokFallback,true)
  assert.equal(fallback.answer,"Asha Rao")
})
