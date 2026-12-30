import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { Chip, Empty, Err } from "../ui";

export default function EventWorkspace(){
 const {eventId=""}=useParams(); const nav=useNavigate();
 const event=useQuery({queryKey:["event-workspace-event",eventId],queryFn:()=>api<any>(`/events/${eventId}`),enabled:!!eventId});
 const sessions=useQuery({queryKey:["event-workspace-sessions",eventId],queryFn:()=>api<any[]>(`/events/${eventId}/sessions`),enabled:!!eventId});
 const allDuties=useQuery({queryKey:["event-workspace-duties",eventId],queryFn:()=>api<any[]>(`/duties?event_id=${encodeURIComponent(eventId)}&limit=500`),enabled:!!eventId});
 const assignments=useQuery({queryKey:["event-workspace-team",eventId],queryFn:()=>api<any[]>(`/events/${eventId}/assignments`),enabled:!!eventId});
 const tasks=useQuery({queryKey:["event-workspace-tasks",eventId],queryFn:()=>api<any>(`/tasks?event_id=${eventId}&limit=200`),enabled:!!eventId});
 const issues=useQuery({queryKey:["event-workspace-issues",eventId],queryFn:()=>api<any>(`/issues?event_id=${eventId}&limit=200`),enabled:!!eventId});
 const dispatch=useQuery({queryKey:["event-workspace-dispatch",eventId],queryFn:()=>api<any[]>(`/dispatch/requests?event_id=${eventId}`),enabled:!!eventId});
 const readiness=useQuery({queryKey:["event-workspace-readiness",eventId],queryFn:()=>api<any>(`/events/${eventId}/readiness`),enabled:!!eventId});
 const ledger=useQuery({queryKey:["event-workspace-ledger",eventId],queryFn:()=>api<any[]>(`/events/${eventId}/inventory-summary`),enabled:!!eventId});
 const docs=useQuery({queryKey:["event-workspace-docs",eventId],queryFn:()=>api<any[]>(`/documents?event_id=${eventId}&limit=100`),enabled:!!eventId});
 const taskRows=Array.isArray(tasks.data)?tasks.data:(tasks.data?.items||[]); const issueRows=Array.isArray(issues.data)?issues.data:(issues.data?.items||[]);
 const openIssues=issueRows.filter((x:any)=>!(["RESOLVED","CLOSED","VERIFIED"].includes(x.status))); const pending= (dispatch.data||[]).filter((x:any)=>!(["RESOLVED","VERIFIED","CLOSED"].includes(x.status)));
 const members=assignments.data||[]; const eventSessions=sessions.data||[]; const sessionIds=new Set(eventSessions.map((x:any)=>x.id)); const eventDuties=(allDuties.data||[]).filter((d:any)=>sessionIds.has(d.session_id)); const complete=(readiness.data?.score??readiness.data?.readiness_score??0);
 return <div><div className="section-header"><div><button className="ghost" onClick={()=>nav("/events")}>← Events</button><h1>{event.data?.name||"Event workspace"}</h1><p className="mu">Dedicated operational view for this event</p></div><Chip v={event.data?.status||"LOADING"}/></div>
 {event.isError&&<Err e={event.error}/>}
 <div className="grid-cards" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginBottom:16}}>
  <div className="panel"><span className="mu small">Readiness</span><h2>{typeof complete==="number"?`${Math.round(complete)}%`:complete}</h2><button className="ghost" onClick={()=>nav("/readiness")}>Open readiness</button></div>
  <div className="panel"><span className="mu small">Team assigned</span><h2>{members.length}</h2><span className="mu small">Event responsibilities</span></div>
  <div className="panel"><span className="mu small">Open issues</span><h2>{openIssues.length}</h2><button className="ghost" onClick={()=>nav(`/issues?event_id=${eventId}`)}>View issues</button></div>
  <div className="panel"><span className="mu small">Pending dispatches</span><h2>{pending.length}</h2><button className="ghost" onClick={()=>nav(`/dispatch?event_id=${eventId}`)}>View requests</button></div>
  <div className="panel"><span className="mu small">Equipment movements</span><h2>{ledger.data?.length||0}</h2><button className="ghost" onClick={()=>nav("/inventory")}>Open inventory</button></div>
 </div>
 <div className="panel"><div className="row-between"><h2>Event schedule & session team</h2><Chip v={`${eventSessions.length} sessions`}/></div>
 {sessions.isLoading?<p className="mu">Loading event schedule…</p>:eventSessions.length?eventSessions.map((session:any)=><div className="staff" key={session.id} style={{alignItems:"flex-start"}}><div style={{flex:1,minWidth:0}}><b>{session.stage}</b><div className="mu small">{new Date(session.starts_at).toLocaleString()} – {new Date(session.ends_at).toLocaleString()}{session.venue?` · ${session.venue}`:" · Venue not set"}</div><div className="mu small" style={{marginTop:6}}>Assigned people: {eventDuties.filter((d:any)=>d.session_id===session.id).length?eventDuties.filter((d:any)=>d.session_id===session.id).map((d:any)=>`${d.user_name||"Member unavailable"} (${d.kind})`).join(", "):"No session assignments"}</div></div></div>):<Empty t="No sessions have been added to this event."/>}
 {sessions.isError&&<Err e={sessions.error}/>}{allDuties.isError&&<Err e={allDuties.error}/>}
 </div>
 <div className="panel"><div className="row-between"><h2>Team & responsibilities</h2><button className="ghost" onClick={()=>nav("/team")}>Manage team access</button></div>{members.length?members.map((m:any)=><div className="staff" key={`${m.source||"assignment"}-${m.id}`}><div><b>{m.user_name||"Member unavailable"}</b><div className="mu small">{m.assignment_role} · {m.permission||"Assigned responsibility"}</div></div><Chip v={m.source==="PEOPLE_ACCESS_SCOPE"?"PEOPLE & ACCESS":m.source==="EVENT_ACCESS"?"EVENT ACCESS":m.vertical_id?"VERTICAL ASSIGNED":"EVENT TEAM"}/></div>):<Empty t="No team members assigned yet. Add an event assignment or grant event access from People & Access."/>}</div>
 <div className="panel"><h2>Equipment allocated to this event</h2>{ledger.data?.length?ledger.data.map((x:any)=><div className="staff" key={x.item_id}><div><b>{x.item_name} · {x.item_code}</b><div className="mu small">Issued {x.issued} · Returned {x.returned} · Consumed {x.consumed} · Damaged {x.damaged}</div></div><Chip v={`${x.currently_allocated} ${x.unit} allocated`}/></div>):<Empty t="No equipment has been allocated to this event yet."/>}<button className="ghost" onClick={()=>nav("/inventory")}>Manage inventory</button></div>
 <div className="panel"><h2>Tasks & deadlines</h2>{taskRows.length?taskRows.slice(0,12).map((t:any)=><div className="staff" key={t.id}><div><b>{t.title}</b><div className="mu small">{t.deadline?new Date(t.deadline).toLocaleString():"No deadline"}</div></div><Chip v={t.status}/></div>):<Empty t="No tasks for this event."/>}<button className="ghost" onClick={()=>nav(`/tasks?event_id=${eventId}`)}>Open tasks</button></div>
 <div className="panel"><h2>Issues requiring attention</h2>{openIssues.length?openIssues.slice(0,10).map((x:any)=><div className="staff" key={x.id}><div><b>{x.title||x.ref}</b><div className="mu small">{x.description}</div></div><Chip v={x.severity||x.status}/></div>):<Empty t="No open issues."/>}<button className="ghost" onClick={()=>nav(`/issues?event_id=${eventId}`)}>Open issue desk</button></div>
 <div className="panel"><h2>Equipment requests & dispatch</h2>{pending.length?pending.slice(0,10).map((x:any)=><div className="staff" key={x.id}><div><b>{x.title||x.item_name||x.ref||"Equipment request"}</b><div className="mu small">{x.description||x.note||""}</div></div><Chip v={x.status}/></div>):<Empty t="No pending dispatch requests."/>}<button className="ghost" onClick={()=>nav("/dispatch")}>Open venue operations</button></div>
 <div className="panel"><h2>Event announcements & documents</h2>{docs.data?.length?docs.data.slice(0,8).map((d:any)=><div className="staff" key={d.id}><div><b>{d.title}</b><div className="mu small">{d.kind} · {d.status}</div></div><div className="row-actions">{d.drive_url&&<button className="ghost" onClick={()=>window.open(d.drive_url,"_blank","noopener,noreferrer")}>↗ View document</button>}<Chip v={d.status}/></div></div>):<Empty t="No event-specific documents or announcements published."/>}<button className="ghost" onClick={()=>nav(`/documents?event_id=${encodeURIComponent(eventId)}`)}>Manage event documents</button></div>
 </div>
}
