import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { Err, Empty, fmtDT, Icon } from "../ui";

type Note = { id: string; title: string; body?: string | null; category?: string; priority?: string; created_at: string; read_at?: string | null };
const categoryOf=(n:Note)=>{if(n.category&&n.category!=="GENERAL")return n.category;const text=`${n.title} ${n.body||""}`.toLowerCase();if(/task|deadline|assigned/.test(text))return "TASK";if(/inventory|asset|stock/.test(text))return "INVENTORY";if(/issue|incident/.test(text))return "ISSUE";if(/dispatch|venue/.test(text))return "DISPATCH";if(/event|readiness/.test(text))return "EVENT";return "GENERAL";};

export default function Notifications() {
  const qc = useQueryClient();
  const notes = useQuery({ queryKey: ["notes"], queryFn: () => api<Note[]>("/notifications"), refetchInterval: 15000 });
  const mark = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, "POST"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notes"] }),
  });
  const all = useMutation({
    mutationFn: () => api("/notifications/read-all", "POST"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notes"] }),
  });
  const [category,setCategory] = useState("ALL");
  const [priority,setPriority] = useState("ALL");
  const unread = notes.data?.filter(n => !n.read_at).length || 0;
  const filtered = (notes.data||[]).filter(n=>(category==="ALL"||categoryOf(n)===category)&&(priority==="ALL"||(n.priority||"NORMAL")===priority));
  const categories=["ALL","TASK","INVENTORY","ISSUE","DISPATCH","EVENT","GENERAL"];
  return <main className="page">
    <header className="page-head">
      <div><p className="eyebrow">PERSONAL INBOX</p><h1>Notifications</h1><p className="mu">Updates and actions related to your assigned work.</p></div>
      {unread > 0 && <button className="btn" disabled={all.isPending} onClick={() => all.mutate()}>{all.isPending ? "Updating…" : "Mark all as read"}</button>}
    </header>
    <div className="section-head"><div><h2>Recent notifications</h2><p className="mu small">{unread} unread · refreshes automatically</p></div></div>
    <div className="btns" style={{flexWrap:"wrap",marginBottom:12}}>{categories.map(c=><button key={c} className={category===c?"btn":"ghost"} onClick={()=>setCategory(c)}>{c==="ALL"?"All":c}</button>)}<select value={priority} onChange={e=>setPriority(e.target.value)}><option value="ALL">All priorities</option><option value="CRITICAL">Critical</option><option value="HIGH">High</option><option value="NORMAL">Normal</option><option value="LOW">Low</option></select></div>
    {notes.isLoading ? <div className="panel">Loading notifications…</div> : notes.isError ? <Err e={notes.error}/> : !filtered.length ? <Empty t="No notifications match these filters." icon="check"/> :
      <div className="stack">{filtered.map(n => <article className="panel" key={n.id} style={{ padding: 16, opacity: n.read_at ? .78 : 1, borderLeft: n.read_at ? undefined : "3px solid var(--accent, #2674ce)" }}>
        <div className="row-between" style={{ alignItems: "flex-start", gap: 12 }}>
          <div style={{ minWidth: 0, flex: 1 }}><div className="row" style={{ gap: 8, alignItems: "center" }}><b>{n.title}</b><span className="badge">{categoryOf(n)}</span><span className="badge">{n.priority||"NORMAL"}</span>{!n.read_at && <span className="badge">NEW</span>}</div>{n.body && <p className="mu" style={{ margin: "6px 0" }}>{n.body}</p>}<small className="mu">{fmtDT(n.created_at)}</small></div>
          {!n.read_at && <button className="ghost" disabled={mark.isPending} onClick={() => mark.mutate(n.id)}><Icon n="check" s={16}/> Mark read</button>}
        </div>
      </article>)}</div>}
    <Err e={mark.error || all.error}/>
  </main>;
}
