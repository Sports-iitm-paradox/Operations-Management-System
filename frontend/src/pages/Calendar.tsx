import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../api";

import { SCHEDULE_MANAGERS, LIVE, useMe } from "../me";

import {

  Chip,

  Empty,

  Err,

  Field,

  fmtDT,

  fmtFullDate,

  fmtShortDate,

  fmtT,

  fmtTimeParts,

  Icon,

  label,

  Sheet,

} from "../ui";

function dayKey(d: Date) {

  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

}

function getMonday(d: Date) {

  const date = new Date(d);

  const day = (date.getDay() + 6) % 7;

  date.setDate(date.getDate() - day);

  date.setHours(0, 0, 0, 0);

  return date;

}

function StaffRow({ s, users }: { s: any; users: any[] }) {

  const qc = useQueryClient();

  const [mode, setMode] = useState<"" | "re" | "x">("");

  const [who, setWho] = useState("");

  const [why, setWhy] = useState("");

  const done = {

    onSuccess: () => {

      setMode("");

      setWhy("");

      qc.invalidateQueries();

    },

  };

  const re = useMutation({

    mutationFn: () =>

      api(`/duties/${s.duty_id}/reassign`, "POST", { user_id: who, reason: why }),

    ...done,

  });

  const cx = useMutation({

    mutationFn: () =>

      api(`/duties/${s.duty_id}/cancel`, "POST", { reason: why }),

    ...done,

  });

  return (

    <div className="staff">

      <div className="bar">

        <span>

          <Chip v={s.kind} /> <b>{s.name}</b>

        </span>

        <span className="mu small">{s.checked_in ? "Checked in" : label(s.status)}</span>

      </div>

      {users.length > 0 && !mode && (

        <div className="btns" style={{ marginTop: 8 }}>

          <button className="ghost" onClick={() => setMode("re")}>

            Reassign

          </button>

          <button className="ghost danger" onClick={() => setMode("x")}>

            Cancel duty

          </button>

        </div>

      )}

      {mode && (

        <>

          <Field l={mode === "re" ? "New person" : "Reason"}>

            {mode === "re" ? (

              <select value={who} onChange={(e) => setWho(e.target.value)}>

                <option value="">Select</option>

                {users

                  .filter((u) => u.id !== s.user_id)

                  .map((u) => (

                    <option key={u.id} value={u.id}>

                      {u.name}

                    </option>

                  ))}

              </select>

            ) : (

              <input

                value={why}

                onChange={(e) => setWhy(e.target.value)}

                placeholder="Why is this being cancelled?"

              />

            )}

          </Field>

          {mode === "re" && (

            <Field l="Reason">

              <input

                value={why}

                onChange={(e) => setWhy(e.target.value)}

                placeholder="Why is this changing?"

              />

            </Field>

          )}

          <Err e={re.error || cx.error} />

          <div className="btns">

            <button className="ghost" onClick={() => setMode("")}>

              Back

            </button>

            <button

              className="btn"

              disabled={why.length < 3 || (mode === "re" && !who)}

              onClick={() => (mode === "re" ? re : cx).mutate()}

            >

              Confirm

            </button>

          </div>

        </>

      )}

    </div>

  );

}

function AssignForm({ session, users }: { session: any; users: any[] }) {

  const qc = useQueryClient();

  const [user, setUser] = useState("");

  const [kind, setKind] = useState(session.missing[0] || "BACKUP");

  const [why, setWhy] = useState("");

  const m = useMutation({

    mutationFn: () =>

      api("/duties", "POST", {

        session_id: session.id,

        user_id: user,

        kind,

        override_reason: why || undefined,

      }),

    onSuccess: () => {

      setUser("");

      setWhy("");

      qc.invalidateQueries();

    },

  });

  const clash = (m.error as Error | null)?.message === "Scheduling conflict";

  return (

    <div className="panel">

      <b>Assign a duty</b>

      <Field l="Person">

        <select value={user} onChange={(e) => setUser(e.target.value)}>

          <option value="">Select</option>

          {users

            .filter((u) => u.active)

            .map((u) => (

              <option key={u.id} value={u.id}>

                {u.name}

              </option>

            ))}

        </select>

      </Field>

      <Field l="Duty type">

        <select value={kind} onChange={(e) => setKind(e.target.value)}>

          {["POC", "BACKUP", "COORDINATOR"].map((k) => (

            <option key={k} value={k}>

              {label(k)}

            </option>

          ))}

        </select>

      </Field>

      {clash && (

        <>

          <p className="err">

            This person has an overlapping duty or less than the required gap between duties. Enter

            a reason to override.

          </p>

          <Field l="Override reason">

            <input value={why} onChange={(e) => setWhy(e.target.value)} />

          </Field>

        </>

      )}

      {!clash && <Err e={m.error} />}

      <button

        className="btn block"

        disabled={!user || m.isPending || (clash && why.length < 3)}

        onClick={() => m.mutate()}

      >

        {clash ? "Assign with override" : "Assign"}

      </button>

    </div>

  );

}

export default function Calendar() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("search") === "1") { setSearchOpen(true); navigate("/calendar", { replace: true }); }
  }, [location.search, navigate]);

  const me = useMe();

  const canAssign = SCHEDULE_MANAGERS.includes(me?.role);

  const [anchorDate, setAnchorDate] = useState(() => new Date());

  const [sel, setSel] = useState(() => dayKey(new Date()));

  const [openId, setOpenId] = useState<string | null>(null);
  const [sessionEditOpen, setSessionEditOpen] = useState(false);
  const [sessionForm, setSessionForm] = useState({ stage: "", starts_at: "", ends_at: "", venue: "" });
  const canManageSchedule = ["CORE", "DEPUTY_CORE", "SUPER_COORDINATOR"].includes(me?.role);
  const qc = useQueryClient();

  const sessionUpdate = useMutation({
    mutationFn: () => api(`/sessions/${openId}`, "PATCH", {
      stage: sessionForm.stage.trim(),
      starts_at: new Date(sessionForm.starts_at).toISOString(),
      ends_at: new Date(sessionForm.ends_at).toISOString(),
      venue: sessionForm.venue.trim() || null,
    }),
    onSuccess: () => {
      setSessionEditOpen(false);
      qc.invalidateQueries({ queryKey: ["cal"] });
      qc.invalidateQueries({ queryKey: ["event-workspace-sessions"] });
      qc.invalidateQueries({ queryKey: ["event-workspace-duties"] });
      qc.invalidateQueries({ queryKey: ["duties"] });
    },
  });

  const [viewMode, setViewMode] = useState<"week" | "month">("week");
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);

  // Week calculation (Monday through Sunday)

  const monday = useMemo(() => getMonday(anchorDate), [anchorDate]);

  const weekDays = useMemo(

    () =>

      Array.from({ length: 7 }, (_, i) => {

        const d = new Date(monday);

        d.setDate(monday.getDate() + i);

        return d;

      }),

    [monday]

  );

  // Month calculation (42 cells grid)

  const monthStart = useMemo(() => {

    const d = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);

    const day = (d.getDay() + 6) % 7;

    d.setDate(1 - day);

    d.setHours(0, 0, 0, 0);

    return d;

  }, [anchorDate]);

  const monthCells = useMemo(

    () =>

      Array.from({ length: 42 }, (_, i) => {

        const d = new Date(monthStart);

        d.setDate(monthStart.getDate() + i);

        return d;

      }),

    [monthStart]

  );

  // Broad query range to cover both current month & week

  const qStart = useMemo(() => {

    const d = new Date(anchorDate.getFullYear(), anchorDate.getMonth() - 1, 1);

    return d;

  }, [anchorDate]);

  const qEnd = useMemo(() => {

    const d = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 2, 0);

    return d;

  }, [anchorDate]);

  const taskQuery = useQuery({
    queryKey: ["calendar-tasks"],
    queryFn: () => api<any[]>("/tasks?limit=200"),
    ...LIVE,
  });

  const q = useQuery({

    queryKey: ["cal", dayKey(qStart), dayKey(qEnd)],

    queryFn: () =>

      api<any[]>(

        `/calendar?start=${encodeURIComponent(qStart.toISOString())}&end=${encodeURIComponent(

          qEnd.toISOString()

        )}`

      ),

    ...LIVE,

  });

  const users = useQuery({

    queryKey: ["users-all"],

    queryFn: () => api<any[]>("/users?limit=200"),

    enabled: canAssign,

  });

  const by = useMemo(() => {

    const m: Record<string, any[]> = {};

    (q.data || []).forEach((s) => {

      const k = dayKey(new Date(s.starts_at));

      (m[k] = m[k] || []).push(s);

    });

    return m;

  }, [q.data]);

  const today = dayKey(new Date());

  const agenda = (by[sel] || []).filter((s: any) => !searchTerm.trim() || `${s.event_name || ""} ${s.stage || ""} ${s.venue || ""}`.toLowerCase().includes(searchTerm.trim().toLowerCase()));
  // Calendar task deadlines are personal: only tasks assigned to the signed-in user.
  const assignedTasks = (taskQuery.data || []).filter((t: any) =>
    t.assigned_to === me?.id && !!t.deadline
  );
  const tasksByDay = useMemo(() => {
    const m: Record<string, any[]> = {};
    assignedTasks.forEach((t: any) => {
      const d = new Date(t.deadline);
      if (!Number.isNaN(d.getTime())) {
        const k = dayKey(d);
        (m[k] = m[k] || []).push(t);
      }
    });
    return m;
  }, [taskQuery.data, me?.id]);
  const selectedTasks = tasksByDay[sel] || [];


  const open = q.data?.find((s) => s.id === openId);

  const shiftWeek = (delta: number) => {

    const d = new Date(anchorDate);

    d.setDate(d.getDate() + delta * 7);

    setAnchorDate(d);

    setSel(dayKey(d));

  };

  const shiftMonth = (delta: number) => {

    const d = new Date(anchorDate);

    d.setMonth(d.getMonth() + delta);

    setAnchorDate(d);

  };

  const selDateObj = new Date(sel + "T00:00:00");

  const monthHeaderLabel = anchorDate.toLocaleString([], { month: "short", year: "numeric" }).toUpperCase();

  // Upcoming sessions from the selected date onward, ordered chronologically.
  const upcomingEvents = useMemo(() => {
    const now = new Date();
    return (q.data || [])
      .filter((s: any) => {
        const start = new Date(s.starts_at);
        const key = dayKey(start);
        return key > sel || (key === sel && (sel !== dayKey(now) || start >= now));
      })
      .sort((a: any, b: any) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  }, [q.data, sel]);
  const searchedUpcomingEvents = upcomingEvents.filter((s: any) => !searchTerm.trim() || `${s.event_name || ""} ${s.stage || ""} ${s.venue || ""}`.toLowerCase().includes(searchTerm.trim().toLowerCase()));
  const visibleUpcomingEvents = showAllUpcoming ? searchedUpcomingEvents : searchedUpcomingEvents.slice(0, 5);

  return (

    <>

      {/* Title Section */}

      <div className="cal-title-section">

        <h1>Calendar</h1>

        <div className="cal-title-sub">Your schedule and upcoming duties</div>

      </div>
      {searchOpen && <div className="calendar-search-bar"><Icon n="search" s={17}/><input autoFocus value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} placeholder="Search events, sessions or venues…" aria-label="Search schedule"/><button type="button" className="btn-quiet" onClick={()=>{setSearchTerm("");setSearchOpen(false);}}>Close</button></div>}

      {/* Week Navigator Card (matching Reference Design) */}

      <div className="week-strip-card">

        <div className="week-nav-header">

          <button

            className="icon-btn"

            onClick={() => (viewMode === "week" ? shiftWeek(-1) : shiftMonth(-1))}

            aria-label="Previous"

          >

            <Icon n="left" s={18} />

          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>

            <span className="week-month-label">{monthHeaderLabel}</span>

            <button

              className="ghost"

              style={{

                padding: "3px 8px",

                fontSize: 11,

                minHeight: 24,

                borderRadius: 6,

              }}

              onClick={() => setViewMode(viewMode === "week" ? "month" : "week")}

            >

              {viewMode === "week" ? "Month view" : "Week view"}

            </button>

          </div>

          <button

            className="icon-btn"

            onClick={() => (viewMode === "week" ? shiftWeek(1) : shiftMonth(1))}

            aria-label="Next"

          >

            <Icon n="right" s={18} />

          </button>

        </div>

        {viewMode === "week" ? (

          <div className="week-days-row">

            {weekDays.map((d) => {

              const k = dayKey(d);

              const isSelected = k === sel;

              const hasEvents = (by[k] || []).length > 0 || (tasksByDay[k] || []).length > 0;

              const hasGap = (by[k] || []).some((s) => s.missing?.includes("POC"));

              const dayName = d.toLocaleDateString([], { weekday: "short" });

              return (

                <div key={k} className="week-day-col">

                  <span

                    className="week-day-name"

                    style={isSelected ? { color: "var(--ac)", fontWeight: 700 } : {}}

                  >

                    {dayName}

                  </span>

                  <button

                    className={`week-day-btn ${isSelected ? "active" : ""}`}

                    onClick={() => setSel(k)}

                    aria-label={`${k}, ${(by[k]?.length || 0) + (tasksByDay[k]?.length || 0)} schedule items`}

                  >

                    <span>{d.getDate()}</span>

                    {hasEvents && !isSelected && (

                      <span className={`week-day-dot ${hasGap ? "alert" : ""}`} />

                    )}

                  </button>

                </div>

              );

            })}

          </div>

        ) : (

          <div className="cal" role="grid" style={{ margin: "10px 0 0" }}>

            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (

              <div key={i} className="dow">

                {d}

              </div>

            ))}

            {monthCells.map((d) => {

              const k = dayKey(d);

              const ss = by[k] || [];
              const dayTaskCount = (tasksByDay[k] || []).length;

              const gap = ss.some((s) => s.missing?.includes("POC"));

              return (

                <button

                  key={k}

                  className={

                    "day" +

                    (d.getMonth() !== anchorDate.getMonth() ? " off" : "") +

                    (k === sel ? " sel" : "") +

                    (k === today ? " today" : "")

                  }

                  onClick={() => {

                    setSel(k);

                    setViewMode("week");

                  }}

                  aria-label={`${k}, ${ss.length} sessions`}

                >

                  <span>{d.getDate()}</span>

                  <i className="dots">

                    {[...ss, ...(tasksByDay[k] || [])].slice(0, 3).map((_, j) => (

                      <b key={j} className={gap ? "gap" : ""} />

                    ))}

                  </i>

                </button>

              );

            })}

          </div>

        )}

      </div>

      {/* Selected Day Schedule Section */}

      <div className="section-header">

        <h3 style={{ fontSize: 16 }}>{fmtFullDate(selDateObj)}</h3>

        <span className="mu small">

          {agenda.length + selectedTasks.length} {agenda.length + selectedTasks.length === 1 ? "item" : "items"}

        </span>

      </div>

      {q.isLoading ? (
        <p className="mu center" style={{ padding: 24 }}>
          Loading schedule...
        </p>
      ) : q.isError ? (
        <Err e={q.error} />
      ) : agenda.length === 0 ? (
        <Empty t="No sessions scheduled for this day." />
      ) : (
        <div className="timeline-list">
          {agenda.map((s: any) => {
            const startParts = fmtTimeParts(s.starts_at);
            const myDuty = s.staff?.find((x: any) => x.user_id === me?.id);
            const roleBadge = myDuty?.kind || "Event access";

            return (
              <div key={s.id} className="timeline-item">
                <div className="timeline-time-col">
                  <span className="time-large">{startParts.time}</span>
                  <span className="time-ampm">{startParts.ampm}</span>
                  <span className="time-end">to {fmtT(s.ends_at)}</span>
                </div>
                <div className="timeline-line-marker">
                  <div className="marker-dot" />
                  <div className="timeline-line" />
                </div>
                <button
                  className="timeline-card"
                  onClick={() => setOpenId(s.id)}
                  aria-label={`View ${s.event_name}`}
                >
                  <div className="timeline-card-content">
                    <span className="timeline-event-name">{s.event_name}</span>
                    <span className="timeline-event-sub">{s.stage}</span>
                    <div className="timeline-badges-row">
                      <Chip v={roleBadge} />
                      <div className="timeline-location">
                        <Icon n="pin" s={14} />
                        <span>{s.venue || s.location || (s.meet_url ? "Online" : "Venue not set")}</span>
                      </div>
                    </div>
                  </div>
                  <Icon n="chevronRight" s={18} className="row-card-chevron" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Assigned task deadlines on the selected date */}
      {selectedTasks.length > 0 && (
        <section style={{ marginTop: 18 }}>
          <div className="section-header">
            <h3>Task deadlines</h3>
            <span className="mu small">{selectedTasks.length} assigned to you</span>
          </div>
          <div className="timeline-list">
            {selectedTasks.map((t: any) => (
              <div key={`task-${t.id}`} className="timeline-item">
                <div className="timeline-time-col">
                  <span className="time-large">{fmtT(t.deadline)}</span>
                  <span className="time-ampm">DUE</span>
                </div>
                <div className="timeline-line-marker"><div className="marker-dot" /><div className="timeline-line" /></div>
                <div className="timeline-card" style={{ cursor: "default" }}>
                  <div className="timeline-card-content">
                    <span className="timeline-event-name">{t.title}</span>
                    <span className="timeline-event-sub">{t.event_name || t.event?.name || "Department task"}</span>
                    <div className="timeline-badges-row"><Chip v={t.priority || "MEDIUM"} /><Chip v={t.status || "OPEN"} /></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {taskQuery.isError && <Err e={taskQuery.error} />}

      {/* "Upcoming this week" Section */}

      {!q.isLoading && !q.isError && upcomingEvents.length > 0 && (

        <div style={{ marginTop: 28 }}>

          <div className="section-header">

            <h3>Upcoming sessions</h3>

            {upcomingEvents.length > 5 && (
              <button
                className="section-link"
                onClick={() => setShowAllUpcoming((v) => !v)}
                style={{ background: "none", border: 0, cursor: "pointer" }}
              >
                {showAllUpcoming ? "Show fewer" : "See all"}
              </button>
            )}

          </div>

          <div className="upcoming-list">

            {visibleUpcomingEvents.map((ev) => {
              const dObj = new Date(ev.starts_at);
              return {
                id: ev.id,
                day: dObj.getDate(),
                month: dObj.toLocaleString([], { month: "short" }).toUpperCase(),
                title: ev.event_name,
                category: ev.stage,
                time: `${fmtT(ev.starts_at)} – ${fmtT(ev.ends_at)}`,
                role: ev.staff?.find((x: any) => x.user_id === me?.id)?.kind || "Event access",
              };
            }).map((item) => (
              <button

                key={item.id}

                className="upcoming-card"

                onClick={() => { setOpenId(item.id); setSessionEditOpen(false); sessionUpdate.reset(); }}

              >

                <div className="upcoming-left">

                  <div className="date-box">

                    <span className="date-box-num">{item.day}</span>

                    <span className="date-box-month">{item.month}</span>

                  </div>

                  <div className="upcoming-info">

                    <span className="upcoming-title">{item.title}</span>

                    <div className="upcoming-meta">
                      <span className="upcoming-time">{item.time}</span>
                      <span className="upcoming-cat">{item.category}</span>
                      <Chip v={item.role} />
                    </div>

                  </div>

                </div>

                <Icon n="chevronRight" s={18} className="row-card-chevron" />

              </button>

            ))}

          </div>

        </div>

      )}

      {/* Session Detail Sheet */}

      {open && (

        <Sheet

          title={`${open.event_name}: ${open.stage}`}

          onClose={() => { setOpenId(null); setSessionEditOpen(false); sessionUpdate.reset(); }}

        >

          <div

            style={{

              display: "flex",

              alignItems: "center",

              justifyContent: "space-between",

              marginBottom: 14,

            }}

          >

            <span className="mu">

              {fmtT(open.starts_at)} to {fmtT(open.ends_at)}

            </span>

            <Chip v={open.event_status || open.status} />

          </div>

          {(open.meet_url || open.stream_url) && (

            <div className="btns" style={{ marginBottom: 16 }}>

              {open.meet_url && (

                <a

                  className="ghost"

                  href={open.meet_url}

                  target="_blank"

                  rel="noreferrer"

                  style={{ gap: 6 }}

                >

                  Meeting link

                </a>

              )}

              {open.stream_url && (

                <a

                  className="ghost"

                  href={open.stream_url}

                  target="_blank"

                  rel="noreferrer"

                  style={{ gap: 6 }}

                >

                  Livestream

                </a>

              )}

            </div>

          )}

          {canManageSchedule && (
            <div className="calendar-session-edit" style={{ marginBottom: 18 }}>
              {!sessionEditOpen ? (
                <button className="ghost" type="button" onClick={() => {
                  const localValue = (value: string) => {
                    const d = new Date(value);
                    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
                  };
                  setSessionForm({ stage: open.stage || "", starts_at: localValue(open.starts_at), ends_at: localValue(open.ends_at), venue: open.venue || "" });
                  setSessionEditOpen(true);
                }}>Edit session details</button>
              ) : (
                <div className="panel" style={{ padding: 14 }}>
                  <h4 style={{ marginTop: 0 }}>Edit session details</h4>
                  <Field l="Session name / stage"><input value={sessionForm.stage} onChange={e => setSessionForm(v => ({ ...v, stage: e.target.value }))} /></Field>
                  <div className="form-grid-two">
                    <Field l="Start time"><input type="datetime-local" value={sessionForm.starts_at} onChange={e => setSessionForm(v => ({ ...v, starts_at: e.target.value }))} /></Field>
                    <Field l="End time"><input type="datetime-local" value={sessionForm.ends_at} onChange={e => setSessionForm(v => ({ ...v, ends_at: e.target.value }))} /></Field>
                  </div>
                  <Field l="Venue"><input value={sessionForm.venue} onChange={e => setSessionForm(v => ({ ...v, venue: e.target.value }))} placeholder="Enter venue" /></Field>
                  <p className="mu small">Changing the session time also updates its active duty timings.</p>
                  <Err e={sessionUpdate.error} />
                  <div className="btns">
                    <button className="btn" type="button" disabled={sessionUpdate.isPending || !sessionForm.stage.trim() || !sessionForm.starts_at || !sessionForm.ends_at || new Date(sessionForm.ends_at) <= new Date(sessionForm.starts_at)} onClick={() => sessionUpdate.mutate()}>{sessionUpdate.isPending ? "Saving…" : "Save changes"}</button>
                    <button className="ghost" type="button" onClick={() => { setSessionEditOpen(false); sessionUpdate.reset(); }}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          )}

          <h4>Staffing & duty assignments</h4>

          {open.staff.length === 0 && <Empty t="Nobody assigned yet." />}

          {open.staff.map((x: any) => (

            <StaffRow key={x.duty_id} s={x} users={canAssign ? users.data || [] : []} />

          ))}

          {open.missing.length > 0 && (

            <p className="err" style={{ marginTop: 12 }}>

              Missing: {open.missing.map(label).join(", ")}

            </p>

          )}

          {canAssign && <AssignForm session={open} users={users.data || []} />}

        </Sheet>

      )}

    </>

  );

}