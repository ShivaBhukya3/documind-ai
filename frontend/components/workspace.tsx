"use client"
import { createContext, useContext, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { accept, parseFile, sampleName, sampleText, type Doc } from "@/lib/documents"
import { ask, defaults, type Options } from "@/lib/search"
import { readWorkspace, writeWorkspace, type Workspace } from "@/lib/storage"

const initial: Workspace = {docs: [], replies: [], scope: "", settings: defaults, first: 0}
type Actions = {
  configured: boolean; useGrok: boolean; useFlan: boolean; ready: boolean; busy: string; temporary: boolean; pending: string
  pick: () => void; sample: () => void; upload: (files: File[]) => Promise<void>
  remove: (doc: Doc) => void; select: (id: string) => void; send: (text: string) => void
  reset: () => void; clear: () => void; configure: (settings: Options) => void
}
const Context = createContext<(Workspace & Actions) | null>(null)
export function useWorkspace() {
  const value = useContext(Context)
  if (!value) throw new Error("Missing workspace")
  return value
}
export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState(initial)
  const [configured, setConfigured] = useState(false)
  const [ready, setReady] = useState(false)
  const [temporary, setTemporary] = useState(false)
  const [busy, setBusy] = useState("")
  const [pending, setPending] = useState("")
  const file = useRef<HTMLInputElement>(null)
  const {docs, scope, replies, settings} = data

  // Workspaces saved before FLAN-T5 may have an implicit Grok preference.
  // Only an explicit selection in the current UI may use the external provider.
  const useGrok = configured && settings.grok === true && settings.generate === false && !settings.local
  const useFlan = !settings.local && !useGrok && (settings.generate !== false || !!settings.grok)
  useEffect(() => {
    let alive = true
    fetch("/api/grok", {cache: "no-store"})
      .then(r => r.ok ? r.json() : null)
      .then(status => { if (alive) setConfigured(status?.configured === true) })
      .catch(() => { /* Service discovery must not block the local workspace. */ })
    readWorkspace().then(stored => {
      if (alive && stored) setData(stored)
    }).catch(() => { if (alive) setTemporary(true) })
      .finally(() => { if (alive) setReady(true) })
    return () => { alive = false }
  }, [])

  function update(patch: Partial<Workspace>) {
    if (!ready || busy) return
    const next = {...data, ...patch}
    setData(next)
    writeWorkspace(next).then(() => setTemporary(false)).catch(() => {
      setTemporary(true)
      toast.error("Storage unavailable. Changes may be lost on refresh.")
    })
  }
  function select(id: string) {
    if (id !== scope) update({scope: id, first: replies.length})
  }
  async function upload(files: File[]) {
    if (busy || !ready || !files.length) return
    const added: Doc[] = []
    try {
      for (const f of files) {
        if (docs.length + added.length >= 20) { toast.error("This workspace holds up to 20 files."); break }
        if ([...docs, ...added].some(d => d.name === f.name)) {
          toast.error(f.name + " already exists. Rename the new file or remove the original.")
          continue
        }
        setBusy("Reading " + f.name)
        try { added.push(await parseFile(f)) }
        catch (err) { toast.error(f.name + " · " + (err instanceof Error ? err.message : "Couldn’t read this document.")) }
      }
      if (added.length) {
        update({docs: [...added, ...docs], scope: added.length === 1 ? added[0].id : "", first: replies.length})
        toast.success(added.length === 1 ? "Ready to ask questions" : added.length + " documents ready")
      }
    } finally { setBusy("") }
  }
  async function send(text: string) {
    const question = text.trim()
    if (!ready || busy || !question || !docs.length) return
    setPending(question)
    setBusy(settings.local ? "Searching passages" : useGrok ? "Asking Grok" : "Reading your sources")
    try {
      const result = await ask(docs.filter(d => !scope || d.id === scope), question, {...settings, grok: useGrok, generate: useFlan}, scope,
        replies.length > data.first ? replies.at(-1) : undefined)
      update({replies: [...replies, result].slice(-200), first: Math.max(0, data.first - (replies.length >= 200 ? 1 : 0))})
    } catch { toast.error("Couldn’t search this document. Try a shorter question.") }
    finally { setBusy(""); setPending("") }
  }
  function remove(doc: Doc) {
    if (!confirm("Remove “" + doc.name + "” and its related questions from this browser?")) return
    const keep = replies.filter(r => r.scope !== doc.id && !r.sources.some(s => s.docId === doc.id))
    update({docs: docs.filter(d => d.id !== doc.id), scope: scope === doc.id ? "" : scope, replies: keep, first: keep.length})
  }
  return <Context.Provider value={{
    ...data, configured, useGrok, useFlan, ready, temporary, busy, pending, send, select, upload, remove,
    pick: () => file.current?.click(),
    sample: () => {
      const existing = docs.find(d => d.name === sampleName)
      if (existing) select(existing.id)
      else void upload([new File([sampleText], sampleName, {type: "text/plain"})])
    },
    reset: () => update({first: replies.length}),
    clear: () => { if (confirm("Delete all saved questions and answers on this browser?")) update({replies: [], first: 0}) },
    configure: settings => update({settings}),
  }}>
    <input hidden aria-label="Choose documents" type="file" accept={accept} multiple ref={file} onChange={e => {
      void upload(Array.from(e.target.files || [])); e.target.value = ""
    }} />
    {children}
  </Context.Provider>
}
