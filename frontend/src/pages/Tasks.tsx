import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { useMe } from "../me";
import { Err, Empty, Field, Sheet, Chip, fmtDT } from "../ui";


const humanize = (v:any) => {
 if (v == null || v === "") return "Not set";
 if (typeof v === "boolean") return v ? "Yes" : "No";
 if (typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(v)) return v;
 if (typeof v === "string") return v.replace(/_/g," ").toLowerCase().replace(/\b\w/g,(c)=>c.toUpperCase());
 return String(v);
};
const auditAction = (action:string) => ({
 "task.create":"Task created",
 "task.update":"Task details edited",
 "task.status":"Status changed",
 "task.assign":"Task reassigned",
 "task.delete":"Task deleted",
 "task.comment":"Progress update added",
}[action] || action.replace(/^task\./,"").replace(/[._]/g," ").replace(/\b\w/g,(c)=>c.toUpperCase()));
const auditSummary = (h:any, users:any[]) => {
 const a=h.after||{}, b=h.before||{};
 const person=(id:any)=>users.find((u:any)=>u.id===id)?.name||users.find((u:any)=>u.id===id)?.full_name||humanize(id);
 if (h.action==="task.status") return `Status: ${humanize(a.status||b.status)}`;
 if (h.action==="task.create") {
  const parts=[a.priority&&`Priority: ${humanize(a.priority)}`,a.assigned_to&&`Assigned to: ${person(a.assigned_to)}`,a.deadline&&`Deadline: ${fmtDT(a.deadline)}`].filter(Boolean);
  return parts.length?parts.join(" · "):"Task was added to the system.";
 }
 const keys=Object.keys(a);
 if (!keys.length) return "Activity recorded.";
 return keys.map(k=>{
  const label=({assigned_to:"Assignee",priority:"Priority",deadline:"Deadline",title:"Title",description:"Description",status:"Status",event_id:"Event",vertical_id:"Vertical"} as any)[k]||humanize(k);
  const val=k==="assigned_to"?person(a[k]):k==="deadline"?fmtDT(a[k]):humanize(a[k]);
  const old=b[k]!==undefined?` (was ${k==="assigned_to"?person(b[k]):humanize(b[k])})`:"";
  return `${label}: ${val}${old}`;
 }).join(" · ");
};

const STATUSES = ["OPEN","IN_PROGRESS","BLOCKED","DONE","CANCELLED"];
const PRIORITIES = ["LOW","MEDIUM","HIGH","CRITICAL"];
const blank = {title:"",description:"",event_id:"",vertical_id:"",assigned_to:"",priority:"MEDIUM",deadline:""};
export default function Tasks(){
 const qc=useQueryClient(); const me=useMe(); const [scope,setScope]=useState("MINE"); const [editing,setEditing]=useState<any|null>(null); const [form,setForm]=useState<any>(blank); const [filter,setFilter]=useState("ALL"); const [detail,setDetail]=useState<any|null>(null); const [comment,setComment]=useState(""); const [dependency,setDependency]=useState(""); const [showTemplate,setShowTemplate]=useState(false); const [templateName,setTemplateName]=useState(""); const [recurrenceDays,setRecurrenceDays]=useState("7"); const [recurrenceTemplate,setRecurrenceTemplate]=useState(""); const [recurrenceAssignee,setRecurrenceAssignee]=useState(""); const [recurrenceDate,setRecurrenceDate]=useState("");
 const tasks=useQuery({queryKey:["tasks"],queryFn:()=>api<any[]>("/tasks?limit=200")});
 const events=useQuery({queryKey:["events"],queryFn:()=>api<any[]>("/events")});
 const verticals=useQuery({queryKey:["verticals"],queryFn:()=>api<any[]>("/verticals")});
 const users=useQuery({queryKey:["users","task-assignees"],queryFn:()=>api<any[]>("/users?limit=200")});
 const workload=useQuery({queryKey:["task-workload"],queryFn:()=>api<any[]>("/task-workload"),enabled:["CORE","DEPUTY_CORE","SUPER_COORDINATOR"].includes(me?.role||"")});
 const templates=useQuery({queryKey:["task-templates"],queryFn:()=>api<any[]>("/task-templates")});
 const verticalWorkload=useQuery({queryKey:["task-vertical-workload"],queryFn:()=>api<any[]>("/task-workload/verticals"),enabled:["CORE","DEPUTY_CORE","SUPER_COORDINATOR"].includes(me?.role||"")});
 const recurrences=useQuery({queryKey:["task-recurrences"],queryFn:()=>api<any[]>("/task-recurrences"),enabled:["CORE","DEPUTY_CORE","SUPER_COORDINATOR"].includes(me?.role||"")});
 const history=useQuery({queryKey:["task-history",detail?.id],queryFn:()=>api<any[]>(`/tasks/${detail.id}/history`),enabled:!!detail?.id});
 const comments=useQuery({queryKey:["task-comments",detail?.id],queryFn:()=>api<any[]>(`/tasks/${detail.id}/comments`),enabled:!!detail?.id});
 const deps=useQuery({queryKey:["task-dependencies",detail?.id],queryFn:()=>api<string[]>(`/tasks/${detail.id}/dependencies`),enabled:!!detail?.id});
 const addComment=useMutation({mutationFn:()=>api(`/tasks/${detail.id}/comments`,"POST",{comment:comment.trim()}),onSuccess:()=>{setComment("");qc.invalidateQueries({queryKey:["task-comments",detail.id]});}});
 const addDependency=useMutation({mutationFn:()=>api(`/tasks/${detail.id}/dependencies`,"POST",{depends_on_task_id:dependency}),onSuccess:()=>{setDependency("");qc.invalidateQueries({queryKey:["task-dependencies",detail.id]});}});
 const saveTemplate=useMutation({mutationFn:()=>api("/task-templates","POST",{name:templateName.trim(),title:form.title,description:form.description,priority:form.priority,event_id:form.event_id||null,vertical_id:form.vertical_id||null}),onSuccess:()=>{setShowTemplate(false);setTemplateName("");qc.invalidateQueries({queryKey:["task-templates"]});}});
 const createRecurrence=useMutation({mutationFn:()=>api("/task-recurrences","POST",{template_id:recurrenceTemplate,assigned_to:recurrenceAssignee||null,interval_days:Number(recurrenceDays),first_run_at:new Date(recurrenceDate).toISOString()}),onSuccess:()=>{setRecurrenceTemplate("");setRecurrenceAssignee("");setRecurrenceDate("");qc.invalidateQueries({queryKey:["task-recurrences"]});}});
 const stopRecurrence=useMutation({mutationFn:(id:string)=>api(`/task-recurrences/${id}`,"DELETE"),onSuccess:()=>qc.invalidateQueries({queryKey:["task-recurrences"]})});
 const save=useMutation({mutationFn:()=>editing?.id?api(`/tasks/${editing.id}`,"PATCH",{title:form.title,description:form.description.trim()||"Task details to be confirmed.",event_id:form.event_id||null,vertical_id:form.vertical_id||null,assigned_to:form.assigned_to||null,priority:form.priority,deadline:form.deadline?new Date(form.deadline).toISOString():null}):api("/tasks","POST",{...form,description:form.description.trim()||"Task details to be confirmed.",event_id:form.event_id||null,vertical_id:form.vertical_id||null,assigned_to:form.assigned_to||null,deadline:form.deadline?new Date(form.deadline).toISOString():null}),onSuccess:()=>{setEditing(null);qc.invalidateQueries({queryKey:["tasks"]});}});
 const status=useMutation({mutationFn:({id,s}:any)=>api(`/tasks/${id}/status`,"POST",{status:s}),onSuccess:()=>qc.invalidateQueries({queryKey:["tasks"]})});
 const del=useMutation({mutationFn:(id:string)=>api(`/tasks/${id}`,"DELETE"),onSuccess:()=>qc.invalidateQueries({queryKey:["tasks"]})});
 const open=(t?:any)=>{setEditing(t||{});setForm(t?{...blank,...t,deadline:t.deadline?new Date(t.deadline).toISOString().slice(0,16):""}:{...blank});};
 const scoped=(tasks.data||[]).filter(t=>scope==="ALL"||(scope==="MINE"&&t.assigned_to===me?.id)||(scope==="CREATED"&&t.assigned_by===me?.id));
 const list=scoped.filter(t=>filter==="ALL"||t.status===filter);
 const mine=(tasks.data||[]).filter(t=>t.assigned_to===me?.id);
 const canSeeAll=["CORE","DEPUTY_CORE","SUPER_COORDINATOR","COORDINATOR"].includes(me?.role);
 return <section className="workspace"><div className="page-head"><div><div className="eyebrow">EXECUTION</div><h1>Tasks</h1><p>Ownership, deadlines and progress in one queue.</p></div><button className="btn" onClick={()=>open()}>＋ Create task</button></div>
 <div className="task-summary"><div><b>{mine.length}</b><span>Assigned to me</span></div><div><b>{mine.filter(t=>t.status==="OPEN"||t.status==="IN_PROGRESS").length}</b><span>In progress</span></div><div><b>{mine.filter(t=>t.status==="BLOCKED").length}</b><span>Blocked</span></div><div><b>{mine.filter(t=>t.status==="DONE").length}</b><span>Completed</span></div></div>
 {["CORE","DEPUTY_CORE","SUPER_COORDINATOR"].includes(me?.role||"")&&<section className="panel" style={{padding:18,marginBottom:18}}>
  <div className="section-head"><div><h2>Team workload</h2><p className="mu small">Open work, overdue tasks and completion by assignee.</p></div></div>
  {workload.isLoading?<p className="mu">Loading workload…</p>:workload.isError?<Err e={workload.error}/>:!workload.data?.length?<Empty t="No assigned tasks to analyse yet."/>:<div className="task-grid">{workload.data.map((w:any)=><article className="ops-card" key={w.user_id}><div className="ops-card-top"><b>{w.name}</b><span className="spacer"/><Chip v={w.role}/></div><div className="task-meta"><span>{w.open} open</span><span>{w.overdue} overdue</span></div><div className="cc-progress"><i style={{width:`${w.completion_rate}%`}}/></div><small>{w.completed}/{w.total} complete · {w.completion_rate}% completion</small></article>)}</div>}
  {(verticalWorkload.data||[]).length>0&&<><h3 style={{marginTop:18}}>Vertical performance</h3><div className="task-grid">{(verticalWorkload.data||[]).map((v:any)=><article className="ops-card" key={v.vertical_id}><b>{v.name}</b><div className="task-meta"><span>{v.open} open</span><span>{v.overdue} overdue</span></div><div className="cc-progress"><i style={{width:`${v.completion_rate}%`}}/></div><small>{v.completion_rate}% complete · {v.completed}/{v.total} tasks</small></article>)}</div></>}
 </section>}
 <section className="panel" style={{padding:18,marginBottom:18}}>
  <div className="section-head"><div><h2>Task templates</h2><p className="mu small">Reusable task definitions for repeated event operations.</p></div><button className="ghost" onClick={()=>{setForm({...blank});setEditing({});setShowTemplate(true)}}>Create template</button></div>
  {templates.isLoading?<p className="mu">Loading templates…</p>:<div className="btns" style={{flexWrap:"wrap"}}>{(templates.data||[]).map((x:any)=><button className="ghost" key={x.id} onClick={()=>{setForm({...blank,title:x.title,description:x.description,priority:x.priority,event_id:x.event_id||"",vertical_id:x.vertical_id||""});setEditing({});}}>{x.name} · Use template</button>)}{!templates.data?.length&&<span className="mu small">No templates yet. Create one from a task form.</span>}</div>}
 </section>
 {["CORE","DEPUTY_CORE","SUPER_COORDINATOR"].includes(me?.role||"")&&<section className="panel" style={{padding:18,marginBottom:18}}>
  <div className="section-head"><div><h2>Recurring task schedules</h2><p className="mu small">Automatically create tasks from a saved template on a fixed interval.</p></div></div>
  <div className="form-grid"><Field l="Template"><select value={recurrenceTemplate} onChange={e=>setRecurrenceTemplate(e.target.value)}><option value="">Choose template</option>{(templates.data||[]).map((x:any)=><option value={x.id} key={x.id}>{x.name}</option>)}</select></Field><Field l="Assigned to"><select value={recurrenceAssignee} onChange={e=>setRecurrenceAssignee(e.target.value)}><option value="">Unassigned</option>{(users.data||[]).filter((u:any)=>u.active).map((u:any)=><option value={u.id} key={u.id}>{u.name}</option>)}</select></Field><Field l="Repeat every (days)"><input type="number" min="1" max="365" value={recurrenceDays} onChange={e=>setRecurrenceDays(e.target.value)}/></Field><Field l="First run"><input type="datetime-local" value={recurrenceDate} onChange={e=>setRecurrenceDate(e.target.value)}/></Field></div>
  <button className="btn" disabled={!recurrenceTemplate||!recurrenceDate||createRecurrence.isPending} onClick={()=>createRecurrence.mutate()}>Schedule recurrence</button><Err e={createRecurrence.error}/>
  {(recurrences.data||[]).map((r:any)=><div className="row-between" key={r.id} style={{padding:"10px 0",borderBottom:"1px solid var(--border,#ddd)"}}><span>Every {r.interval_days} days · Next {fmtDT(r.next_run_at)}</span><button className="btn-quiet danger" onClick={()=>stopRecurrence.mutate(r.id)}>Stop</button></div>)}
 </section>}
 <div className="filter-pills task-scope">{[{v:"MINE",t:"Assigned to me"},{v:"CREATED",t:"Created by me"},...(canSeeAll?[{v:"ALL",t:"Department tasks"}]:[])].map(x=><button className={scope===x.v?"selected":""} key={x.v} onClick={()=>setScope(x.v)}>{x.t}</button>)}</div>
 <div className="filter-pills">{["ALL",...STATUSES].map(x=><button className={filter===x?"selected":""} key={x} onClick={()=>setFilter(x)}>{x.replaceAll("_"," ")}{x==="ALL"?` · ${tasks.data?.length||0}`:""}</button>)}</div>
 {tasks.isLoading&&<div className="empty-state">Loading task queue…</div>}{tasks.isError&&<Err e={tasks.error}/>}{list.length===0&&!tasks.isLoading&&<Empty t="No tasks in this view."/>}
 <div className="task-grid">{list.map(t=><article className="ops-card" key={t.id}><div className="ops-card-top"><span className={`priority-dot p-${String(t.priority).toLowerCase()}`}/><span className="muted-cap">{t.priority}</span><span className="spacer"/><Chip v={t.status}/></div><h3>{t.title}</h3><p className="task-desc">{t.description}</p><div className="task-meta"><span>Due {t.deadline?fmtDT(t.deadline):"No deadline"}</span><span>{users.data?.find((u:any)=>u.id===t.assigned_to)?.name|| (t.assigned_to?"Assigned":"Unassigned")}</span></div><div className="task-actions"><button className="btn-quiet" onClick={()=>setDetail(t)}>Updates & dependencies</button><div className="task-status-actions">{["IN_PROGRESS","BLOCKED","DONE"].filter(s=>s!==t.status).map(s=><button key={s} className={`btn-quiet task-${s.toLowerCase()}`} disabled={status.isPending} onClick={()=>status.mutate({id:t.id,s})}>{s.replace("_"," ")}</button>)}</div>{(me?.role==="CORE"||me?.role==="DEPUTY_CORE"||t.assigned_by===me?.id)&&<button className="btn-quiet" onClick={()=>open(t)}>Edit</button>}{(me?.role==="CORE"||me?.role==="DEPUTY_CORE"||t.assigned_by===me?.id)&&<button className="btn-quiet danger" onClick={()=>{if(confirm(`Delete “${t.title}”? This cannot be undone.`))del.mutate(t.id)}}>Delete</button>}</div></article>)}</div>
 {detail&&<Sheet title={`Task activity · ${detail.title}`} onClose={()=>setDetail(null)}><div className="task-detail-section"><h3>Comments & progress updates</h3><p className="form-hint">Use updates to record blockers, handovers, reopen reasons and completion evidence links.</p><div className="task-comment-list">{comments.data?.map((c:any)=><article key={c.id}><p>{c.comment}</p><small>{c.author_id===me?.id?"You":c.author_id} · {fmtDT(c.created_at)}</small></article>)}{comments.data?.length===0&&<small>No updates yet.</small>}</div><textarea rows={3} value={comment} onChange={e=>setComment(e.target.value)} placeholder="Progress update, blocker, reopen reason, or evidence URL…"/><button className="btn block" disabled={!comment.trim()||addComment.isPending} onClick={()=>addComment.mutate()}>Post update</button></div><div className="task-detail-section"><h3>Audit history</h3>{history.data?.map((h:any)=><article className="task-audit-card" key={h.id}><div className="task-audit-heading"><b>{auditAction(h.action)}</b><small>{fmtDT(h.at)}</small></div><p>{auditSummary(h,users.data||[])}</p><small className="task-audit-actor">By {((users.data||[]).find((u:any)=>u.id===h.actor_id)?.name)||((users.data||[]).find((u:any)=>u.id===h.actor_id)?.full_name)||"System"}</small></article>)}</div><div className="task-detail-section"><h3>Dependencies</h3><p className="form-hint">This task is waiting on the following predecessor tasks.</p>{deps.data?.map(id=><p key={id}>{(tasks.data||[]).find((x:any)=>x.id===id)?.title||id}</p>)}<div className="form-row"><select value={dependency} onChange={e=>setDependency(e.target.value)}><option value="">Select prerequisite task</option>{(tasks.data||[]).filter((x:any)=>x.id!==detail.id).map((x:any)=><option key={x.id} value={x.id}>{x.title}</option>)}</select><button className="btn-quiet" disabled={!dependency||addDependency.isPending} onClick={()=>addDependency.mutate()}>Add</button></div><small className="form-hint">The API rejects circular dependency chains.</small></div><Err e={addComment.error||addDependency.error}/></Sheet>}
 {editing!==null&&<Sheet title={editing.id?"Edit task":"Create task"} onClose={()=>{setEditing(null);setShowTemplate(false);}}><Field l="Template name (optional, to save reusable template)"><input value={templateName} onChange={e=>setTemplateName(e.target.value)} placeholder="e.g. Pre-event venue inspection"/></Field><Field l="Task title"><input value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></Field><Field l="Description"><textarea rows={4} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></Field><Field l="Event"><select value={form.event_id||""} onChange={e=>setForm({...form,event_id:e.target.value})}><option value="">Department-wide</option>{events.data?.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></Field><Field l="Vertical"><select value={form.vertical_id||""} onChange={e=>setForm({...form,vertical_id:e.target.value})}><option value="">No vertical</option>{verticals.data?.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></Field><Field l="Assignee"><select value={form.assigned_to||""} onChange={e=>setForm({...form,assigned_to:e.target.value})}><option value="">Unassigned</option>{users.data?.filter((u:any)=>u.active).map((u:any)=><option key={u.id} value={u.id}>{u.name} · {u.role}</option>)}</select>{users.isError&&<small className="form-hint">Could not load people. Task can still be created unassigned.</small>}</Field><Field l="Priority"><select value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}>{PRIORITIES.map(p=><option key={p}>{p}</option>)}</select></Field><Field l="Deadline"><input type="datetime-local" value={form.deadline||""} onChange={e=>setForm({...form,deadline:e.target.value})}/></Field><Err e={save.error}/>{save.isError&&<p className="form-hint">Save failed. Check the event, vertical and assignee are still active, then retry.</p>}{!editing.id&&<button className="btn-quiet block" disabled={form.title.trim().length<3||!templateName.trim()||saveTemplate.isPending} onClick={()=>saveTemplate.mutate()}>Save as template</button>}
 <button className="btn block" disabled={form.title.trim().length<3||save.isPending} onClick={()=>save.mutate()}>{save.isPending?"Saving…":"Save task"}</button></Sheet>}
 </section>;
}
