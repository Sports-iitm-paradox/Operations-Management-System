import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { Chip, Empty, Err, Field, Icon, Sheet, fmtDT, label, toIso } from "../ui";

const NEXT: Record<string, string> = {
  DRAFT: "PUBLISHED",
  PUBLISHED: "ACTIVE",
  ACTIVE: "COMPLETED",
  COMPLETED: "ARCHIVED",
};

function Detail({ e, onClose }: { e: any; onClose: () => void }) {
  const qc = useQueryClient();
  const ss = useQuery({
    queryKey: ["sessions", e.id],
    queryFn: () => api<any[]>(`/events/${e.id}/sessions`),
  });
  const assignments = useQuery({queryKey:["event-assignments",e.id],queryFn:()=>api<any[]>(`/events/${e.id}/assignments`)});
  const people = useQuery({queryKey:["team"],queryFn:()=>api<any[]>("/users")});
  const verticals = useQuery({queryKey:["verticals"],queryFn:()=>api<any[]>("/verticals")});
  const [assignment,setAssignment]=useState({user_id:"",assignment_role:"Event POC",vertical_id:""});
  const assign = useMutation({mutationFn:()=>api(`/events/${e.id}/assignments`,"POST",{...assignment,vertical_id:assignment.vertical_id||null}),onSuccess:()=>{setAssignment({user_id:"",assignment_role:"Event POC",vertical_id:""});qc.invalidateQueries({queryKey:["event-assignments",e.id]})}});
  const unassign = useMutation({mutationFn:(aid:string)=>api(`/events/${e.id}/assignments/${aid}`,"DELETE"),onSuccess:()=>qc.invalidateQueries({queryKey:["event-assignments",e.id]})});
  const [s, setS] = useState({ stage: "", starts: "", ends: "" });
  const [links, setL] = useState({
    meet_url: e.meet_url || "",
    stream_url: e.stream_url || "",
  });
  const add = useMutation({
    mutationFn: () =>
      api(`/events/${e.id}/sessions`, "POST", {
        stage: s.stage,
        starts_at: toIso(s.starts),
        ends_at: toIso(s.ends),
      }),
    onSuccess: () => {
      setS({ stage: "", starts: "", ends: "" });
      qc.invalidateQueries({queryKey:["events"]});qc.invalidateQueries({queryKey:["sessions"]});qc.invalidateQueries({queryKey:["event-assignments"]});;
    },
  });
  const tr = useMutation({
    mutationFn: () =>
      api(`/events/${e.id}/transition`, "POST", { to: NEXT[e.status] }),
    onSuccess: () => {qc.invalidateQueries({queryKey:["events"]});qc.invalidateQueries({queryKey:["sessions"]});qc.invalidateQueries({queryKey:["event-assignments"]});},
  });
  const sv = useMutation({
    mutationFn: () =>
      api(`/events/${e.id}`, "PATCH", {
        meet_url: links.meet_url || null,
        stream_url: links.stream_url || null,
      }),
    onSuccess: () => {qc.invalidateQueries({queryKey:["events"]});qc.invalidateQueries({queryKey:["sessions"]});qc.invalidateQueries({queryKey:["event-assignments"]});},
  });

  return (
    <Sheet title={e.name} onClose={onClose}>
      <div className="chips" style={{ marginBottom: 12 }}>
        <Chip v={e.status} />
        <span className="mini">{e.code}</span>
      </div>
      {NEXT[e.status] && (
        <>
          <Err e={tr.error} />
          <button className="btn block" onClick={() => tr.mutate()}>
            Move to {label(NEXT[e.status])}
          </button>
        </>
      )}
      <h4>Accountability & POCs</h4>
      {assignments.isError&&<Err e={assignments.error}/>}
      {assignments.data?.map(a=><div className="staff" key={a.id}><div><b>{a.assignment_role}</b><div className="mu small">{people.data?.find(p=>p.id===a.user_id)?.name||a.user_id}{a.vertical_id?" · "+(verticals.data?.find(v=>v.id===a.vertical_id)?.name||"Vertical"):""}</div></div><button className="btn-quiet danger" onClick={()=>unassign.mutate(a.id)}>Remove</button></div>)}
      {assignments.data?.length===0&&<Empty t="No event accountability roles assigned."/>}
      <div className="panel"><b>Assign event responsibility</b><Field l="Person"><select value={assignment.user_id} onChange={x=>setAssignment({...assignment,user_id:x.target.value})}><option value="">Select active user</option>{people.data?.filter(p=>p.active).map(p=><option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}</select></Field><Field l="Role"><input value={assignment.assignment_role} onChange={x=>setAssignment({...assignment,assignment_role:x.target.value})} placeholder="Event POC, Deputy POC, Facilities POC…"/></Field><Field l="Vertical (optional)"><select value={assignment.vertical_id} onChange={x=>setAssignment({...assignment,vertical_id:x.target.value})}><option value="">No vertical</option>{verticals.data?.map(v=><option value={v.id} key={v.id}>{v.name}</option>)}</select></Field><Err e={assign.error}/><button className="btn block" disabled={!assignment.user_id||!assignment.assignment_role.trim()||assign.isPending} onClick={()=>assign.mutate()}>Assign responsibility</button></div>
      <h4>Sessions</h4>
      {ss.data?.length === 0 && <Empty t="No sessions yet." />}
      {ss.data?.map((x) => (
        <div className="staff" key={x.id}>
          <b>{x.stage}</b>
          <span className="mu">
            {" "}
            {fmtDT(x.starts_at)} to {fmtDT(x.ends_at)}
          </span>
        </div>
      ))}
      <div className="panel">
        <b>Add a session</b>
        <Field l="Stage or round">
          <input
            value={s.stage}
            onChange={(x) => setS({ ...s, stage: x.target.value })}
            placeholder="e.g. Round 1 or Final"
          />
        </Field>
        <Field l="Starts">
          <input
            type="datetime-local"
            value={s.starts}
            onChange={(x) => setS({ ...s, starts: x.target.value })}
          />
        </Field>
        <Field l="Ends">
          <input
            type="datetime-local"
            value={s.ends}
            onChange={(x) => setS({ ...s, ends: x.target.value })}
          />
        </Field>
        <Err e={add.error} />
        <button
          className="btn block"
          disabled={!s.stage || !s.starts || !s.ends}
          onClick={() => add.mutate()}
        >
          Add session
        </button>
      </div>
      <div className="panel">
        <b>Links</b>
        <Field l="Meeting link">
          <input
            value={links.meet_url}
            onChange={(x) => setL({ ...links, meet_url: x.target.value })}
            inputMode="url"
            placeholder="https://meet.google.com/..."
          />
        </Field>
        <Field l="Livestream link">
          <input
            value={links.stream_url}
            onChange={(x) => setL({ ...links, stream_url: x.target.value })}
            inputMode="url"
            placeholder="https://youtube.com/..."
          />
        </Field>
        <Err e={sv.error} />
        <button className="btn block" onClick={() => sv.mutate()}>
          Save links
        </button>
      </div>
    </Sheet>
  );
}

export default function Events() {
  const qc = useQueryClient();
  const [openId, setOpen] = useState<string | null>(null);
  const [add, setAdd] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [reason, setReason] = useState("Duplicate or entered in error");
  const [f, setF] = useState({ code: "", name: "", department: "" });
  const q = useQuery({
    queryKey: ["events"],
    queryFn: () => api<any[]>("/events?limit=200"),
  });
  const create = useMutation({
    mutationFn: () =>
      api("/events", "POST", { ...f, department: f.department || null }),
    onSuccess: () => {
      setAdd(false);
      setF({ code: "", name: "", department: "" });
      qc.invalidateQueries({queryKey:["events"]});qc.invalidateQueries({queryKey:["sessions"]});qc.invalidateQueries({queryKey:["event-assignments"]});;
    },
  });
  const update = useMutation({mutationFn:()=>api(`/events/${editing.id}`,"PATCH",{code:f.code,name:f.name,department:f.department||null}),onSuccess:()=>{setEditing(null);qc.invalidateQueries({queryKey:["events"]})}});
  const del = useMutation({mutationFn:(id:string)=>api(`/events/${id}`,"DELETE",{reason}),onSuccess:()=>qc.invalidateQueries({queryKey:["events"]})});
  const publish = useMutation({mutationFn:(id:string)=>api(`/events/${id}/transition`,"POST",{to:"PUBLISHED"}),onSuccess:()=>qc.invalidateQueries({queryKey:["events"]})});
  const open = q.data?.find((e) => e.id === openId);

  return (
    <>
      <div className="section-header" style={{ margin: "4px 0 14px" }}>
        <div>
          <h1>Events</h1>
          <div className="cal-title-sub">Configure tournaments, rounds and streaming links</div>
        </div>
        <button className="btn" onClick={() => setAdd(true)}>
          <Icon n="plus" s={18} /> New event
        </button>
      </div>

      <Err e={q.error || del.error || publish.error} />
      <Err e={q.error || del.error || publish.error} />
      {q.data?.length === 0 && (
        <Empty t="No events yet. Create the first one." icon="cal" />
      )}

      {q.data?.map((e) => (
        <article className="card event-card" key={e.id} style={{ padding: "16px" }}>
          <button className="event-card-main" onClick={() => setOpen(e.id)} aria-label={`Open ${e.name}`}>
            <div className="bar" style={{ marginBottom: 4 }}><b style={{fontSize:16}}>{e.name}</b><Chip v={e.status}/></div>
            <small className="mu">{e.code}{e.department ? " · " + e.department : ""}</small>
          </button>
          <div className="row-actions event-actions">
            {e.status === "DRAFT" && <button className="btn-quiet" disabled={publish.isPending} onClick={()=>publish.mutate(e.id)}>{publish.isPending ? "Publishing…" : "Publish draft"}</button>}
            <button className="btn-quiet" onClick={()=>{setEditing(e);setF({code:e.code,name:e.name,department:e.department||""})}}>Edit</button>
            {e.status === "DRAFT" && <button className="btn-quiet danger" disabled={del.isPending} onClick={()=>{const why=prompt("Reason for deleting this draft event:",reason);if(why&&why.trim().length>=3){setReason(why);del.mutate(e.id)}}}>Delete draft</button>}

          </div>
        </article>
      ))}

      {open && <Detail e={open} onClose={() => setOpen(null)} />}

      {editing && <Sheet title="Edit event" onClose={()=>setEditing(null)}>
        <Field l="Event code"><input value={f.code} onChange={e=>setF({...f,code:e.target.value})}/></Field>
        <Field l="Event name"><input value={f.name} onChange={e=>setF({...f,name:e.target.value})}/></Field>
        <Field l="Department"><input value={f.department} onChange={e=>setF({...f,department:e.target.value})}/></Field>
        <p className="mu small">Event code must remain unique. Events with operational history are archived rather than deleted.</p>
        <Err e={update.error}/><button className="btn block" disabled={!f.code.trim()||!f.name.trim()||update.isPending} onClick={()=>update.mutate()}>{update.isPending?"Saving…":"Save changes"}</button>
      </Sheet>}

      {add && (
        <Sheet title="New event" onClose={() => setAdd(false)}>
          <Field l="Event code">
            <input
              value={f.code}
              onChange={(e) => setF({ ...f, code: e.target.value })}
              placeholder="e.g. CRIC-01"
            />
          </Field>
          <Field l="Event name">
            <input
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="e.g. Cricket Championship"
            />
          </Field>
          <Field l="Department">
            <input
              value={f.department}
              onChange={(e) => setF({ ...f, department: e.target.value })}
              placeholder="e.g. Sports or Esports"
            />
          </Field>
          <Err e={create.error} />
          <button
            className="btn block"
            disabled={!f.code || !f.name}
            onClick={() => create.mutate()}
          >
            Create event
          </button>
        </Sheet>
      )}
    </>
  );
}