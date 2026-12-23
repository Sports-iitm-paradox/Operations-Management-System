import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { Err, Empty } from "../ui";
import { useMe } from "../me";

function b64url(s: string) {
  const pad = "=".repeat((4 - s.length % 4) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}
export default function Announcements() {
  const me = useMe();
  const qc = useQueryClient();
  const verticals = useQuery({ queryKey: ["verticals"], queryFn: () => api<any[]>("/verticals") });
  const users = useQuery({ queryKey: ["users"], queryFn: () => api<any[]>("/users?limit=200") });
  const announcements = useQuery({ queryKey: ["announcements"], queryFn: () => api<any[]>("/announcements") });
  const [title,setTitle] = useState("");
  const [body,setBody] = useState("");
  const [audience,setAudience] = useState("DEPARTMENT");
  const [verticalId,setVerticalId] = useState("");
  const [userIds,setUserIds] = useState<string[]>([]);
  const [priority,setPriority] = useState("NORMAL");
  const [scheduledAt,setScheduledAt] = useState("");
  const create = useMutation({
    mutationFn: () => api("/announcements","POST",{title,body,audience,vertical_id:audience==="VERTICAL"?verticalId:null,user_ids:audience==="INDIVIDUALS"?userIds:[],priority,scheduled_at:scheduledAt?new Date(scheduledAt).toISOString():null}),
    onSuccess: () => { setTitle("");setBody("");setScheduledAt("");setUserIds([]);qc.invalidateQueries({queryKey:["announcements"]}); }
  });
  if (!me || !["CORE","DEPUTY_CORE"].includes(me.role)) return <main className="page"><h1>Announcements</h1><p className="mu">Only Core and Deputy Core can publish announcements.</p></main>;
  const members=users.data||[];
  return <main className="page">
    <header className="page-head"><div><p className="eyebrow">DEPARTMENT COMMUNICATION</p><h1>Announcements</h1><p className="mu">Send an update to the whole department, one vertical or selected members.</p></div></header>
    <section className="panel" style={{padding:20}}>
      <h2 style={{marginTop:0}}>Create announcement</h2>
      <form className="card-form" onSubmit={e=>{e.preventDefault();create.mutate();}}>
        <label>Title<input required minLength={3} maxLength={200} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Reporting instructions for tomorrow"/></label>
        <label>Message<textarea required minLength={3} maxLength={4000} rows={5} value={body} onChange={e=>setBody(e.target.value)} placeholder="Write the announcement clearly…"/></label>
        <label>Send to<select value={audience} onChange={e=>setAudience(e.target.value)}><option value="DEPARTMENT">Entire department</option><option value="VERTICAL">Specific vertical</option><option value="INDIVIDUALS">Selected individuals</option></select></label>
        {audience==="VERTICAL" && <label>Vertical<select required value={verticalId} onChange={e=>setVerticalId(e.target.value)}><option value="">Choose vertical</option>{(verticals.data||[]).map((v:any)=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>}
        {audience==="INDIVIDUALS" && <label>People<select multiple size={Math.min(8,Math.max(3,members.length))} value={userIds} onChange={e=>setUserIds([...e.target.selectedOptions].map(o=>o.value))}>{members.map((u:any)=><option key={u.id} value={u.id}>{u.name} · {u.role}</option>)}</select><small className="mu">Hold Ctrl (Windows) or Command (Mac) to select multiple people.</small></label>}
        <label>Priority<select value={priority} onChange={e=>setPriority(e.target.value)}><option value="NORMAL">Normal</option><option value="HIGH">Important</option><option value="CRITICAL">Urgent</option><option value="LOW">Low</option></select></label>
        <label>Schedule for later (optional)<input type="datetime-local" value={scheduledAt} onChange={e=>setScheduledAt(e.target.value)}/></label>
        <div className="btns"><button className="btn" disabled={create.isPending || (audience==="VERTICAL"&&!verticalId) || (audience==="INDIVIDUALS"&&!userIds.length)}>{create.isPending?"Sending…":scheduledAt?"Schedule announcement":"Publish announcement"}</button></div>
      </form>
      <Err e={create.error}/>
      {create.data && <p className="mu">Announcement saved. {scheduledAt?"It will be published at the scheduled time.":`${(create.data as any).notified_count} members notified.`}</p>}
    </section>
    <div className="section-head"><div><h2>Announcement history</h2><p className="mu small">Recent announcements and scheduled messages.</p></div></div>
    {announcements.isLoading?<div className="panel">Loading…</div>:announcements.isError?<Err e={announcements.error}/>:!announcements.data?.length?<Empty t="No announcements yet." icon="bell"/>:<div className="stack">{announcements.data.map((a:any)=><article className="panel" key={a.id} style={{padding:16}}><div className="row-between"><b>{a.title}</b><span className="badge">{a.priority}</span></div><p className="mu">{a.body}</p><small className="mu">{a.audience} · {a.published_at?`Published ${new Date(a.published_at).toLocaleString()}`:`Scheduled ${new Date(a.scheduled_at).toLocaleString()}`}</small></article>)}</div>}
  </main>;
}
