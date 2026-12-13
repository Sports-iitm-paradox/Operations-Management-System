"""New endpoints for Verticals, Tasks, Documents, the Readiness Tracker,
and Registration & Data Management.

Kept as a SEPARATE router (rather than growing main.py further) so the
only change needed in main.py is:

    from .routes_ext import api_ext
    app.include_router(api_ext)

See INTEGRATION.md in this package for the exact diff, the new
security.py POLICY entries this router depends on, and the migration
note.
"""
import datetime as dt
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError

from .models import Audit, Event, User, Notification
from .models_ext import (
    EventReadinessCheck, Document, DocumentVersion, Participant, Task, TaskComment, TaskDependency,
    Team, Vertical, Winner, VerticalMember, EventAssignment,
)
from .security import MANAGE, current_user, get_db, require
from .services import row
from . import services as sv
from .services_ext import mark_milestone, readiness_score

api_ext = APIRouter(prefix="/api/v1")


def get_or_404(db, model, id_):
    o = db.get(model, id_)
    if not o:
        raise HTTPException(404, "Not found")
    return o


def commit(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Conflicts with existing data")

def audit_change(db, user, entity, entity_id, before, after):
    db.add(Audit(actor_id=user.id, action="update", entity=entity, entity_id=str(entity_id),
                 before=before, after=after, reason="Updated through OMS API"))


def page(q, limit, offset):
    return q.limit(min(max(limit, 1), 200)).offset(max(offset, 0)).all()


# ---------------- Pydantic bodies ----------------

class ReadinessCheckIn(BaseModel):
    title: str = Field(min_length=2, max_length=220)
    description: str | None = Field(default=None, max_length=2000)


class ReadinessCheckPatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=220)
    description: str | None = Field(default=None, max_length=2000)
    completed: bool | None = None


class VerticalIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    description: str | None = None
    lead_user_id: str | None = None


class VerticalPatch(BaseModel):
    name: str | None = None
    description: str | None = None
    lead_user_id: str | None = None


class TaskIn(BaseModel):
    title: str = Field(min_length=3, max_length=250)
    description: str = Field(min_length=1)
    event_id: str | None = None
    vertical_id: str | None = None
    assigned_to: str | None = None
    priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = "MEDIUM"
    deadline: dt.datetime | None = None


class TaskPatch(BaseModel):
    title: str | None = None
    description: str | None = None
    event_id: str | None = None
    vertical_id: str | None = None
    assigned_to: str | None = None
    priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] | None = None
    deadline: dt.datetime | None = None


class TaskStatusIn(BaseModel):
    status: Literal["OPEN", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELLED"]


class TaskCommentIn(BaseModel):
    comment: str = Field(min_length=1)


class TaskDependencyIn(BaseModel):
    depends_on_task_id: str


class DocumentIn(BaseModel):
    event_id: str | None = None
    kind: Literal["RULEBOOK", "FAQ", "GUIDELINE", "DESCRIPTION", "WEBSITE_CONTENT", "OPERATIONAL", "OTHER"]
    title: str = Field(min_length=1, max_length=250)
    content: str = Field(min_length=1)


class DocumentPatch(BaseModel):
    title: str | None = None
    content: str | None = None
    status: Literal["DRAFT", "PUBLISHED", "ARCHIVED"] | None = None


class TeamIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class ParticipantIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    team_id: str | None = None
    details: dict | None = None


class WinnerIn(BaseModel):
    category: str = Field(min_length=1, max_length=100)
    team_id: str | None = None
    participant_id: str | None = None
    position: int | None = None

class TeamPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)

class ParticipantPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    team_id: str | None = None
    details: dict | None = None

class WinnerPatch(BaseModel):
    category: str | None = Field(default=None, min_length=1, max_length=100)
    team_id: str | None = None
    participant_id: str | None = None
    position: int | None = None


class VerticalMemberIn(BaseModel):
    user_id: str
    responsibility: Literal["LEAD", "DEPUTY_LEAD", "MEMBER"] = "MEMBER"

class EventAssignmentIn(BaseModel):
    user_id: str
    assignment_role: str = Field(min_length=2, max_length=60)
    vertical_id: str | None = None


# ---------------- Verticals (Module 6) ----------------

@api_ext.get("/verticals")
def list_verticals(db=Depends(get_db), u=Depends(current_user)):
    return [row(v) for v in db.query(Vertical).order_by(Vertical.name).all()]


@api_ext.post("/verticals", status_code=201)
def create_vertical(b: VerticalIn, db=Depends(get_db), u=Depends(require("vertical.manage"))):
    v = Vertical(**b.model_dump())
    db.add(v)
    commit(db)
    return row(v)


@api_ext.patch("/verticals/{vid}")
def update_vertical(vid: str, b: VerticalPatch, db=Depends(get_db), u=Depends(require("vertical.manage"))):
    v = get_or_404(db, Vertical, vid)
    for k, val in b.model_dump(exclude_unset=True).items():
        setattr(v, k, val)
    commit(db)
    return row(v)


# ---------------- Department accountability ----------------

@api_ext.get("/verticals/{vid}/members")
def list_vertical_members(vid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Vertical, vid)
    return [row(m) for m in db.query(VerticalMember).filter_by(vertical_id=vid).order_by(VerticalMember.created_at).all()]

@api_ext.post("/verticals/{vid}/members", status_code=201)
def add_vertical_member(vid: str, body: VerticalMemberIn, db=Depends(get_db), u=Depends(require("department.assign"))):
    get_or_404(db, Vertical, vid)
    person=get_or_404(db, User, body.user_id)
    if not person.active: raise HTTPException(422, "Selected user is inactive")
    m=VerticalMember(vertical_id=vid,user_id=person.id,responsibility=body.responsibility,assigned_by=u.id)
    db.add(m); commit(db)
    sv.audit(db,u,"vertical.member.add","vertical_member",m.id,None,{"vertical_id":vid,"user_id":person.id,"responsibility":body.responsibility})
    return row(m)

@api_ext.delete("/verticals/{vid}/members/{member_id}")
def remove_vertical_member(vid: str, member_id: str, db=Depends(get_db), u=Depends(require("department.assign"))):
    m=db.query(VerticalMember).filter_by(id=member_id,vertical_id=vid).first()
    if not m: raise HTTPException(404,"Vertical membership not found")
    sv.audit(db,u,"vertical.member.remove","vertical_member",m.id,{"vertical_id":vid,"user_id":m.user_id},None)
    db.delete(m); commit(db); return {"deleted":True}

@api_ext.get("/events/{eid}/assignments")
def list_event_assignments(eid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db,Event,eid)
    return [row(a) for a in db.query(EventAssignment).filter_by(event_id=eid).order_by(EventAssignment.assignment_role).all()]

@api_ext.post("/events/{eid}/assignments",status_code=201)
def create_event_assignment(eid: str, body: EventAssignmentIn, db=Depends(get_db), u=Depends(require("department.assign"))):
    get_or_404(db,Event,eid); person=get_or_404(db,User,body.user_id)
    if not person.active: raise HTTPException(422,"Selected user is inactive")
    if body.vertical_id: get_or_404(db,Vertical,body.vertical_id)
    a=EventAssignment(event_id=eid,user_id=person.id,assignment_role=body.assignment_role.strip(),vertical_id=body.vertical_id,assigned_by=u.id)
    db.add(a); commit(db)
    sv.audit(db,u,"event.assignment.create","event_assignment",a.id,None,{"event_id":eid,"user_id":person.id,"assignment_role":a.assignment_role,"vertical_id":a.vertical_id})
    return row(a)

@api_ext.delete("/events/{eid}/assignments/{assignment_id}")
def delete_event_assignment(eid: str, assignment_id: str, db=Depends(get_db), u=Depends(require("department.assign"))):
    a=db.query(EventAssignment).filter_by(id=assignment_id,event_id=eid).first()
    if not a: raise HTTPException(404,"Event assignment not found")
    sv.audit(db,u,"event.assignment.delete","event_assignment",a.id,{"event_id":eid,"user_id":a.user_id,"assignment_role":a.assignment_role},None)
    db.delete(a); commit(db); return {"deleted":True}


# ---------------- Tasks (Module 4) ----------------

@api_ext.get("/tasks")
def list_tasks(
    event_id: str | None = None,
    vertical_id: str | None = None,
    status: str | None = None,
    limit: int = 50,
    offset: int = 0,
    db=Depends(get_db),
    u=Depends(current_user),
):
    q = db.query(Task).order_by(Task.deadline.is_(None), Task.deadline)
    # Non-managers only ever see their own tasks — mirrors visible_events()'s
    # pattern of narrowing a query for lower-ranked roles rather than
    # exposing a separate "my tasks" endpoint.
    if u.role == "VOLUNTEER":
        q = q.filter((Task.assigned_to == u.id) | (Task.assigned_by == u.id))
    elif u.role == "COORDINATOR":
        report_ids = [x.id for x in db.query(User.id).filter(User.reports_to_id == u.id, User.role == "VOLUNTEER", User.active.is_(True)).all()]
        q = q.filter((Task.assigned_to == u.id) | (Task.assigned_by == u.id) | (Task.assigned_to.in_(report_ids) if report_ids else Task.assigned_to == u.id))
    elif u.role == "SUPER_COORDINATOR":
        q = q.join(User, Task.assigned_to == User.id, isouter=True).filter((Task.assigned_to == u.id) | (Task.assigned_by == u.id) | (User.role.notin_(["CORE","DEPUTY_CORE"])))
    # Core and Deputy Core retain department-wide visibility.
    if event_id:
        q = q.filter(Task.event_id == event_id)
    if vertical_id:
        q = q.filter(Task.vertical_id == vertical_id)
    if status:
        q = q.filter(Task.status == status)
    return [row(t) for t in page(q, limit, offset)]


def validate_task_refs(db, event_id, vertical_id, assigned_to):
    if event_id:
        get_or_404(db, Event, event_id)
    if vertical_id:
        get_or_404(db, Vertical, vertical_id)
    if assigned_to:
        person = get_or_404(db, User, assigned_to)
        if not person.active:
            raise HTTPException(422, "The selected assignee is inactive")


@api_ext.post("/tasks", status_code=201)
def task_assignment_allowed(db, creator, target_id):
    # Self-assignment is always allowed.
    if not target_id or target_id == creator.id:
        return True
    target = db.get(User, target_id)
    if not target or not target.active:
        return False
    role = creator.role
    if role == "CORE":
        return True
    if role == "DEPUTY_CORE":
        return target.role != "CORE"
    if role == "SUPER_COORDINATOR":
        return target.role not in {"CORE", "DEPUTY_CORE"}
    if role == "COORDINATOR":
        # Direct reports only; only active volunteers are assignable.
        return target.role == "VOLUNTEER" and target.reports_to_id == creator.id
    if role == "VOLUNTEER":
        return False
    return False


def enforce_task_assignment(db, creator, target_id):
    if not task_assignment_allowed(db, creator, target_id):
        raise HTTPException(403, "You may create tasks only for yourself or team members within your reporting hierarchy")


def create_task(b: TaskIn, db=Depends(get_db), u=Depends(require("task.create"))):
    enforce_task_assignment(db, u, b.assigned_to)
    validate_task_refs(db, b.event_id, b.vertical_id, b.assigned_to)
    t = Task(**b.model_dump(), assigned_by=u.id, status="OPEN")
    db.add(t); db.flush()
    if t.assigned_to and t.assigned_to != u.id:
        db.add(Notification(user_id=t.assigned_to, title="Task assigned to you", body=t.title))
    sv.audit(db, u, "task.create", "task", t.id, None, {"title": t.title, "event_id": t.event_id, "vertical_id": t.vertical_id, "assigned_to": t.assigned_to, "priority": t.priority})
    commit(db)
    return row(t)


@api_ext.get("/tasks/{tid}")
def get_task(tid: str, db=Depends(get_db), u=Depends(current_user)):
    t = get_or_404(db, Task, tid)
    if u.role not in MANAGE and t.assigned_to != u.id and t.assigned_by != u.id:
        raise HTTPException(403, "You do not have permission for this action")
    return row(t)


def task_manage_allowed(u, task):
    # Core hierarchy: Core/Deputy Core are global task administrators;
    # other task creators may manage only tasks they authored.
    return u.role in {"CORE", "DEPUTY_CORE"} or task.assigned_by == u.id


def require_task_manage(u, task):
    if not task_manage_allowed(u, task):
        raise HTTPException(403, "Only the task creator or Core/Deputy Core may edit or delete this task")


@api_ext.patch("/tasks/{tid}")
def update_task(tid: str, b: TaskPatch, db=Depends(get_db), u=Depends(require("task.create"))):
    t = get_or_404(db, Task, tid)
    require_task_manage(u, t)
    patch = b.model_dump(exclude_unset=True)
    if "assigned_to" in patch:
        enforce_task_assignment(db, u, patch.get("assigned_to"))
    validate_task_refs(db, patch.get("event_id", t.event_id), patch.get("vertical_id", t.vertical_id), patch.get("assigned_to", t.assigned_to))
    before = {k: getattr(t, k) for k in patch}
    old_assignee = t.assigned_to
    for k, val in patch.items():
        setattr(t, k, val)
    if t.assigned_to and t.assigned_to != old_assignee and t.assigned_to != u.id:
        db.add(Notification(user_id=t.assigned_to, title="Task assigned to you", body=t.title))
    sv.audit(db, u, "task.update", "task", t.id, before, patch, reason="Task edit / reassignment")
    commit(db)
    return row(t)


@api_ext.post("/tasks/{tid}/status")
def set_task_status(tid: str, b: TaskStatusIn, db=Depends(get_db), u=Depends(current_user)):
    t = get_or_404(db, Task, tid)
    # The assignee may move their own task; anyone else needs MANAGE —
    # same "owner-or-manager" shape as festops.services.permitted() for
    # issues, kept simple since tasks have no separation-of-duties rule.
    if u.role not in {"CORE", "DEPUTY_CORE"} and t.assigned_to != u.id:
        raise HTTPException(403, "Only the assignee or Core/Deputy Core may update task status")
    before = {"status": t.status}
    t.status = b.status
    t.completed_at = now_if_done(b.status)
    sv.audit(db, u, "task.status", "task", t.id, before, {"status": t.status})
    commit(db)
    return row(t)


def now_if_done(status: str):
    from .models import now
    return now() if status == "DONE" else None


@api_ext.get("/tasks/{tid}/history")
def task_history(tid: str, db=Depends(get_db), u=Depends(current_user)):
    t = get_or_404(db, Task, tid)
    if u.role not in MANAGE and t.assigned_to != u.id and t.assigned_by != u.id:
        raise HTTPException(403, "You do not have permission for this action")
    q = db.query(Audit).filter(Audit.entity == "task", Audit.entity_id == tid).order_by(Audit.at.desc()).limit(100)
    return [row(a) for a in q.all()]


@api_ext.get("/tasks/{tid}/comments")
def list_task_comments(tid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Task, tid)
    return [row(c) for c in db.query(TaskComment).filter_by(task_id=tid).order_by(TaskComment.created_at).all()]


@api_ext.post("/tasks/{tid}/comments", status_code=201)
def add_task_comment(tid: str, b: TaskCommentIn, db=Depends(get_db), u=Depends(current_user)):
    t = get_or_404(db, Task, tid)
    if u.role not in MANAGE and t.assigned_to != u.id:
        raise HTTPException(403, "You do not have permission for this action")
    c = TaskComment(task_id=tid, author_id=u.id, comment=b.comment)
    db.add(c)
    commit(db)
    return row(c)


@api_ext.post("/tasks/{tid}/dependencies", status_code=201)
def add_task_dependency(tid: str, b: TaskDependencyIn, db=Depends(get_db), u=Depends(require("task.create"))):
    get_or_404(db, Task, tid); get_or_404(db, Task, b.depends_on_task_id)
    if tid == b.depends_on_task_id:
        raise HTTPException(409, "A task cannot depend on itself")
    # Adding A -> B is invalid if B already transitively depends on A.
    graph = {}
    for edge in db.query(TaskDependency).all():
        graph.setdefault(edge.task_id, set()).add(edge.depends_on_task_id)
    pending = [b.depends_on_task_id]; seen = set()
    while pending:
        node = pending.pop()
        if node == tid:
            raise HTTPException(409, "This dependency would create a cycle")
        if node in seen: continue
        seen.add(node); pending.extend(graph.get(node, ()))
    db.add(TaskDependency(task_id=tid, depends_on_task_id=b.depends_on_task_id))
    sv.audit(db, u, "task.dependency.add", "task", tid, None, {"depends_on_task_id": b.depends_on_task_id})
    commit(db)
    return {"task_id": tid, "depends_on_task_id": b.depends_on_task_id}


@api_ext.get("/tasks/{tid}/dependencies")
def list_task_dependencies(tid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Task, tid)
    return [d.depends_on_task_id for d in db.query(TaskDependency).filter_by(task_id=tid).all()]


# ---------------- Readiness Tracker (Module 5) ----------------

@api_ext.get("/events/{eid}/readiness")
def get_readiness(eid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Event, eid)
    return readiness_score(db, eid)


@api_ext.post("/events/{eid}/readiness/checks")
def create_readiness_check(eid: str, body: ReadinessCheckIn, db=Depends(get_db), u=Depends(require("readiness.manage"))):
    get_or_404(db, Event, eid)
    count=db.query(EventReadinessCheck).filter_by(event_id=eid).count()
    check=EventReadinessCheck(event_id=eid,title=body.title.strip(),description=body.description,sort_order=count,created_by=u.id)
    db.add(check); commit(db)
    return readiness_score(db,eid)


@api_ext.patch("/events/{eid}/readiness/checks/{check_id}")
def patch_readiness_check(eid: str, check_id: str, body: ReadinessCheckPatch, db=Depends(get_db), u=Depends(require("readiness.manage"))):
    get_or_404(db, Event, eid)
    check=db.query(EventReadinessCheck).filter_by(id=check_id,event_id=eid).first()
    if not check: raise HTTPException(404,"Readiness check not found")
    if body.title is not None: check.title=body.title.strip()
    if body.description is not None: check.description=body.description
    if body.completed is not None:
        check.completed=body.completed; check.completed_at=__import__('festops.models',fromlist=['now']).now() if body.completed else None
        check.completed_by=u.id if body.completed else None
    commit(db); return readiness_score(db,eid)


@api_ext.delete("/events/{eid}/readiness/checks/{check_id}")
def delete_readiness_check(eid: str, check_id: str, db=Depends(get_db), u=Depends(require("readiness.manage"))):
    get_or_404(db, Event, eid)
    check=db.query(EventReadinessCheck).filter_by(id=check_id,event_id=eid).first()
    if not check: raise HTTPException(404,"Readiness check not found")
    db.delete(check); commit(db); return readiness_score(db,eid)


@api_ext.post("/events/{eid}/milestones/{kind}/complete")
def complete_milestone(eid: str, kind: str, db=Depends(get_db), u=Depends(require("event.write"))):
    get_or_404(db, Event, eid)
    from .models_ext import MILESTONE_KINDS
    if kind not in MILESTONE_KINDS:
        raise HTTPException(422, "Unknown milestone")
    mark_milestone(db, eid, kind)
    commit(db)
    return readiness_score(db, eid)


# ---------------- Document Repository (Modules 2 & 8) ----------------

@api_ext.get("/documents")
def list_documents(event_id: str | None = None, kind: str | None = None, db=Depends(get_db), u=Depends(current_user)):
    q = db.query(Document).order_by(Document.title)
    if event_id:
        q = q.filter(Document.event_id == event_id)
    if kind:
        q = q.filter(Document.kind == kind)
    return [row(d) for d in q.all()]


@api_ext.post("/documents", status_code=201)
def create_document(b: DocumentIn, db=Depends(get_db), u=Depends(require("document.write"))):
    d = Document(**b.model_dump(), created_by=u.id, version=1, status="DRAFT")
    db.add(d)
    commit(db)
    return row(d)


@api_ext.get("/documents/{did}")
def get_document(did: str, db=Depends(get_db), u=Depends(current_user)):
    return row(get_or_404(db, Document, did))


@api_ext.patch("/documents/{did}")
def update_document(did: str, b: DocumentPatch, db=Depends(get_db), u=Depends(require("document.write"))):
    d = get_or_404(db, Document, did)
    # Snapshot the pre-edit content so version history is traceable, per
    # the doc's "Version history and document status should be
    # maintained to ensure traceability."
    if b.content is not None and b.content != d.content:
        db.add(DocumentVersion(document_id=d.id, content=d.content, version=d.version, edited_by=u.id))
        d.version += 1
    from .models import now
    for k, val in b.model_dump(exclude_unset=True).items():
        setattr(d, k, val)
    d.updated_at = now()
    commit(db)
    return row(d)


@api_ext.get("/documents/{did}/versions")
def list_document_versions(did: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Document, did)
    return [row(v) for v in db.query(DocumentVersion).filter_by(document_id=did).order_by(DocumentVersion.version.desc()).all()]


# ---------------- Registration & Data Management (Module 7) ----------------

@api_ext.get("/events/{eid}/teams")
def list_teams(eid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Event, eid)
    return [row(t) for t in db.query(Team).filter_by(event_id=eid).order_by(Team.name).all()]


@api_ext.post("/events/{eid}/teams", status_code=201)
def create_team(eid: str, b: TeamIn, db=Depends(get_db), u=Depends(require("registration.write"))):
    get_or_404(db, Event, eid)
    t = Team(event_id=eid, name=b.name)
    db.add(t)
    commit(db)
    return row(t)

@api_ext.patch("/events/{eid}/teams/{team_id}")
def update_team(eid: str, team_id: str, b: TeamPatch, db=Depends(get_db), u=Depends(require("registration.write"))):
    t = get_or_404(db, Team, team_id)
    if t.event_id != eid: raise HTTPException(404, "Team not found in event")
    before = {'name': t.name}
    for k, val in b.model_dump(exclude_unset=True).items(): setattr(t, k, val)
    after = {'name': t.name}
    audit_change(db, u, "team", t.id, before, after)
    commit(db); return row(t)


@api_ext.get("/events/{eid}/participants")
def list_participants(eid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Event, eid)
    return [row(p) for p in db.query(Participant).filter_by(event_id=eid).order_by(Participant.name).all()]


@api_ext.post("/events/{eid}/participants", status_code=201)
def create_participant(eid: str, b: ParticipantIn, db=Depends(get_db), u=Depends(require("registration.write"))):
    get_or_404(db, Event, eid)
    if b.team_id:
        team = get_or_404(db, Team, b.team_id)
        if team.event_id != eid: raise HTTPException(422, "Team belongs to a different event")
    p = Participant(event_id=eid, **b.model_dump())
    db.add(p)
    commit(db)
    return row(p)

@api_ext.patch("/events/{eid}/participants/{participant_id}")
def update_participant(eid: str, participant_id: str, b: ParticipantPatch, db=Depends(get_db), u=Depends(require("registration.write"))):
    p = get_or_404(db, Participant, participant_id)
    if p.event_id != eid: raise HTTPException(404, "Participant not found in event")
    if b.team_id:
        team = get_or_404(db, Team, b.team_id)
        if team.event_id != eid: raise HTTPException(422, "Team belongs to a different event")
    before = {'name': p.name, 'team_id': p.team_id, 'details': p.details}
    for k, val in b.model_dump(exclude_unset=True).items(): setattr(p, k, val)
    after = {'name': p.name, 'team_id': p.team_id, 'details': p.details}
    audit_change(db, u, "participant", p.id, before, after)
    commit(db); return row(p)


@api_ext.get("/events/{eid}/winners")
def list_winners(eid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Event, eid)
    return [row(w) for w in db.query(Winner).filter_by(event_id=eid).all()]


@api_ext.post("/events/{eid}/winners", status_code=201)
def create_winner(eid: str, b: WinnerIn, db=Depends(get_db), u=Depends(require("registration.write"))):
    get_or_404(db, Event, eid)
    if b.team_id and get_or_404(db, Team, b.team_id).event_id != eid: raise HTTPException(422, "Team belongs to a different event")
    if b.participant_id and get_or_404(db, Participant, b.participant_id).event_id != eid: raise HTTPException(422, "Participant belongs to a different event")
    w = Winner(event_id=eid, **b.model_dump())
    db.add(w)
    commit(db)
    return row(w)

@api_ext.patch("/events/{eid}/winners/{winner_id}")
def update_winner(eid: str, winner_id: str, b: WinnerPatch, db=Depends(get_db), u=Depends(require("registration.write"))):
    w = get_or_404(db, Winner, winner_id)
    if w.event_id != eid: raise HTTPException(404, "Winner record not found in event")
    if b.team_id and get_or_404(db, Team, b.team_id).event_id != eid: raise HTTPException(422, "Team belongs to a different event")
    if b.participant_id and get_or_404(db, Participant, b.participant_id).event_id != eid: raise HTTPException(422, "Participant belongs to a different event")
    before = {'category': w.category, 'team_id': w.team_id, 'participant_id': w.participant_id, 'position': w.position}
    for k, val in b.model_dump(exclude_unset=True).items(): setattr(w, k, val)
    after = {'category': w.category, 'team_id': w.team_id, 'participant_id': w.participant_id, 'position': w.position}
    audit_change(db, u, "winner", w.id, before, after)
    commit(db); return row(w)


# ---------------- Controlled CRUD deletion (manager-only, audit logged) ----------------
# Destructive operations deliberately reject dependent records instead of cascading
# silently; this protects operational history and prevents orphaned references.

def audit_delete(db, user, entity, entity_id, before):
    db.add(Audit(actor_id=user.id, action="delete", entity=entity, entity_id=str(entity_id),
                 before=before, after=None, reason="Deleted through OMS API"))


@api_ext.delete("/verticals/{vid}", status_code=204)
def delete_vertical(vid: str, db=Depends(get_db), u=Depends(require("vertical.manage"))):
    v = get_or_404(db, Vertical, vid)
    if db.query(Task).filter_by(vertical_id=vid).count():
        raise HTTPException(409, "Vertical has tasks; reassign or remove them before deleting")
    audit_delete(db, u, "vertical", vid, {"id": v.id, "name": v.name})
    db.delete(v); commit(db)


@api_ext.delete("/tasks/{tid}", status_code=204)
def delete_task(tid: str, db=Depends(get_db), u=Depends(require("task.create"))):
    t = get_or_404(db, Task, tid)
    require_task_manage(u, t)
    if db.query(TaskDependency).filter(
        (TaskDependency.task_id == tid) | (TaskDependency.depends_on_task_id == tid)
    ).count():
        raise HTTPException(409, "Task has dependencies; remove dependency links first")
    before = {"id": t.id, "title": t.title, "status": t.status}
    db.query(TaskComment).filter_by(task_id=tid).delete(synchronize_session=False)
    audit_delete(db, u, "task", tid, before)
    db.delete(t); commit(db)


@api_ext.delete("/documents/{did}", status_code=204)
def delete_document(did: str, db=Depends(get_db), u=Depends(require("document.write"))):
    d = get_or_404(db, Document, did)
    before = {"id": d.id, "title": d.title, "version": d.version, "status": d.status}
    db.query(DocumentVersion).filter_by(document_id=did).delete(synchronize_session=False)
    audit_delete(db, u, "document", did, before)
    db.delete(d); commit(db)


@api_ext.delete("/events/{eid}/teams/{team_id}", status_code=204)
def delete_team(eid: str, team_id: str, db=Depends(get_db), u=Depends(require("registration.write"))):
    t = get_or_404(db, Team, team_id)
    if t.event_id != eid:
        raise HTTPException(404, "Team not found in event")
    if db.query(Participant).filter_by(team_id=team_id).count() or db.query(Winner).filter_by(team_id=team_id).count():
        raise HTTPException(409, "Team has participant or winner records; remove/reassign them first")
    audit_delete(db, u, "team", team_id, {"id": t.id, "event_id": eid, "name": t.name})
    db.delete(t); commit(db)


@api_ext.delete("/events/{eid}/participants/{participant_id}", status_code=204)
def delete_participant(eid: str, participant_id: str, db=Depends(get_db), u=Depends(require("registration.write"))):
    p = get_or_404(db, Participant, participant_id)
    if p.event_id != eid:
        raise HTTPException(404, "Participant not found in event")
    if db.query(Winner).filter_by(participant_id=participant_id).count():
        raise HTTPException(409, "Participant is recorded as a winner; remove winner record first")
    audit_delete(db, u, "participant", participant_id, {"id": p.id, "event_id": eid, "name": p.name})
    db.delete(p); commit(db)


@api_ext.delete("/events/{eid}/winners/{winner_id}", status_code=204)
def delete_winner(eid: str, winner_id: str, db=Depends(get_db), u=Depends(require("registration.write"))):
    w = get_or_404(db, Winner, winner_id)
    if w.event_id != eid:
        raise HTTPException(404, "Winner record not found in event")
    audit_delete(db, u, "winner", winner_id, {"id": w.id, "event_id": eid, "category": w.category, "position": w.position})
    db.delete(w); commit(db)
