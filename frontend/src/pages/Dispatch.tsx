import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { LIVE, useMe } from "../me";
import { Err, Field, Empty, Chip } from "../ui";

type DispatchRequest = {
  id: string; event_id: string; venue: string; title: string; description: string;
  category: string; priority: string; status: string; created_by: string;
  assigned_to?: string | null; due_at?: string | null; resolution?: string | null;
  created_at?: string; updated_at?: string; overdue?: boolean; age_minutes?: number;
};
const STATUSES = ["ALL", "REPORTED", "ACKNOWLEDGED", "ASSIGNED", "ACCEPTED", "IN_PROGRESS", "BLOCKED", "ESCALATED", "RESOLVED", "VERIFIED"];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const statusLabel = (s: string) => s.replaceAll("_", " ");
const dateLabel = (v?: string | null) => v ? new Date(v).toLocaleString() : "Not set";
const mins = (n?: number) => n == null ? "—" : n < 60 ? `${n}m` : `${Math.floor(n / 60)}h ${n % 60}m`;

export default function Dispatch() {
  const me = useMe();
  const qc = useQueryClient();
  const isCore = ["CORE", "DEPUTY_CORE"].includes(me?.role || "");
  const [event, setEvent] = useState("");
  const [venue, setVenue] = useState("");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [category, setCategory] = useState("Venue operations");
  const [priority, setPriority] = useState("HIGH");
  const [dueMinutes, setDueMinutes] = useState("30");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [eventFilter, setEventFilter] = useState("ALL");
  const [view, setView] = useState<"active" | "resolved">("active");
  const [assignees, setAssignees] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<string | null>(null);

  const events = useQuery({ queryKey: ["events"], queryFn: () => api<any[]>("/events") });
  const users = useQuery({ queryKey: ["users-all"], queryFn: () => api<any[]>("/users?limit=200"), retry: false });
  const queue = useQuery({ queryKey: ["dispatch"], queryFn: () => api<DispatchRequest[]>("/dispatch/requests"), ...LIVE });
  const timeline = useQuery({
    queryKey: ["dispatch-updates", expanded],
    queryFn: () => api<any[]>(`/dispatch/requests/${expanded}/updates`),
    enabled: !!expanded,
    ...LIVE,
  });

  const create = useMutation({
    mutationFn: () => api("/dispatch/requests", "POST", {
      event_id: event, venue: venue.trim(), title: title.trim(), description: desc.trim(),
      category, priority, due_minutes: Number(dueMinutes),
    }),
    onSuccess: () => {
      setTitle(""); setDesc(""); setVenue("");
      qc.invalidateQueries({ queryKey: ["dispatch"] });
    },
  });
  const act = useMutation({
    mutationFn: ({ id, action, message, assignee }: { id: string; action: string; message?: string; assignee?: string }) =>
      api(`/dispatch/requests/${id}/${action}`, "POST", { message: message || "", assigned_to: assignee || null }),
    onSuccess: (_data, vars) => {
      setMessages(old => ({ ...old, [vars.id]: "" }));
      qc.invalidateQueries({ queryKey: ["dispatch"] });
      qc.invalidateQueries({ queryKey: ["dispatch-updates", vars.id] });
    },
  });

  const eventNames = useMemo(() => new Map((events.data || []).map((e: any) => [e.id, e.name || e.code || "Event unavailable"])), [events.data]);
  const userNames = useMemo(() => new Map((users.data || []).map((u: any) => [u.id, u.name || u.email || "Member unavailable"])), [users.data]);
  const rows = useMemo(() => (queue.data || []).filter(r => {
    const haystack = `${r.title} ${r.description} ${r.venue} ${r.category} ${eventNames.get(r.event_id) || ""}`.toLowerCase();
    return (!search || haystack.includes(search.toLowerCase()))
      && (status === "ALL" || r.status === status)
      && (priorityFilter === "ALL" || r.priority === priorityFilter)
      && (eventFilter === "ALL" || r.event_id === eventFilter)
      && (view === "resolved" ? ["RESOLVED", "VERIFIED"].includes(r.status) : !["RESOLVED", "VERIFIED"].includes(r.status));
  }), [queue.data, search, status, priorityFilter, eventFilter, view, eventNames]);

  const open = (queue.data || []).filter(r => !["RESOLVED", "VERIFIED"].includes(r.status));
  const overdue = open.filter(r => r.overdue).length;
  const unassigned = open.filter(r => !r.assigned_to).length;
  const critical = open.filter(r => ["HIGH", "CRITICAL"].includes(r.priority)).length;
  const doAction = (r: DispatchRequest, action: string, fallback = "") => {
    const message = messages[r.id]?.trim() || fallback;
    if (["resolve", "block", "escalate"].includes(action) && message.length < 3) {
      window.alert("Add a short update in the message field before continuing.");
      return;
    }
    const labels: Record<string, string> = {
      resolve: "Submit this request as resolved?", verify: "Verify and close this request?",
      escalate: "Escalate this request to the control room?",
    };
    if (labels[action] && !window.confirm(labels[action])) return;
    act.mutate({ id: r.id, action, message, assignee: assignees[r.id] });
  };

  return <main className="page">
    <header className="page-head">
      <div>
        <p className="eyebrow">OPERATIONS · CONTROL ROOM</p>
        <h1>Venue Operations</h1>
        <p className="mu">Coordinate venue requests, response ownership, deadlines and verified resolutions from one workspace.</p>
      </div>
    </header>

    <section className="grid-cards" style={{ marginBottom: 20 }}>
      <div className="card"><div className="mu small">Open requests</div><div className="inventory-stock">{open.length}</div><div className="mu small">Awaiting closure</div></div>
      <div className="card"><div className="mu small">Unassigned</div><div className="inventory-stock">{unassigned}</div><div className="mu small">Need an owner</div></div>
      <div className="card"><div className="mu small">High impact</div><div className="inventory-stock">{critical}</div><div className="mu small">High or critical priority</div></div>
      <div className="card"><div className="mu small">Overdue</div><div className="inventory-stock">{overdue}</div><div className="mu small">Past response deadline</div></div>
    </section>

    <section className="panel" style={{ padding: 20, marginBottom: 20 }}>
      <div className="row-between"><div><h2>Raise a venue request</h2><p className="mu small">Use this for an operational requirement or an issue that needs control-room coordination.</p></div></div>
      <div className="form-grid">
        <Field l="Event"><select value={event} onChange={e => setEvent(e.target.value)}><option value="">Choose event</option>{(events.data || []).map((e: any) => <option value={e.id} key={e.id}>{e.name || e.code}</option>)}</select></Field>
        <Field l="Venue / exact location"><input value={venue} onChange={e => setVenue(e.target.value)} placeholder="e.g. Main ground, Court 2, Gate 3" /></Field>
        <Field l="Request category"><select value={category} onChange={e => setCategory(e.target.value)}>{["Venue operations", "Equipment / inventory", "Medical / safety", "Technical / power", "Staffing", "Logistics / transport", "Other"].map(x => <option key={x}>{x}</option>)}</select></Field>
        <Field l="Priority"><select value={priority} onChange={e => setPriority(e.target.value)}>{PRIORITIES.map(x => <option key={x}>{x}</option>)}</select></Field>
        <Field l="Response target"><select value={dueMinutes} onChange={e => setDueMinutes(e.target.value)}>{[15, 30, 60, 120, 240, 480].map(x => <option value={x} key={x}>{x < 60 ? `${x} minutes` : `${x / 60} hours`}</option>)}</select></Field>
        <Field l="Short title"><input value={title} onChange={e => setTitle(e.target.value)} maxLength={250} placeholder="What is needed or what went wrong?" /></Field>
        <Field l="Details and immediate impact"><textarea rows={3} value={desc} onChange={e => setDesc(e.target.value)} placeholder="Include what happened, quantity if relevant, and what action is needed." /></Field>
      </div>
      <Err e={create.error} />
      <button className="btn" disabled={!event || venue.trim().length < 2 || title.trim().length < 3 || desc.trim().length < 3 || create.isPending} onClick={() => create.mutate()}>
        {create.isPending ? "Sending…" : "Send request to control room"}
      </button>
    </section>

    <section>
      <div className="section-head"><div><h2>{view === "active" ? "Active operations" : "Resolved request history"}</h2><p className="mu small">{view === "active" ? "Requests that still need action or follow-up." : "Completed requests, with their resolution and chronological activity available on demand."}</p></div><span>{rows.length} shown · live refresh</span></div>
      <div className="btns" style={{ marginBottom: 12 }}>
        <button className={view === "active" ? "btn" : "ghost"} onClick={() => { setView("active"); setStatus("ALL"); }}>Active requests ({open.length})</button>
        <button className={view === "resolved" ? "btn" : "ghost"} onClick={() => { setView("resolved"); setStatus("ALL"); }}>Resolved history ({(queue.data || []).filter(r => ["RESOLVED","VERIFIED"].includes(r.status)).length})</button>
      </div>
      <div className="panel" style={{ padding: 16, marginBottom: 14 }}>
        <div className="form-grid">
          <Field l="Search"><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search title, venue, event or details…" /></Field>
          <Field l="Status"><select value={status} onChange={e => setStatus(e.target.value)}>{STATUSES.map(s => <option key={s} value={s}>{s === "ALL" ? "All statuses" : statusLabel(s)}</option>)}</select></Field>
          <Field l="Priority"><select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}><option value="ALL">All priorities</option>{PRIORITIES.map(p => <option key={p}>{p}</option>)}</select></Field>
          <Field l="Event"><select value={eventFilter} onChange={e => setEventFilter(e.target.value)}><option value="ALL">All events</option>{(events.data || []).map((e: any) => <option key={e.id} value={e.id}>{e.name || e.code}</option>)}</select></Field>
        </div>
      </div>
      {queue.isLoading ? <div className="panel">Loading dispatch queue…</div> : queue.isError ? <Err e={queue.error} /> : !rows.length ? <Empty t="No dispatch requests match these filters." /> :
        <div className="stack">{rows.map(r => {
          const expandedNow = expanded === r.id;
          const canRespond = isCore || r.assigned_to === me?.id || r.created_by === me?.id;
          const closed = ["RESOLVED", "VERIFIED"].includes(r.status);
          return <article className="panel" key={r.id} style={{ padding: 18, marginBottom: 12, borderLeft: r.overdue ? "4px solid #c43d3d" : r.priority === "CRITICAL" ? "4px solid #d97706" : undefined }}>
            <div className="row-between" style={{ alignItems: "flex-start", gap: 12 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="mu small">{eventNames.get(r.event_id) || "Event unavailable"} · {r.venue} · {r.category}</div>
                <h3 style={{ margin: "6px 0" }}>{r.title}</h3>
                <p style={{ whiteSpace: "pre-wrap" }}>{r.description}</p>
              </div>
              <div className="btns" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
                <Chip v={r.priority} />
                <Chip v={statusLabel(r.status)} />
                {r.overdue && <Chip v="OVERDUE" />}
              </div>
            </div>
            <div className="form-grid" style={{ marginTop: 12 }}>
              <div><div className="mu small">Raised</div><b>{dateLabel(r.created_at)}</b></div>
              <div><div className="mu small">Response deadline</div><b>{dateLabel(r.due_at)}</b></div>
              <div><div className="mu small">Age</div><b>{mins(r.age_minutes)}</b></div>
              <div><div className="mu small">Assigned responder</div><b>{r.assigned_to ? userNames.get(r.assigned_to) || "Member unavailable" : "Unassigned"}</b></div>
            </div>
            {!closed && <div style={{ marginTop: 14 }}>
              <Field l="Update / resolution note"><input value={messages[r.id] || ""} onChange={e => setMessages(old => ({ ...old, [r.id]: e.target.value }))} placeholder="Add context for the next action…" /></Field>
              <div className="btns" style={{ flexWrap: "wrap", marginTop: 8 }}>
                {isCore && <><select value={assignees[r.id] || ""} onChange={e => setAssignees(old => ({ ...old, [r.id]: e.target.value }))}><option value="">Choose responder…</option>{(users.data || []).map((u: any) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}</select><button className="btn" disabled={!assignees[r.id] || act.isPending} onClick={() => doAction(r, "assign")}>Assign</button></>}
                {["REPORTED", "ESCALATED"].includes(r.status) && <button className="ghost" disabled={act.isPending} onClick={() => doAction(r, "acknowledge")}>Acknowledge</button>}
                {r.assigned_to === me?.id && ["ASSIGNED", "ACKNOWLEDGED", "ESCALATED"].includes(r.status) && <button className="ghost" disabled={act.isPending} onClick={() => doAction(r, "accept")}>Accept</button>}
                {(isCore || r.assigned_to === me?.id) && ["ASSIGNED", "ACKNOWLEDGED", "ACCEPTED"].includes(r.status) && <button className="ghost" disabled={act.isPending} onClick={() => doAction(r, "start")}>Start work</button>}
                {canRespond && ["ASSIGNED", "ACCEPTED", "IN_PROGRESS"].includes(r.status) && <button className="ghost" disabled={act.isPending || (messages[r.id] || "").trim().length < 3} onClick={() => doAction(r, "block")}>Mark blocked</button>}
                {canRespond && <button className="btn" disabled={act.isPending || (messages[r.id] || "").trim().length < 3} onClick={() => doAction(r, "resolve")}>Submit resolution</button>}
                {isCore && <button className="ghost danger" disabled={act.isPending || (messages[r.id] || "").trim().length < 3} onClick={() => doAction(r, "escalate")}>Escalate</button>}
              </div>
            </div>}
            {r.resolution && <div className="panel" style={{ padding: 12, marginTop: 12 }}><b>Resolution submitted</b><p>{r.resolution}</p></div>}
            <div className="row-between" style={{ marginTop: 14 }}>
              <button className="ghost" onClick={() => setExpanded(expandedNow ? null : r.id)}>{expandedNow ? "Hide activity" : "View activity timeline"}</button>
              {isCore && r.status === "RESOLVED" && <button className="btn" disabled={act.isPending} onClick={() => doAction(r, "verify", "Verified by control room.")}>Verify and close</button>}
              {r.status === "VERIFIED" && <Chip v="CLOSED" />}
            </div>
            {expandedNow && <div className="panel" style={{ padding: 14, marginTop: 12 }}>
              <div className="row-between"><h3>Request timeline</h3><span className="mu small">{timeline.data?.length || 0} recorded steps</span></div>
              {timeline.isLoading ? "Loading activity…" : timeline.isError ? <Err e={timeline.error} /> : !timeline.data?.length ? <Empty t="No activity recorded yet." /> :
                <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>{timeline.data.map((u: any, index: number) => <li key={u.id} style={{ display: "grid", gridTemplateColumns: "28px minmax(0,1fr)", gap: 10, padding: "10px 0" }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}><span style={{ width: 24, height: 24, borderRadius: 99, display: "grid", placeItems: "center", background: "var(--surface-secondary, #eef2f7)", fontSize: 12 }}>{index + 1}</span>{index < (timeline.data?.length || 0)-1 && <span style={{ width: 1, flex: 1, minHeight: 18, background: "var(--border, #d7dce2)" }} />}</div>
                  <div><b>{statusLabel(u.action)}</b><div className="mu small">{dateLabel(u.created_at)}</div><p style={{ margin: "4px 0 0" }}>{u.message}</p></div>
                </li>)}</ol>}
            </div>}
            <Err e={act.error} />
          </article>;
        })}</div>}
    </section>

  </main>;
}
