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

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Response
from pydantic import BaseModel, Field
from sqlalchemy import case, func
from sqlalchemy.exc import IntegrityError

from .models import Audit, Event, EventScope, User, Notification
from .models_ext import (
    EventReadinessCheck, Document, DocumentVersion, Participant, Task, TaskComment, TaskDependency,
    Team, Vertical, Winner, VerticalMember, EventAssignment, TaskTemplate, TaskRecurrence, TaskReminderLog, DocumentAttachment, EventPermissionGrant,
)
from .security import MANAGE, current_user, get_db, require, visible_events
from .services import row
from . import services as sv
from . import exporting as ex
from .services_ext import mark_milestone, readiness_score
from .notification_service import notify_user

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
    area: str = Field(default="OPERATIONS", max_length=40)
    critical: bool = False


class ReadinessCheckPatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=220)
    description: str | None = Field(default=None, max_length=2000)
    area: str | None = Field(default=None, max_length=40)
    critical: bool | None = None
    completed: bool | None = None


class TaskTemplateIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    title: str = Field(min_length=3, max_length=250)
    description: str = ""
    priority: Literal["LOW","MEDIUM","HIGH","CRITICAL"] = "MEDIUM"
    event_id: str | None = None
    vertical_id: str | None = None
    deadline_days: int | None = Field(default=None, ge=0, le=365)


class TaskTemplatePatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    title: str | None = Field(default=None, min_length=3, max_length=250)
    description: str | None = Field(default=None, max_length=10000)
    priority: Literal["LOW","MEDIUM","HIGH","CRITICAL"] | None = None
    event_id: str | None = None
    vertical_id: str | None = None
    deadline_days: int | None = Field(default=None, ge=0, le=365)


class TaskRecurrenceIn(BaseModel):
    template_id: str
    assigned_to: str | None = None
    interval_days: int = Field(ge=1, le=365)
    first_run_at: dt.datetime


class TaskRecurrencePatch(BaseModel):
    assigned_to: str | None = None
    interval_days: int | None = Field(default=None, ge=1, le=365)
    next_run_at: dt.datetime | None = None
    active: bool | None = None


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
    description: str = Field(min_length=1, max_length=10000)
    event_id: str | None = None
    vertical_id: str | None = None
    assigned_to: str | None = None
    priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = "MEDIUM"
    deadline: dt.datetime | None = None


class TaskPatch(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=250)
    description: str | None = Field(default=None, min_length=1, max_length=10000)
    event_id: str | None = None
    vertical_id: str | None = None
    assigned_to: str | None = None
    priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] | None = None
    deadline: dt.datetime | None = None


class TaskStatusIn(BaseModel):
    status: Literal["OPEN", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELLED"]


class TaskCommentIn(BaseModel):
    comment: str = Field(min_length=1, max_length=4000)


class TaskDependencyIn(BaseModel):
    depends_on_task_id: str


class DocumentIn(BaseModel):
    event_id: str | None = None
    kind: Literal["RULEBOOK", "FAQ", "GUIDELINE", "DESCRIPTION", "WEBSITE_CONTENT", "OPERATIONAL", "OTHER"]
    title: str = Field(min_length=1, max_length=250)
    content: str = ""
    drive_url: str | None = None


class DocumentPatch(BaseModel):
    event_id: str | None = None
    kind: Literal["RULEBOOK", "FAQ", "GUIDELINE", "DESCRIPTION", "WEBSITE_CONTENT", "OPERATIONAL", "OTHER"] | None = None
    title: str | None = Field(default=None, min_length=1, max_length=250)
    content: str | None = None
    drive_url: str | None = None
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
    from .security import check_event
    check_event(db,u,eid)
    assignments=[{**row(a),"source":"EVENT_ASSIGNMENT","access_label":a.assignment_role,"permission":"Event responsibility"} for a in db.query(EventAssignment).filter_by(event_id=eid).order_by(EventAssignment.assignment_role).all()]
    grants=db.query(EventPermissionGrant).filter_by(event_id=eid).all()
    seen_users={a["user_id"] for a in assignments}
    for g in grants:
        if g.user_id not in seen_users:
            assignments.append({"id":g.id,"event_id":eid,"user_id":g.user_id,"assignment_role":"Event access","vertical_id":None,"source":"EVENT_ACCESS","access_label":"Event access","permission":g.permission})
            seen_users.add(g.user_id)
    # People & Access stores event visibility in EventScope. Include those
    # grants too, otherwise users who were scoped from the People page appear
    # to have no place in the event workspace team.
    scoped_ids=[r[0] for r in db.query(EventScope.user_id).filter_by(event_id=eid).all()]
    for uid in scoped_ids:
        if uid not in seen_users:
            assignments.append({"id":f"scope:{uid}:{eid}","event_id":eid,"user_id":uid,"assignment_role":"Event access","vertical_id":None,"source":"PEOPLE_ACCESS_SCOPE","access_label":"People & Access","permission":"Event access"})
            seen_users.add(uid)
    return assignments

@api_ext.post("/events/{eid}/assignments",status_code=201)
def create_event_assignment(eid: str, body: EventAssignmentIn, db=Depends(get_db), u=Depends(require("department.assign"))):
    get_or_404(db,Event,eid)
    from .security import check_event
    check_event(db,u,eid)
    person=get_or_404(db,User,body.user_id)
    if not person.active: raise HTTPException(422,"Selected user is inactive")
    if body.vertical_id: get_or_404(db,Vertical,body.vertical_id)
    a=EventAssignment(event_id=eid,user_id=person.id,assignment_role=body.assignment_role.strip(),vertical_id=body.vertical_id,assigned_by=u.id)
    db.add(a); commit(db)
    sv.audit(db,u,"event.assignment.create","event_assignment",a.id,None,{"event_id":eid,"user_id":person.id,"assignment_role":a.assignment_role,"vertical_id":a.vertical_id})
    return row(a)

@api_ext.delete("/events/{eid}/assignments/{assignment_id}")
def delete_event_assignment(eid: str, assignment_id: str, db=Depends(get_db), u=Depends(require("department.assign"))):
    from .security import check_event
    check_event(db,u,eid)
    a=db.query(EventAssignment).filter_by(id=assignment_id,event_id=eid).first()
    if not a: raise HTTPException(404,"Event assignment not found")
    sv.audit(db,u,"event.assignment.delete","event_assignment",a.id,{"event_id":eid,"user_id":a.user_id,"assignment_role":a.assignment_role},None)
    db.delete(a); commit(db); return {"deleted":True}


# ---------------- Tasks (Module 4) ----------------

def can_read_task(db, user, task):
    if user.role in {"CORE", "DEPUTY_CORE"}:
        return True
    if task.assigned_to == user.id or task.assigned_by == user.id:
        return True
    if user.role not in MANAGE:
        return False
    if task.event_id is None:
        return True
    allowed = visible_events(db, user)
    return allowed is None or task.event_id in allowed


def require_task_access(db, user, task):
    if not can_read_task(db, user, task):
        # Keep task ids from becoming a cross-event existence oracle.
        raise HTTPException(404, "Not found")


def as_utc(value):
    if value.tzinfo is None:
        return value.replace(tzinfo=dt.timezone.utc)
    return value.astimezone(dt.timezone.utc)


def run_due_task_recurrences(db, current=None, batch_size=200):
    """Materialise at most one task per due schedule, safely across workers.

    A locked schedule is advanced past missed intervals in the same transaction;
    this prevents a long outage from flooding the queue with stale duplicates.
    The unique recurrence/occurrence index is the final idempotency guard.
    """
    current = as_utc(current or dt.datetime.now(dt.timezone.utc))
    due = (db.query(TaskRecurrence)
        .filter(TaskRecurrence.active.is_(True), TaskRecurrence.next_run_at <= current)
        .order_by(TaskRecurrence.next_run_at)
        .with_for_update(skip_locked=True)
        .limit(batch_size)
        .all())
    created = 0
    for recurrence in due:
        template = db.get(TaskTemplate, recurrence.template_id)
        if not template or not template.active:
            recurrence.active = False
            continue

        scheduled_at = as_utc(recurrence.next_run_at)
        assignee = db.get(User, recurrence.assigned_to) if recurrence.assigned_to else None
        if assignee is not None and not assignee.active:
            recurrence.active = False
            if recurrence.created_by:
                notify_user(db, recurrence.created_by, "Recurring task paused",
                    f"{template.name}: the assigned team member is inactive. Choose an active assignee to resume it.",
                    "TASK", "HIGH", "/tasks")
            continue

        deadline = (max(scheduled_at, current) + dt.timedelta(days=template.deadline_days)
                    if template.deadline_days is not None else None)
        task = Task(
            title=template.title, description=template.description,
            event_id=template.event_id, vertical_id=template.vertical_id,
            assigned_to=recurrence.assigned_to, assigned_by=recurrence.created_by,
            priority=template.priority, status="OPEN", deadline=deadline,
            recurrence_id=recurrence.id, recurrence_due_at=scheduled_at,
        )
        db.add(task)
        if recurrence.assigned_to:
            notify_user(db, recurrence.assigned_to, "Recurring task created", template.title,
                        "TASK", template.priority, "/tasks")

        next_run = scheduled_at + dt.timedelta(days=recurrence.interval_days)
        if next_run <= current:
            missed = int((current - next_run).total_seconds() // (recurrence.interval_days * 86400)) + 1
            next_run += dt.timedelta(days=missed * recurrence.interval_days)
        recurrence.next_run_at = next_run
        created += 1
    if due:
        db.flush()
    return created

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
    if u.role not in {"CORE", "DEPUTY_CORE"}:
        own = (Task.assigned_to == u.id) | (Task.assigned_by == u.id)
        if u.role in MANAGE:
            allowed = visible_events(db, u) or set()
            q = q.filter(own | Task.event_id.is_(None) | Task.event_id.in_(allowed))
        else:
            q = q.filter(own)
    if event_id:
        q = q.filter(Task.event_id == event_id)
    if vertical_id:
        q = q.filter(Task.vertical_id == vertical_id)
    if status:
        q = q.filter(Task.status == status)
    result=page(q,limit,offset)
    return [row(t) for t in result]


def run_task_notification_sweep(db, current=None):
    """Send deadline reminders from the scheduled worker, once per task/kind.

    The worker runs every five minutes. Each reminder has a five-minute window
    on either side of its target so scheduler jitter does not silently miss it.
    Overdue is emitted once after the deadline.
    """
    current = current or dt.datetime.now(dt.timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=dt.timezone.utc)
    rules = (("24H", 1440, 5), ("1H", 60, 5), ("15M", 15, 5))
    tasks = db.query(Task).filter(
        Task.assigned_to.isnot(None), Task.deadline.isnot(None),
        Task.status.notin_(("DONE", "CANCELLED"))
    ).all()
    sent = 0
    for task in tasks:
        deadline = task.deadline if task.deadline.tzinfo else task.deadline.replace(tzinfo=dt.timezone.utc)
        kind = None
        if deadline < current:
            kind = "OVERDUE"
        else:
            minutes_left = (deadline - current).total_seconds() / 60
            for candidate, target, window in rules:
                if target - window <= minutes_left < target + window:
                    kind = candidate
                    break
        if not kind or db.query(TaskReminderLog).filter_by(task_id=task.id, kind=kind).first():
            continue
        labels = {"24H": "Task deadline in 24 hours", "1H": "Task deadline in 1 hour",
                  "15M": "Task deadline in 15 minutes", "OVERDUE": "Task overdue"}
        priority = "CRITICAL" if kind == "OVERDUE" else ("HIGH" if kind in {"1H", "15M"} else task.priority)
        notify_user(db, task.assigned_to, labels[kind], task.title, "TASK", priority, "/tasks")
        if kind == "OVERDUE" and task.assigned_by and task.assigned_by != task.assigned_to:
            notify_user(db, task.assigned_by, "Assigned task is overdue", task.title, "TASK", "CRITICAL", "/tasks")
        db.add(TaskReminderLog(task_id=task.id, kind=kind))
        sent += 1
    if sent:
        db.commit()
    return sent


def validate_task_refs(db, event_id, vertical_id, assigned_to):
    if event_id:
        get_or_404(db, Event, event_id)
    if vertical_id:
        get_or_404(db, Vertical, vertical_id)
    if assigned_to:
        person = get_or_404(db, User, assigned_to)
        if not person.active:
            raise HTTPException(422, "The selected assignee is inactive")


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
        # Coordinators may delegate operational tasks to active volunteers.
        # Event-level visibility is enforced separately when an event is attached.
        return target.role == "VOLUNTEER"
    if role == "VOLUNTEER":
        return False
    return False


def enforce_task_assignment(db, creator, target_id):
    if not task_assignment_allowed(db, creator, target_id):
        raise HTTPException(403, "You may create tasks only for yourself or team members within your reporting hierarchy")


@api_ext.post("/tasks", status_code=201)
def create_task(b: TaskIn, db=Depends(get_db), u=Depends(require("task.create"))):
    # Validate references first so malformed/inactive references return their
    # specific 404/422 response rather than being masked by hierarchy checks.
    validate_task_refs(db, b.event_id, b.vertical_id, b.assigned_to)
    if b.event_id:
        from .security import check_event
        check_event(db, u, b.event_id)
    enforce_task_assignment(db, u, b.assigned_to)
    values = b.model_dump()
    values["title"] = values["title"].strip()
    values["description"] = values["description"].strip()
    if not values["title"] or not values["description"]:
        raise HTTPException(422, "Task title and description cannot be blank")
    t = Task(**values, assigned_by=u.id, status="OPEN")
    db.add(t); db.flush()
    if t.assigned_to and t.assigned_to != u.id:
        notify_user(db, t.assigned_to, "Task assigned to you", t.title, "TASK", t.priority, "/tasks")
    sv.audit(db, u, "task.create", "task", t.id, None, {"title": t.title, "event_id": t.event_id, "vertical_id": t.vertical_id, "assigned_to": t.assigned_to, "priority": t.priority})
    commit(db)
    return row(t)


@api_ext.get("/tasks/{tid}")
def get_task(tid: str, db=Depends(get_db), u=Depends(current_user)):
    t = get_or_404(db, Task, tid)
    require_task_access(db, u, t)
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
    require_task_access(db, u, t)
    require_task_manage(u, t)
    patch = b.model_dump(exclude_unset=True)
    for key in ("title", "description"):
        if key in patch and patch[key] is not None:
            patch[key] = patch[key].strip()
            if not patch[key]:
                raise HTTPException(422, f"Task {key} cannot be blank")
    if "assigned_to" in patch:
        enforce_task_assignment(db, u, patch.get("assigned_to"))
    validate_task_refs(db, patch.get("event_id", t.event_id), patch.get("vertical_id", t.vertical_id), patch.get("assigned_to", t.assigned_to))
    target_event_id = patch.get("event_id", t.event_id)
    if target_event_id:
        from .security import check_event
        check_event(db, u, target_event_id)
    before = {k: getattr(t, k) for k in patch}
    old_assignee = t.assigned_to
    old_deadline = t.deadline
    for k, val in patch.items():
        setattr(t, k, val)
    assignment_changed = "assigned_to" in patch and t.assigned_to != old_assignee
    deadline_changed = "deadline" in patch and t.deadline != old_deadline
    if assignment_changed or deadline_changed:
        # A changed owner/deadline starts a fresh reminder cycle.
        db.query(TaskReminderLog).filter_by(task_id=t.id).delete(synchronize_session=False)
    if assignment_changed and old_assignee and old_assignee != u.id:
        notify_user(db, old_assignee, "Task reassigned", f"{t.title} is no longer assigned to you.", "TASK", "NORMAL", "/tasks")
    if t.assigned_to and assignment_changed and t.assigned_to != u.id:
        notify_user(db, t.assigned_to, "Task assigned to you", t.title, "TASK", t.priority, "/tasks")
    elif t.assigned_to and deadline_changed:
        notify_user(db, t.assigned_to, "Task deadline updated", f"{t.title} · New deadline: {t.deadline.isoformat() if t.deadline else 'Removed'}", "TASK", t.priority, "/tasks")
    sv.audit(db, u, "task.update", "task", t.id, before, patch, reason="Task edit / reassignment")
    commit(db)
    return row(t)


@api_ext.post("/tasks/{tid}/status")
def set_task_status(tid: str, b: TaskStatusIn, db=Depends(get_db), u=Depends(current_user)):
    t = get_or_404(db, Task, tid)
    require_task_access(db, u, t)
    # The assignee may move their own task; anyone else needs MANAGE —
    # same "owner-or-manager" shape as festops.services.permitted() for
    # issues, kept simple since tasks have no separation-of-duties rule.
    if u.role not in {"CORE", "DEPUTY_CORE"} and t.assigned_to != u.id:
        raise HTTPException(403, "Only the assignee or Core/Deputy Core may update task status")
    if b.status == "DONE":
        unfinished = [task_id for (task_id,) in db.query(TaskDependency.depends_on_task_id)
            .join(Task, Task.id == TaskDependency.depends_on_task_id)
            .filter(TaskDependency.task_id == tid, Task.status != "DONE").all()]
        if unfinished:
            raise HTTPException(409, f"Complete the {len(unfinished)} prerequisite task(s) before closing this task")
    before = {"status": t.status}
    t.status = b.status
    t.completed_at = now_if_done(b.status)
    if t.assigned_by and t.assigned_by != u.id and b.status in {"DONE", "BLOCKED"}:
        title = "Task completed" if b.status == "DONE" else "Task blocked"
        notify_user(db, t.assigned_by, title, t.title, "TASK", "HIGH" if b.status == "BLOCKED" else "NORMAL", "/tasks")
    sv.audit(db, u, "task.status", "task", t.id, before, {"status": t.status})
    commit(db)
    return row(t)


def now_if_done(status: str):
    from .models import now
    return now() if status == "DONE" else None


@api_ext.get("/tasks/{tid}/history")
def task_history(tid: str, db=Depends(get_db), u=Depends(current_user)):
    t = get_or_404(db, Task, tid)
    require_task_access(db, u, t)
    q = db.query(Audit).filter(Audit.entity == "task", Audit.entity_id == tid).order_by(Audit.at.desc()).limit(100)
    return [row(a) for a in q.all()]


@api_ext.get("/tasks/{tid}/comments")
def list_task_comments(tid: str, db=Depends(get_db), u=Depends(current_user)):
    require_task_access(db, u, get_or_404(db, Task, tid))
    return [row(c) for c in db.query(TaskComment).filter_by(task_id=tid).order_by(TaskComment.created_at).all()]


@api_ext.post("/tasks/{tid}/comments", status_code=201)
def add_task_comment(tid: str, b: TaskCommentIn, db=Depends(get_db), u=Depends(current_user)):
    t = get_or_404(db, Task, tid)
    require_task_access(db, u, t)
    if u.role not in MANAGE and t.assigned_to != u.id:
        raise HTTPException(403, "You do not have permission for this action")
    comment = b.comment.strip()
    if not comment:
        raise HTTPException(422, "Comment cannot be blank")
    c = TaskComment(task_id=tid, author_id=u.id, comment=comment)
    db.add(c)
    commit(db)
    return row(c)


@api_ext.post("/tasks/{tid}/dependencies", status_code=201)
def add_task_dependency(tid: str, b: TaskDependencyIn, db=Depends(get_db), u=Depends(require("task.create"))):
    task = get_or_404(db, Task, tid)
    predecessor = get_or_404(db, Task, b.depends_on_task_id)
    require_task_access(db, u, task)
    require_task_access(db, u, predecessor)
    require_task_manage(u, task)
    if task.event_id and predecessor.event_id and task.event_id != predecessor.event_id:
        raise HTTPException(422, "Task dependencies must belong to the same event")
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
    task = get_or_404(db, Task, tid)
    require_task_access(db, u, task)
    related = (db.query(TaskDependency.depends_on_task_id, Task)
        .join(Task, Task.id == TaskDependency.depends_on_task_id)
        .filter(TaskDependency.task_id == tid).all())
    return [task_id for task_id, predecessor in related if can_read_task(db, u, predecessor)]


# ---------------- Task templates, recurrence and workload ----------------

@api_ext.get("/task-templates")
def list_task_templates(db=Depends(get_db), u=Depends(current_user)):
    q=db.query(TaskTemplate).filter_by(active=True).order_by(TaskTemplate.name)
    if u.role not in {"CORE", "DEPUTY_CORE"}:
        if u.role in MANAGE:
            allowed = visible_events(db, u) or set()
            q = q.filter((TaskTemplate.created_by == u.id) | TaskTemplate.event_id.is_(None) | TaskTemplate.event_id.in_(allowed))
        else:
            q = q.filter(TaskTemplate.created_by == u.id)
    return [row(x) for x in q.all()]

@api_ext.post("/task-templates", status_code=201)
def create_task_template(body: TaskTemplateIn, db=Depends(get_db), u=Depends(require("task.create"))):
    validate_task_refs(db,body.event_id,body.vertical_id,None)
    if body.event_id:
        from .security import check_event
        check_event(db, u, body.event_id)
    if not body.name.strip() or not body.title.strip():
        raise HTTPException(422, "Template name and task title are required")
    item=TaskTemplate(name=body.name.strip(),title=body.title.strip(),description=body.description.strip() or "Task details to be confirmed.",
        priority=body.priority,event_id=body.event_id,vertical_id=body.vertical_id,
        deadline_days=body.deadline_days,created_by=u.id)
    db.add(item); db.flush()
    sv.audit(db,u,"task.template.create","task_template",item.id,None,{"name":item.name})
    commit(db)
    return row(item)


def require_template_manage(user, template):
    if user.role not in {"CORE", "DEPUTY_CORE"} and template.created_by != user.id:
        raise HTTPException(404, "Not found")


@api_ext.patch("/task-templates/{template_id}")
def update_task_template(template_id: str, body: TaskTemplatePatch,
                         db=Depends(get_db), u=Depends(require("task.create"))):
    template = get_or_404(db, TaskTemplate, template_id)
    require_template_manage(u, template)
    patch = body.model_dump(exclude_unset=True)
    for key in ("name", "title"):
        if key in patch and patch[key] is not None:
            patch[key] = patch[key].strip()
            if not patch[key]:
                raise HTTPException(422, f"Template {key} cannot be blank")
    if "description" in patch:
        if patch["description"] is None or not patch["description"].strip():
            raise HTTPException(422, "Template description cannot be blank")
        patch["description"] = patch["description"].strip()
    event_id = patch.get("event_id", template.event_id)
    vertical_id = patch.get("vertical_id", template.vertical_id)
    validate_task_refs(db, event_id, vertical_id, None)
    if event_id:
        from .security import check_event
        check_event(db, u, event_id)
    for key, value in patch.items():
        setattr(template, key, value)
    sv.audit(db, u, "task.template.update", "task_template", template.id, None, patch)
    commit(db)
    return row(template)


@api_ext.delete("/task-templates/{template_id}")
def archive_task_template(template_id: str, db=Depends(get_db), u=Depends(require("task.create"))):
    template = get_or_404(db, TaskTemplate, template_id)
    require_template_manage(u, template)
    template.active = False
    for schedule in db.query(TaskRecurrence).filter_by(template_id=template_id, active=True):
        schedule.active = False
    sv.audit(db, u, "task.template.archive", "task_template", template.id, {"active": True}, {"active": False})
    commit(db)
    return {"archived": True}

@api_ext.post("/task-recurrences", status_code=201)
def create_task_recurrence(body: TaskRecurrenceIn, db=Depends(get_db), u=Depends(require("task.create"))):
    template=get_or_404(db,TaskTemplate,body.template_id)
    if not template.active:
        raise HTTPException(409, "This template is archived")
    enforce_task_assignment(db,u,body.assigned_to)
    validate_task_refs(db,template.event_id,template.vertical_id,body.assigned_to)
    if template.event_id:
        from .security import check_event
        check_event(db, u, template.event_id)
    item=TaskRecurrence(template_id=template.id,assigned_to=body.assigned_to,interval_days=body.interval_days,
        next_run_at=as_utc(body.first_run_at),created_by=u.id)
    db.add(item); db.flush()
    sv.audit(db,u,"task.recurrence.create","task_recurrence",item.id,None,{"template_id":template.id,"interval_days":body.interval_days})
    commit(db)
    return row(item)

@api_ext.get("/task-recurrences")
def list_task_recurrences(db=Depends(get_db), u=Depends(current_user)):
    if u.role not in MANAGE:
        raise HTTPException(403,"Recurring task schedules are restricted to task managers")
    q=db.query(TaskRecurrence).order_by(TaskRecurrence.active.desc(), TaskRecurrence.next_run_at)
    if u.role not in {"CORE", "DEPUTY_CORE"}:
        q=q.filter(TaskRecurrence.created_by==u.id)
    return [row(x) for x in q.all()]


@api_ext.patch("/task-recurrences/{rid}")
def update_task_recurrence(rid: str, body: TaskRecurrencePatch,
                           db=Depends(get_db), u=Depends(require("task.create"))):
    item=get_or_404(db,TaskRecurrence,rid)
    if u.role not in {"CORE", "DEPUTY_CORE"} and item.created_by != u.id:
        raise HTTPException(404,"Not found")
    template=get_or_404(db,TaskTemplate,item.template_id)
    patch=body.model_dump(exclude_unset=True)
    if template.event_id:
        from .security import check_event
        check_event(db, u, template.event_id)
    if "assigned_to" in patch:
        enforce_task_assignment(db,u,patch["assigned_to"])
    validate_task_refs(db,template.event_id,template.vertical_id,patch.get("assigned_to", item.assigned_to))
    if "next_run_at" in patch:
        if patch["next_run_at"] is None:
            raise HTTPException(422,"The next run time cannot be empty")
        patch["next_run_at"] = as_utc(patch["next_run_at"])
    if patch.get("active") and not template.active:
        raise HTTPException(409,"This schedule's template is archived")
    for key,value in patch.items(): setattr(item,key,value)
    sv.audit(db,u,"task.recurrence.update","task_recurrence",item.id,None,patch)
    commit(db)
    return row(item)

@api_ext.delete("/task-recurrences/{rid}")
def stop_task_recurrence(rid: str, db=Depends(get_db), u=Depends(require("task.create"))):
    item=get_or_404(db,TaskRecurrence,rid)
    if u.role not in {"CORE", "DEPUTY_CORE"} and item.created_by != u.id:
        raise HTTPException(404,"Not found")
    item.active=False
    sv.audit(db,u,"task.recurrence.stop","task_recurrence",rid,{"active":True},{"active":False})
    commit(db)
    return {"stopped":True}

@api_ext.get("/task-workload")
def task_workload(db=Depends(get_db), u=Depends(current_user)):
    if u.role not in MANAGE:
        raise HTTPException(403,"Workload analytics are restricted to task managers")
    current=dt.datetime.now(dt.timezone.utc)
    open_case=case((Task.status.in_(("OPEN","IN_PROGRESS","BLOCKED")),1),else_=0)
    done_case=case((Task.status=="DONE",1),else_=0)
    overdue_case=case((Task.status.in_(("OPEN","IN_PROGRESS","BLOCKED")) & Task.deadline.isnot(None) & (Task.deadline < current),1),else_=0)
    q=(db.query(User.id,User.name,User.role,func.count(Task.id),func.sum(open_case),func.sum(done_case),func.sum(overdue_case))
        .join(Task,Task.assigned_to==User.id).filter(User.active.is_(True)))
    if u.role not in {"CORE","DEPUTY_CORE"}:
        allowed=visible_events(db,u) or set()
        q=q.filter((Task.event_id.is_(None)) | Task.event_id.in_(allowed) | (Task.assigned_by==u.id))
    output=[]
    for uid,name,role,total,open_count,done_count,overdue_count in q.group_by(User.id,User.name,User.role).all():
        total=int(total or 0); done_count=int(done_count or 0)
        output.append({"user_id":uid,"name":name,"role":role,"total":total,
            "open":int(open_count or 0),"completed":done_count,"overdue":int(overdue_count or 0),
            "completion_rate":round(done_count/total*100) if total else 0})
    return sorted(output,key=lambda x:(-x["overdue"],-x["open"],x["name"].lower()))

@api_ext.get("/task-workload/verticals")
def task_vertical_workload(db=Depends(get_db), u=Depends(current_user)):
    if u.role not in MANAGE:
        raise HTTPException(403,"Team workload analytics are restricted to task managers")
    current=dt.datetime.now(dt.timezone.utc)
    open_case=case((Task.status.in_(("OPEN","IN_PROGRESS","BLOCKED")),1),else_=0)
    done_case=case((Task.status=="DONE",1),else_=0)
    overdue_case=case((Task.status.in_(("OPEN","IN_PROGRESS","BLOCKED")) & Task.deadline.isnot(None) & (Task.deadline < current),1),else_=0)
    q=(db.query(Vertical.id,Vertical.name,func.count(Task.id),func.sum(done_case),func.sum(open_case),func.sum(overdue_case))
        .join(Task,Task.vertical_id==Vertical.id))
    if u.role not in {"CORE","DEPUTY_CORE"}:
        allowed=visible_events(db,u) or set()
        q=q.filter((Task.event_id.is_(None)) | Task.event_id.in_(allowed))
    output=[]
    for vid,name,total,completed,open_count,overdue in q.group_by(Vertical.id,Vertical.name).all():
        total=int(total or 0); completed=int(completed or 0)
        output.append({"vertical_id":vid,"name":name,"total":total,"open":int(open_count or 0),
            "completed":completed,"overdue":int(overdue or 0),
            "completion_rate":round(completed/total*100) if total else 0})
    return output


@api_ext.get("/reports/task-workload")
def export_task_workload(format: Literal["csv","xlsx"]="csv", db=Depends(get_db), u=Depends(current_user)):
    data=task_workload(db,u)
    head=["User","Role","Total tasks","Open","Completed","Overdue","Completion rate"]
    rows=[[x["name"],x["role"],x["total"],x["open"],x["completed"],x["overdue"],x["completion_rate"]] for x in data]
    db.add(Audit(actor_id=u.id,action="report.task_workload.export",entity="task",reason=f"Workload report as {format}")); commit(db)
    return ex.build("team-workload",format,head,rows)

@api_ext.get("/reports/event-readiness")
def export_event_readiness(format: Literal["csv","xlsx"]="csv", db=Depends(get_db), u=Depends(current_user)):
    events=db.query(Event).order_by(Event.name).all()
    allowed=visible_events(db,u)
    if allowed is not None:
        events=[event for event in events if event.id in allowed]
    head=["Event","Readiness %","Completed checks","Total checks","Critical gaps","At risk"]
    rows=[]
    for event in events:
        r=readiness_score(db,event.id)
        rows.append([event.name,r["score"],r["completed"],r["total"],r["critical_open"],r["at_risk"]])
    db.add(Audit(actor_id=u.id,action="report.event_readiness.export",entity="event",reason=f"Event readiness report as {format}")); commit(db)
    return ex.build("event-readiness",format,head,rows)

# ---------------- Readiness Tracker (Module 5) ----------------

@api_ext.get("/events/{eid}/readiness")
def get_readiness(eid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Event, eid)
    from .security import check_event
    check_event(db, u, eid)
    return readiness_score(db, eid)


@api_ext.post("/events/{eid}/readiness/checks")
def create_readiness_check(eid: str, body: ReadinessCheckIn, db=Depends(get_db), u=Depends(require("readiness.manage"))):
    get_or_404(db, Event, eid)
    from .security import check_event
    check_event(db, u, eid)
    count=db.query(EventReadinessCheck).filter_by(event_id=eid).count()
    check=EventReadinessCheck(event_id=eid,title=body.title.strip(),description=body.description,area=body.area.upper(),critical=body.critical,sort_order=count,created_by=u.id)
    db.add(check); commit(db)
    return readiness_score(db,eid)


@api_ext.patch("/events/{eid}/readiness/checks/{check_id}")
def patch_readiness_check(eid: str, check_id: str, body: ReadinessCheckPatch, db=Depends(get_db), u=Depends(require("readiness.manage"))):
    get_or_404(db, Event, eid)
    from .security import check_event
    check_event(db, u, eid)
    check=db.query(EventReadinessCheck).filter_by(id=check_id,event_id=eid).first()
    if not check: raise HTTPException(404,"Readiness check not found")
    if body.title is not None: check.title=body.title.strip()
    if body.description is not None: check.description=body.description
    if body.area is not None: check.area=body.area.upper()
    if body.critical is not None: check.critical=body.critical
    if body.completed is not None:
        check.completed=body.completed; check.completed_at=__import__('festops.models',fromlist=['now']).now() if body.completed else None
        check.completed_by=u.id if body.completed else None
    commit(db); return readiness_score(db,eid)


@api_ext.delete("/events/{eid}/readiness/checks/{check_id}")
def delete_readiness_check(eid: str, check_id: str, db=Depends(get_db), u=Depends(require("readiness.manage"))):
    get_or_404(db, Event, eid)
    from .security import check_event
    check_event(db, u, eid)
    check=db.query(EventReadinessCheck).filter_by(id=check_id,event_id=eid).first()
    if not check: raise HTTPException(404,"Readiness check not found")
    db.delete(check); commit(db); return readiness_score(db,eid)


@api_ext.post("/events/{eid}/milestones/{kind}/complete")
def complete_milestone(eid: str, kind: str, db=Depends(get_db), u=Depends(require("event.write"))):
    get_or_404(db, Event, eid)
    from .security import check_event
    check_event(db, u, eid)
    from .models_ext import MILESTONE_KINDS
    if kind not in MILESTONE_KINDS:
        raise HTTPException(422, "Unknown milestone")
    mark_milestone(db, eid, kind)
    commit(db)
    return readiness_score(db, eid)


# ---------------- Document Repository (Modules 2 & 8) ----------------

def _validate_drive_url(value: str | None):
    if value is None or not value.strip():
        return
    from urllib.parse import urlparse
    parsed = urlparse(value.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise HTTPException(422, "Document link must be a valid http or https URL")


def _document_or_404_scoped(db, did: str, u: User):
    d = get_or_404(db, Document, did)
    if d.event_id:
        from .security import check_event
        check_event(db, u, d.event_id)
    return d


@api_ext.get("/documents")
def list_documents(event_id: str | None = None, kind: str | None = None, db=Depends(get_db), u=Depends(current_user)):
    q = db.query(Document).order_by(Document.title)
    if event_id:
        from .security import check_event
        check_event(db, u, event_id)
        q = q.filter(Document.event_id == event_id)
    else:
        allowed = visible_events(db, u)
        if allowed is not None:
            # Department-wide documents (event_id NULL) remain visible to all
            # authenticated users; event documents are limited to granted scopes.
            q = q.filter((Document.event_id.is_(None)) | (Document.event_id.in_(allowed))) if allowed else q.filter(Document.event_id.is_(None))
    if kind:
        q = q.filter(Document.kind == kind)
    return [row(d) for d in q.all()]


@api_ext.post("/documents", status_code=201)
def create_document(b: DocumentIn, db=Depends(get_db), u=Depends(require("document.write"))):
    _validate_drive_url(b.drive_url)
    if b.event_id:
        from .security import check_event
        check_event(db, u, b.event_id)
    d = Document(**b.model_dump(), created_by=u.id, version=1, status="DRAFT")
    db.add(d)
    commit(db)
    return row(d)


@api_ext.post("/documents/{did}/attachments", status_code=201)
async def upload_document_attachment(did: str, file: UploadFile = File(...), db=Depends(get_db), u=Depends(require("document.write"))):
    _document_or_404_scoped(db, did, u)
    name=(file.filename or "attachment").replace("\\", "/").split("/")[-1][:255]
    data=await file.read()
    if not data: raise HTTPException(422,"Choose a non-empty file")
    if len(data)>20*1024*1024: raise HTTPException(413,"Document attachments must be 20 MB or smaller")
    a=DocumentAttachment(document_id=did,filename=name,content_type=file.content_type or "application/octet-stream",size=len(data),data=data,uploaded_by=u.id)
    db.add(a); commit(db); return {"id":a.id,"filename":a.filename,"content_type":a.content_type,"size":a.size,"created_at":a.created_at}


@api_ext.get("/documents/{did}/attachments")
def list_document_attachments(did: str, db=Depends(get_db), u=Depends(current_user)):
    _document_or_404_scoped(db,did,u)
    return [{"id":a.id,"filename":a.filename,"content_type":a.content_type,"size":a.size,"created_at":a.created_at} for a in db.query(DocumentAttachment).filter_by(document_id=did).order_by(DocumentAttachment.created_at.desc()).all()]


@api_ext.get("/documents/{did}/attachments/{aid}")
def download_document_attachment(did: str, aid: str, db=Depends(get_db), u=Depends(current_user)):
    _document_or_404_scoped(db,did,u)
    a=db.query(DocumentAttachment).filter_by(id=aid,document_id=did).first()
    if not a: raise HTTPException(404,"Attachment not found")
    from urllib.parse import quote
    return Response(content=a.data,media_type=a.content_type,headers={"Content-Disposition":f"attachment; filename*=UTF-8''{quote(a.filename)}"})


@api_ext.delete("/documents/{did}/attachments/{aid}", status_code=204)
def delete_document_attachment(did: str, aid: str, db=Depends(get_db), u=Depends(require("document.write"))):
    _document_or_404_scoped(db,did,u)
    a=db.query(DocumentAttachment).filter_by(id=aid,document_id=did).first()
    if not a: raise HTTPException(404,"Attachment not found")
    db.delete(a); commit(db); return Response(status_code=204)


@api_ext.get("/documents/{did}")
def get_document(did: str, db=Depends(get_db), u=Depends(current_user)):
    return row(_document_or_404_scoped(db, did, u))


@api_ext.patch("/documents/{did}")
def update_document(did: str, b: DocumentPatch, db=Depends(get_db), u=Depends(require("document.write"))):
    _validate_drive_url(b.drive_url)
    d = _document_or_404_scoped(db, did, u)
    changes = b.model_dump(exclude_unset=True)
    if "event_id" in changes and changes["event_id"]:
        from .security import check_event
        check_event(db, u, changes["event_id"])
    if b.content is not None and b.content != d.content:
        db.add(DocumentVersion(document_id=d.id, content=d.content, version=d.version, edited_by=u.id))
        d.version += 1
    from .models import now
    for k, val in changes.items():
        setattr(d, k, val)
    d.updated_at = now()
    commit(db)
    return row(d)


@api_ext.get("/documents/{did}/versions")
def list_document_versions(did: str, db=Depends(get_db), u=Depends(current_user)):
    _document_or_404_scoped(db, did, u)
    return [row(v) for v in db.query(DocumentVersion).filter_by(document_id=did).order_by(DocumentVersion.version.desc()).all()]


# ---------------- Registration & Data Management (Module 7) ----------------

@api_ext.get("/events/{eid}/teams")
def list_teams(eid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Event, eid)
    from .security import check_event
    check_event(db, u, eid)
    return [row(t) for t in db.query(Team).filter_by(event_id=eid).order_by(Team.name).all()]


@api_ext.post("/events/{eid}/teams", status_code=201)
def create_team(eid: str, b: TeamIn, db=Depends(get_db), u=Depends(require("registration.write"))):
    get_or_404(db, Event, eid)
    from .security import check_event
    check_event(db, u, eid)
    t = Team(event_id=eid, name=b.name)
    db.add(t)
    commit(db)
    return row(t)

@api_ext.patch("/events/{eid}/teams/{team_id}")
def update_team(eid: str, team_id: str, b: TeamPatch, db=Depends(get_db), u=Depends(require("registration.write"))):
    t = get_or_404(db, Team, team_id)
    from .security import check_event
    check_event(db, u, eid)
    if t.event_id != eid: raise HTTPException(404, "Team not found in event")
    before = {'name': t.name}
    for k, val in b.model_dump(exclude_unset=True).items(): setattr(t, k, val)
    after = {'name': t.name}
    audit_change(db, u, "team", t.id, before, after)
    commit(db); return row(t)


@api_ext.get("/events/{eid}/participants")
def list_participants(eid: str, db=Depends(get_db), u=Depends(current_user)):
    get_or_404(db, Event, eid)
    from .security import check_event
    check_event(db, u, eid)
    return [row(p) for p in db.query(Participant).filter_by(event_id=eid).order_by(Participant.name).all()]


@api_ext.post("/events/{eid}/participants", status_code=201)
def create_participant(eid: str, b: ParticipantIn, db=Depends(get_db), u=Depends(require("registration.write"))):
    get_or_404(db, Event, eid)
    from .security import check_event
    check_event(db, u, eid)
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
    from .security import check_event
    check_event(db, u, eid)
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
    from .security import check_event
    check_event(db, u, eid)
    return [row(w) for w in db.query(Winner).filter_by(event_id=eid).all()]


@api_ext.post("/events/{eid}/winners", status_code=201)
def create_winner(eid: str, b: WinnerIn, db=Depends(get_db), u=Depends(require("registration.write"))):
    get_or_404(db, Event, eid)
    from .security import check_event
    check_event(db, u, eid)
    if b.team_id and get_or_404(db, Team, b.team_id).event_id != eid: raise HTTPException(422, "Team belongs to a different event")
    if b.participant_id and get_or_404(db, Participant, b.participant_id).event_id != eid: raise HTTPException(422, "Participant belongs to a different event")
    w = Winner(event_id=eid, **b.model_dump())
    db.add(w)
    commit(db)
    return row(w)

@api_ext.patch("/events/{eid}/winners/{winner_id}")
def update_winner(eid: str, winner_id: str, b: WinnerPatch, db=Depends(get_db), u=Depends(require("registration.write"))):
    w = get_or_404(db, Winner, winner_id)
    from .security import check_event
    check_event(db, u, eid)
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
    require_task_access(db, u, t)
    require_task_manage(u, t)
    if db.query(TaskDependency).filter(
        (TaskDependency.task_id == tid) | (TaskDependency.depends_on_task_id == tid)
    ).count():
        raise HTTPException(409, "Task has dependencies; remove dependency links first")
    before = {"id": t.id, "title": t.title, "status": t.status}
    db.query(TaskComment).filter_by(task_id=tid).delete(synchronize_session=False)
    db.query(TaskReminderLog).filter_by(task_id=tid).delete(synchronize_session=False)
    audit_delete(db, u, "task", tid, before)
    db.delete(t); commit(db)


@api_ext.delete("/documents/{did}", status_code=204)
def delete_document(did: str, db=Depends(get_db), u=Depends(require("document.write"))):
    d = _document_or_404_scoped(db, did, u)
    before = {"id": d.id, "title": d.title, "version": d.version, "status": d.status}
    db.query(DocumentVersion).filter_by(document_id=did).delete(synchronize_session=False)
    db.query(DocumentAttachment).filter_by(document_id=did).delete(synchronize_session=False)
    audit_delete(db, u, "document", did, before)
    db.delete(d); commit(db)


@api_ext.delete("/events/{eid}/teams/{team_id}", status_code=204)
def delete_team(eid: str, team_id: str, db=Depends(get_db), u=Depends(require("registration.write"))):
    t = get_or_404(db, Team, team_id)
    from .security import check_event
    check_event(db, u, eid)
    if t.event_id != eid:
        raise HTTPException(404, "Team not found in event")
    if db.query(Participant).filter_by(team_id=team_id).count() or db.query(Winner).filter_by(team_id=team_id).count():
        raise HTTPException(409, "Team has participant or winner records; remove/reassign them first")
    audit_delete(db, u, "team", team_id, {"id": t.id, "event_id": eid, "name": t.name})
    db.delete(t); commit(db)


@api_ext.delete("/events/{eid}/participants/{participant_id}", status_code=204)
def delete_participant(eid: str, participant_id: str, db=Depends(get_db), u=Depends(require("registration.write"))):
    p = get_or_404(db, Participant, participant_id)
    from .security import check_event
    check_event(db, u, eid)
    if p.event_id != eid:
        raise HTTPException(404, "Participant not found in event")
    if db.query(Winner).filter_by(participant_id=participant_id).count():
        raise HTTPException(409, "Participant is recorded as a winner; remove winner record first")
    audit_delete(db, u, "participant", participant_id, {"id": p.id, "event_id": eid, "name": p.name})
    db.delete(p); commit(db)


@api_ext.delete("/events/{eid}/winners/{winner_id}", status_code=204)
def delete_winner(eid: str, winner_id: str, db=Depends(get_db), u=Depends(require("registration.write"))):
    w = get_or_404(db, Winner, winner_id)
    from .security import check_event
    check_event(db, u, eid)
    if w.event_id != eid:
        raise HTTPException(404, "Winner record not found in event")
    audit_delete(db, u, "winner", winner_id, {"id": w.id, "event_id": eid, "category": w.category, "position": w.position})
    db.delete(w); commit(db)
