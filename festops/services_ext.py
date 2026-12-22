"""Business logic for the extension modules — readiness scoring plus a
couple of small helpers reused across routes_ext.py.

Imports services.row() so new-table responses serialize the same way
(datetime -> isoformat, pw_hash/data always skipped) as every existing
endpoint.
"""
from .models import now
from .models_ext import MILESTONE_KINDS, EventMilestone, EventReadinessCheck
from .services import row


def readiness_score(db, event_id: str) -> dict:
    rows = {m.kind: m for m in db.query(EventMilestone).filter_by(event_id=event_id).all()}
    milestones = []
    for index, kind in enumerate(MILESTONE_KINDS):
        m = rows.get(kind); done = bool(m and m.completed)
        milestones.append({"id": kind, "kind": kind, "title": {
            "RULEBOOK":"Rulebook approved", "FAQ":"FAQs ready", "REQUIREMENTS":"Requirements closed",
            "MULTIMEDIA":"Creative assets received", "VENUE":"Venue confirmed", "REFEREE":"Officials confirmed",
            "REGISTRATION":"Registration checked", "DATA_SUBMISSION":"Final data submitted"}[kind],
            "description":"Standard department checkpoint", "custom":False, "completed":done,
            "completed_at":m.completed_at.isoformat() if m and m.completed_at else None, "sort_order":index,
            "area": {"RULEBOOK":"OPERATIONS","FAQ":"COMMUNICATIONS","REQUIREMENTS":"OPERATIONS","MULTIMEDIA":"COMMUNICATIONS","VENUE":"VENUE","REFEREE":"STAFFING","REGISTRATION":"OPERATIONS","DATA_SUBMISSION":"OPERATIONS"}[kind], "critical": kind in {"VENUE","REQUIREMENTS"}})
    custom = db.query(EventReadinessCheck).filter_by(event_id=event_id).order_by(EventReadinessCheck.sort_order, EventReadinessCheck.created_at).all()
    for m in custom:
        milestones.append({"id":m.id,"kind":"CUSTOM","title":m.title,"description":m.description,"custom":True,
            "completed":m.completed,"completed_at":m.completed_at.isoformat() if m.completed_at else None,
            "completed_by":m.completed_by,"created_by":m.created_by,"sort_order":m.sort_order,
            "area":m.area,"critical":m.critical})
    completed=sum(1 for m in milestones if m["completed"])
    total=len(milestones)
    critical_open=sum(1 for m in milestones if m.get("critical") and not m["completed"])
    return {"event_id":event_id,"score":round(completed/total*100) if total else 0,"completed":completed,"total":total,
        "critical_open":critical_open,"at_risk":critical_open>0,"milestones":milestones}


def mark_milestone(db, event_id: str, kind: str):
    m = db.query(EventMilestone).filter_by(event_id=event_id, kind=kind).first()
    if not m:
        m = EventMilestone(event_id=event_id, kind=kind)
        db.add(m)
    m.completed, m.completed_at = True, now()
    return m
