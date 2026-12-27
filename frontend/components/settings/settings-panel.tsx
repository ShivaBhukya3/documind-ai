"use client"
import { useWorkspace } from "@/components/workspace"
import { PageHeader } from "@/components/layout/sidebar"
import { defaults } from "@/lib/search"

export function SettingsPanel() {
  const {settings, configure, configured, useGrok, useFlan, ready, busy, replies, clear, temporary} = useWorkspace()
  const locked = !ready || !!busy
  const modes = [
    {label: "FLAN-T5 · Free AI", active: useFlan, generate:true, grok:false, local:false,
      detail: "Generate short English answers and summaries on the DocuMind server. No API key or credits needed. DistilBERT supplies the evidence and works as a backup."},
    {label: "Grok by xAI", active: useGrok, generate:false, grok:true, local:false,
      detail: configured ? "Generate answers and summaries with Grok 4.7. xAI receives your question, selected excerpts and the last Grok question for follow-ups. DistilBERT is available as a backup."
        : "Grok by xAI isn’t configured on this deployment. The site owner can enable it with a server-side XAI_API_KEY."},
    {label: "DistilBERT", active: !useGrok && !useFlan && !settings.local, generate:false, grok:false, local:false,
      detail: "Extract a short answer on the DocuMind server. Only the question and matching excerpts go to DocuMind. Best for factual questions in English."},
    {label: "Local search", active: settings.local, generate:false, grok:false, local:true,
      detail: "Find relevant passages on this device without sending questions or document text to a server."},
  ]
  return <><PageHeader title="Settings"/><div className="page">
    <h2>Workspace preferences</h2><p>{temporary ? "Storage unavailable." : "Changes save automatically in this browser."}</p>
    <div className="panel section">
      <h3>Answer mode</h3>
      {modes.filter(mode => !mode.grok || configured).map(({label, active, grok, generate, local, detail}) => <label className="choice" key={label}>
        <input type="radio" name="mode" checked={active} disabled={locked || (grok && !configured)}
          onChange={() => configure({...settings, local, grok, generate})}/>
        <span><strong>{label}</strong><span className="detail">{detail}</span></span>
      </label>)}
      <div className="row separated"><label htmlFor="count">Maximum source passages</label>
        <select id="count" value={settings.count} disabled={locked} onChange={e => configure({...settings, count:Number(e.target.value)})}>
          {[1,2,3,4,5].map(n => <option key={n}>{n}</option>)}</select></div>
      <p>FLAN-T5 summarizes up to three passages. Local search and DistilBERT use key sentences for summaries.</p>
    </div>
    <div className="panel"><strong>History and storage</strong><p>Extracted text and up to 200 recent answers are stored in this browser profile. Anyone using this profile can read them. Removing a file also removes related answers.</p>
      <div className="actions separated"><button className="secondary" disabled={locked} onClick={() => configure(defaults)}>Restore defaults</button>
        <button className="secondary danger" disabled={locked || !replies.length} onClick={clear}>Clear history</button></div>
    </div>
  </div></>
}
