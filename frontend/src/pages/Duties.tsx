import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { LIVE, useMe, ASSIGNERS } from "../me";
import { Chip, Empty, Err, fmtDT, Icon, label, Sheet, Field } from "../ui";

export default function Duties() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"upcoming" | "history">("upcoming");
  const me=useMe(); const canManage=ASSIGNERS.includes(me?.role);
  const [editing,setEditing]=useState<any>(null); const [reason,setReason]=useState("Roster correction");
  const [ef,setEf]=useState<any>({user_id:"",kind:"POC",starts_at:"",ends_at:"",reason:"Roster correction"});
  const roster=useQuery({queryKey:["duty-roster"],queryFn:()=>api<any[]>("/duties?limit=200"),enabled:canManage});
  const members=useQuery({queryKey:["users"],queryFn:()=>api<any[]>("/users?limit=200"),enabled:canManage});
  const editDuty=useMutation({mutationFn:()=>api(`/duties/${editing.id}`,"PATCH",{...ef,starts_at:new Date(ef.starts_at).toISOString(),ends_at:new Date(ef.ends_at).toISOString()}),onSuccess:()=>{setEditing(null);qc.invalidateQueries()}});
  const deleteDuty=useMutation({mutationFn:(d:any)=>api(`/duties/${d.id}`,"DELETE",{reason}),onSuccess:()=>qc.invalidateQueries()});
  const openEdit=(d:any)=>{setEditing(d);setEf({user_id:d.user_id,kind:d.kind,starts_at:(d.starts_at||"").slice(0,16),ends_at:(d.ends_at||"").slice(0,16),reason:"Roster correction"})};
  const q = useQuery({
    queryKey: ["duties"],
    queryFn: () => api<any[]>("/duties/my-duties"),
    ...LIVE,
  });
  const act = useMutation({
    mutationFn: (p: string) => api(p, "POST"),
    onSuccess: () => qc.invalidateQueries(),
  });

  const live = (q.data || []).filter(
    (d) => !["COMPLETED", "CANCELLED"].includes(d.status)
  );
  const past = (q.data || []).filter((d) =>
    ["COMPLETED", "CANCELLED"].includes(d.status)
  );

  const card = (d: any) => (
    <div className="card" key={d.id} style={{ padding: "18px" }}>
      <div className="bar" style={{ marginBottom: 4 }}>
        <b style={{ fontSize: 16 }}>{d.event_name}</b>
        <Chip v={d.status} />
      </div>
      <p className="mu" style={{ fontSize: 13, margin: "2px 0 10px" }}>
        {d.stage}
      </p>

      <div className="chips" style={{ margin: "8px 0 14px" }}>
        <Chip v={d.kind} />
        <span className="mini">
          <Icon n="cal" s={13} style={{ display: "inline", marginRight: 4, verticalAlign: -1 }} />
          {fmtDT(d.starts_at)}
        </span>
      </div>

      {d.late_minutes > 0 && (
        <p className="err" style={{ fontSize: 12 }}>
          Checked in {d.late_minutes} min late
        </p>
      )}

      <div className="btns" style={{ marginTop: 12 }}>
        {d.status === "ASSIGNED" && (
          <button
            className="btn"
            disabled={act.isPending}
            onClick={() => act.mutate(`/duties/${d.id}/acknowledge`)}
          >
            Acknowledge
          </button>
        )}
        {["ASSIGNED", "ACKNOWLEDGED"].includes(d.status) && (
          <button
            className="btn ok"
            disabled={act.isPending}
            onClick={() => act.mutate(`/duties/${d.id}/check-in`)}
          >
            Check in
          </button>
        )}
        {d.status === "CHECKED_IN" && (
          <button
            className="btn"
            disabled={act.isPending}
            onClick={() => act.mutate(`/duties/${d.id}/check-out`)}
          >
            Check out
          </button>
        )}
        {d.meet_url && (
          <a
            className="ghost"
            href={d.meet_url}
            target="_blank"
            rel="noreferrer"
            style={{ gap: 6 }}
          >
            Meeting
          </a>
        )}
      </div>
    </div>
  );

  return (
    <>
      <div className="cal-title-section">
        <h1>My duties</h1>
        <div className="cal-title-sub">Track and complete your event duties</div>
      </div>

      <div
        style={{
          display: "flex",
          gap: 8,
          background: "var(--bg-subtle)",
          padding: 4,
          borderRadius: 12,
          marginBottom: 16,
        }}
      >
        <button
          className={tab === "upcoming" ? "btn" : "ghost"}
          style={{
            flex: 1,
            minHeight: 36,
            padding: "6px 12px",
            fontSize: 13,
            border: 0,
            background: tab === "upcoming" ? "var(--card)" : "transparent",
            color: tab === "upcoming" ? "var(--fg)" : "var(--mu)",
            boxShadow: tab === "upcoming" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
          }}
          onClick={() => setTab("upcoming")}
        >
          Upcoming ({live.length})
        </button>
        <button
          className={tab === "history" ? "btn" : "ghost"}
          style={{
            flex: 1,
            minHeight: 36,
            padding: "6px 12px",
            fontSize: 13,
            border: 0,
            background: tab === "history" ? "var(--card)" : "transparent",
            color: tab === "history" ? "var(--fg)" : "var(--mu)",
            boxShadow: tab === "history" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
          }}
          onClick={() => setTab("history")}
        >
          History ({past.length})
        </button>
      </div>

      {canManage && <section className="card" style={{padding:18,marginBottom:18}}>
        <div className="bar"><div><h2 style={{margin:0}}>Roster management</h2><p className="mu small">Edit assignment details or remove untouched assignments. Started records are retained for audit.</p></div><Chip v={`${roster.data?.length||0} assignments`}/></div>
        {roster.isError&&<Err e={roster.error}/>}{roster.data?.map(d=><div className="staff" key={d.id} style={{padding:"10px 0",borderBottom:"1px solid var(--ln)"}}><div style={{flex:1,minWidth:0}}><b>{d.kind}</b><div className="mu small">{d.user_id.slice(0,8)} · {fmtDT(d.starts_at)} · {d.status}</div></div><button className="btn-quiet" disabled={!["ASSIGNED","ACKNOWLEDGED","CHECKED_IN"].includes(d.status)} onClick={()=>openEdit(d)}>Edit</button>{d.status==="ASSIGNED"&&!d.ack_at&&!d.checked_in_at&&<button className="btn-quiet danger" onClick={()=>{const r=prompt("Reason for deleting this assignment:",reason);if(r&&r.trim().length>=3){setReason(r);deleteDuty.mutate({...d,reason:r})}}}>Delete</button>}</div>)}
      </section>}
      <Err e={act.error} /><Err e={deleteDuty.error} />

      {tab === "upcoming" && (
        <>
          {live.length === 0 ? <Empty t="No upcoming duties." /> : live.map(card)}
        </>
      )}

      {tab === "history" && (
        <>{past.length === 0 ? <Empty t="No past duty history." /> : past.map(card)}</>
      )}
      {editing&&<Sheet title="Edit duty assignment" onClose={()=>setEditing(null)}>
        <Field l="Assigned member"><select value={ef.user_id} onChange={e=>setEf({...ef,user_id:e.target.value})}>{members.data?.filter(x=>x.active).map(x=><option key={x.id} value={x.id}>{x.name} · {x.role}</option>)}</select></Field>
        <Field l="Duty type"><select value={ef.kind} onChange={e=>setEf({...ef,kind:e.target.value})}><option>POC</option><option>BACKUP</option><option>COORDINATOR</option></select></Field>
        <Field l="Starts"><input type="datetime-local" value={ef.starts_at} onChange={e=>setEf({...ef,starts_at:e.target.value})}/></Field><Field l="Ends"><input type="datetime-local" value={ef.ends_at} onChange={e=>setEf({...ef,ends_at:e.target.value})}/></Field>
        <Field l="Reason"><textarea value={ef.reason} onChange={e=>setEf({...ef,reason:e.target.value})}/></Field><Err e={editDuty.error}/><button className="btn block" disabled={editDuty.isPending||!ef.user_id||!ef.starts_at||!ef.ends_at||!ef.reason.trim()} onClick={()=>editDuty.mutate()}>{editDuty.isPending?"Saving…":"Save assignment"}</button>
      </Sheet>}
    </>
  );
}