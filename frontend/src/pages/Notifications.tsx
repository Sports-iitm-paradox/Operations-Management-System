import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { Err, Empty, fmtDT, Icon } from "../ui";

type Note = { id: string; title: string; body?: string | null; category?: string; priority?: string; created_at: string; read_at?: string | null };
const categoryOf=(n:Note)=>{if(n.category&&n.category!=="GENERAL")return n.category;const text=`${n.title} ${n.body||""}`.toLowerCase();if(/task|deadline|assigned/.test(text))return "TASK";if(/inventory|asset|stock/.test(text))return "INVENTORY";if(/issue|incident/.test(text))return "ISSUE";if(/dispatch|venue/.test(text))return "DISPATCH";if(/event|readiness/.test(text))return "EVENT";return "GENERAL";};

function vapidBytes(value: string) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}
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
  const [pushBusy,setPushBusy] = useState(false);
  const [pushEnabled,setPushEnabled] = useState(false);
  const [pushReady,setPushReady] = useState(false);
  const [pushMessage,setPushMessage] = useState("");
  useEffect(() => {
    let alive = true;
    async function inspectSubscription() {
      try {
        if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (alive) setPushEnabled(!!subscription && Notification.permission === "granted");
      } catch { /* The control remains available so the user can retry setup. */ }
      finally { if (alive) setPushReady(true); }
    }
    void inspectSubscription();
    return () => { alive = false; };
  }, []);
  const [priority,setPriority] = useState("ALL");
  const unread = notes.data?.filter(n => !n.read_at).length || 0;
  // Collapse exact duplicate records returned by the API without hiding distinct updates.
  const uniqueNotes = Array.from(new Map((notes.data||[]).map(n => [
    `${n.title.trim().toLowerCase()}|${(n.body||"").trim().toLowerCase()}|${n.created_at}|${categoryOf(n)}|${n.priority||"NORMAL"}`,
    n,
  ])).values());
  const filtered = uniqueNotes.filter(n=>(category==="ALL"||categoryOf(n)===category)&&(priority==="ALL"||(n.priority||"NORMAL")===priority));
  const categories=["ALL","TASK","INVENTORY","ISSUE","DISPATCH","EVENT","DUTY","ANNOUNCEMENT","GENERAL"];
  async function togglePush() {
    setPushBusy(true); setPushMessage("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) throw new Error("This browser does not support web push notifications.");
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        await api("/push/subscribe", "DELETE", existing.toJSON());
        await existing.unsubscribe();
        setPushEnabled(false);
        setPushMessage("Push notifications are turned off for this device.");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Notification permission was not granted. You can enable it in your browser settings.");
      const config:any = await api("/push/public-key");
      if (!config.configured || !config.public_key) throw new Error(`The deployed backend cannot see these VAPID variables: ${(config.missing||["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_CLAIMS_EMAIL"]).join(", ")}. Check Vercel → Project Settings → Environment Variables, select Production, then redeploy the latest deployment. Backend environment: ${config.environment||"unknown"}.`);
      const subscription = await registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:vapidBytes(config.public_key)});
      await api("/push/subscribe", "POST", subscription.toJSON());
      setPushEnabled(true);
      setPushMessage("This device is now registered for Sports OMS push notifications.");
    } catch (e:any) { setPushMessage(e?.message || "Could not update notification settings."); }
    finally { setPushBusy(false); setPushReady(true); }
  }
  return <main className="page">
    <header className="page-head">
      <div><p className="eyebrow">PERSONAL INBOX</p><h1>Notifications</h1><p className="mu">Updates and actions related to your assigned work.</p></div>
      {unread > 0 && <button className="btn" disabled={all.isPending} onClick={() => all.mutate()}>{all.isPending ? "Updating…" : "Mark all as read"}</button>}
    </header>
    <section className="panel" style={{padding:16,marginBottom:18}}>
      <div className="row-between" style={{gap:12,flexWrap:"wrap"}}><div><b>Mobile and desktop notifications</b><p className="mu small" style={{margin:"4px 0 0"}}>Allow Sports OMS to notify this device even when the app is not open.</p></div><button className={pushEnabled?"ghost":"btn"} disabled={pushBusy||!pushReady} onClick={togglePush}>{pushBusy?(pushEnabled?"Turning off…":"Setting up…"):(pushEnabled?"Turn off notifications":"Enable push notifications")}</button></div>
      {pushMessage && <p className="mu small">{pushMessage}</p>}
    </section>
    <div className="section-head"><div><h2>Recent notifications</h2><p className="mu small">{unread} unread · refreshes automatically</p></div></div>
    <div className="btns" style={{flexWrap:"wrap",marginBottom:12}}>{categories.map(c=><button key={c} className={category===c?"btn":"ghost"} onClick={()=>setCategory(c)}>{c==="ALL"?"All":c}</button>)}<select value={priority} onChange={e=>setPriority(e.target.value)}><option value="ALL">All priorities</option><option value="CRITICAL">Critical</option><option value="HIGH">High</option><option value="NORMAL">Normal</option><option value="LOW">Low</option></select></div>
    {notes.isLoading ? <div className="panel">Loading notifications…</div> : notes.isError ? <Err e={notes.error}/> : !filtered.length ? <Empty t="No notifications match these filters." icon="check"/> :
      <div className="notification-list">{filtered.map(n => <article className={`notification-card${n.read_at ? " is-read" : " is-unread"}`} key={n.id}>
        <div className="notification-main">
          <div className="notification-heading"><h3>{n.title}</h3><div className="notification-tags"><span className="notification-tag tag-category">{categoryOf(n)}</span><span className={`notification-tag tag-priority priority-${(n.priority||"NORMAL").toLowerCase()}`}>{n.priority||"NORMAL"}</span>{!n.read_at && <span className="notification-tag tag-new">Unread</span>}</div></div>
          {n.body && <p className="notification-body">{n.body}</p>}
          <time className="notification-time" dateTime={n.created_at}>{fmtDT(n.created_at)}</time>
        </div>
        {!n.read_at && <button className="notification-read-btn" disabled={mark.isPending} onClick={() => mark.mutate(n.id)}>Mark as read</button>}
      </article>)}</div>}
    <Err e={mark.error || all.error}/>
  </main>;
}
