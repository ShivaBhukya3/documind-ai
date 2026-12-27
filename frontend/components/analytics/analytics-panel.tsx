"use client"
import { PageHeader } from "@/components/layout/sidebar"
import { useWorkspace } from "@/components/workspace"

export function AnalyticsPanel() {
  const {docs, replies} = useWorkspace()
  const metrics = [["Documents",docs.length], ["Questions", replies.length], ["AI answers", replies.filter(r => r.mode === "AI answer").length],
    ["No match",replies.filter(r => r.mode === "No match").length]]
  return <><PageHeader title="Analytics"/><div className="page">
    <h2>Workspace activity</h2><p>Based on documents and question history saved in this browser.</p>
    <div className="metrics">{metrics.map(([label, value]) => <div className="panel" key={label}>{label}<b>{value}</b></div>)}</div>
    <h3 className="section">Question history</h3>
    {!replies.length && <p>Ask a question in Chat to see the result here.</p>}
    {replies.slice().reverse().map(r => <details key={r.time} className="panel">
      <summary>{r.question}<span className="badge">{r.mode}</span></summary>
      <p>{r.answer}</p><p>{r.sources.map(s => s.name + " · " + s.label).join(", ")}</p>
      <p>{new Date(r.time).toLocaleString()} · {r.duration} ms</p>
    </details>)}
  </div></>
}
