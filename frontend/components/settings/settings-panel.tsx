"use client"
import { useWorkspace } from "@/components/workspace"
import { PageHeader } from "@/components/layout/sidebar"
import { defaults } from "@/lib/search"

export function SettingsPanel() {
  const {settings, configure, configured, useGroq, ready, busy, replies, clear, temporary} = useWorkspace()
  const locked = !ready || !!busy
  const modes = [
    {label: "Groq AI", active: useGroq, groq:true, local:false,
      detail: configured ? "Generate answers and summaries with GPT-OSS 20B. Groq receives your question, selected excerpts and the last Groq question for follow-ups. DistilBERT is available as a backup."
        : "Groq isn’t configured on this deployment. The site owner can enable it with a server-side GROQ_API_KEY."},
    {label: "DistilBERT", active: !useGroq && !settings.local, groq:false, local:false,
      detail: "Extract a short answer on the DocuMind server. Only the question and matching excerpts go to DocuMind. Best for factual questions in English."},
    {label: "Local search", active: settings.local, groq:false, local:true,
      detail: "Find relevant passages on this device without sending questions or document text to a server."},
  ]
  return <><PageHeader title="Settings"/><div className="page">
    <h2>Workspace preferences</h2><p>{temporary ? "Storage unavailable." : "Changes save automatically in this browser."}</p>
    <div className="panel section">
      <h3>Answer mode</h3>
      {modes.map(({label, active, groq, local, detail}) => <label className="choice" key={label}>
        <input type="radio" name="mode" checked={active} disabled={locked || (groq && !configured)}
          onChange={() => configure({...settings, local, groq})}/>
        <span><strong>{label}</strong><span className="detail">{detail}</span></span>
      </label>)}
      <div className="row separated"><label htmlFor="count">Maximum source passages</label>
        <select id="count" value={settings.count} disabled={locked} onChange={e => configure({...settings, count:Number(e.target.value)})}>
          {[1,2,3,4,5].map(n => <option key={n}>{n}</option>)}</select></div>
      <p>Without Groq, summaries select key sentences on this device.</p>
    </div>
    <div className="panel"><strong>History and storage</strong><p>Extracted text and up to 200 recent answers are stored in this browser profile. Anyone using this profile can read them. Removing a file also removes related answers.</p>
      <div className="actions separated"><button className="secondary" disabled={locked} onClick={() => configure({...defaults, groq: configured})}>Restore defaults</button>
        <button className="secondary danger" disabled={locked || !replies.length} onClick={clear}>Clear history</button></div>
    </div>
  </div></>
}
