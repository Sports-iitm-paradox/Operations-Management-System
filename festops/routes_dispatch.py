"""Auditable venue-to-control-room dispatch workflow."""
import datetime as dt
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Mapped

from .models import Base, PK, FK, S, D, now, Event, User, Audit, Notification
from .models_ext import EventAssignment, EventPermissionGrant
from .security import current_user, get_db, GLOBAL
from . import exporting as ex
from .notification_service import notify_user

router = APIRouter(prefix="/api/v1")


class Dispatch(Base):
    __tablename__ = "dispatch_requests"
    id: Mapped[str] = PK()
    event_id: Mapped[str] = FK("events.id", index=True)
    venue: Mapped[str] = S(160)
    title: Mapped[str] = S(250)
    description: Mapped[str] = S()
    category: Mapped[str] = S(60)
    priority: Mapped[str] = S(20, default="MEDIUM")
    status: Mapped[str] = S(30, default="REPORTED", index=True)
    created_by: Mapped[str] = FK("users.id")
    assigned_to: Mapped[str | None] = FK("users.id", nullable=True)
    acknowledged_by: Mapped[str | None] = FK("users.id", nullable=True)
    due_at = D(nullable=True)
    resolution: Mapped[str | None] = S(nullable=True)
    created_at = D(default=now)
    updated_at = D(default=now)


class DispatchUpdate(Base):
    __tablename__ = "dispatch_updates"
    id: Mapped[str] = PK()
    request_id: Mapped[str] = FK("dispatch_requests.id", index=True)
    actor_id: Mapped[str] = FK("users.id")
    action: Mapped[str] = S(40)
    message: Mapped[str] = S()
    created_at = D(default=now)


class Create(BaseModel):
    event_id: str
    venue: str = Field(min_length=2, max_length=160)
    title: str = Field(min_length=3, max_length=250)
    description: str = Field(min_length=3, max_length=5000)
    category: str = Field(default="General", min_length=2, max_length=60)
    priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = "MEDIUM"
    due_minutes: int = Field(default=30, ge=5, le=480)


class Act(BaseModel):
    message: str = Field(default="", max_length=2000)
    assigned_to: str | None = None


def allowed(db, user, event_id):
    if user.role in GLOBAL:
        return
    if db.query(EventAssignment).filter_by(event_id=event_id, user_id=user.id).first():
        return
    if db.query(EventPermissionGrant).filter_by(event_id=event_id, user_id=user.id).first():
        return
    raise HTTPException(404, "Event not found")


def can_access_event(db, user, event_id):
    if user.role in GLOBAL:
        return True
    return bool(
        db.query(EventAssignment).filter_by(event_id=event_id, user_id=user.id).first()
        or db.query(EventPermissionGrant).filter_by(event_id=event_id, user_id=user.id).first()
    )


def run_sla_sweep(db):
    """Idempotently escalate active requests once their deadline passes."""
    active = ("REPORTED", "ACKNOWLEDGED", "ASSIGNED", "ACCEPTED", "IN_PROGRESS", "BLOCKED")
    candidates = db.query(Dispatch).filter(
        Dispatch.status.in_(active), Dispatch.due_at.isnot(None), Dispatch.due_at < now()
    ).all()
    changed = 0
    for item in candidates:
        already = db.query(DispatchUpdate).filter_by(
            request_id=item.id, action="SLA_ESCALATED"
        ).first()
        if already:
            continue
        item.status = "ESCALATED"
        item.priority = "CRITICAL"
        item.updated_at = now()
        db.add(DispatchUpdate(
            request_id=item.id, actor_id=item.created_by, action="SLA_ESCALATED",
            message="Automatically escalated because the response deadline passed."
        ))
        recipients = {item.created_by}
        if item.assigned_to:
            recipients.add(item.assigned_to)
        for user_id in recipients:
            notify_user(db, user_id, "Venue request escalated",
                        f"{item.title} at {item.venue} is overdue and has been escalated to Critical.",
                        "DISPATCH", "CRITICAL", "/dispatch")
        changed += 1
    if changed:
        db.commit()
    return changed


def pack(item):
    current = now()
    overdue = bool(
        item.due_at and item.due_at < current and item.status not in ("RESOLVED", "VERIFIED")
    )
    return {
        key: getattr(item, key) for key in (
            "id", "event_id", "venue", "title", "description", "category", "priority",
            "status", "created_by", "assigned_to", "acknowledged_by", "due_at",
            "resolution", "created_at", "updated_at"
        )
    } | {
        "overdue": overdue,
        "age_minutes": max(0, int((current - item.created_at).total_seconds() // 60))
        if item.created_at else 0,
    }


@router.post("/dispatch/requests", status_code=201)
def create_request(body: Create, db=Depends(get_db), user=Depends(current_user)):
    if not db.get(Event, body.event_id):
        raise HTTPException(404, "Event not found")
    allowed(db, user, body.event_id)
    item = Dispatch(
        event_id=body.event_id, venue=body.venue.strip(), title=body.title.strip(),
        description=body.description.strip(), category=body.category.strip(),
        priority=body.priority, created_by=user.id,
        due_at=now() + dt.timedelta(minutes=body.due_minutes),
    )
    db.add(item)
    db.flush()
    db.add(DispatchUpdate(
        request_id=item.id, actor_id=user.id, action="REPORTED",
        message="Request raised and sent to the control room."
    ))
    db.add(Audit(
        actor_id=user.id, action="dispatch.create", entity="dispatch_request",
        entity_id=item.id, after={"event_id": body.event_id, "venue": body.venue,
                                  "priority": body.priority}, reason=body.title
    ))
    # New venue requests go to the central control-room leadership.
    control_room = db.query(User).filter(User.active.is_(True), User.role.in_(tuple(GLOBAL))).all()
    for recipient in control_room:
        if recipient.id != user.id:
            notify_user(db, recipient.id, "New venue operations request",
                        f"{item.title} · {item.venue}", "DISPATCH", item.priority, "/dispatch")
    db.commit()
    return pack(item)


@router.get("/dispatch/requests")
def listing(
    db=Depends(get_db), user=Depends(current_user), status: str | None = None,
    event_id: str | None = None, priority: str | None = None,
    assigned_to: str | None = None, include_closed: bool = True,
):
    run_sla_sweep(db)
    query = db.query(Dispatch)
    if event_id:
        allowed(db, user, event_id)
        query = query.filter(Dispatch.event_id == event_id)
    elif user.role not in GLOBAL:
        visible = {
            row.event_id for row in db.query(EventAssignment).filter_by(user_id=user.id).all()
        } | {
            row.event_id for row in db.query(EventPermissionGrant).filter_by(user_id=user.id).all()
        }
        query = query.filter(
            (Dispatch.created_by == user.id) | (Dispatch.assigned_to == user.id)
            | Dispatch.event_id.in_(visible)
        )
    if status:
        query = query.filter(Dispatch.status == status)
    if priority:
        query = query.filter(Dispatch.priority == priority)
    if assigned_to:
        query = query.filter(Dispatch.assigned_to == assigned_to)
    if not include_closed:
        query = query.filter(Dispatch.status.notin_(("RESOLVED", "VERIFIED")))
    rows = query.order_by(Dispatch.updated_at.desc()).limit(500).all()
    return [pack(item) for item in rows]


@router.get("/dispatch/requests/{request_id}/updates")
def updates(request_id: str, db=Depends(get_db), user=Depends(current_user)):
    item = db.get(Dispatch, request_id)
    if not item:
        raise HTTPException(404, "Request not found")
    allowed(db, user, item.event_id)
    rows = db.query(DispatchUpdate).filter_by(request_id=request_id).order_by(
        DispatchUpdate.created_at.asc()
    ).all()
    return [{
        "id": row.id, "action": row.action, "message": row.message,
        "actor_id": row.actor_id, "created_at": row.created_at
    } for row in rows]


@router.get("/dispatch/feed")
def feed(db=Depends(get_db), user=Depends(current_user)):
    run_sla_sweep(db)
    rows = db.query(DispatchUpdate).order_by(DispatchUpdate.created_at.desc()).limit(150).all()
    output = []
    for row in rows:
        item = db.get(Dispatch, row.request_id)
        if not item or not can_access_event(db, user, item.event_id):
            continue
        output.append({
            "id": row.id, "request_id": item.id, "title": item.title,
            "venue": item.venue, "event_id": item.event_id, "action": row.action,
            "message": row.message, "actor_id": row.actor_id,
            "created_at": row.created_at, "priority": item.priority,
            "status": item.status, "overdue": pack(item)["overdue"],
        })
    return output


@router.post("/dispatch/requests/{request_id}/{action}")
def perform_action(
    request_id: str, action: str, body: Act,
    db=Depends(get_db), user=Depends(current_user)
):
    item = db.get(Dispatch, request_id)
    if not item:
        raise HTTPException(404, "Request not found")
    allowed(db, user, item.event_id)

    transitions = {
        "acknowledge": "ACKNOWLEDGED", "assign": "ASSIGNED", "accept": "ACCEPTED",
        "start": "IN_PROGRESS", "block": "BLOCKED", "resolve": "RESOLVED",
        "verify": "VERIFIED", "escalate": "ESCALATED",
    }
    if action not in transitions:
        raise HTTPException(404, "Unknown dispatch action")
    if item.status == "VERIFIED":
        raise HTTPException(409, "Verified requests are closed and cannot be changed.")
    if action == "assign":
        if user.role not in GLOBAL:
            raise HTTPException(403, "Only Core or Deputy Core can assign responders.")
        if not body.assigned_to:
            raise HTTPException(422, "Select a responder.")
        assignee = db.get(User, body.assigned_to)
        if not assignee:
            raise HTTPException(404, "Responder not found.")
        if assignee.role not in GLOBAL and not can_access_event(db, assignee, item.event_id):
            raise HTTPException(422, "Responder must have access to this event.")
        item.assigned_to = assignee.id
    elif action == "acknowledge":
        if item.status not in ("REPORTED", "ESCALATED"):
            raise HTTPException(409, "This request has already been acknowledged.")
        item.acknowledged_by = user.id
    elif action == "accept":
        if item.assigned_to != user.id and user.role not in GLOBAL:
            raise HTTPException(403, "Only the assigned responder can accept this request.")
        if item.status not in ("ASSIGNED", "ACKNOWLEDGED", "ESCALATED"):
            raise HTTPException(409, "Assign this request before accepting it.")
    elif action == "start":
        if item.assigned_to != user.id and user.role not in GLOBAL:
            raise HTTPException(403, "Only the assigned responder can start this request.")
        if item.status not in ("ACCEPTED", "ASSIGNED", "ACKNOWLEDGED"):
            raise HTTPException(409, "Accept or assign this request before starting it.")
    elif action == "block":
        if item.assigned_to != user.id and user.role not in GLOBAL:
            raise HTTPException(403, "Only the assigned responder can block this request.")
        if item.status not in ("IN_PROGRESS", "ACCEPTED", "ASSIGNED"):
            raise HTTPException(409, "This request cannot be blocked in its current state.")
        if len(body.message.strip()) < 3:
            raise HTTPException(422, "Add a short reason for blocking the request.")
    elif action == "resolve":
        if item.assigned_to != user.id and item.created_by != user.id and user.role not in GLOBAL:
            raise HTTPException(403, "Only the requester, assigned responder or Core can resolve this.")
        if item.status in ("RESOLVED", "VERIFIED"):
            raise HTTPException(409, "This request is already resolved.")
        if len(body.message.strip()) < 3:
            raise HTTPException(422, "Describe what was done to resolve the request.")
        item.resolution = body.message.strip()
    elif action == "verify":
        if user.role not in GLOBAL:
            raise HTTPException(403, "Only Core or Deputy Core can verify a resolution.")
        if item.status != "RESOLVED":
            raise HTTPException(409, "Only resolved requests can be verified.")
        item.resolution = item.resolution or body.message.strip() or "Verified by control room."
    elif action == "escalate":
        if user.role not in GLOBAL:
            raise HTTPException(403, "Only Core or Deputy Core can escalate a request.")
        if item.status in ("RESOLVED", "VERIFIED"):
            raise HTTPException(409, "Closed requests cannot be escalated.")
        if len(body.message.strip()) < 3:
            raise HTTPException(422, "Add a reason for escalation.")

    item.status = transitions[action]
    item.updated_at = now()
    message = body.message.strip() or action.replace("_", " ").title()
    db.add(DispatchUpdate(
        request_id=item.id, actor_id=user.id, action=item.status, message=message
    ))
    db.add(Audit(
        actor_id=user.id, action=f"dispatch.{action}", entity="dispatch_request",
        entity_id=item.id, after={"status": item.status, "assigned_to": item.assigned_to},
        reason=message
    ))
    recipients = {item.created_by}
    if item.assigned_to:
        recipients.add(item.assigned_to)
    recipients.discard(user.id)
    for user_id in recipients:
        if action == "assign" and user_id == item.assigned_to:
            title = "Venue request assigned to you"
        elif action == "resolve":
            title = "Venue request resolved"
        elif action == "verify":
            title = "Venue resolution verified"
        elif action == "escalate":
            title = "Venue request escalated"
        else:
            title = f"Venue request {item.status.lower().replace('_', ' ')}"
        priority = "CRITICAL" if item.status == "ESCALATED" or item.priority == "CRITICAL" else item.priority
        notify_user(db, user_id, title, f"{item.title} at {item.venue}: {message}",
                    "DISPATCH", priority, "/dispatch")
    db.commit()
    return pack(item)


@router.get("/dispatch/export/requests")
def export_dispatch_requests(
    format: Literal["csv", "xlsx"] = "csv", event_id: str | None = None,
    db=Depends(get_db), user=Depends(current_user)
):
    run_sla_sweep(db)
    query = db.query(Dispatch).order_by(Dispatch.created_at.desc())
    if event_id:
        allowed(db, user, event_id)
        query = query.filter(Dispatch.event_id == event_id)
    elif user.role not in GLOBAL:
        visible = {x.event_id for x in db.query(EventAssignment).filter_by(user_id=user.id).all()}
        visible |= {x.event_id for x in db.query(EventPermissionGrant).filter_by(user_id=user.id).all()}
        query = query.filter((Dispatch.created_by == user.id) | (Dispatch.assigned_to == user.id) | Dispatch.event_id.in_(visible))
    head = ["Request ID", "Event ID", "Venue", "Title", "Description", "Category", "Priority", "Status",
            "Created by", "Assigned to", "Acknowledged by", "Created at", "Updated at", "Due at",
            "Overdue", "Age minutes", "Resolution"]
    user_names = {x.id: x.name for x in db.query(User).all()}
    rows = []
    for item in query.limit(10000).all():
        packed = pack(item)
        rows.append([item.id, item.event_id, item.venue, item.title, item.description, item.category,
                     item.priority, item.status, user_names.get(item.created_by, item.created_by),
                     user_names.get(item.assigned_to, "") if item.assigned_to else "",
                     user_names.get(item.acknowledged_by, "") if item.acknowledged_by else "",
                     item.created_at.isoformat() if item.created_at else "",
                     item.updated_at.isoformat() if item.updated_at else "",
                     item.due_at.isoformat() if item.due_at else "", packed["overdue"],
                     packed["age_minutes"], item.resolution or ""])
    db.add(Audit(actor_id=user.id, action="dispatch.export.requests", entity="dispatch_request",
                 reason=f"Downloaded dispatch request register as {format}"))
    db.commit()
    return ex.build("dispatch-requests", format, head, rows)


@router.get("/dispatch/export/activity")
def export_dispatch_activity(
    format: Literal["csv", "xlsx"] = "csv", event_id: str | None = None,
    db=Depends(get_db), user=Depends(current_user)
):
    query = db.query(DispatchUpdate).order_by(DispatchUpdate.created_at.desc())
    head = ["Timestamp", "Request ID", "Event ID", "Venue", "Request", "Action", "Actor", "Update"]
    user_names = {x.id: x.name for x in db.query(User).all()}
    rows = []
    for update in query.limit(20000).all():
        item = db.get(Dispatch, update.request_id)
        if not item:
            continue
        if event_id and item.event_id != event_id:
            continue
        if event_id:
            allowed(db, user, event_id)
        elif not can_access_event(db, user, item.event_id):
            continue
        rows.append([update.created_at.isoformat() if update.created_at else "", item.id,
                     item.event_id, item.venue, item.title, update.action,
                     user_names.get(update.actor_id, update.actor_id), update.message])
    db.add(Audit(actor_id=user.id, action="dispatch.export.activity", entity="dispatch_update",
                 reason=f"Downloaded dispatch activity as {format}"))
    db.commit()
    return ex.build("dispatch-activity", format, head, rows)
