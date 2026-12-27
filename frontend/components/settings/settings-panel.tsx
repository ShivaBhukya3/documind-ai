"use client"
import { useWorkspace } from "@/components/workspace"
import { PageHeader } from "@/components/layout/sidebar"
import { defaults } from "@/lib/search"

export function SettingsPanel() {
  const {settings, configure, ready, busy, replies, clear, temporary} = useWorkspace()
  const locked = !ready || !!busy
  return <><PageHeader title="Settings"/><div className="page">
    <h2>Workspace preferences</h2><p>{temporary ? "Storage unavailable." : "Changes save automatically in this browser."}</p>
    <div className="panel section">
      <h3>Answer mode</h3>
      {["AI answers", "Local search"].map((label,i) => <label className="choice" key={label}>
        <input type="radio" name="mode" checked={settings.local === !!i} disabled={locked} onChange={() => configure({...settings, local: !!i})}/>
        <span><strong>{label}</strong><span className="detail">{i ? "Find relevant passages on this device without sending document text to a server." :
          "DistilBERT extracts a short answer from your text. Only your question and matching excerpts go to the DocuMind server. Best for factual questions in English."}</span></span>
      </label>)}
      <div className="row separated"><label htmlFor="count">Maximum source passages</label>
        <select id="count" value={settings.count} disabled={locked} onChange={e => configure({...settings, count:Number(e.target.value)})}>
          {[1,2,3,4,5].map(n => <option key={n}>{n}</option>)}</select></div>
      <p>Summaries select key sentences on this device in either mode.</p>
    </div>
    <div className="panel"><strong>History and storage</strong><p>Extracted text and up to 200 recent answers are stored in this browser profile. Anyone using this profile can read them. Removing a file also removes related answers.</p>
      <div className="actions separated"><button className="secondary" disabled={locked} onClick={() => configure(defaults)}>Restore defaults</button>
        <button className="secondary danger" disabled={locked || !replies.length} onClick={clear}>Clear history</button></div>
    </div>
  </div></>
}
