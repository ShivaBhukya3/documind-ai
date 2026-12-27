"use client"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ArrowUpRight, ChartNoAxesCombined, Files, FileText, HardDrive, MessageSquareText, Plus, Settings2, Sparkles } from "lucide-react"
import { useWorkspace } from "@/components/workspace"

const pages = [
  {label:"Chat", href:"/chat", Icon:MessageSquareText}, {label:"Documents", href:"/documents", Icon:Files},
  {label:"Analytics", href:"/analytics", Icon:ChartNoAxesCombined}, {label:"Settings", href:"/settings", Icon:Settings2},
]
export function Sidebar() {
  const path = usePathname()
  const router = useRouter()
  const {docs, scope, select, ready, busy, pick, temporary} = useWorkspace()
  return <aside>
    <Link className="brand" href="/chat"><span className="logo"><Sparkles size={21}/></span>DocuMind <span>AI</span></Link>
    <nav>{pages.map(({href,label,Icon}) =>
      <Link href={href} key={href} aria-current={path === href ? "page" : undefined}>
        <Icon size={18}/>{label}{href === "/documents" && !!docs.length && <b>{docs.length}</b>}
      </Link>)}</nav>
    <section className="shortcuts">
      <div className="row"><h3>Recent files</h3>
        <button className="icon" title="Add documents" disabled={!ready || !!busy} onClick={pick}><Plus size={16}/></button>
      </div>
      {docs.slice(0,5).map(d => <button className={scope === d.id ? "shortcut current" : "shortcut"} key={d.id}
        disabled={!!busy} title={d.name} onClick={() => {select(d.id); router.push("/chat")}}>
        <FileText size={15}/><span className="truncate">{d.name}</span></button>)}
      {!docs.length && <p>Your documents will appear here.</p>}
      {docs.length > 5 && <Link className="shortcut" href="/documents">View all <ArrowUpRight size={14}/></Link>}
    </section>
    <div className="storage"><HardDrive size={16}/>{temporary ? "Temporary session" : "Saved in this browser"}</div>
  </aside>
}

export function PageHeader({title,children}: {title:string;children?: React.ReactNode}) {
  const {temporary} = useWorkspace()
  return <><header><h1>{title}</h1>{children}</header>
    {temporary && <div role="alert" className="warning">Temporary session. Changes may be lost on refresh.</div>}</>
}
