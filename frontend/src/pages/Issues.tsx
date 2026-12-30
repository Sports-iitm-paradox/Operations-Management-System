import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, openFile, fetchBlob, prepareFile, sendFile } from "../api";
import { LIVE } from "../me";
import { Chip, Empty, Err, Field, Icon, Sheet, fmtDT, label } from "../ui";

const STATUSES = [
  "",
  "REPORTED",
  "TRIAGED",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLUTION_SUBMITTED",
  "VERIFIED",
  "CLOSED",
  "REOPENED",
];

function Detail({ i, onClose }: { i: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [owner, setOwner] = useState("");
  const [imageViewer, setImageViewer] = useState<{url:string;name:string}|null>(null);
  useEffect(()=>{if(!imageViewer)return;const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape"){URL.revokeObjectURL(imageViewer.url);setImageViewer(null)}};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey)},[imageViewer]);
  const openAttachment = async (a:any) => {
    const isImage = (a.content_type||"").startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(a.filename||"");
    if(!isImage){openFile(`/attachments/${a.id}`);return;}
    const blob=await fetchBlob(`/attachments/${a.id}`);
    const url=URL.createObjectURL(blob);
    setImageViewer(old=>{if(old?.url)URL.revokeObjectURL(old.url);return {url,name:a.filename}});
  };
  const hist = useQuery({
    queryKey: ["hist", i.id, i.status],
    queryFn: () => api<any[]>(`/issues/${i.id}/history`),
  });
  const users = useQuery({
    queryKey: ["users-all"],
    queryFn: () => api<any[]>("/users?limit=200"),
    retry: false,
  });
  const atts = useQuery({
    queryKey: ["att", i.id],
    queryFn: () => api<any[]>(`/issues/${i.id}/attachments`),
  });
  const up = useMutation({
    mutationFn: async (f: File) =>
      sendFile(
        `/issues/${i.id}/attachments?filename=${encodeURIComponent(f.name)}`,
        await prepareFile(f)
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["att", i.id] }),
  });
  const mv = useMutation({
    mutationFn: (to: string) => api(`/issues/${i.id}/transition`, "POST", { to, note }),
    onSuccess: () => {
      setNote("");
      qc.invalidateQueries();
    },
  });
  const as = useMutation({
    mutationFn: () => api(`/issues/${i.id}/assign`, "POST", { owner_id: owner }),
    onSuccess: () => qc.invalidateQueries(),
  });

  return (
    <Sheet title={i.ref} onClose={onClose}>
      <div className="chips" style={{ marginBottom: 12 }}>
        <Chip v={i.severity} />
        <Chip v={i.status} />
      </div>
      <h3 style={{ margin: "4px 0 8px", fontSize: 18 }}>{i.title}</h3>
      <p style={{ color: "var(--fg-secondary)", fontSize: 14 }}>{i.description}</p>
      <p className="mu small" style={{ marginTop: 8 }}>
        Respond by {fmtDT(i.respond_by)} · Resolve by {fmtDT(i.resolve_by)}
      </p>
      {i.resolution && <p className="ok-t">Resolution: {i.resolution}</p>}

      <h4>Evidence & Attachments</h4>
      {atts.data?.map((a) => (
        <button
          key={a.id}
          className="ghost att"
          onClick={() => void openAttachment(a)}
        >
          <Icon n="file" s={16} />
          <span>
            {a.filename} · {Math.max(1, Math.round(a.size / 1024))} KB
          </span>
        </button>
      ))}
      <label className="ghost att add">
        <Icon n="plus" s={16} />
        <span>{up.isPending ? "Uploading..." : "Add photo or PDF"}</span>
        <input
          type="file"
          hidden
          accept="image/*,application/pdf"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) up.mutate(f);
            e.target.value = "";
          }}
        />
      </label>
      <Err e={up.error} />
      {imageViewer&&<div role="dialog" aria-modal="true" aria-label="Issue attachment preview" onClick={()=>{URL.revokeObjectURL(imageViewer.url);setImageViewer(null)}} style={{position:"fixed",inset:0,zIndex:1200,background:"rgba(8,12,20,.88)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
        <div onClick={e=>e.stopPropagation()} style={{position:"relative",background:"var(--surface, #fff)",color:"var(--text, #111)",borderRadius:16,padding:16,maxWidth:"min(100%,1000px)",maxHeight:"90vh",width:"100%",display:"flex",flexDirection:"column",gap:12}}>
          <div className="row-between"><b>{imageViewer.name}</b><button className="ghost" aria-label="Close image viewer" onClick={()=>{URL.revokeObjectURL(imageViewer.url);setImageViewer(null)}}>✕</button></div>
          <img src={imageViewer.url} alt={imageViewer.name} style={{maxWidth:"100%",maxHeight:"75vh",objectFit:"contain",margin:"0 auto"}}/>
        </div>
      </div>}

      {users.data && ["REPORTED", "TRIAGED", "REOPENED"].includes(i.status) && (
        <div className="panel">
          <Field l="Assign owner">
            <select value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Select owner</option>
              {users.data
                .filter((u: any) => u.active)
                .map((u: any) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </Field>
          <button className="btn block" disabled={!owner} onClick={() => as.mutate()}>
            Assign
          </button>
          <Err e={as.error} />
        </div>
      )}

      {i.allowed.length > 0 && (
        <div className="panel">
          <Field l="Note (required to resolve, cancel or reopen)">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add transition notes or resolution details"
            />
          </Field>
          <div className="btns">
            {i.allowed.map((to: string) => (
              <button key={to} className="btn" onClick={() => mv.mutate(to)}>
                {label(to)}
              </button>
            ))}
          </div>
          <Err e={mv.error} />
        </div>
      )}

      <h4>Timeline</h4>
      {hist.data?.map((h) => (
        <div className="tl" key={h.id}>
          <b>{fmtDT(h.at)}</b>{" "}
          {h.from_status ? label(h.from_status) + " to " : "Reported as "}
          {label(h.to_status)}
          {h.note ? `: ${h.note}` : ""}
        </div>
      ))}
    </Sheet>
  );
}

export default function Issues() {
  const location = useLocation(); const navigate = useNavigate();
  const qc = useQueryClient();
  const [status, setS] = useState("");
  const [q, setQ] = useState("");
  const [openId, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  useEffect(()=>{ if(new URLSearchParams(location.search).get("capture")==="1"){setForm(true);navigate("/issues",{replace:true});}},[location.search,navigate]);

  const list = useQuery({
    queryKey: ["issues", status, q],
    queryFn: () =>
      api(
        `/issues?limit=100${status ? "&status=" + status : ""}${
          q ? "&q=" + encodeURIComponent(q) : ""
        }`
      ),
    ...LIVE,
  });
  const evs = useQuery({
    queryKey: ["events"],
    queryFn: () => api<any[]>("/events?limit=200"),
  });
  const [f, setF] = useState({
    title: "",
    description: "",
    event_id: "",
    severity: "MEDIUM",
  });
  const create = useMutation({
    mutationFn: () => api("/issues", "POST", { ...f, category: "Other" }),
    onSuccess: () => {
      setForm(false);
      setF({ title: "", description: "", event_id: "", severity: "MEDIUM" });
      qc.invalidateQueries();
    },
  });

  const items: any[] = (list.data as any)?.items || [];
  const open = items.find((i) => i.id === openId);

  return (
    <>
      <div className="issues-page-heading">
        <div className="cal-title-section">
          <h1>Issues</h1>
          <div className="cal-title-sub">Report, track and resolve event escalations</div>
        </div>
        <button className="btn issues-add-button" onClick={() => setForm(true)}>
          <Icon n="plus" s={18} /> Report issue
        </button>
      </div>

      <div className="btns" style={{ marginBottom: 14 }}>
        <input
          placeholder="Search issues, text or ref..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search"
        />
        <select
          value={status}
          onChange={(e) => setS(e.target.value)}
          aria-label="Status"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s ? label(s) : "All statuses"}
            </option>
          ))}
        </select>
      </div>

      {list.data && items.length === 0 && <Empty t="No issues match." icon="check" />}

      {items.map((i) => (
        <button
          className="card issue-card"
          key={i.id}
          onClick={() => setOpen(i.id)}
          style={{ padding: "16px" }}
        >
          <div className="bar" style={{ marginBottom: 6 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Chip v={i.severity} />
              <b style={{ fontSize: 15 }}>{i.ref}</b>
            </span>
            <Chip v={i.status} />
          </div>
          <p style={{ fontWeight: 600, fontSize: 15, margin: "4px 0" }}>{i.title}</p>
          <small className="mu">Resolve by {fmtDT(i.resolve_by)}</small>
        </button>
      ))}

      {open && <Detail i={open} onClose={() => setOpen(null)} />}

      {form && (
        <Sheet title="Report an issue" onClose={() => setForm(false)}>
          <Field l="Event (required)">
            <select
              value={f.event_id}
              onChange={(e) => setF({ ...f, event_id: e.target.value })}
            >
              <option value="">Select event</option>
              {evs.data?.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </Field>

          <Field l="Severity">
            <div className="seg">
              {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((s) => (
                <button
                  key={s}
                  type="button"
                  className={f.severity === s ? "on" : ""}
                  onClick={() => setF({ ...f, severity: s })}
                >
                  {s}
                </button>
              ))}
            </div>
          </Field>

          <Field l="Short incident summary (required)">
            <input
              value={f.title}
              onChange={(e) => setF({ ...f, title: e.target.value })}
              placeholder="Short summary of the issue"
            />
          </Field>

          <Field l="What happened? Include location and immediate impact (required)">
            <textarea
              rows={4}
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
              placeholder="Describe what occurred, who was involved, and location"
            />
          </Field>

          <Err e={create.error} />
          <button
            className="btn block"
            disabled={
              f.title.length < 3 || !f.event_id || !f.description || create.isPending
            }
            onClick={() => create.mutate()}
          >
            {create.isPending ? "Submitting..." : "Submit"}
          </button>
        </Sheet>
      )}
    </>
  );
}