"use client"
import {useState} from "react"
import { ArrowUpRight, CloudUpload, FileText, FlaskConical, LoaderCircle, Search, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import {formatBytes} from "@/lib/utils"
import {useWorkspace} from "@/components/workspace"
import {PageHeader} from "@/components/layout/sidebar"

export function Upload({compact = false}: {compact?:boolean}) {
  const [over, setOver] = useState(false)
  const {ready, busy, pick, upload, sample, docs} = useWorkspace()
  return <div className={"drop" + (over ? " over" : "") + (compact ? " compact" : "")}
    onDragOver={e => {e.preventDefault(); setOver(true)}} onDragLeave={() => setOver(false)}
    onDrop={e => {e.preventDefault(); setOver(false); void upload(Array.from(e.dataTransfer.files))}}>
    {busy ? <LoaderCircle className="spin"/> : <CloudUpload size={27}/>}
    <div><strong>{busy || "Drop your documents here"}</strong>
      <p>PDF, DOCX, PPTX, TXT, CSV or MD · Up to 15 MB each</p></div>
    <div className="actions">
      <button className="primary" disabled={!ready || !!busy} onClick={pick}>Choose files</button>
      {!docs.length && <button className="secondary" disabled={!ready || !!busy} onClick={sample}>
        <FlaskConical size={16}/>Try a sample</button>}
    </div>
  </div>
}

export function DocumentManager() {
  const {docs, ready, select, busy, remove} = useWorkspace()
  const [query, setQuery] = useState("")
  const router = useRouter()
  const visible = docs.filter(d => d.name.toLowerCase().includes(query.toLowerCase()))
  return <><PageHeader title="Documents"><span className="badge">{docs.length} / 20 files</span></PageHeader>
    <div className="page">
      <h2>Document library</h2><p>Extracted text stays in this browser. Keep your original files for other devices.</p>
      <Upload compact/>
      {!!docs.length && <div className="row section"><h3>Your files</h3>
        <label className="search"><Search size={16}/><input aria-label="Search files" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search files"/></label></div>}
      {ready && !visible.length && <p>{docs.length ? "No matching files." : "Add a document to start asking questions."}</p>}
      {visible.map(d => <div className="panel file" key={d.id}>
        <FileText className="violet" size={23}/>
        <div className="grow"><strong>{d.name}</strong><p>{formatBytes(d.size)} · {d.parts.length} passages · {new Date(d.added).toLocaleDateString()}</p></div>
        <button className="secondary" disabled={!!busy} onClick={() => {select(d.id);router.push("/chat")}}>Chat <ArrowUpRight size={15}/></button>
        <button className="icon danger" disabled={!!busy} aria-label={"Remove " + d.name} onClick={() => remove(d)}><Trash2 size={16}/></button>
      </div>)}
    </div></>
}
