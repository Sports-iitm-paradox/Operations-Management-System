import { useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../me";
import { Err, Empty, Field, Sheet } from "../ui";

const CORE_TEAM = ["CORE", "DEPUTY_CORE"];
const roleLabel = (role: string) => role === "LEAD" ? "Lead" : role === "DEPUTY_LEAD" ? "Deputy lead" : "Member";

export default function Verticals() {
  const me = useMe();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [id, setId] = useState("");
  const [manage, setManage] = useState<any>(null);
  const [member, setMember] = useState({ user_id: "", responsibility: "MEMBER" });
  const [f, setF] = useState({ name: "", description: "", lead_user_id: "" });
  const isCore = me?.role === "CORE";
  const canManageMembers = CORE_TEAM.includes(me?.role || "");

  const q = useQuery({ queryKey: ["verticals"], queryFn: () => api<any[]>("/verticals") });
  const users = useQuery({ queryKey: ["team"], queryFn: () => api<any[]>("/users"), enabled: canManageMembers });
  const membershipQueries = useQueries({ queries: (q.data || []).map((v: any) => ({
    queryKey: ["vertical-members", v.id],
    queryFn: () => api<any[]>(`/verticals/${v.id}/members`),
    staleTime: 30000,
  })) });
  const memberRows = new Map((q.data || []).map((v: any, i: number) => [v.id, membershipQueries[i]?.data || []]));

  const members = useQuery({
    queryKey: ["vertical-members", manage?.id],
    queryFn: () => api<any[]>(`/verticals/${manage.id}/members`),
    enabled: !!manage,
  });
  const save = useMutation({
    mutationFn: () => id ? api(`/verticals/${id}`, "PATCH", f) : api("/verticals", "POST", f),
    onSuccess: () => { setOpen(false); qc.invalidateQueries({ queryKey: ["verticals"] }); },
  });
  const addMember = useMutation({
    mutationFn: () => api(`/verticals/${manage.id}/members`, "POST", member),
    onSuccess: () => { setMember({ user_id: "", responsibility: "MEMBER" }); qc.invalidateQueries({ queryKey: ["vertical-members", manage.id] }); qc.invalidateQueries({ queryKey: ["verticals"] }); },
  });
  const remove = useMutation({
    mutationFn: (mid: string) => api(`/verticals/${manage.id}/members/${mid}`, "DELETE"),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["vertical-members", manage.id] }); qc.invalidateQueries({ queryKey: ["verticals"] }); },
  });
  const del = useMutation({
    mutationFn: (vid: string) => api(`/verticals/${vid}`, "DELETE"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["verticals"] }),
  });
  if (!me) return null;
  if (q.isError) return <section className="workspace"><Err e={q.error} /></section>;

  const edit = (v?: any) => {
    setId(v?.id || "");
    setF(v ? { name: v.name, description: v.description || "", lead_user_id: v.lead_user_id || "" } : { name: "", description: "", lead_user_id: "" });
    setOpen(true);
  };

  return <section className="workspace">
    <div className="page-head">
      <div><div className="eyebrow">PEOPLE & ACCOUNTABILITY</div><h1>Verticals</h1><p>Department workstreams, leadership and team responsibilities.</p></div>
      {isCore && <button className="btn" onClick={() => edit()}>Add vertical</button>}
    </div>
    {q.data?.length === 0 && <Empty t="No verticals configured yet." />}
    <div className="vertical-grid">
      {q.data?.map((v: any) => {
        const rows: any[] = memberRows.get(v.id) || [];
        const lead = rows.find((m: any) => m.responsibility === "LEAD") || (v.lead_user_id ? { user_id: v.lead_user_id, user_name: users.data?.find((u: any) => u.id === v.lead_user_id)?.name, responsibility: "LEAD" } : null);
        const deputyLeads = rows.filter((m: any) => m.responsibility === "DEPUTY_LEAD");
        const teamMembers = rows.filter((m: any) => m.responsibility !== "LEAD" && m.responsibility !== "DEPUTY_LEAD");
        return <article className="vertical-card vertical-card-premium" key={v.id}>
          <div className="vertical-card-heading">
            <div className="vertical-symbol" aria-hidden="true">{v.name.slice(0, 1).toUpperCase()}</div>
            <div className="vertical-card-title">
              <h3>{v.name}</h3>
              <span>{rows.length} {rows.length === 1 ? "member" : "members"}</span>
            </div>
          </div>
          {v.description && <p className="vertical-description">{v.description}</p>}
          <div className="vertical-leadership">
            <div className="vertical-person-row">
              <span className="vertical-person-role">Lead</span>
              <strong>{lead?.user_name || v.lead_user_name || users.data?.find((u: any) => u.id === lead?.user_id)?.name || "Not assigned"}</strong>
            </div>
            <div className="vertical-person-row">
              <span className="vertical-person-role">Deputy lead</span>
              <div className="vertical-people-values">{deputyLeads.length ? deputyLeads.map((m: any) => <strong key={m.id}>{m.user_name || users.data?.find((u: any) => u.id === m.user_id)?.name || "Member"}</strong>) : <span className="mu">Not assigned</span>}</div>
            </div>
          </div>
          <div className="vertical-team-section">
            <div className="vertical-team-heading"><strong>Team members</strong><span>{teamMembers.length}</span></div>
            {teamMembers.length ? <div className="vertical-member-chips">{teamMembers.map((m: any) => <span className="vertical-member-chip" key={m.id}>{m.user_name || users.data?.find((u: any) => u.id === m.user_id)?.name || "Member"}</span>)}</div> : <p className="vertical-empty-members">No additional members assigned.</p>}
          </div>
          {(canManageMembers || isCore) && <div className="row-actions vertical-card-actions">
            {canManageMembers && <button className="btn-quiet" onClick={() => { setManage(v); setMember({ user_id: "", responsibility: "MEMBER" }); }}>Manage members</button>}
            {isCore && <><button className="btn-quiet" onClick={() => edit(v)}>Edit</button><button className="btn-quiet danger" onClick={() => { if (confirm(`Delete vertical ${v.name}?`)) del.mutate(v.id); }}>Delete</button></>}
          </div>}
        </article>;
      })}
    </div>
    {open && isCore && <Sheet title={id ? "Edit vertical" : "Create vertical"} onClose={() => setOpen(false)}>
      <Field l="Name"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
      <Field l="Scope / description"><textarea rows={4} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></Field>
      <Field l="Vertical lead"><select value={f.lead_user_id} onChange={e => setF({ ...f, lead_user_id: e.target.value })}><option value="">Unassigned</option>{users.data?.map((u: any) => <option value={u.id} key={u.id}>{u.name} · {u.role}</option>)}</select></Field>
      <Err e={save.error} /><button className="btn block" disabled={!f.name.trim() || save.isPending} onClick={() => save.mutate()}>Save vertical</button>
    </Sheet>}
    {manage && canManageMembers && <Sheet title={`${manage.name} · Members`} onClose={() => setManage(null)}>
      <p className="mu small">Assign team members and set their responsibility in this vertical.</p>
      {members.isError && <Err e={members.error} />}
      {members.data?.map((m: any) => <div className="staff vertical-member-manage-row" key={m.id}><div><b>{m.user_name || "Member unavailable"}</b><div className="mu small">{roleLabel(m.responsibility)}</div></div><button className="btn-quiet danger" onClick={() => remove.mutate(m.id)}>Remove</button></div>)}
      {members.data?.length === 0 && <Empty t="No members assigned yet." />}
      <div className="panel vertical-add-member"><b>Add member</b><Field l="Person"><select value={member.user_id} onChange={e => setMember({ ...member, user_id: e.target.value })}><option value="">Select active user</option>{users.data?.filter((u: any) => u.active && !members.data?.some((m: any) => m.user_id === u.id)).map((u: any) => <option value={u.id} key={u.id}>{u.name} · {u.role}</option>)}</select></Field><Field l="Responsibility"><select value={member.responsibility} onChange={e => setMember({ ...member, responsibility: e.target.value })}><option value="MEMBER">Member</option><option value="DEPUTY_LEAD">Deputy lead</option><option value="LEAD">Lead</option></select></Field><Err e={addMember.error} /><button className="btn block" disabled={!member.user_id || addMember.isPending} onClick={() => addMember.mutate()}>Assign member</button></div>
    </Sheet>}
  </section>;
}
