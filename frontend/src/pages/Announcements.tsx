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
  const users = useQuery({ queryKey: ["announcement-recipients"], queryFn: () => api<any[]>("/announcements/recipients") });
  const capabilities = useQuery({ queryKey: ["announcement-capabilities"], queryFn: () => api<any>("/announcements/capabilities") });
  const announcements = useQuery({ queryKey: ["announcements"], queryFn: () => api<any[]>("/announcements") });
  const permissions = useQuery({ queryKey: ["announcement-permissions"], queryFn: () => api<any[]>("/announcements/permissions"), enabled: !!me && ["CORE","DEPUTY_CORE"].includes(me.role) });
  const [memberSearch,setMemberSearch] = useState("");
  const [permissionUser,setPermissionUser] = useState("");
  const [permissionFlags,setPermissionFlags] = useState({can_department:false,can_vertical:false,can_individual:false,manage_all:false});
  const grant = useMutation({mutationFn:()=>api(`/announcements/permissions/${permissionUser}`,"PUT",permissionFlags),onSuccess:()=>qc.invalidateQueries({queryKey:["announcement-permissions"]})});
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
  if (!me || (!capabilities.data?.manage_all && !capabilities.data?.can_department && !capabilities.data?.can_vertical && !capabilities.data?.can_individual)) return <main className="page"><h1>Announcements</h1><p className="mu">You do not currently have announcement publishing access.</p></main>;
  const members=users.data||[];
  return <main className="page">
    <header className="page-head"><div><p className="eyebrow">DEPARTMENT COMMUNICATION</p><h1>Announcements</h1><p className="mu">Send an update to the whole department, one vertical or selected members.</p></div></header>
    <section className="panel" style={{padding:20}}>
      <h2 style={{marginTop:0}}>Create announcement</h2>
      <form className="card-form" onSubmit={e=>{e.preventDefault();create.mutate();}}>
        <label>Title<input required minLength={3} maxLength={200} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Reporting instructions for tomorrow"/></label>
        <label>Message<textarea required minLength={3} maxLength={4000} rows={5} value={body} onChange={e=>setBody(e.target.value)} placeholder="Write the announcement clearly…"/></label>
        <label>Send to<select value={audience} onChange={e=>setAudience(e.target.value)}>{(capabilities.data?.manage_all||capabilities.data?.can_department)&&<option value="DEPARTMENT">Entire department</option>}{(capabilities.data?.manage_all||capabilities.data?.can_vertical)&&<option value="VERTICAL">Specific vertical</option>}{(capabilities.data?.manage_all||capabilities.data?.can_individual)&&<option value="INDIVIDUALS">Selected individuals</option>}</select></label>
        {audience==="VERTICAL" && <label>Vertical<select required value={verticalId} onChange={e=>setVerticalId(e.target.value)}><option value="">Choose vertical</option>{(verticals.data||[]).map((v:any)=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>}
        {audience==="INDIVIDUALS" && <div className="recipient-picker" style={{border:"1px solid var(--line, #d8dce3)",borderRadius:12,padding:14}}>
          <div className="row-between" style={{gap:12,flexWrap:"wrap"}}><b>Select recipients</b><span className="badge">{userIds.length} selected</span></div>
          <input aria-label="Search members" placeholder="Search by name or role…" value={memberSearch} onChange={e=>setMemberSearch(e.target.value)} style={{width:"100%",margin:"10px 0"}} />
          <div className="row-between" style={{gap:10,marginBottom:10}}><button type="button" className="btn secondary" onClick={()=>setUserIds(members.filter((u:any)=>`${u.name} ${u.role}`.toLowerCase().includes(memberSearch.toLowerCase())).map((u:any)=>u.id))}>Select all shown</button><button type="button" className="btn secondary" onClick={()=>setUserIds([])}>Clear selection</button></div>
          <div style={{maxHeight:300,overflowY:"auto",display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:8}}>
            {members.filter((u:any)=>`${u.name} ${u.role}`.toLowerCase().includes(memberSearch.toLowerCase())).map((u:any)=><label key={u.id} style={{display:"flex",alignItems:"center",gap:10,padding:"9px 10px",border:"1px solid var(--line, #e2e5e9)",borderRadius:9,cursor:"pointer"}}><input type="checkbox" checked={userIds.includes(u.id)} onChange={e=>setUserIds(old=>e.target.checked?[...old,u.id]:old.filter(id=>id!==u.id))} style={{width:18,height:18,flexShrink:0}}/><span>{u.name}<small className="mu" style={{display:"block"}}>{u.role}</small></span></label>)}
          </div>
        </div>}
        <label>Priority<select value={priority} onChange={e=>setPriority(e.target.value)}><option value="NORMAL">Normal</option><option value="HIGH">Important</option><option value="CRITICAL">Urgent</option><option value="LOW">Low</option></select></label>
        <label>Schedule for later (optional)<input type="datetime-local" value={scheduledAt} onChange={e=>setScheduledAt(e.target.value)}/></label>
        <div className="btns"><button className="btn" disabled={create.isPending || (audience==="VERTICAL"&&!verticalId) || (audience==="INDIVIDUALS"&&!userIds.length)}>{create.isPending?"Sending…":scheduledAt?"Schedule announcement":"Publish announcement"}</button></div>
      </form>
      <Err e={create.error}/>
      {create.data && <p className="mu">Announcement saved. {scheduledAt?"It will be published at the scheduled time.":`${(create.data as any).notified_count} members notified.`}</p>}
    </section>
    {(me.role==="CORE"||me.role==="DEPUTY_CORE") && <section className="panel" style={{padding:20,marginTop:18}}>
      <h2 style={{marginTop:0}}>Announcement access hierarchy</h2><p className="mu small">Delegate exactly what another member can publish. Core and Deputy Core retain full access.</p>
      <label>Choose a member<select value={permissionUser} onChange={e=>{setPermissionUser(e.target.value);const p=(permissions.data||[]).find((x:any)=>x.user_id===e.target.value);setPermissionFlags({can_department:!!p?.can_department,can_vertical:!!p?.can_vertical,can_individual:!!p?.can_individual,manage_all:!!p?.manage_all});}}><option value="">Select member</option>{members.filter((u:any)=>!['CORE','DEPUTY_CORE'].includes(u.role)).map((u:any)=><option key={u.id} value={u.id}>{u.name} · {u.role}</option>)}</select></label>
      {permissionUser && <div style={{display:"grid",gap:10,marginTop:12}}>
        {([['can_department','Publish to entire department'],['can_vertical','Publish to selected verticals'],['can_individual','Publish to selected individuals'],['manage_all','Full announcement access (manage and view all announcements)']] as const).map(([key,label])=><label key={key} style={{display:"flex",alignItems:"center",gap:10}}><input type="checkbox" checked={permissionFlags[key]} onChange={e=>setPermissionFlags(v=>({...v,[key]:e.target.checked,...(key==='manage_all'&&e.target.checked?{can_department:true,can_vertical:true,can_individual:true}:{})}))} style={{width:18,height:18}}/>{label}</label>)}
        <div className="btns"><button type="button" className="btn" disabled={grant.isPending} onClick={()=>grant.mutate()}>Save announcement access</button><button type="button" className="btn secondary" onClick={()=>api(`/announcements/permissions/${permissionUser}`,"DELETE").then(()=>{setPermissionFlags({can_department:false,can_vertical:false,can_individual:false,manage_all:false});qc.invalidateQueries({queryKey:["announcement-permissions"]});})}>Revoke access</button></div><Err e={grant.error}/>
      </div>}
    </section>}
    <div className="section-head"><div><h2>Announcement history</h2><p className="mu small">Recent announcements and scheduled messages.</p></div></div>
    {announcements.isLoading?<div className="panel">Loading…</div>:announcements.isError?<Err e={announcements.error}/>:!announcements.data?.length?<Empty t="No announcements yet." icon="bell"/>:<div className="announcement-history-list">{announcements.data.map((a:any)=><article className="announcement-history-card" key={a.id}><div className="announcement-history-top"><div><span className="announcement-audience">{String(a.audience||"DEPARTMENT").replaceAll("_"," ")}</span><h3>{a.title}</h3></div><span className={`announcement-priority ${String(a.priority||"NORMAL").toLowerCase()}`}>{a.priority||"NORMAL"}</span></div><p>{a.body}</p><footer>{a.published_at?`Published ${new Date(a.published_at).toLocaleString()}`:`Scheduled ${new Date(a.scheduled_at).toLocaleString()}`}</footer></article>)}</div>}
  </main>;
}
