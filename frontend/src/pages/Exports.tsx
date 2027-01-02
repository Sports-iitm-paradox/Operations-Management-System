import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, download } from "../api";
import { Err, Field } from "../ui";
import { Navigate } from "react-router-dom";
import { useMe } from "../me";

type ExportCard = { title: string; description: string; endpoint: string; filename: string; formats?: ("xlsx"|"csv")[] };

export default function Exports() {
  const me = useMe();
  const [event, setEvent] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState("");
  if (!me) return null;
  if (!["CORE", "DEPUTY_CORE"].includes(me.role)) return <Navigate to="/" replace />;
  const evs = useQuery({ queryKey: ["events"], queryFn: () => api<any[]>("/events?limit=200") });

  const groups: { heading: string; description: string; cards: ExportCard[] }[] = [
    { heading: "People & operations", description: "Staffing, attendance, tasks and issue reporting.", cards: [
      { title: "Issue log", description: "Issue severity, ownership, deadlines, resolution and closure history.", endpoint: "/exports/issues", filename: "issues" },
      { title: "Duty roster", description: "Assignments, session roles, attendance and overrides.", endpoint: "/exports/duties", filename: "duties" },
      { title: "Attendance", description: "Scheduled and actual check-in/out, lateness and planned hours.", endpoint: "/exports/attendance", filename: "attendance" },
      { title: "Tasks", description: "Event, vertical, assignee, creator, priority, status and deadlines.", endpoint: "/exports/tasks", filename: "tasks" },
    ]},
    { heading: "Inventory reports", description: "Downloadable inventory records in Excel or CSV format.", cards: [
      { title: "Inventory catalogue", description: "Item codes, categories, tracking modes, stock totals, availability and active status.", endpoint: "/inventory/export/catalogue", filename: "inventory-catalogue" },
      { title: "Serialized asset register", description: "Serial numbers, item details, condition, notes and attached photo counts.", endpoint: "/inventory/export/assets", filename: "inventory-assets" },
      { title: "Inventory movements", description: "Issue, return, consumption, damage, event custody, POCs and handover notes.", endpoint: "/inventory/export/movements", filename: "inventory-movements" },
    ]},
    { heading: "Performance & readiness analytics", description: "Management reports for team capacity and event delivery risk.", cards: [
      { title: "Team workload report", description: "Assigned tasks, open workload, overdue tasks and completion rates by person.", endpoint: "/reports/task-workload", filename: "team-workload" },
      { title: "Event readiness report", description: "Readiness percentage, completed checks and critical blockers by event.", endpoint: "/reports/event-readiness", filename: "event-readiness" },
    ]},
    { heading: "Venue operations", description: "Dispatch requests and a separate chronological action log.", cards: [
      { title: "Dispatch request register", description: "All accessible requests, locations, priorities, owners, deadlines and resolution status.", endpoint: "/dispatch/export/requests", filename: "dispatch-requests" },
      { title: "Dispatch activity timeline", description: "Every acknowledgement, assignment, response, escalation, resolution and verification update.", endpoint: "/dispatch/export/activity", filename: "dispatch-activity" },
    ]},
  ];

  const go = async (card: ExportCard, format: "xlsx"|"csv") => {
    const key = card.filename + format;
    setErr(null); setBusy(key);
    try {
      const query = `?format=${format}${event ? `&event_id=${encodeURIComponent(event)}` : ""}`;
      await download(card.endpoint + query, `${card.filename}.${format}`);
    } catch (e) { setErr(e); }
    finally { setBusy(""); }
  };

  return <>
    <div className="cal-title-section">
      <h1>Reports & exports</h1>
      <div className="cal-title-sub">Download operational records for analysis, reporting and handover.</div>
    </div>
    <section className="panel" style={{ padding: 18, marginBottom: 16 }}>
      <Field l="Filter by event (optional)">
        <select value={event} onChange={e => setEvent(e.target.value)}>
          <option value="">All events I can access</option>
          {evs.data?.map((e: any) => <option key={e.id} value={e.id}>{e.name || e.code}</option>)}
        </select>
      </Field>
      <p className="mu small">The event filter applies to event-scoped operational and dispatch exports. Inventory catalogue and asset reports remain global inventory registers.</p>
    </section>
    <Err e={err} />
    {groups.map(group => <section key={group.heading} style={{ marginTop: 22 }}>
      <div className="section-head"><div><h2>{group.heading}</h2><p className="mu small">{group.description}</p></div></div>
      <div className="grid-cards">
        {group.cards.map(card => <article className="card" key={card.filename} style={{ padding: 18 }}>
          <b style={{ fontSize: 16 }}>{card.title}</b>
          <p className="mu" style={{ fontSize: 13, margin: "6px 0 14px" }}>{card.description}</p>
          <div className="btns">
            {(["xlsx","csv"] as const).map(format => <button key={format} className={format==="xlsx"?"btn":"ghost"} disabled={!!busy} onClick={() => go(card,format)}>
              {busy===card.filename+format ? "Preparing…" : format==="xlsx" ? "Excel (.xlsx)" : "CSV"}
            </button>)}
          </div>
        </article>)}
      </div>
    </section>)}
    <p className="mu small center" style={{ marginTop: 24 }}>Exports follow your role permissions. Every download is recorded in the audit trail.</p>
  </>;
}
