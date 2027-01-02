import { useState } from "react";
import { api, download, sendFile } from "../api";
import { Err } from "../ui";
import { Navigate } from "react-router-dom";
import { useMe } from "../me";

type ImportType = "roster" | "issues";

function ImportPanel({ type, title, description, template, templateLabel, acceptLabel }: {
  type: ImportType; title: string; description: string; template: string; templateLabel: string; acceptLabel: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [prev, setPrev] = useState<any>(null);
  const [done, setDone] = useState<any>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const run = async (kind: "preview" | "commit") => {
    if (!file) return;
    setErr(null);
    setBusy(true);
    try {
      const name = encodeURIComponent(file.name);
      const scope = `import_type=${type}`;
      if (kind === "preview") {
        setDone(null);
        setPrev(await sendFile(`/imports/workbook/preview?filename=${name}&${scope}`, file));
      } else {
        setDone(await sendFile(`/imports/workbook/commit?filename=${name}&${scope}&sha256=${prev.sha256}`, file));
        setPrev(null);
      }
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const report = (r: any, id: string) => (
    <div className="card" style={{ padding: "18px" }}>
      <div className="metric-grid">
        {Object.entries(r.new).filter(([key]) => type === "issues" ? key === "issues" : key !== "issues").map(([k, v]) => (
          <div className="metric-card" key={k}>
            <span className="metric-card-num">{v as number}</span>
            <span className="metric-card-label">new {k}</span>
          </div>
        ))}
      </div>
      {r.updated && Object.entries(r.updated).some(([,v]) => Number(v) > 0) && <p className="ok-t">Updated existing schedule records: {Object.entries(r.updated).filter(([,v])=>Number(v)>0).map(([k,v])=>`${v} ${k}`).join(", ")}.</p>}
      <p className="mu small" style={{ marginTop: 8 }}>
        Already in the system and skipped: {Object.entries(r.existing)
          .filter(([key]) => type === "issues" ? key === "issues" : key !== "issues")
          .map(([k, v]) => `${v} ${k}`).join(", ") || "none"}
      </p>
      {r.errors.length > 0 && <>
        <p className="err">{r.errors.length} rows need attention and will be left out:</p>
        {r.errors.slice(0, 20).map((e: any, i: number) => <div className="tl" key={i}><b>{e.sheet} row {e.row}</b> {e.message}</div>)}
      </>}
      {r.warnings.length > 0 && <p className="mu small">{r.warnings.length} warnings, for example: {r.warnings[0]}</p>}
      {(r.errors.length > 0 || r.warnings.length > 0) && <button className="link" onClick={() => download(`/imports/${id}/errors`, "import-problems.csv")}>Download row-level problem report</button>}
    </div>
  );

  return <section className="card" style={{ padding: 18, marginBottom: 18 }}>
    <div className="row-between" style={{ alignItems: "flex-start", gap: 16 }}>
      <div>
        <h2 style={{ marginTop: 0 }}>{title}</h2>
        <p className="mu small">{description}</p>
      </div>
      <a className="link" href={template} download>{templateLabel}</a>
    </div>
    <p className="mu small" style={{ margin: "12px 0" }}>Your existing records will remain unchanged. Review the import preview before confirming.</p>
    <label className="small" style={{ display: "block", marginBottom: 6 }}>{acceptLabel}</label>
    <input type="file" accept=".xlsx" onChange={e => { setFile(e.target.files?.[0] || null); setPrev(null); setDone(null); setErr(null); }} aria-label={`${title} Excel workbook`} />
    <Err e={err} />
    <button className="btn block" disabled={!file || busy} onClick={() => run("preview")}>
      {busy && !prev ? "Reading workbook..." : "Preview import"}
    </button>
    {prev && <div style={{ marginTop: 16 }}><h3>Preview</h3>{report(prev.report, prev.job_id)}<button className="btn block ok" disabled={busy} onClick={() => run("commit")}>Confirm and import</button></div>}
    {done && <div style={{ marginTop: 16 }}><h3>Import complete</h3>{report(done.report, done.job_id)}<p className="ok-t" style={{ marginTop: 12 }}>{type === "roster" ? "Duty roster import completed. Open Team to review imported members." : "Issue log import completed. Open Issues to review imported records."}</p></div>}
  </section>;
}

export default function Import() {
  const me = useMe();
  if (!me) return null;
  if (!["CORE", "DEPUTY_CORE"].includes(me.role)) return <Navigate to="/" replace />;
  return <>
    <div className="cal-title-section">
      <h1>Import data</h1>
      <div className="cal-title-sub">Import duty assignments and historical issue records independently, with a preview before saving.</div>
    </div>
    <ImportPanel type="roster" title="Duty Roster Import" description="Import members, event sessions, venues and duty assignments. This import does not read or modify issue records." template="/duty-roster-import-sample.xlsx" templateLabel="Download Duty Roster Import Template (.xlsx)" acceptLabel="Select duty roster workbook (.xlsx)" />
    <ImportPanel type="issues" title="Issue Log Import" description="Import historical issue records separately. Events referenced in the workbook must already exist in Sports OMS. This import does not read or modify members or duty assignments." template="/issue-log-import-sample.xlsx" templateLabel="Download Issue Log Import Template (.xlsx)" acceptLabel="Select issue log workbook (.xlsx)" />
  </>;
}
