import datetime as dt, hashlib, json, logging, os, re, time, uuid
from contextlib import asynccontextmanager
from typing import Literal
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from . import exporting as ex, services as sv
from .importer import run_import
from .models import Attachment, Audit, Duty, ImportJob, ensure_schema, Escalation, Event, EventScope, EventSession, Issue, IssueHistory, Notification, User, engine, now, utc, PushSubscription, Announcement, DutyReminderLog, AnnouncementRecipient, AnnouncementPermission
from .security import GLOBAL, MANAGE, PROD, RANK, check_event, check_pw, current_user, get_db, hash_pw, make_token, require, visible_events, has_event_access
from .models_ext import Document, DocumentVersion, EventMilestone, EventReadinessCheck, Participant, Task, TaskComment, TaskDependency, Team, Vertical, Winner, VerticalMember, EventAssignment  # register extension tables
from .routes_ext import api_ext, run_task_notification_sweep
from .routes_inventory import router as inventory_router
from .routes_dispatch import router as dispatch_router, run_sla_sweep as run_dispatch_sla_sweep
from .notification_service import send_web_push as deliver_web_push, notify_user

@asynccontextmanager
async def lifespan(_):
    ensure_schema(); yield

docs = os.getenv("ENABLE_DOCS", "0" if PROD else "1") == "1"
app = FastAPI(title="Sports OMS", version="0.1.0", lifespan=lifespan,
              docs_url="/api/docs" if docs else None, openapi_url="/api/openapi.json" if docs else None)
if os.getenv("CORS_ORIGINS"):
    app.add_middleware(CORSMiddleware, allow_origins=os.environ["CORS_ORIGINS"].split(","), allow_headers=["*"], allow_methods=["*"])

logging.basicConfig(level=logging.INFO, format="%(message)s"); log = logging.getLogger("oms")
app.add_middleware(GZipMiddleware, minimum_size=1000)

@app.middleware("http")
async def correlation(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex; t0 = time.perf_counter()
    r = await call_next(request); r.headers["x-request-id"] = rid; r.headers["x-content-type-options"] = "nosniff"; r.headers.setdefault("cache-control", "no-store")
    log.info(json.dumps({"rid": rid, "method": request.method, "path": request.url.path, "status": r.status_code, "ms": round((time.perf_counter() - t0) * 1000)})); return r

def err(status, code, msg, **extra): return JSONResponse({"error": {"code": code, "message": msg, **extra}}, status_code=status)
@app.exception_handler(HTTPException)
async def _h(_, e): return err(e.status_code, str(e.status_code), e.detail if isinstance(e.detail, str) else "Error", **({"detail": e.detail} if not isinstance(e.detail, str) else {}))
@app.exception_handler(RequestValidationError)
async def _v(_, e): return err(422, "validation_error", "Invalid request", fields=[{"loc": x["loc"], "msg": x["msg"]} for x in e.errors()])
@app.exception_handler(Exception)
async def _x(request, e):
    rid = request.headers.get("x-request-id", "unknown")
    log.exception("Unhandled request failure rid=%s path=%s", rid, request.url.path)
    return err(500, "internal_error", f"The server could not complete this request. Reference: {rid}")

class PushSubscriptionIn(BaseModel):
    endpoint: str = Field(min_length=20, max_length=2000)
    keys: dict
class AnnouncementIn(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=3, max_length=4000)
    audience: Literal["DEPARTMENT", "VERTICAL", "INDIVIDUALS"]
    vertical_id: str | None = None
    user_ids: list[str] = Field(default_factory=list)
    priority: Literal["LOW", "NORMAL", "HIGH", "CRITICAL"] = "NORMAL"
    scheduled_at: dt.datetime | None = None
class LoginIn(BaseModel): email: str; password: str
class UserIn(BaseModel): email: str = Field(pattern=r"^[^@\s]+@[^@\s]+$"); name: str = Field(min_length=1); phone: str | None = None; role: str; password: str = Field(min_length=12); reports_to_id: str | None = None
class EventIn(BaseModel): code: str = Field(min_length=1, max_length=40); name: str = Field(min_length=1); department: str | None = None; meet_url: str | None = None; stream_url: str | None = None
class SessionIn(BaseModel): stage: str = Field(min_length=1); starts_at: dt.datetime; ends_at: dt.datetime; venue: str | None = Field(default=None, max_length=200)
class DutyIn(BaseModel): session_id: str; user_id: str; kind: Literal["POC", "BACKUP", "COORDINATOR"]; override_reason: str | None = None
class IssueIn(BaseModel): title: str = Field(min_length=3, max_length=250); description: str = Field(min_length=1); event_id: str; session_id: str | None = None; category: str = "Other"; severity: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
class TransIn(BaseModel): to: str; note: str | None = None
class NoteIn(BaseModel): note: str | None = None
class AssignIn(BaseModel): owner_id: str
class CorrIn(BaseModel): checked_in_at: dt.datetime | None = None; checked_out_at: dt.datetime | None = None; reason: str = Field(min_length=3)
class RoleIn(BaseModel): role: str
class UserPatch(BaseModel): name: str | None = None; email: str | None = Field(default=None, pattern=r"^[^@\s]+@[^@\s]+$"); phone: str | None = None; reports_to_id: str | None = None
class PwIn(BaseModel): password: str = Field(min_length=12)
class ChangePw(BaseModel): current_password: str; new_password: str = Field(min_length=12)
class ReassignIn(BaseModel): user_id: str; reason: str = Field(min_length=3)
class ReasonIn(BaseModel): reason: str = Field(min_length=3)
class EventPatch(BaseModel): code: str | None = Field(default=None, min_length=1, max_length=40); name: str | None = Field(default=None, min_length=1); department: str | None = None; meet_url: str | None = None; stream_url: str | None = None
class SessionPatch(BaseModel): stage: str | None = None; starts_at: dt.datetime | None = None; ends_at: dt.datetime | None = None; venue: str | None = Field(default=None, max_length=200)

api = APIRouter(prefix="/api/v1")
def get_or_404(db, model, id):
    o = db.get(model, id)
    if not o: raise HTTPException(404, "Not found")
    return o
def commit(db):
    try: db.commit()
    except IntegrityError: db.rollback(); raise HTTPException(409, "Conflicts with existing data")
def page(q, limit, offset): return q.limit(min(max(limit, 1), 200)).offset(max(offset, 0)).all()

@api.get("/health")
def health(): return {"status": "ok"}
@api.get("/ready")
def ready(db=Depends(get_db)): db.execute(text("select 1")); return {"status": "ready"}

# ---------- auth ----------
@api.post("/auth/login")
def login(b: LoginIn, db=Depends(get_db)):
    u = db.query(User).filter(User.email == b.email.lower().strip()).first()
    if u and db.query(Audit).filter(Audit.action == "auth.login_failed", Audit.entity_id == u.id, Audit.at > now() - dt.timedelta(minutes=15)).count() >= 5:
        raise HTTPException(429, "Too many failed attempts. Try again in 15 minutes.")
    if not u or not u.active or not check_pw(b.password, u.pw_hash):
        sv.audit(db, None, "auth.login_failed", "user", u.id if u else None, {"email": b.email[:100]}); db.commit()
        raise HTTPException(401, "Invalid email or password")
    return {"access_token": make_token(u), "user": sv.row(u)}
@api.get("/auth/me")
def me(u=Depends(current_user)): return sv.row(u)

# ---------- users ----------
@api.get("/users")
def users(limit: int = 50, offset: int = 0, role: str | None = None, db=Depends(get_db), u=Depends(require("user.list"))):
    q = db.query(User).order_by(User.name)
    return [sv.row(x) for x in page(q.filter(User.role == role) if role else q, limit, offset)]
@api.post("/users", status_code=201)
def create_user(b: UserIn, db=Depends(get_db), u=Depends(require("user.create"))):
    if b.role not in RANK: raise HTTPException(422, "Unknown role")
    if u.role != "CORE" and RANK[b.role] >= RANK[u.role]: raise HTTPException(403, "You cannot create an account at or above your own level")
    x = User(email=b.email.lower(), name=b.name, phone=b.phone, role=b.role, pw_hash=hash_pw(b.password), reports_to_id=b.reports_to_id)
    db.add(x); db.flush(); sv.audit(db, u, "user.create", "user", x.id, None, {"role": x.role, "email": x.email}); commit(db); return sv.row(x)
@api.post("/users/{uid}/roles")
def set_role(uid: str, b: RoleIn, db=Depends(get_db), u=Depends(require("user.role"))):
    x = get_or_404(db, User, uid)
    if b.role not in RANK: raise HTTPException(422, "Unknown role")
    if x.id == u.id: raise HTTPException(403, "You cannot change your own role")
    sv.audit(db, u, "user.role_change", "user", x.id, {"role": x.role}, {"role": b.role}); x.role = b.role; commit(db); return sv.row(x)
@api.post("/users/{uid}/deactivate")
def deactivate(uid: str, db=Depends(get_db), u=Depends(require("user.create"))):
    x = get_or_404(db, User, uid)
    if x.id == u.id or (u.role != "CORE" and RANK[x.role] >= RANK[u.role]): raise HTTPException(403, "Not allowed")
    x.active = False; sv.audit(db, u, "user.deactivate", "user", x.id); commit(db); return sv.row(x)
@api.put("/users/{uid}/scopes")
def set_scopes(uid: str, event_ids: list[str], db=Depends(get_db), u=Depends(require("user.scope"))):
    x = get_or_404(db, User, uid)
    normalized = set(event_ids)
    for eid in normalized:
        get_or_404(db, Event, eid)
    db.query(EventScope).filter_by(user_id=uid).delete(synchronize_session=False)
    # Retire legacy per-module event grants as part of the same transaction.
    from .models_ext import EventPermissionGrant
    db.query(EventPermissionGrant).filter_by(user_id=uid).delete(synchronize_session=False)
    for eid in normalized:
        db.add(EventScope(user_id=uid, event_id=eid))
    sv.audit(db, u, "user.scopes", "user", uid, None, {"events": sorted(normalized), "source": "people_and_access"})
    commit(db)
    return {"user_id": uid, "event_ids": sorted(normalized), "access_source": "people_and_access"}

# ---------- events and sessions ----------
@api.get("/events")
def events(limit: int = 50, offset: int = 0, db=Depends(get_db), u=Depends(current_user)):
    q = db.query(Event).order_by(Event.name); v = visible_events(db, u)
    return [sv.row(e) for e in page(q if v is None else q.filter(Event.id.in_(v)), limit, offset)]
@api.post("/events", status_code=201)
def create_event(b: EventIn, db=Depends(get_db), u=Depends(require("event.write"))):
    e = Event(**b.model_dump(), created_by=u.id); db.add(e); db.flush(); sv.audit(db, u, "event.create", "event", e.id, None, b.model_dump()); commit(db); return sv.row(e)
@api.get("/events/{eid}")
def event(eid: str, db=Depends(get_db), u=Depends(current_user)): check_event(db, u, eid); return sv.row(get_or_404(db, Event, eid))
@api.post("/events/{eid}/transition")
def event_transition(eid: str, b: TransIn, db=Depends(get_db), u=Depends(require("event.write"))):
    e = get_or_404(db, Event, eid)
    if b.to not in sv.EVENT_FLOW[e.status]: raise HTTPException(409, f"Cannot move from {e.status} to {b.to}")
    sv.audit(db, u, "event.transition", "event", e.id, {"status": e.status}, {"status": b.to}); e.status = b.to; commit(db); return sv.row(e)
@api.get("/events/{eid}/sessions")
def sessions(eid: str, db=Depends(get_db), u=Depends(current_user)):
    check_event(db, u, eid); return [sv.row(s) for s in db.query(EventSession).filter_by(event_id=eid).order_by(EventSession.starts_at)]
@api.post("/events/{eid}/sessions", status_code=201)
def create_session(eid: str, b: SessionIn, db=Depends(get_db), u=Depends(require("session.edit"))):
    get_or_404(db, Event, eid)
    check_event(db, u, eid)
    if utc(b.ends_at) <= utc(b.starts_at): raise HTTPException(422, "ends_at must be after starts_at")
    s = EventSession(event_id=eid, stage=b.stage, starts_at=utc(b.starts_at), ends_at=utc(b.ends_at), venue=(b.venue or "").strip() or None); db.add(s); db.flush()
    sv.audit(db, u, "session.create", "session", s.id, None, {"stage": b.stage}); commit(db); return sv.row(s)

# ---------- duties ----------
def own_duty(db, u, did):
    d = get_or_404(db, Duty, did)
    if d.user_id != u.id: raise HTTPException(403, "This duty belongs to someone else")
    return d
@api.get("/duties/my-duties")
def my_duties(db=Depends(get_db), u=Depends(current_user)):
    rows = db.query(Duty, EventSession, Event).join(EventSession, EventSession.id == Duty.session_id).join(Event, Event.id == EventSession.event_id).filter(Duty.user_id == u.id).order_by(Duty.starts_at).limit(500).all()
    return [{**sv.duty_view(d), "user_name": u.name, "stage": s_.stage, "venue": s_.venue, "event_name": e_.name, "meet_url": e_.meet_url, "stream_url": e_.stream_url} for d, s_, e_ in rows]
@api.get("/duties/coverage")
def coverage(session_id: str, db=Depends(get_db), u=Depends(current_user)):
    s = get_or_404(db, EventSession, session_id); check_event(db, u, s.event_id)
    ds = [d for d in db.query(Duty).filter_by(session_id=session_id) if d.status != "CANCELLED"]
    by = {k: [d.user_id for d in ds if d.kind == k] for k in ("POC", "BACKUP", "COORDINATOR")}
    return {"session_id": session_id, "assignments": by, "missing": [k for k, v in by.items() if not v]}
@api.get("/duties")
def duties(session_id: str | None = None, event_id: str | None = None, user_id: str | None = None, limit: int = 100, offset: int = 0, db=Depends(get_db), u=Depends(current_user)):
    q = db.query(Duty, EventSession, Event, User).join(EventSession, EventSession.id == Duty.session_id).join(Event, Event.id == EventSession.event_id).join(User, User.id == Duty.user_id).order_by(Duty.starts_at)
    v = visible_events(db, u)
    if u.role == "VOLUNTEER": q = q.filter(Duty.user_id == u.id)
    elif v is not None: q = q.filter(EventSession.event_id.in_(v))
    if event_id: q = q.filter(EventSession.event_id == event_id)
    if session_id: q = q.filter(Duty.session_id == session_id)
    if user_id: q = q.filter(Duty.user_id == user_id)
    rows = page(q, limit, offset)
    # Reassignment is represented by the append-only audit record, so no schema
    # migration is needed and the old/new assignment relationship remains traceable.
    reassignments = db.query(Audit).filter_by(action="duty.reassign", entity="duty").all()
    replacement_by_old = {}
    old_by_new = {}
    for record in reassignments:
        old_id = (record.before or {}).get("old_duty")
        if old_id and record.entity_id:
            replacement_by_old[old_id] = record.entity_id
            old_by_new[record.entity_id] = old_id
    return [{**sv.duty_view(d), "event_id": session.event_id, "stage": session.stage,
             "event_name": event.name, "event_code": event.code, "venue": session.venue,
             "user_name": person.name,
             "replacement_duty_id": replacement_by_old.get(d.id),
             "replaces_duty_id": old_by_new.get(d.id)}
            for d, session, event, person in rows]
@api.post("/duties", status_code=201)
def assign(b: DutyIn, db=Depends(get_db), u=Depends(require("duty.assign"))):
    s = get_or_404(db, EventSession, b.session_id); check_event(db, u, s.event_id); x = get_or_404(db, User, b.user_id)
    if not x.active: raise HTTPException(422, "User is inactive")
    clash = sv.conflicts(db, x.id, utc(s.starts_at), utc(s.ends_at))
    if clash:
        if not (b.override_reason and b.override_reason.strip() and u.role in {"CORE", "DEPUTY_CORE"}):
            raise HTTPException(409, {"message": "Scheduling conflict", "conflicts": [sv.row(c) for c in clash]})
        sv.audit(db, u, "duty.override", "duty", None, None, {"user": x.id, "conflicts": [c.id for c in clash]}, b.override_reason)
    d = Duty(session_id=s.id, user_id=x.id, kind=b.kind, starts_at=s.starts_at, ends_at=s.ends_at, assigned_by=u.id)
    db.add(d); db.flush(); sv.audit(db, u, "duty.assign", "duty", d.id, None, {"user": x.id, "kind": b.kind}); create_user_notification(db, x.id, "New duty assigned", f"{b.kind} for {s.stage}" + (f" · Venue: {s.venue}" if s.venue else ""), "DUTY", "HIGH", "/duties")
    commit(db); return sv.duty_view(d)
@api.post("/duties/{did}/acknowledge")
def acknowledge(did: str, db=Depends(get_db), u=Depends(current_user)):
    d = own_duty(db, u, did)
    if d.status == "ASSIGNED": d.status, d.ack_at = "ACKNOWLEDGED", now(); sv.audit(db, u, "duty.ack", "duty", d.id); commit(db)
    return sv.duty_view(d)
@api.post("/duties/{did}/check-in")
def check_in(did: str, db=Depends(get_db), u=Depends(current_user)):
    d = own_duty(db, u, did)
    if d.checked_in_at: return sv.duty_view(d)  # idempotent: server timestamp is never overwritten
    t = now()
    if d.status not in ("ASSIGNED", "ACKNOWLEDGED"): raise HTTPException(409, f"Duty is {d.status}")
    if t < utc(d.starts_at) - dt.timedelta(minutes=60) or t > utc(d.ends_at): raise HTTPException(409, "Check-in opens 60 minutes before the duty and closes when it ends")
    d.checked_in_at, d.status = t, "CHECKED_IN"; sv.audit(db, u, "duty.check_in", "duty", d.id); commit(db); return sv.duty_view(d)
@api.post("/duties/{did}/check-out")
def check_out(did: str, db=Depends(get_db), u=Depends(current_user)):
    d = own_duty(db, u, did)
    if d.checked_out_at: return sv.duty_view(d)
    if not d.checked_in_at: raise HTTPException(409, "Check in first")
    d.checked_out_at, d.status = now(), "COMPLETED"; sv.audit(db, u, "duty.check_out", "duty", d.id); commit(db); return sv.duty_view(d)
@api.post("/duties/{did}/attendance-correction")
def correct(did: str, b: CorrIn, db=Depends(get_db), u=Depends(require("attendance.correct"))):
    d = get_or_404(db, Duty, did); s = db.get(EventSession, d.session_id); check_event(db, u, s.event_id)
    before = {"in": str(d.checked_in_at), "out": str(d.checked_out_at)}
    if b.checked_in_at: d.checked_in_at = utc(b.checked_in_at)
    if b.checked_out_at: d.checked_out_at = utc(b.checked_out_at)
    d.status = "COMPLETED" if d.checked_out_at else "CHECKED_IN"
    sv.audit(db, u, "attendance.correction", "duty", d.id, before, {"in": str(d.checked_in_at), "out": str(d.checked_out_at)}, b.reason); commit(db); return sv.duty_view(d)

# ---------- issues ----------
def issue_for(db, u, iid):
    i = get_or_404(db, Issue, iid)
    # Event-wide access is checked first. A reporter/assignee retains access
    # only to their own issue record, not the rest of the event workspace.
    if not has_event_access(db, u, i.event_id) and u.id not in (i.reporter_id, i.owner_id):
        raise HTTPException(404, "Not found")
    if u.role not in MANAGE and u.id not in (i.reporter_id, i.owner_id):
        raise HTTPException(404, "Not found")
    return i
@api.get("/issues/overdue")
def overdue(db=Depends(get_db), u=Depends(current_user)):
    t, v = now(), visible_events(db, u); out = []
    for i in db.query(Issue).filter(Issue.status.in_(sv.OPEN_STATES)).order_by(Issue.resolve_by):
        if utc(i.resolve_by) < t and (u.role in MANAGE and (v is None or i.event_id in v) or u.id in (i.reporter_id, i.owner_id)): out.append(sv.issue_view(i, u))
    return out
@api.get("/issues")
def issues(status: str | None = None, severity: str | None = None, event_id: str | None = None, q: str | None = None, limit: int = 50, offset: int = 0, db=Depends(get_db), u=Depends(current_user)):
    qs = db.query(Issue).order_by(Issue.created_at.desc()); v = visible_events(db, u)
    if v is not None:
        qs = qs.filter(Issue.event_id.in_(v))
    if u.role not in MANAGE:
        qs = qs.filter((Issue.reporter_id == u.id) | (Issue.owner_id == u.id))
    if status: qs = qs.filter(Issue.status == status)
    if severity: qs = qs.filter(Issue.severity == severity)
    if event_id: qs = qs.filter(Issue.event_id == event_id)
    if q: qs = qs.filter(Issue.title.ilike(f"%{q}%") | Issue.description.ilike(f"%{q}%") | Issue.ref.ilike(f"%{q}%"))
    return {"total": qs.count(), "items": [sv.issue_view(i, u) for i in page(qs, limit, offset)]}
@api.post("/issues", status_code=201)
def report(b: IssueIn, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Event, b.event_id)
    if not has_event_access(db, u, b.event_id):
        # A session duty permits reporting an issue tied to that duty only.
        from .models import Duty, EventSession
        has_duty = db.query(Duty.id).join(EventSession, EventSession.id == Duty.session_id).filter(
            Duty.user_id == u.id, EventSession.event_id == b.event_id
        ).first()
        if not has_duty:
            check_event(db, u, b.event_id)
    i = sv.new_issue(db, u, b.model_dump()); commit(db); return sv.issue_view(i, u)
@api.get("/issues/{iid}")
def issue(iid: str, db=Depends(get_db), u=Depends(current_user)): return sv.issue_view(issue_for(db, u, iid), u)
@api.get("/issues/{iid}/history")
def history(iid: str, db=Depends(get_db), u=Depends(current_user)):
    issue_for(db, u, iid); return [sv.row(h) for h in db.query(IssueHistory).filter_by(issue_id=iid).order_by(IssueHistory.at)]
@api.post("/issues/{iid}/transition")
def transition(iid: str, b: TransIn, db=Depends(get_db), u=Depends(current_user)):
    i = issue_for(db, u, iid); sv.move(db, i, u, b.to, b.note); commit(db); return sv.issue_view(i, u)
@api.post("/issues/{iid}/assign")
def assign_issue(iid: str, b: AssignIn, db=Depends(get_db), u=Depends(current_user)):
    i = issue_for(db, u, iid)
    # Issue reporter may manage assignment for the issue they raised.
    if u.role not in MANAGE and u.id != i.reporter_id:
        raise HTTPException(403, "Only issue managers or the reporter can reassign this issue")
    o = get_or_404(db, User, b.owner_id)
    if not o.active: raise HTTPException(400, "Cannot assign an issue to an inactive user")
    check_event(db, u, i.event_id)
    before = i.owner_id
    if i.status == "REPORTED": sv.move(db, i, u, "TRIAGED")
    if i.status in ("TRIAGED", "REOPENED"): sv.move(db, i, u, "ASSIGNED")
    i.owner_id = o.id; sv.audit(db, u, "issue.assign", "issue", i.id, {"owner": before}, {"owner": o.id})
    db.add(Notification(user_id=o.id, title=f"Issue {i.ref} assigned to you", body=i.title)); commit(db); return sv.issue_view(i, u)

@api.post("/issues/{iid}/escalate")
def escalate_issue(iid: str, b: NoteIn = NoteIn(), db=Depends(get_db), u=Depends(current_user)):
    i = issue_for(db, u, iid)
    if u.id != i.reporter_id and u.role not in {"CORE", "DEPUTY_CORE", "SUPER_COORDINATOR"}:
        raise HTTPException(403, "Only the issue reporter or senior department roles may escalate")
    if not (b.note or "").strip():
        raise HTTPException(422, "Please provide a reason for escalation")
    # Walk the reporter's reporting chain, then include department leadership.
    reporter = db.get(User, i.reporter_id) if i.reporter_id else None
    recipients = []
    seen = set()
    cursor = reporter
    for _ in range(8):
        if not cursor or not getattr(cursor, "reports_to_id", None): break
        cursor = db.get(User, cursor.reports_to_id)
        if cursor and cursor.active and cursor.id not in seen:
            seen.add(cursor.id); recipients.append(cursor)
    for role in ("SUPER_COORDINATOR", "DEPUTY_CORE", "CORE"):
        for person in db.query(User).filter(User.active, User.role == role).all():
            if person.id not in seen:
                seen.add(person.id); recipients.append(person)
    if not recipients: raise HTTPException(409, "No active hierarchy recipients were found")
    db.add(Escalation(issue_id=i.id, kind="HIERARCHY", level="REPORTING_CHAIN"))
    for person in recipients:
        db.add(Notification(user_id=person.id, title=f"Issue {i.ref} escalated", body=f"{i.title} — {b.note.strip()}"))
    sv.audit(db, u, "issue.escalate", "issue", i.id, None, {"recipient_ids":[p.id for p in recipients]}, b.note.strip())
    commit(db)
    return {"ok": True, "notified": len(recipients), "issue": sv.issue_view(i, u)}
def shortcut(path, to):
    def f(iid: str, b: NoteIn = NoteIn(), db=Depends(get_db), u=Depends(current_user)):
        i = issue_for(db, u, iid); sv.move(db, i, u, to, b.note); commit(db); return sv.issue_view(i, u)
    api.post(f"/issues/{{iid}}/{path}", name=path)(f)
for p, t in (("verify", "VERIFIED"), ("close", "CLOSED"), ("reopen", "REOPENED"), ("resolve", "RESOLUTION_SUBMITTED")): shortcut(p, t)

# ---------- escalations, notifications, dashboard, audit ----------
@api.get("/escalations")
def escalations(db=Depends(get_db), u=Depends(require("escalation.ack"))):
    v = visible_events(db, u); q = db.query(Escalation, Issue).join(Issue, Issue.id == Escalation.issue_id).order_by(Escalation.created_at.desc())
    return [{**sv.row(e), "issue_ref": i.ref, "severity": i.severity, "title": i.title} for e, i in q if v is None or i.event_id in v]
@api.post("/escalations/{eid}/acknowledge")
def ack_escalation(eid: str, db=Depends(get_db), u=Depends(require("escalation.ack"))):
    e = get_or_404(db, Escalation, eid); e.acknowledged_by = e.acknowledged_by or u.id; sv.audit(db, u, "escalation.ack", "escalation", e.id); commit(db); return sv.row(e)
@api.post("/jobs/escalate")
@api.get("/jobs/escalate")
def job(request: Request, db=Depends(get_db)):
    secret = os.getenv("CRON_SECRET")
    if not secret or request.headers.get("authorization") != f"Bearer {secret}": raise HTTPException(401, "Not authenticated")
    escalations = sv.run_escalations(db)
    commit(db)
    return {"escalations_created": escalations}
@api.get("/notifications")
def notifications(db=Depends(get_db), u=Depends(current_user)):
    return [sv.row(n) for n in db.query(Notification).filter_by(user_id=u.id).order_by(Notification.created_at.desc()).limit(50)]
@api.post("/notifications/{nid}/read")
def read(nid: str, db=Depends(get_db), u=Depends(current_user)):
    n = get_or_404(db, Notification, nid)
    if n.user_id != u.id: raise HTTPException(404, "Not found")
    n.read_at = n.read_at or now(); commit(db); return sv.row(n)

# ---------- mobile push and announcements ----------
def push_configured():
    return bool(os.getenv("VAPID_PUBLIC_KEY") and os.getenv("VAPID_PRIVATE_KEY") and os.getenv("VAPID_CLAIMS_EMAIL"))

def send_web_push(db, user_id: str, title: str, body: str, url: str = "/notifications"):
    return {"sent": deliver_web_push(db, user_id, title, body, url), "configured": push_configured()}

def create_user_notification(db, user_id, title, body, category="GENERAL", priority="NORMAL", url="/notifications"):
    return notify_user(db, user_id, title, body or "", category, priority, url)

@api.get("/push/public-key")
def push_public_key(u=Depends(current_user)):
    required = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_CLAIMS_EMAIL"]
    missing = [name for name in required if not os.getenv(name)]
    return {"public_key": os.getenv("VAPID_PUBLIC_KEY", ""), "configured": not missing, "missing": missing, "environment": os.getenv("VERCEL_ENV", os.getenv("ENV", "unknown"))}

@api.post("/push/subscribe")
def push_subscribe(b: PushSubscriptionIn, db=Depends(get_db), u=Depends(current_user)):
    keys = b.keys or {}
    if not keys.get("p256dh") or not keys.get("auth"):
        raise HTTPException(422, "The browser did not provide valid push encryption keys")
    row = db.query(PushSubscription).filter_by(endpoint=b.endpoint).first()
    if row:
        if row.user_id != u.id:
            row.user_id = u.id
        row.p256dh, row.auth = keys["p256dh"], keys["auth"]
        row.user_agent = "web"
        row.updated_at = now()
    else:
        row = PushSubscription(user_id=u.id, endpoint=b.endpoint, p256dh=keys["p256dh"], auth=keys["auth"], user_agent="web")
        db.add(row)
    commit(db)
    return {"ok": True, "message": "This device is registered for push notifications."}

@api.delete("/push/subscribe")
def push_unsubscribe(b: PushSubscriptionIn, db=Depends(get_db), u=Depends(current_user)):
    row = db.query(PushSubscription).filter_by(endpoint=b.endpoint, user_id=u.id).first()
    if row: db.delete(row); commit(db)
    return {"ok": True}

def announcement_recipients(db, b):
    if b.audience == "DEPARTMENT":
        return [x.id for x in db.query(User).filter_by(active=True).all()]
    if b.audience == "VERTICAL":
        if not b.vertical_id: raise HTTPException(422, "Choose a vertical")
        if not db.get(Vertical, b.vertical_id): raise HTTPException(404, "Vertical not found")
        return [r[0] for r in db.query(VerticalMember.user_id).join(User, User.id == VerticalMember.user_id).filter(VerticalMember.vertical_id == b.vertical_id, User.active == True).all()]
    ids = list(dict.fromkeys(b.user_ids))
    if not ids: raise HTTPException(422, "Select at least one person")
    found = {x.id for x in db.query(User).filter(User.id.in_(ids), User.active == True).all()}
    if found != set(ids): raise HTTPException(422, "One or more selected members are inactive or unavailable")
    return ids

def publish_announcement(db, a):
    if a.published_at: return 0
    recipients = []
    if a.audience == "DEPARTMENT":
        recipients = [r[0] for r in db.query(User.id).filter_by(active=True).all()]
    elif a.audience == "VERTICAL":
        recipients = [r[0] for r in db.query(VerticalMember.user_id).join(User, User.id == VerticalMember.user_id).filter(VerticalMember.vertical_id == a.vertical_id, User.active == True).all()]
    elif a.audience == "INDIVIDUALS":
        recipients = [r[0] for r in db.query(AnnouncementRecipient.user_id).filter_by(announcement_id=a.id).all()]
    for uid in set(recipients):
        create_user_notification(db, uid, a.title, a.body, "ANNOUNCEMENT", a.priority, f"/notifications?announcement={a.id}")
    a.published_at = now()
    return len(set(recipients))

# Permission resolver used by announcement endpoints; this is not an HTTP route.
def announcement_permission(db, u):
    if u.role in {"CORE", "DEPUTY_CORE"}: return {"can_department": True, "can_vertical": True, "can_individual": True, "manage_all": True}
    row = db.query(AnnouncementPermission).filter_by(user_id=u.id).first()
    return {k: bool(getattr(row, k, False)) for k in ("can_department", "can_vertical", "can_individual", "manage_all")} if row else {"can_department": False, "can_vertical": False, "can_individual": False, "manage_all": False}

@api.get("/announcements/capabilities")
def announcement_capabilities(db=Depends(get_db), u=Depends(current_user)):
    return announcement_permission(db, u)

@api.get("/announcements/recipients")
def announcement_recipients_list(db=Depends(get_db), u=Depends(current_user)):
    perm = announcement_permission(db, u)
    if not any(perm.values()): raise HTTPException(403, "You do not have announcement access")
    q = db.query(User).filter_by(active=True).order_by(User.name)
    return [{"id": x.id, "name": x.name, "role": x.role} for x in q.all()]

@api.get("/announcements/permissions")
def get_announcement_permissions(db=Depends(get_db), u=Depends(current_user)):
    if u.role not in {"CORE", "DEPUTY_CORE"}: raise HTTPException(403, "Only Core and Deputy Core can manage announcement permissions")
    rows = db.query(AnnouncementPermission).all()
    return [{"user_id": x.user_id, "can_department": x.can_department, "can_vertical": x.can_vertical, "can_individual": x.can_individual, "manage_all": x.manage_all} for x in rows]

class AnnouncementPermissionIn(BaseModel):
    can_department: bool = False
    can_vertical: bool = False
    can_individual: bool = False
    manage_all: bool = False

@api.put("/announcements/permissions/{uid}")
def set_announcement_permission(uid: str, b: AnnouncementPermissionIn, db=Depends(get_db), u=Depends(current_user)):
    if u.role not in {"CORE", "DEPUTY_CORE"}: raise HTTPException(403, "Only Core and Deputy Core can delegate announcement access")
    target = get_or_404(db, User, uid)
    if target.role in {"CORE", "DEPUTY_CORE"}: raise HTTPException(422, "Core and Deputy Core already have full announcement access")
    row = db.query(AnnouncementPermission).filter_by(user_id=uid).first()
    if not row:
        row = AnnouncementPermission(user_id=uid, granted_by=u.id); db.add(row)
    for key, value in b.model_dump().items(): setattr(row, key, value)
    row.updated_at = now()
    sv.audit(db, u, "announcement.permission", "user", uid, None, b.model_dump())
    commit(db)
    return {"user_id": uid, **b.model_dump()}

@api.delete("/announcements/permissions/{uid}")
def clear_announcement_permission(uid: str, db=Depends(get_db), u=Depends(current_user)):
    if u.role not in {"CORE", "DEPUTY_CORE"}: raise HTTPException(403, "Only Core and Deputy Core can revoke announcement access")
    db.query(AnnouncementPermission).filter_by(user_id=uid).delete(); commit(db); return {"ok": True}

@api.post("/announcements", status_code=201)
def create_announcement(b: AnnouncementIn, db=Depends(get_db), u=Depends(current_user)):
    perm = announcement_permission(db, u)
    if not (perm["manage_all"] or perm.get({"DEPARTMENT":"can_department", "VERTICAL":"can_vertical", "INDIVIDUALS":"can_individual"}[b.audience])):
        raise HTTPException(403, "You do not have permission to publish to this audience")
    recipients = announcement_recipients(db, b)
    scheduled = utc(b.scheduled_at) if b.scheduled_at else None
    if scheduled and scheduled <= now(): raise HTTPException(422, "Scheduled time must be in the future")
    a = Announcement(title=b.title.strip(), body=b.body.strip(), audience=b.audience, vertical_id=b.vertical_id if b.audience == "VERTICAL" else None, priority=b.priority, created_by=u.id, scheduled_at=scheduled)
    db.add(a); db.flush()
    if b.audience == "INDIVIDUALS":
        for uid in recipients: db.add(AnnouncementRecipient(announcement_id=a.id, user_id=uid))
    count = 0
    if not scheduled: count = publish_announcement(db, a)
    sv.audit(db, u, "announcement.create", "announcement", a.id, None, {"audience": a.audience, "recipients": len(recipients), "scheduled": bool(scheduled)})
    commit(db)
    return {"id": a.id, "title": a.title, "audience": a.audience, "priority": a.priority, "scheduled_at": a.scheduled_at, "published_at": a.published_at, "recipient_count": len(recipients), "notified_count": count}

@api.get("/announcements")
def list_announcements(db=Depends(get_db), u=Depends(current_user)):
    if u.role in {"CORE", "DEPUTY_CORE"} or announcement_permission(db, u)["manage_all"]:
        rows = db.query(Announcement).order_by(Announcement.created_at.desc()).limit(100).all()
    else:
        vertical_ids = [r[0] for r in db.query(VerticalMember.vertical_id).filter_by(user_id=u.id).all()]
        rows = db.query(Announcement).filter(
            Announcement.published_at.isnot(None),
            ((Announcement.audience == "DEPARTMENT") |
             ((Announcement.audience == "VERTICAL") & Announcement.vertical_id.in_(vertical_ids)) |
             ((Announcement.audience == "INDIVIDUALS") & Announcement.id.in_(db.query(AnnouncementRecipient.announcement_id).filter_by(user_id=u.id))))
        ).order_by(Announcement.published_at.desc()).limit(100).all()
    return [{"id": a.id, "title": a.title, "body": a.body, "audience": a.audience, "priority": a.priority, "scheduled_at": a.scheduled_at, "published_at": a.published_at, "created_at": a.created_at} for a in rows]

@api.post("/internal/notification-jobs")
def run_notification_jobs(request: Request, db=Depends(get_db)):
    secret = os.getenv("CRON_SECRET")
    if not secret or request.headers.get("x-cron-secret") != secret:
        raise HTTPException(401, "Not authorized")
    published = 0
    due_announcements = db.query(Announcement).filter(Announcement.published_at.is_(None), Announcement.scheduled_at.isnot(None), Announcement.scheduled_at <= now()).all()
    for a in due_announcements: publish_announcement(db, a); published += 1
    reminder_count = 0
    current = now()
    for kind, minutes, window in [("24H", 1440, 5), ("1H", 60, 5), ("15M", 15, 5)]:
        start = current + dt.timedelta(minutes=minutes)
        end = start + dt.timedelta(minutes=window)
        duties = db.query(Duty).filter(Duty.status.in_(["ASSIGNED", "ACKNOWLEDGED"]), Duty.starts_at >= start, Duty.starts_at < end).all()
        for duty in duties:
            if db.query(DutyReminderLog).filter_by(duty_id=duty.id, kind=kind).first(): continue
            session = db.get(EventSession, duty.session_id)
            event = db.get(Event, session.event_id) if session else None
            venue = f" Venue: {session.venue}." if session and session.venue else ""
            body = f"{event.name if event else 'Your event'} · {session.stage if session else 'Duty'} starts in {minutes} minutes.{venue}"
            create_user_notification(db, duty.user_id, "Upcoming duty reminder", body, "DUTY", "HIGH", f"/duties")
            db.add(DutyReminderLog(duty_id=duty.id, kind=kind)); reminder_count += 1
    task_reminders = run_task_notification_sweep(db, current=current)
    venue_escalations = run_dispatch_sla_sweep(db)
    commit(db)
    return {"published_announcements": published, "duty_reminders": reminder_count,
            "task_reminders": task_reminders,
            "venue_escalations": venue_escalations}

@api.get("/dashboard/summary")
def dash(db=Depends(get_db), u=Depends(current_user)): return sv.summary(db, u)

@api.get("/dashboard/sessions-without-poc")
def sessions_without_poc(db=Depends(get_db), u=Depends(current_user)):
    current_time = now()
    allowed_events = visible_events(db, u)

    has_poc = exists().where(
        Duty.session_id == EventSession.id,
        Duty.kind == "POC",
        Duty.status != "CANCELLED",
    )

    query = (
        db.query(EventSession, Event)
        .join(Event, Event.id == EventSession.event_id)
        .filter(EventSession.ends_at > current_time)
        .filter(~has_poc)
        .order_by(EventSession.starts_at.asc())
    )

    if allowed_events is not None:
        if not allowed_events:
            return []
        query = query.filter(EventSession.event_id.in_(allowed_events))

    rows = query.limit(50).all()

    return [
        {
            "session_id": session.id,
            "event_id": event.id,
            "event_name": event.name,
            "stage": session.stage,
            "starts_at": utc(session.starts_at).isoformat(),
            "ends_at": utc(session.ends_at).isoformat(),
        }
        for session, event in rows
    ]

@api.get("/audit-logs")
def audit_logs(limit: int = 50, offset: int = 0, action: str | None = None, entity: str | None = None, db=Depends(get_db), u=Depends(require("audit.read"))):
    q = db.query(Audit)
    if action: q = q.filter(Audit.action.ilike(f"{action}%"))
    if entity: q = q.filter(Audit.entity == entity)
    total = q.count(); rows = page(q.order_by(Audit.id.desc()), limit, offset)
    names = {x.id: x.name for x in db.query(User.id, User.name).filter(User.id.in_({a.actor_id for a in rows if a.actor_id}))} if rows else {}
    return {"total": total, "items": [{**sv.row(a), "actor_name": names.get(a.actor_id) or a.actor_id or "system"} for a in rows]}

# ---------- member management (CORE and DEPUTY_CORE within their level) ----------
def manageable(u, x):
    if x.id == u.id: raise HTTPException(403, "Use your own profile page for this")
    if u.role != "CORE" and RANK[x.role] >= RANK[u.role]: raise HTTPException(403, "You cannot manage an account at or above your own level")
@api.patch("/users/{uid}")
def patch_user(uid: str, b: UserPatch, db=Depends(get_db), u=Depends(require("user.create"))):
    x = get_or_404(db, User, uid); manageable(u, x); before = sv.row(x)
    for k, v in b.model_dump(exclude_unset=True).items(): setattr(x, k, v.lower() if k == "email" and v else v)
    sv.audit(db, u, "user.update", "user", x.id, {k: before[k] for k in b.model_dump(exclude_unset=True)}, b.model_dump(exclude_unset=True)); commit(db); return sv.row(x)
@api.post("/users/{uid}/reset-password")
def reset_pw(uid: str, b: PwIn, db=Depends(get_db), u=Depends(require("user.create"))):
    x = get_or_404(db, User, uid); manageable(u, x)
    x.pw_hash = hash_pw(b.password); x.active = True; sv.audit(db, u, "user.password_set", "user", x.id); commit(db); return sv.row(x)
@api.post("/users/{uid}/activate")
def activate(uid: str, db=Depends(get_db), u=Depends(require("user.create"))):
    x = get_or_404(db, User, uid); manageable(u, x)
    if not x.pw_hash: raise HTTPException(409, "Set a password for this member first")
    x.active = True; sv.audit(db, u, "user.activate", "user", x.id); commit(db); return sv.row(x)
@api.post("/auth/change-password")
def change_pw(b: ChangePw, db=Depends(get_db), u=Depends(current_user)):
    if not check_pw(b.current_password, u.pw_hash): raise HTTPException(403, "Current password is wrong")
    u.pw_hash = hash_pw(b.new_password); sv.audit(db, u, "user.password_change", "user", u.id); commit(db); return {"ok": True}

@api.patch("/events/{eid}")
def patch_event(eid: str, b: EventPatch, db=Depends(get_db), u=Depends(require("event.write"))):
    e = get_or_404(db, Event, eid); d = b.model_dump(exclude_unset=True)
    sv.audit(db, u, "event.update", "event", e.id, {k: getattr(e, k) for k in d}, d)
    for k, v in d.items(): setattr(e, k, v)
    commit(db); return sv.row(e)
@api.delete("/events/{eid}")
def delete_event(eid: str, b: ReasonIn, db=Depends(get_db), u=Depends(require("event.write"))):
    e = get_or_404(db, Event, eid)
    if e.status != "DRAFT": raise HTTPException(409, "Only draft events can be deleted. Archive active or completed events instead.")
    has_history = any([
        db.query(EventSession).filter_by(event_id=eid).first(), db.query(Issue).filter_by(event_id=eid).first(),
        db.query(EventMilestone).filter_by(event_id=eid).first(), db.query(Task).filter_by(event_id=eid).first(),
        db.query(Team).filter_by(event_id=eid).first(), db.query(Participant).filter_by(event_id=eid).first(),
        db.query(Winner).filter_by(event_id=eid).first(), db.query(Document).filter_by(event_id=eid).first(),
    ])
    if has_history: raise HTTPException(409, "This event has linked operational records. Archive it instead of deleting history.")
    sv.audit(db, u, "event.delete", "event", e.id, {"code": e.code, "name": e.name}, None, b.reason)
    db.query(EventScope).filter_by(event_id=eid).delete(synchronize_session=False)
    db.delete(e); commit(db); return {"ok": True, "deleted_id": eid}

class DutyPatch(BaseModel):
    user_id: str | None = None
    kind: Literal["POC", "BACKUP", "COORDINATOR"] | None = None
    starts_at: dt.datetime | None = None
    ends_at: dt.datetime | None = None
    reason: str = Field(min_length=3)

@api.patch("/duties/{did}")
def patch_duty(did: str, b: DutyPatch, db=Depends(get_db), u=Depends(require("duty.assign"))):
    d = get_or_404(db, Duty, did)
    session = get_or_404(db, EventSession, d.session_id); check_event(db, u, session.event_id)
    if d.status in ("COMPLETED", "CANCELLED"): raise HTTPException(409, "Completed or cancelled duties are immutable")
    data = b.model_dump(exclude_unset=True); reason = data.pop("reason")
    user_id = data.get("user_id", d.user_id); x = get_or_404(db, User, user_id)
    if not x.active: raise HTTPException(422, "Cannot assign a duty to an inactive member")
    start = utc(data.get("starts_at", d.starts_at)); end = utc(data.get("ends_at", d.ends_at))
    if end <= start: raise HTTPException(422, "Duty end must be after start")
    clashes = sv.conflicts(db, user_id, start, end, exclude=d.id)
    if clashes: raise HTTPException(409, {"message":"Scheduling conflict", "conflicts":[sv.row(c) for c in clashes]})
    before = {"user_id":d.user_id,"kind":d.kind,"starts_at":str(d.starts_at),"ends_at":str(d.ends_at)}
    d.user_id=user_id; d.kind=data.get("kind",d.kind); d.starts_at=start; d.ends_at=end
    sv.audit(db,u,"duty.update","duty",d.id,before,{"user_id":d.user_id,"kind":d.kind,"starts_at":str(start),"ends_at":str(end)},reason)
    if before["user_id"] != d.user_id:
        create_user_notification(db, before["user_id"], "Duty reassigned", reason, "DUTY", "HIGH", "/duties")
        create_user_notification(db, d.user_id, "New duty assigned", f"{d.kind}" + (f" · Venue: {session.venue}" if session.venue else ""), "DUTY", "HIGH", "/duties")
    commit(db); return sv.duty_view(d)

@api.delete("/duties/{did}")
def delete_duty(did: str, b: ReasonIn, db=Depends(get_db), u=Depends(require("duty.assign"))):
    d = get_or_404(db, Duty, did)
    session = get_or_404(db, EventSession, d.session_id); check_event(db, u, session.event_id)
    if d.status != "ASSIGNED" or d.ack_at or d.checked_in_at: raise HTTPException(409, "Only untouched assigned duties can be deleted. Cancel duties that have started their workflow.")
    sv.audit(db,u,"duty.delete","duty",d.id,{"user_id":d.user_id,"kind":d.kind,"session_id":d.session_id},None,b.reason)
    db.delete(d); commit(db); return {"ok":True,"deleted_id":did}

@api.patch("/sessions/{sid}")
def patch_session(sid: str, b: SessionPatch, db=Depends(get_db), u=Depends(require("session.edit"))):
    s = get_or_404(db, EventSession, sid); check_event(db, u, s.event_id); d = b.model_dump(exclude_unset=True)
    for k in ("starts_at", "ends_at"):
        if k in d and d[k]: d[k] = utc(d[k])
    if utc(d.get("ends_at", s.ends_at)) <= utc(d.get("starts_at", s.starts_at)): raise HTTPException(422, "ends_at must be after starts_at")
    sv.audit(db, u, "session.update", "session", s.id, {k: str(getattr(s, k)) for k in d}, {k: str(v) for k, v in d.items()})
    old_venue = s.venue
    for k, v in d.items(): setattr(s, k, v)
    # Only assignments that have not started are synchronized. Attendance and
    # completed/cancelled history must remain immutable when a session is edited.
    active_duties = db.query(Duty).filter(
        Duty.session_id == s.id, Duty.status.in_(("ASSIGNED", "ACKNOWLEDGED"))
    ).all()
    for duty in active_duties:
        duty.starts_at, duty.ends_at = s.starts_at, s.ends_at
    if s.venue != old_venue:
        for duty in active_duties:
            create_user_notification(db, duty.user_id, "Duty venue updated", f"The venue for {s.stage} is now {s.venue or 'not specified'}.", "DUTY", "HIGH", "/duties")
    commit(db); return sv.row(s)

@api.post("/duties/{did}/cancel")
def cancel_duty(did: str, b: ReasonIn, db=Depends(get_db), u=Depends(require("duty.assign"))):
    d = get_or_404(db, Duty, did)
    session = get_or_404(db, EventSession, d.session_id); check_event(db, u, session.event_id)
    if d.status in ("COMPLETED", "CANCELLED"): raise HTTPException(409, f"Duty is already {d.status}")
    d.status = "CANCELLED"; sv.audit(db, u, "duty.cancel", "duty", d.id, {"user": d.user_id}, None, b.reason)
    create_user_notification(db, d.user_id, "Duty cancelled", b.reason, "DUTY", "HIGH", "/duties"); commit(db); return sv.duty_view(d)
@api.post("/duties/{did}/reassign")
def reassign(did: str, b: ReassignIn, db=Depends(get_db), u=Depends(require("duty.assign"))):
    d = get_or_404(db, Duty, did); session = get_or_404(db, EventSession, d.session_id); check_event(db, u, session.event_id); x = get_or_404(db, User, b.user_id)
    if d.status in ("COMPLETED", "CANCELLED"): raise HTTPException(409, f"Duty is already {d.status}")
    if not x.active: raise HTTPException(422, "User is inactive")
    if x.id == d.user_id: raise HTTPException(422, "Already assigned to this person")
    clash = sv.conflicts(db, x.id, utc(d.starts_at), utc(d.ends_at), exclude=d.id)
    if clash: raise HTTPException(409, {"message": "Scheduling conflict", "conflicts": [sv.row(c) for c in clash]})
    old = d.user_id; d.status = "CANCELLED"
    n = Duty(session_id=d.session_id, user_id=x.id, kind=d.kind, starts_at=d.starts_at, ends_at=d.ends_at, assigned_by=u.id); db.add(n); db.flush()
    sv.audit(db, u, "duty.reassign", "duty", n.id, {"from": old, "old_duty": d.id}, {"to": x.id}, b.reason)
    create_user_notification(db, old, "Duty reassigned", b.reason, "DUTY", "HIGH", "/duties")
    session = db.get(EventSession, d.session_id)
    create_user_notification(db, x.id, "New duty assigned", f"{d.kind}" + (f" · Venue: {session.venue}" if session and session.venue else ""), "DUTY", "HIGH", "/duties")
    commit(db); return sv.duty_view(n)

@api.get("/calendar")
def calendar(start: dt.datetime, end: dt.datetime, db=Depends(get_db), u=Depends(current_user)):
    # People & Access grants event-wide visibility. A person's own active duty is
    # also sufficient to put that session on their personal calendar, even if
    # an event scope was not separately granted.
    scoped_events = visible_events(db, u)
    visible = scoped_events
    if scoped_events is not None:
        assigned_event_ids = {
            row[0] for row in db.query(EventSession.event_id)
            .join(Duty, Duty.session_id == EventSession.id)
            .filter(Duty.user_id == u.id, Duty.status != "CANCELLED")
            .distinct().all()
        }
        visible = set(scoped_events) | assigned_event_ids

    q = db.query(EventSession, Event).join(Event, Event.id == EventSession.event_id).filter(
        EventSession.starts_at < utc(end), EventSession.ends_at > utc(start)
    ).order_by(EventSession.starts_at)
    if visible is not None:
        q = q.filter(EventSession.event_id.in_(visible))
    rows = q.limit(500).all()
    ids = [x.id for x, _ in rows]
    ds = db.query(Duty).filter(Duty.session_id.in_(ids), Duty.status != "CANCELLED").all() if ids else []
    names = {x.id: x.name for x in db.query(User.id, User.name).filter(User.id.in_({d.user_id for d in ds}))} if ds else {}
    by = {}
    for d in ds:
        by.setdefault(d.session_id, []).append(d)

    result = []
    for session, event in rows:
        session_duties = by.get(session.id, [])
        # If the user only sees this event because they personally hold a duty,
        # do not disclose other staff members' assignments in the calendar.
        if scoped_events is not None and event.id not in scoped_events:
            session_duties = [d for d in session_duties if d.user_id == u.id]
        staff = [{"duty_id": d.id, "user_id": d.user_id, "name": names.get(d.user_id),
                  "kind": d.kind, "status": d.status, "checked_in": bool(d.checked_in_at)}
                 for d in session_duties]
        result.append({**sv.row(session), "event_name": event.name, "event_code": event.code,
                       "event_status": event.status, "meet_url": event.meet_url,
                       "stream_url": event.stream_url, "staff": staff,
                       "missing": [kind for kind in ("POC", "BACKUP", "COORDINATOR")
                                   if not any(d.kind == kind for d in by.get(session.id, []))]})
    return result

@api.get("/reports/workload")
def workload(db=Depends(get_db), u=Depends(require("user.list"))):
    v, out = visible_events(db, u), {}
    for d, s in db.query(Duty, EventSession).join(EventSession, EventSession.id == Duty.session_id):
        if d.status == "CANCELLED" or (v is not None and s.event_id not in v): continue
        r = out.setdefault(d.user_id, {"user_id": d.user_id, "POC": 0, "BACKUP": 0, "COORDINATOR": 0, "hours": 0.0})  # one count per assignment, never per join row
        r[d.kind] += 1; r["hours"] = round(r["hours"] + (utc(d.ends_at) - utc(d.starts_at)).total_seconds() / 3600, 2)
    return list(out.values())

@api.post("/notifications/read-all")
def read_all(db=Depends(get_db), u=Depends(current_user)):
    for n in db.query(Notification).filter_by(user_id=u.id, read_at=None): n.read_at = now()
    commit(db); return {"ok": True}

@api.get("/users/{uid}/scopes")
def get_scopes(uid: str, db=Depends(get_db), u=Depends(require("user.scope"))):
    get_or_404(db, User, uid); return {"user_id": uid, "event_ids": [r[0] for r in db.query(EventScope.event_id).filter_by(user_id=uid)]}

# ---------- attachments ----------
MAX_UPLOAD = 3 * 1024 * 1024
def sniff(b: bytes):
    if b[:3] == b"\xff\xd8\xff": return "image/jpeg"
    if b[:8] == b"\x89PNG\r\n\x1a\n": return "image/png"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP": return "image/webp"
    if b[:5] == b"%PDF-": return "application/pdf"
async def read_body(request: Request, limit: int) -> bytes:
    if int(request.headers.get("content-length") or 0) > limit: raise HTTPException(413, "File is too large")
    data = await request.body()
    if len(data) > limit: raise HTTPException(413, "File is too large")
    if not data: raise HTTPException(422, "Empty upload")
    return data
@api.post("/issues/{iid}/attachments", status_code=201)
async def upload(iid: str, request: Request, filename: str = "file", db=Depends(get_db), u=Depends(current_user)):
    data = await read_body(request, MAX_UPLOAD)
    def work():
        i = issue_for(db, u, iid); kind = sniff(data)  # type is decided from the bytes, never from the client header
        if not kind: raise HTTPException(415, "Only JPEG, PNG, WebP and PDF files are accepted")
        if db.query(Attachment).filter_by(issue_id=i.id).count() >= 10: raise HTTPException(409, "Attachment limit reached for this issue")
        a = Attachment(issue_id=i.id, uploader_id=u.id, filename=re.sub(r"[^A-Za-z0-9._ -]", "_", os.path.basename(filename))[:120] or "file", content_type=kind, size=len(data), data=data)
        db.add(a); db.flush(); sv.audit(db, u, "issue.attachment", "issue", i.id, None, {"file": a.filename, "size": a.size}); commit(db); return sv.row(a)
    return await run_in_threadpool(work)
@api.get("/issues/{iid}/attachments")
def attachments(iid: str, db=Depends(get_db), u=Depends(current_user)):
    issue_for(db, u, iid); return [sv.row(a) for a in db.query(Attachment).filter_by(issue_id=iid).order_by(Attachment.created_at)]
@api.get("/attachments/{aid}")
def download(aid: str, db=Depends(get_db), u=Depends(current_user)):
    a = get_or_404(db, Attachment, aid); issue_for(db, u, a.issue_id)
    return Response(a.data, media_type=a.content_type, headers={"Content-Disposition": f'inline; filename="{a.filename}"', "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, max-age=3600"})

# ---------- exports ----------
@api.get("/exports/{kind}")
def export(kind: Literal["issues", "duties", "attendance", "tasks"], format: Literal["csv", "xlsx"] = "csv", event_id: str | None = None, db=Depends(get_db), u=Depends(require("export"))):
    v = visible_events(db, u); names = {x.id: x.name for x in db.query(User.id, User.name)}
    if kind == "tasks":
        q = db.query(Task, Event, Vertical).outerjoin(Event, Event.id == Task.event_id).outerjoin(Vertical, Vertical.id == Task.vertical_id).order_by(Task.created_at)
        if v is not None: q = q.filter((Task.event_id.in_(v)) | (Task.event_id.is_(None)))
        if event_id: q = q.filter(Task.event_id == event_id)
        head = ["Task ID", "Event", "Vertical", "Title", "Description", "Assignee", "Created by", "Priority", "Status", "Deadline", "Created", "Completed"]
        rows = [[t.id, e.name if e else "", vert.name if vert else "", t.title, t.description, names.get(t.assigned_to, ""), names.get(t.assigned_by, ""), t.priority, t.status, ex.loc(t.deadline), ex.loc(t.created_at), ex.loc(t.completed_at)] for t, e, vert in q]
    elif kind == "issues":
        q = db.query(Issue, Event).join(Event, Event.id == Issue.event_id).order_by(Issue.created_at)
        if v is not None: q = q.filter(Issue.event_id.in_(v))
        if event_id: q = q.filter(Issue.event_id == event_id)
        head = ["Reference", "Event", "Title", "Description", "Category", "Severity", "Status", "Reported by", "Owner", "Created", "Respond by", "Resolve by", "First response", "Resolution", "Resolved", "Verified by", "Closed"]
        rows = [[i.ref, e.name, i.title, i.description, i.category, i.severity, i.status, names.get(i.reporter_id, ""), names.get(i.owner_id, ""), ex.loc(i.created_at), ex.loc(i.respond_by), ex.loc(i.resolve_by),
                 ex.loc(i.first_response_at), i.resolution or "", ex.loc(i.resolved_at), names.get(i.verified_by, ""), ex.loc(i.closed_at)] for i, e in q]
    else:
        q = db.query(Duty, EventSession, Event).join(EventSession, EventSession.id == Duty.session_id).join(Event, Event.id == EventSession.event_id).order_by(EventSession.starts_at, Duty.kind)
        if v is not None: q = q.filter(EventSession.event_id.in_(v))
        if event_id: q = q.filter(EventSession.event_id == event_id)
        if kind == "duties":
            head = ["Event", "Stage", "Session start", "Session end", "Person", "Duty type", "Status", "Acknowledged", "Assigned by"]
            rows = [[e.name, s_.stage, ex.loc(s_.starts_at), ex.loc(s_.ends_at), names.get(d.user_id, ""), d.kind, d.status, ex.loc(d.ack_at), names.get(d.assigned_by, "")] for d, s_, e in q]
        else:
            head = ["Event", "Stage", "Person", "Duty type", "Scheduled start", "Scheduled end", "Checked in", "Checked out", "Minutes late (after grace)", "Planned hours", "Status"]
            rows = [[e.name, s_.stage, names.get(d.user_id, ""), d.kind, ex.loc(d.starts_at), ex.loc(d.ends_at), ex.loc(d.checked_in_at), ex.loc(d.checked_out_at), sv.duty_view(d)["late_minutes"] if d.checked_in_at else "",
                     round((utc(d.ends_at) - utc(d.starts_at)).total_seconds() / 3600, 2), d.status] for d, s_, e in q]
    sv.audit(db, u, "export", "export", kind, None, {"format": format, "rows": len(rows), "event": event_id}); commit(db); return ex.build(kind, format, head, rows)

# ---------- workbook import (preview first, then commit the identical file) ----------
async def xlsx_body(request: Request) -> bytes:
    data = await read_body(request, 5 * 1024 * 1024)
    if data[:2] != b"PK": raise HTTPException(415, "Upload an .xlsx workbook")
    return data
@api.post("/imports/workbook/preview")
async def import_preview(request: Request, filename: str = "workbook.xlsx", import_type: str = "combined", db=Depends(get_db), u=Depends(require("import"))):
    if import_type not in {"combined", "roster", "issues"}: raise HTTPException(422, "Unknown import type")
    data = await xlsx_body(request); sha = hashlib.sha256(data).hexdigest()
    job_filename = f"{import_type}:{os.path.basename(filename)[:240]}"
    def work():
        try: rep = run_import(db, data, import_type)
        except Exception as e: db.rollback(); raise HTTPException(422, f"Could not read this workbook: {type(e).__name__}")
        db.rollback()  # preview never keeps changes
        job = ImportJob(filename=job_filename, sha256=sha, status="PREVIEW", user_id=u.id, report=rep); db.add(job); db.commit(); return {"job_id": job.id, "sha256": sha, "report": rep}
    return await run_in_threadpool(work)
@api.post("/imports/workbook/commit")
async def import_commit(request: Request, sha256: str, filename: str = "workbook.xlsx", import_type: str = "combined", db=Depends(get_db), u=Depends(require("import"))):
    if import_type not in {"combined", "roster", "issues"}: raise HTTPException(422, "Unknown import type")
    job_filename = f"{import_type}:{os.path.basename(filename)[:240]}"
    data = await xlsx_body(request)
    if hashlib.sha256(data).hexdigest() != sha256: raise HTTPException(409, "This is not the file you previewed")
    def work():
        prior = db.query(ImportJob).filter_by(sha256=sha256, status="COMMITTED", user_id=u.id, filename=job_filename).first()
        if prior:
            # Reconcile against current state for a useful duplicate report, but never apply writes twice.
            try: duplicate_report = run_import(db, data, import_type)
            finally: db.rollback()
            return {"job_id": prior.id, "report": duplicate_report, "already_committed": True}
        preview = db.query(ImportJob).filter_by(sha256=sha256, status="PREVIEW", user_id=u.id, filename=job_filename).order_by(ImportJob.created_at.desc()).first()
        if not preview: raise HTTPException(409, "Preview this exact workbook before committing")
        try:
            rep = run_import(db, data, import_type); preview.status="COMMITTED"; preview.report=rep; job = preview
            sv.audit(db, u, "import.workbook", "import", None, None, {"file": job.filename, "new": rep["new"], "errors": len(rep["errors"])}); db.commit(); return {"job_id": job.id, "report": rep}
        except Exception:
            db.rollback(); db.add(ImportJob(filename=job_filename, sha256=sha256, status="FAILED", user_id=u.id)); db.commit(); raise HTTPException(500, "Import failed and was rolled back")
    return await run_in_threadpool(work)
@api.get("/imports/{job_id}")
def import_job(job_id: str, db=Depends(get_db), u=Depends(require("import"))): return sv.row(get_or_404(db, ImportJob, job_id))
@api.get("/imports/{job_id}/errors")
def import_errors(job_id: str, db=Depends(get_db), u=Depends(require("import"))):
    j = get_or_404(db, ImportJob, job_id); rep = j.report or {}
    return ex.build("import-errors", "csv", ["Sheet", "Row", "Problem"], [[e["sheet"], e["row"], e["message"]] for e in rep.get("errors", [])] + [["Issue Log", "", w] for w in rep.get("warnings", [])])

app.include_router(api)
app.include_router(api_ext)
app.include_router(inventory_router)
app.include_router(dispatch_router)
