"use client"
import { useState, useRef, useEffect } from "react"
import { ArrowUp, BookOpenText, Check, ChevronDown, Copy, Download, FileText, LoaderCircle, Paperclip, Plus, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { useWorkspace } from "@/components/workspace"
import { PageHeader } from "@/components/layout/sidebar"
import { Upload } from "@/components/documents/document-manager"
import { sampleName } from "@/lib/documents"
import type {Reply} from "@/lib/search"

function Exchange({item}: {item: Reply}) {
  const [copied, setCopied] = useState(false)
  const {question, answer, mode, sources, fallback} = item
  const passage = sources[0]?.text
  const evidence = item.evidence || answer
  const location = mode === "AI answer" && item.provider !== "Grok" ? passage?.indexOf(evidence) : -1
  async function copy() {
    try {
      await navigator.clipboard.writeText(answer)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { toast.error("Clipboard unavailable. Select the text to copy it.") }
  }
  return <article>
    <div className="question">{question}</div>
    <div className="response">
      <div className="answer-head"><Sparkles size={17}/>DocuMind <span className="badge">{item.provider ? item.provider + " · " : ""}{mode}</span>
        <button className="icon" aria-label="Copy answer" onClick={copy}>{copied ? <Check size={16}/> : <Copy size={16}/>}</button></div>
      {item.grokFallback && <p className="warning">Grok is unavailable. DocuMind used its backup instead.</p>}
      {fallback && <p className="warning">AI is unavailable. Here are the closest passages from your files.</p>}
      <div className="answer">{answer}</div>
      {location >= 0 && answer.trim() !== passage?.trim() && <blockquote>{passage.slice(0, location)}<mark>{evidence}</mark>{passage.slice(location + evidence.length)}</blockquote>}
      {!!sources.length && <details><summary><BookOpenText size={15}/>{sources.length} {sources.length === 1 ? "source" : "sources"} · {sources[0].name} · {sources[0].label} <ChevronDown size={14}/></summary>
        {sources.map((s,i) => <div className="source" key={i}><strong>[{i+1}] {s.name} · {s.label}</strong><p>{s.text}</p></div>)}
      </details>}
    </div>
  </article>
}

function download(replies: Reply[]) {
  const text = replies.map(r => "## " + r.question + "\n\n" + r.answer + "\n\n" +
    r.sources.map((s, i) => "[" + (i + 1) + "] " + s.name + " · " + s.label + "\n\n> " + s.text).join("\n\n")).join("\n\n")
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob([text], {type:"text/markdown"}))
  link.download = "DocuMind-chat.md"
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function ChatInterface() {
  const {docs, ready, scope, select, settings, configured, useGrok, useFlan, configure, replies, first, reset, pending, send, busy, pick} = useWorkspace()
  const [input, setInput] = useState("")
  const bottom = useRef<HTMLDivElement>(null)
  const chats = replies.slice(first)
  const current = docs.find(d => d.id === scope)
  const locked = !ready || !!busy
  const prompts = current?.name === sampleName ?
    ["When does the pilot launch?", "Who leads the project?", "What is the budget?", "Summarize the document"] :
    ["Summarize the key points", "What are the main risks?", "What dates are mentioned?"]
  useEffect(() => {
    bottom.current?.scrollIntoView({block:"end"})
  }, [pending, replies])
  function submit() {
    if (locked || !docs.length || !input.trim()) return
    send(input)
    setInput("")
  }
  return <div className="chat">
    <PageHeader title="Document chat"><div className="actions">
      {!!chats.length && <><button className="icon" title="Download chat" onClick={() => download(chats)}><Download size={17}/></button>
        <button className="secondary small" disabled={locked} onClick={reset}><Plus size={16}/>New chat</button></>}
      {!chats.length && <span className="badge"><span className="dot"/>{settings.local ? "Local search" : useGrok ? "Grok by xAI" : useFlan ? "FLAN-T5" : "DistilBERT"}</span>}
    </div></PageHeader>
    <div className="scroll">
      {!chats.length && !pending ? <div className="welcome">
        <div className="art" aria-hidden="true"><div/><div/><div><Sparkles size={32} strokeWidth={1.6}/></div></div>
        <h2>{docs.length ? "Ask your documents" : <>Turn documents into <em>answers.</em></>}</h2>
        <p>{docs.length ? "Ask a specific question or choose a starting point." : "Ask questions, find key points and see exactly where each answer comes from."}</p>
        {!docs.length ? <Upload/> : <>
          <div className="selection"><FileText size={18}/><span className="truncate">{current?.name || "All documents"}</span></div>
          <div className="prompts">{prompts.map(prompt => <button className="secondary" key={prompt} disabled={locked} onClick={() => send(prompt)}>{prompt}</button>)}</div></>}
      </div> : <div className="thread" aria-live="polite">
        {chats.map(r => <Exchange key={r.time} item={r}/>)}
        {pending && <><div className="question">{pending}</div><p className="waiting"><LoaderCircle className="spin" size={18}/>{busy}…</p></>}
        <div ref={bottom}/>
      </div>}
    </div>
    <div className="composer">
      <div className="input">
        <textarea value={input} rows={2} maxLength={600} aria-label="Question"
          placeholder={docs.length ? "Ask a question about your documents…" : "Add a document to ask a question…"}
          disabled={!ready || !docs.length} onChange={e => setInput(e.target.value)}
          onKeyDown={e => {if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault();submit() }}}/>
        <div className="row"><div className="actions grow">
          <button className="icon" title="Add a document" disabled={locked} onClick={pick}><Paperclip size={18}/></button>
          {!!docs.length && <select value={scope} aria-label="Search in" disabled={locked} onChange={e => select(e.target.value)}>
            <option value="">All documents</option>{docs.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>}
        </div>
        <button className="primary send" aria-label="Send question" disabled={locked || !input.trim() || !docs.length} onClick={submit}><ArrowUp size={20}/></button></div>
      </div>
      {configured && !settings.local && <label className="grok-switch">
        <input type="checkbox" checked={useGrok} disabled={locked} onChange={e => configure({...settings, grok:e.target.checked, generate:!e.target.checked})}/>
        Use Grok for document answers
      </label>}
      <p>{useGrok ? "xAI receives the question, selected excerpts and the previous Grok question for follow-ups. Check the cited sources." :
        settings.local ? "Local search · Questions and document text stay on this device." :
        "AI reads your question and matching excerpts on our server. Verify answers against the source."}</p>
    </div>
  </div>
}
