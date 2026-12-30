import { Suspense, lazy, useState, useEffect } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, hasToken, setToken } from "./api";
import { useMe } from "./me";
import { BrandLogo, Err, Field, Icon } from "./ui";
const Tasks = lazy(() => import("./pages/Tasks"));
const Readiness = lazy(() => import("./pages/Readiness"));
const Verticals = lazy(() => import("./pages/Verticals"));
const CommandCenter = lazy(() => import("./pages/CommandCenter"));

const Calendar = lazy(() => import("./pages/Calendar"));
const Duties = lazy(() => import("./pages/Duties"));
const Staffing = lazy(() => import("./pages/Staffing"));
const Issues = lazy(() => import("./pages/Issues"));
const Dispatch = lazy(() => import("./pages/Dispatch"));
const More = lazy(() => import("./pages/More"));
const Team = lazy(() => import("./pages/Team"));
const Events = lazy(() => import("./pages/Events"));
const Exports = lazy(() => import("./pages/Exports"));
const Audit = lazy(() => import("./pages/Audit"));
const Import = lazy(() => import("./pages/Import"));
const Inventory = lazy(() => import("./pages/Inventory"));
const EventWorkspace = lazy(() => import("./pages/EventWorkspace"));
const Documents = lazy(() => import("./pages/Documents"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Announcements = lazy(() => import("./pages/Announcements"));

function Login() {
  const [email, setE] = useState("");
  const [pw, setP] = useState("");
  const [showPw, setShowPw] = useState(false);
  const m = useMutation({
    mutationFn: () => api("/auth/login", "POST", { email: email.trim(), password: pw }),
    onSuccess: (r: any) => {
      if (!r?.access_token) {
        throw new Error("Login succeeded but the server did not return an access token.");
      }
      setToken(r.access_token);
      window.location.replace("/");
    },
  });

  return (
    <main className="login">
      <div className="login-brand-logo">
        <BrandLogo size={36} />
      </div>
      <h1>Sports OMS</h1>
      <p className="mu">Operations management for your fest</p>
      <form className="card-form" onSubmit={(e) => { e.preventDefault(); if (!m.isPending && email.trim() && pw) m.mutate(); }}>
        <Field l="Email">
          <input
            type="email"
            value={email}
            onChange={(e) => setE(e.target.value)}
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            placeholder="name@fest.invalid"
          />
        </Field>
        <Field l="Password">
          <div className="password-input-wrap">
            <input
              type={showPw ? "text" : "password"}
              value={pw}
              onChange={(e) => setP(e.target.value)}
              autoComplete="current-password"
              required
              placeholder="Enter your password"
            />
            <button type="button" className="password-visibility-btn" aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw} onClick={() => setShowPw(v => !v)}>
              <Icon n={showPw ? "eyeOff" : "eye"} s={19}/>
            </button>
          </div>
        </Field>
        <Err e={m.error} />
        <button
          type="submit"
          className="btn block"
          disabled={m.isPending || !email.trim() || !pw}
        >
          {m.isPending ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="mu small center" style={{ marginTop: 20 }}>
        Need an account? Ask your Core team member.
      </p>
    </main>
  );
}

function ShellHeader() {
  const me = useMe();
  const loc = useLocation();
  const nav = useNavigate();
  const isCalendar = loc.pathname.startsWith("/calendar");
  const [online, setOnline] = useState(navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const unreadNotes = useQuery({ queryKey: ["notes"], queryFn: () => api<any[]>("/notifications"), refetchInterval: 15000 });
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event); };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("beforeinstallprompt", onInstall as EventListener);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeinstallprompt", onInstall as EventListener);
    };
  }, []);
  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  }

  return (
    <header className="top">
      <div className="brand-row">
        <div className="brand-icon">
          <BrandLogo size={24} />
        </div>
        <span className="brand-text">Sports OMS</span>
      </div>
      <div className="top-actions">
        <span className={"connection-pill " + (online ? "is-online" : "is-offline")} title={online ? "Connection available" : "Offline: live data actions may fail"}><i />{online ? "Online" : "Offline"}</span>
        {installPrompt && <button className="install-app-btn" onClick={installApp}>Install app</button>}
        <button className="command-trigger" onClick={()=>window.dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true}))}><Icon n="search" s={16}/> <span>Quick jump</span><kbd>⌘ K</kbd></button>
        {isCalendar && (
          <button
            className="icon-btn"
            aria-label="Search schedule"
            onClick={() => nav("/calendar?search=1")}
          >
            <Icon n="search" s={20} />
          </button>
        )}
        <button className="top-notifications" aria-label={`Notifications${(unreadNotes.data||[]).filter((n:any)=>!n.read_at).length ? `, ${(unreadNotes.data||[]).filter((n:any)=>!n.read_at).length} unread` : ""}`} onClick={() => nav("/notifications")}>
          <Icon n="bell" s={20}/>
          {(unreadNotes.data||[]).filter((n:any)=>!n.read_at).length>0 && <span>{(unreadNotes.data||[]).filter((n:any)=>!n.read_at).length>99?"99+":(unreadNotes.data||[]).filter((n:any)=>!n.read_at).length}</span>}
        </button>
        <button
          className="avatar-badge"
          aria-label="Profile and settings"
          onClick={() => nav("/more")}
        >
          {me?.name ? me.name[0].toUpperCase() : "S"}
        </button>
      </div>
    </header>
  );
}

const navGroups = [
  { label: "WORKSPACE", items: [{to:"/",label:"Command Center",icon:"home"},{to:"/events",label:"Events",icon:"cal"},{to:"/readiness",label:"Readiness",icon:"check"},{to:"/tasks",label:"Tasks",icon:"duty"}] },
  { label: "OPERATIONS", items: [{to:"/calendar",label:"Schedule",icon:"cal"},{to:"/duties",label:"Who is assigned?",icon:"users"},{to:"/staffing",label:"Staff on duty",icon:"users"},{to:"/issues",label:"Issues & requests",icon:"alert"},{to:"/dispatch",label:"Venue Operations",icon:"shield"},{to:"/verticals",label:"Verticals",icon:"users"}] },
  { label: "ADMINISTRATION", items: [{to:"/team",label:"People & access",icon:"user"},{to:"/documents",label:"Document library",icon:"file"},{to:"/exports",label:"Reports & exports",icon:"file"},{to:"/audit",label:"Activity log",icon:"shield"},{to:"/import",label:"Import data",icon:"plus"},{to:"/inventory",label:"Inventory",icon:"box"}] }
];
function DesktopSidebar(){const me=useMe(); const groups=navGroups.map(g=>({...g,items:[...g.items]})); if(me?.role==="CORE"||me?.role==="DEPUTY_CORE") groups[0].items.push({to:"/announcements",label:"Announcements",icon:"bell"}); return <aside className="desktop-sidebar"><div className="sidebar-brand"><span className="sidebar-mark"><BrandLogo size={28}/></span><div><b>Sports OMS</b><small>PARADOX · OPERATIONS</small></div></div>{groups.map(g=><div className="sidebar-group" key={g.label}><span className="sidebar-label">{g.label}</span>{g.items.map(it=><NavLink to={it.to} end={it.to==="/"} key={it.to}><Icon n={it.icon} s={18}/><span>{it.label}</span></NavLink>)}</div>)}<div className="sidebar-foot"><span className="live-dot"/> Operational workspace <small>Sports Department</small></div></aside>}
function GroundQuickActions(){
  const me=useMe();
  const [open,setOpen]=useState(false); const nav=useNavigate(); const loc=useLocation();
  const [groundMode,setGroundMode]=useState(()=>{try{return localStorage.getItem("oms-ground-mode")==="on"}catch{return false}});
  useEffect(()=>{document.documentElement.classList.toggle("ground-mode",groundMode);try{localStorage.setItem("oms-ground-mode",groundMode?"on":"off")}catch{};return()=>document.documentElement.classList.remove("ground-mode")},[groundMode]);
  useEffect(()=>{setOpen(false)},[loc.pathname,loc.search]);
  const go=(to:string)=>{setOpen(false);nav(to)};
  return <div className="ground-actions">
    {open&&<div className="ground-action-menu" role="menu" aria-label="Ground operations shortcuts">
      <div className="ground-action-heading"><b>Quick actions</b><small>Common tasks, right here</small></div>
      <button role="menuitem" className="ground-mode-toggle" onClick={()=>setGroundMode(v=>!v)}><span className="ground-action-icon">☀</span><span><b>{groundMode?"Turn off Ground Mode":"Turn on Ground Mode"}</b><small>{groundMode?"Back to the regular layout":"Bigger buttons and clearer screen"}</small></span></button>
      <button role="menuitem" className="ground-action-urgent" onClick={()=>go("/issues?capture=1")}><span className="ground-action-icon">!</span><span><b>Report a problem</b><small>Tell us what needs attention</small></span></button>
      <button role="menuitem" onClick={()=>go("/staffing")}><span className="ground-action-icon">✓</span><span><b>Staff on duty</b><small>See who is present and where help is needed</small></span></button>
      <button role="menuitem" onClick={()=>go("/duties")}><span className="ground-action-icon">◷</span><span><b>Who is assigned?</b><small>See duties and check-ins</small></span></button>
      <button role="menuitem" onClick={()=>go("/")}><span className="ground-action-icon">▦</span><span><b>Command Center</b><small>See the department-wide operational picture</small></span></button>
      <button role="menuitem" onClick={()=>go("/dispatch")}><span className="ground-action-icon">⌖</span><span><b>Venue Operations</b><small>Manage venue requests, dispatch and resolutions</small></span></button>
      <button role="menuitem" onClick={()=>go("/calendar")}><span className="ground-action-icon">▣</span><span><b>Today's schedule</b><small>Check what is happening and when</small></span></button>
      {(me?.role==="CORE"||me?.role==="DEPUTY_CORE")&&<button role="menuitem" onClick={()=>go("/announcements")}><span className="ground-action-icon">!</span><span><b>Announcements</b><small>Notify the department or selected members</small></span></button>}
      <button role="menuitem" onClick={()=>go("/events")}><span className="ground-action-icon">◇</span><span><b>Events</b><small>Open events and event workspaces</small></span></button>
      <button role="menuitem" onClick={()=>go("/documents")}><span className="ground-action-icon">▤</span><span><b>Document library</b><small>Open proposals, rulebooks and event files</small></span></button>
      <button role="menuitem" onClick={()=>go("/inventory")}><span className="ground-action-icon">▤</span><span><b>Manage inventory</b><small>View stock, items and inventory activity</small></span></button>
    </div>}
    <button className="ground-actions-trigger" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><span>{open?"×":"＋"}</span>{open?"Close quick actions":"Quick actions"}</button>
  </div>
}

function QuickLaunch({close}:{close:()=>void}){const me=useMe();const [q,setQ]=useState("");const items=[...navGroups.flatMap(g=>g.items),...((me?.role==="CORE"||me?.role==="DEPUTY_CORE")?[{to:"/announcements",label:"Announcements",icon:"bell"}]:[])].filter(x=>(x.label+" "+x.to).toLowerCase().includes(q.toLowerCase()));const nav=useNavigate();return <div className="command-overlay" onMouseDown={e=>e.target===e.currentTarget&&close()}><div className="command-box"><div className="command-input"><Icon n="search" s={20}/><input autoFocus placeholder="Jump to a workspace…" value={q} onChange={e=>setQ(e.target.value)}/><kbd>ESC</kbd></div>{items.map(x=><button key={x.to} onClick={()=>{nav(x.to);close()}}><Icon n={x.icon} s={18}/>{x.label}<span>{x.to}</span></button>)}<div className="command-foot">Navigate instantly · Esc to close</div></div></div>}

export default function App() {
  const [palette,setPalette]=useState(false);
  useEffect(()=>{const handler=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setPalette(v=>!v)}if(e.key==="Escape")setPalette(false)};window.addEventListener("keydown",handler);return ()=>window.removeEventListener("keydown",handler)},[]);
  return (
    <Routes>
      <Route path="/login" element={hasToken() ? <Navigate to="/" replace /> : <Login />} />
      <Route
        path="/*"
        element={
          !hasToken() ? (
            <Navigate to="/login" replace />
          ) : (
            <div className="shell">
              <DesktopSidebar />
              <div className="app-column"><ShellHeader />
              <main>
                <Suspense
                  fallback={
                    <div style={{ padding: "40px 0", textAlign: "center" }}>
                      <p className="mu">Loading</p>
                    </div>
                  }
                >
                  <Routes>
                    <Route path="command-center" element={<Navigate to="/" replace />} />
                    <Route index element={<CommandCenter />} />
                    <Route path="notifications" element={<Notifications />} />
                    <Route path="announcements" element={<Announcements />} />
                    <Route path="calendar" element={<Calendar />} />
                    <Route path="duties" element={<Duties />} />
                    <Route path="staffing" element={<Staffing />} />
                    <Route path="issues" element={<Issues />} />
                    <Route path="dispatch" element={<Dispatch />} />
                    <Route path="more" element={<More />} />
                    <Route path="team" element={<Team />} />
                    <Route path="events" element={<Events />} />
                    <Route path="events/:eventId/workspace" element={<EventWorkspace />} />
                    <Route path="documents" element={<Documents />} />
                    <Route path="tasks" element={<Tasks />} />
                                        <Route path="readiness" element={<Readiness />} />
                    <Route path="verticals" element={<Verticals />} />
                    <Route path="exports" element={<Exports />} />
                    <Route path="audit" element={<Audit />} />
                    <Route path="import" element={<Import />} />
                    <Route path="inventory" element={<Inventory />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
              </main>
              <nav className="tabs" aria-label="Main">
                <div className="tabs-row">
                  <NavLink to="/" end>
                    <Icon n="home" s={22} />
                    <span>Home</span>
                  </NavLink>
                  <NavLink to="/calendar">
                    <Icon n="cal" s={22} />
                    <span>Calendar</span>
                  </NavLink>
                  <NavLink to="/duties">
                    <Icon n="duty" s={22} />
                    <span>Duties</span>
                  </NavLink>
                  <NavLink to="/issues">
                    <Icon n="alert" s={22} />
                    <span>Issues</span>
                  </NavLink>
                  <NavLink to="/dispatch">
                    <Icon n="shield" s={22} />
                    <span>Venue Ops</span>
                  </NavLink>
                </div>
                <div className="home-indicator" />
              </nav>
              </div>
              {palette && <QuickLaunch close={()=>setPalette(false)}/>}
              <GroundQuickActions />
            </div>
          )
        }
      />
    </Routes>
  );
}