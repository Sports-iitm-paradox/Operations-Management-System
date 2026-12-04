import { Suspense, lazy, useState, useEffect } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { api, hasToken, setToken } from "./api";
import { useMe } from "./me";
import { BrandLogo, Err, Field, Icon } from "./ui";
import Home from "./pages/Home";
const Tasks = lazy(() => import("./pages/Tasks"));
const Readiness = lazy(() => import("./pages/Readiness"));
const Verticals = lazy(() => import("./pages/Verticals"));
const CommandCenter = lazy(() => import("./pages/CommandCenter"));

const Calendar = lazy(() => import("./pages/Calendar"));
const Duties = lazy(() => import("./pages/Duties"));
const Staffing = lazy(() => import("./pages/Staffing"));
const Issues = lazy(() => import("./pages/Issues"));
const More = lazy(() => import("./pages/More"));
const Team = lazy(() => import("./pages/Team"));
const Events = lazy(() => import("./pages/Events"));
const Exports = lazy(() => import("./pages/Exports"));
const Audit = lazy(() => import("./pages/Audit"));
const Import = lazy(() => import("./pages/Import"));

function Login() {
  const [email, setE] = useState("");
  const [pw, setP] = useState("");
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
      <div className="card-form">
        <Field l="Email">
          <input
            value={email}
            onChange={(e) => setE(e.target.value)}
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            placeholder="name@fest.invalid"
          />
        </Field>
        <Field l="Password">
          <input
            type="password"
            value={pw}
            onChange={(e) => setP(e.target.value)}
            autoComplete="current-password"
            placeholder="••••••••••••"
            onKeyDown={(e) => e.key === "Enter" && m.mutate()}
          />
        </Field>
        <Err e={m.error} />
        <button
          className="btn block"
          disabled={m.isPending || !email || !pw}
          onClick={() => m.mutate()}
        >
          {m.isPending ? "Signing in" : "Sign in"}
        </button>
      </div>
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
            onClick={() => nav("/issues")}
          >
            <Icon n="search" s={20} />
          </button>
        )}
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
  { label: "WORKSPACE", items: [{to:"/command-center",label:"Command centre",icon:"shield"},{to:"/",label:"Overview",icon:"home"},{to:"/events",label:"Events",icon:"cal"},{to:"/readiness",label:"Readiness",icon:"check"},{to:"/tasks",label:"Tasks",icon:"duty"}] },
  { label: "OPERATIONS", items: [{to:"/calendar",label:"Schedule",icon:"cal"},{to:"/duties",label:"Duty roster",icon:"users"},{to:"/staffing",label:"Staffing control",icon:"users"},{to:"/issues",label:"Issues & requests",icon:"alert"},{to:"/verticals",label:"Verticals",icon:"users"}] },
  { label: "ADMINISTRATION", items: [{to:"/team",label:"People & access",icon:"user"},{to:"/exports",label:"Reports & exports",icon:"file"},{to:"/audit",label:"Activity log",icon:"shield"},{to:"/import",label:"Import data",icon:"plus"}] }
];
function DesktopSidebar(){return <aside className="desktop-sidebar"><div className="sidebar-brand"><span className="sidebar-mark"><BrandLogo size={28}/></span><div><b>Sports OMS</b><small>PARADOX · OPERATIONS</small></div></div>{navGroups.map(g=><div className="sidebar-group" key={g.label}><span className="sidebar-label">{g.label}</span>{g.items.map(it=><NavLink to={it.to} end={it.to==="/"} key={it.to}><Icon n={it.icon} s={18}/><span>{it.label}</span></NavLink>)}</div>)}<div className="sidebar-foot"><span className="live-dot"/> Operational workspace <small>Sports Department</small></div></aside>}
function QuickLaunch({close}:{close:()=>void}){const [q,setQ]=useState("");const items=navGroups.flatMap(g=>g.items).filter(x=>(x.label+" "+x.to).toLowerCase().includes(q.toLowerCase()));const nav=useNavigate();return <div className="command-overlay" onMouseDown={e=>e.target===e.currentTarget&&close()}><div className="command-box"><div className="command-input"><Icon n="search" s={20}/><input autoFocus placeholder="Jump to a workspace…" value={q} onChange={e=>setQ(e.target.value)}/><kbd>ESC</kbd></div>{items.map(x=><button key={x.to} onClick={()=>{nav(x.to);close()}}><Icon n={x.icon} s={18}/>{x.label}<span>{x.to}</span></button>)}<div className="command-foot">Navigate instantly · Esc to close</div></div></div>}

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
                    <Route path="command-center" element={<CommandCenter />} />
                    <Route index element={<Home />} />
                    <Route path="calendar" element={<Calendar />} />
                    <Route path="duties" element={<Duties />} />
                    <Route path="staffing" element={<Staffing />} />
                    <Route path="issues" element={<Issues />} />
                    <Route path="more" element={<More />} />
                    <Route path="team" element={<Team />} />
                    <Route path="events" element={<Events />} />
                    <Route path="tasks" element={<Tasks />} />
                                        <Route path="readiness" element={<Readiness />} />
                    <Route path="verticals" element={<Verticals />} />
                    <Route path="exports" element={<Exports />} />
                    <Route path="audit" element={<Audit />} />
                    <Route path="import" element={<Import />} />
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
                  <NavLink to="/more">
                    <Icon n="menu" s={22} />
                    <span>More</span>
                  </NavLink>
                </div>
                <div className="home-indicator" />
              </nav>
              </div>
              {palette && <QuickLaunch close={()=>setPalette(false)}/>}
            </div>
          )
        }
      />
    </Routes>
  );
}