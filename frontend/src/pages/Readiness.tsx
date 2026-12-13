import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { useMe } from "../me";
import { Err, Chip } from "../ui";

const names: Record<string,string> = { RULEBOOK:"Rulebook approved", FAQ:"FAQs ready", REQUIREMENTS:"Requirements closed", MULTIMEDIA:"Creative assets received", VENUE:"Venue confirmed", REFEREE:"Officials confirmed", REGISTRATION:"Registration checked", DATA_SUBMISSION:"Final data submitted" };
const CAN_AUTHOR = ["CORE","DEPUTY_CORE","SUPER_COORDINATOR"];
type Check = { id:string; kind:string; title:string; description?:string|null; custom:boolean; completed:boolean; completed_at?:string|null };
type Readiness = { score:number; completed:number; total:number; milestones:Check[] };
export default function Readiness(){
 const qc=useQueryClient(), me=useMe(); const [chosen,setChosen]=useState(""); const [title,setTitle]=useState(""); const [description,setDescription]=useState("");
 const ev=useQuery({queryKey:["events"],queryFn:()=>api<any[]>("/events")}); const id=chosen||ev.data?.[0]?.id||"";
 const r=useQuery({queryKey:["readiness",id],queryFn:()=>api<Readiness>(`/events/${id}/readiness`),enabled:!!id});
 const allReadiness=useQueries({queries:(ev.data||[]).map((event:any)=>({queryKey:["readiness",event.id],queryFn:()=>api<Readiness>(`/events/${event.id}/readiness`),enabled:!!event.id}))});
 const tasks=useQuery({queryKey:["tasks"],queryFn:()=>api<any[]>("/tasks?limit=200")});
 const taskRows=tasks.data||[];
 const openTasks=taskRows.filter(t=>!["DONE","CANCELLED"].includes(t.status));
 const overdueTasks=openTasks.filter(t=>t.deadline&&new Date(t.deadline).getTime()<Date.now());
 const refresh=()=>qc.invalidateQueries({queryKey:["readiness",id]});
 const create=useMutation({mutationFn:()=>api(`/events/${id}/readiness/checks`,"POST",{title:title.trim(),description:description.trim()||null}),onSuccess:()=>{setTitle("");setDescription("");refresh();}});
 const edit=useMutation({mutationFn:({check,completed}:{check:Check;completed:boolean})=>api(`/events/${id}/readiness/checks/${check.id}`,"PATCH",{completed}),onSuccess:refresh});
 const remove=useMutation({mutationFn:(check:Check)=>api(`/events/${id}/readiness/checks/${check.id}`,"DELETE"),onSuccess:refresh});
 const fixed=useMutation({mutationFn:(kind:string)=>api(`/events/${id}/milestones/${kind}/complete`,"POST"),onSuccess:refresh});
 const canAuthor=CAN_AUTHOR.includes(me?.role);
 return <section className="workspace readiness-page"><div className="page-head"><div><div className="eyebrow">EVENT CONTROL</div><h1>Readiness</h1><p>Track standard checkpoints and build the event-specific checklist.</p></div></div>
 <div className="readiness-select"><label>Event</label><select value={id} onChange={e=>setChosen(e.target.value)}>{ev.data?.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
 {!ev.isLoading&&!ev.isError&&(ev.data||[]).length>0&&<div className="readiness-overview">
 <div className="readiness-overview-head"><div><h2>Department readiness overview</h2><p>All events at a glance. Select an event card to open its detailed checkpoints below.</p></div><div className="readiness-overview-stats"><span><b>{allReadiness.filter(q=>q.data?.score===100).length}</b> fully ready</span><span><b>{overdueTasks.length}</b> overdue tasks</span></div></div>
 <div className="readiness-overview-grid">{(ev.data||[]).map((event:any,i:number)=>{const q=allReadiness[i],d=q.data;return <button type="button" className={`readiness-event-card ${id===event.id?"active":""}`} key={event.id} onClick={()=>setChosen(event.id)}><div className="readiness-event-card-top"><b>{event.name}</b><span>{d?`${d.score}%`:q.isError?"Unavailable":"Loading…"}</span></div><div className="readiness-mini-track"><span style={{width:`${d?.score||0}%`}}/></div><small>{d?`${d.completed}/${d.total} checkpoints complete`:q.isError?"Readiness could not be fetched":"Fetching checkpoints"}</small></button>})}</div>
 <div className="readiness-task-strip"><div><b>Task pulse</b><small>{openTasks.length} active · {overdueTasks.length} overdue · {taskRows.filter(t=>t.status==="DONE").length} completed</small></div><span className="spacer"/><button className="btn-quiet" onClick={()=>window.location.href="/tasks"}>Open task board →</button></div>
 {overdueTasks.slice(0,4).length>0&&<div className="readiness-overdue"><b>Needs attention</b>{overdueTasks.slice(0,4).map(t=><div key={t.id}><span>{t.title}</span><small>{t.event_id?(ev.data||[]).find((e:any)=>e.id===t.event_id)?.name||"Event task":"Department-wide"} · overdue</small></div>)}</div>}
 </div>}
 {ev.isLoading&&<p className="mu">Loading event list…</p>}{ev.isError&&<div className="readiness-error"><Err e={ev.error}/><p>Could not load events. Check API health, authentication and deployment logs.</p><button className="btn-quiet" onClick={()=>ev.refetch()}>Retry event list</button></div>}
 {!ev.isLoading&&!ev.isError&&(ev.data||[]).length===0&&<div className="empty-state"><b>No events yet</b><p>Create or import an event before tracking readiness.</p></div>}
 {r.isLoading&&!!id&&<p className="mu">Loading readiness checkpoints…</p>}{r.isError&&<div className="readiness-error"><Err e={r.error}/><p>Readiness request failed. Use the request reference in server logs to diagnose the backend error.</p><button className="btn-quiet" onClick={()=>r.refetch()}>Retry readiness</button></div>}
 {r.data&&<><div className="readiness-hero"><div><span>Overall readiness</span><strong>{r.data.score}<small>%</small></strong><p>{r.data.completed} of {r.data.total} checklist items signed off</p></div><div className="readiness-ring" style={{background:`conic-gradient(#4f91e8 ${r.data.score*3.6}deg,#dce5ef 0deg)`}}><div>{r.data.score}%</div></div></div>
 {canAuthor&&<form className="readiness-builder" onSubmit={e=>{e.preventDefault();if(title.trim().length>=2)create.mutate();}}><div><h2>Build this event's checklist</h2><p>Core, Deputy Core and Super Coordinators can add event-specific sign-off items.</p></div><label>Checklist item<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={220} minLength={2} placeholder="e.g. Mock trial completed and issues closed" required /></label><label>Notes <span>(optional)</span><textarea value={description} onChange={e=>setDescription(e.target.value)} maxLength={2000} rows={2} placeholder="What should be verified before signing off?" /></label><button className="btn" disabled={create.isPending||title.trim().length<2}>{create.isPending?"Adding…":"Add checklist item"}</button>{create.isError&&<p className="form-hint"><Err e={create.error}/></p>}</form>}
 <div className="milestone-list">{r.data.milestones.map((m,i)=><div className={`milestone ${m.completed?"complete":""}`} key={m.id}><div className="milestone-index">{m.completed?"✓":String(i+1).padStart(2,"0")}</div><div className="readiness-item-copy"><b>{m.custom?m.title:(names[m.kind]||m.title)}</b>{m.description&&<p>{m.description}</p>}<p>{m.completed?`Signed off ${m.completed_at?new Date(m.completed_at).toLocaleString():""}`:"Awaiting confirmation"}{m.custom?" · Custom item":" · Standard checkpoint"}</p></div><span className="spacer"/><Chip v={m.completed?"COMPLETE":"PENDING"}/>{m.custom?<><button className="btn-quiet" disabled={!canAuthor||edit.isPending} onClick={()=>edit.mutate({check:m,completed:!m.completed})}>{m.completed?"Reopen":"Sign off"}</button>{canAuthor&&<button className="btn-quiet danger" disabled={remove.isPending} onClick={()=>{if(confirm(`Delete checklist item “${m.title}”?`))remove.mutate(m);}}>Delete</button>}</>:!m.completed&&<button className="btn-quiet" disabled={fixed.isPending} onClick={()=>fixed.mutate(m.kind)}>Mark complete</button>}</div>)}</div>
 {(edit.isError||remove.isError||fixed.isError)&&<div className="readiness-error"><Err e={edit.error||remove.error||fixed.error}/></div>}</>}
 <p className="readiness-note">A sign-off is accountable. Confirm the work is actually complete before marking it done. Custom items contribute equally to the event's readiness score.</p></section>
}
