"""Business logic for the extension modules — readiness scoring plus a
couple of small helpers reused across routes_ext.py.

Imports services.row() so new-table responses serialize the same way
(datetime -> isoformat, pw_hash/data always skipped) as every existing
endpoint.
"""
from .models import now
from .models_ext import MILESTONE_KINDS, EventMilestone
from .services import row


def readiness_score(db, event_id: str) -> dict:
    """Doc requirement (Module 5): 'a dynamic readiness score generated
    from operational progress' across 8 fixed milestones. Score is just
    completed/total*100 — intentionally simple so leadership can read it
    at a glance rather than tune weights per event."""
    rows = {m.kind: m for m in db.query(EventMilestone).filter_by(event_id=event_id).all()}
    milestones = []
    completed = 0
    for kind in MILESTONE_KINDS:
        m = rows.get(kind)
        done = bool(m and m.completed)
        completed += done
        milestones.append({
            "kind": kind,
            "completed": done,
            "completed_at": m.completed_at.isoformat() if m and m.completed_at else None,
        })
    return {
        "event_id": event_id,
        "score": round(completed / len(MILESTONE_KINDS) * 100),
        "milestones": milestones,
    }


def mark_milestone(db, event_id: str, kind: str):
    m = db.query(EventMilestone).filter_by(event_id=event_id, kind=kind).first()
    if not m:
        m = EventMilestone(event_id=event_id, kind=kind)
        db.add(m)
    m.completed, m.completed_at = True, now()
    return m
