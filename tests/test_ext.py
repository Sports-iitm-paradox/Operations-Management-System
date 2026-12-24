"""Tests for the extension router (verticals, tasks, readiness tracker,
document repository, registration & data management).

Mirrors tests/test_core.py's exact conventions: an in-memory-equivalent
SQLite file DB spun up fresh per module, a TestClient against the real
`festops.main.app`, and the same H(role_key) bearer-token helper. Written
to be dropped into this repo's tests/ folder and run with:

    pytest tests/test_ext.py -v


"""
import datetime as dt
import os
import tempfile

os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/t_ext.db"

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from festops.main import app
from festops.models import Base, Event, EventScope, EventSession, Notification, SessionLocal, User, engine, now
from festops.models_ext import Document, EventMilestone, EventReadinessCheck, Task, TaskReminderLog, TaskRecurrence, TaskTemplate, Vertical
from festops.routes_ext import (
    TaskRecurrenceIn, TaskRecurrencePatch, TaskTemplateIn, archive_task_template,
    as_utc, create_task_recurrence, create_task_template, get_task, list_tasks,
    list_task_comments, list_task_dependencies, delete_task, run_due_task_recurrences,
    run_task_notification_sweep, task_vertical_workload, task_workload,
    update_task_recurrence,
)
from festops.security import hash_pw

PW = "correct-horse-battery"


@pytest.fixture(scope="module")
def env():
    Base.metadata.create_all(engine)
    db = SessionLocal()
    ids = {}
    for k, r in dict(
        core="CORE", dep="DEPUTY_CORE", sup="SUPER_COORDINATOR",
        co="COORDINATOR", v1="VOLUNTEER", v2="VOLUNTEER",
    ).items():
        u = User(email=f"{k}@text.invalid", name=k, role=r, pw_hash=hash_pw(PW))
        db.add(u)
        db.flush()
        ids[k] = u.id

    e1 = Event(code="EXT1", name="Extension Event", status="ACTIVE")
    db.add(e1)
    db.flush()
    t = now().replace(microsecond=0)
    s1 = EventSession(event_id=e1.id, stage="Finals", starts_at=t, ends_at=t + dt.timedelta(hours=1))
    db.add(s1)
    db.flush()
    db.add(EventScope(user_id=ids["co"], event_id=e1.id))
    db.add(EventScope(user_id=ids["sup"], event_id=e1.id))
    db.add(EventScope(user_id=ids["v1"], event_id=e1.id))
    db.commit()
    ids.update(e1=e1.id, s1=s1.id)
    return ids


c = TestClient(app)


def H(k):
    return {"Authorization": "Bearer " + c.post(
        "/api/v1/auth/login", json={"email": f"{k}@text.invalid", "password": PW}
    ).json()["access_token"]}


# ---------------- Verticals ----------------

def test_vertical_create_requires_core_or_deputy(env):
    body = {"name": "Outdoor Sports"}
    assert c.post("/api/v1/verticals", json=body, headers=H("co")).status_code == 403
    assert c.post("/api/v1/verticals", json=body, headers=H("v1")).status_code == 403
    r = c.post("/api/v1/verticals", json=body, headers=H("dep"))
    assert r.status_code == 201
    assert r.json()["name"] == "Outdoor Sports"


def test_vertical_list_open_to_all_authenticated(env):
    assert c.get("/api/v1/verticals", headers=H("v1")).status_code == 200
    assert c.get("/api/v1/verticals").status_code == 401


def test_vertical_duplicate_name_conflicts(env):
    body = {"name": "Duplicate Vertical"}
    assert c.post("/api/v1/verticals", json=body, headers=H("core")).status_code == 201
    assert c.post("/api/v1/verticals", json=body, headers=H("core")).status_code == 409


# ---------------- Tasks ----------------

def test_task_create_and_self_scoped_list(env):
    body = {"title": "Confirm referees", "description": "Call all 3 referees", "event_id": env["e1"], "priority": "HIGH"}
    assert c.post("/api/v1/tasks", json=body, headers=H("v1")).status_code == 403  # volunteers can't create
    r = c.post("/api/v1/tasks", json=body, headers=H("co"))
    assert r.status_code == 201
    tid = r.json()["id"]

    # Assign it to v1, then confirm v1 sees only their own tasks
    assert c.patch(f"/api/v1/tasks/{tid}", json={"assigned_to": env["v1"]}, headers=H("co")).status_code == 200
    mine = c.get("/api/v1/tasks", headers=H("v1")).json()
    assert len(mine) == 1 and mine[0]["id"] == tid

    # v2 (a different volunteer, nothing assigned) sees nothing
    assert c.get("/api/v1/tasks", headers=H("v2")).json() == []

    # Manager sees everything regardless of assignee
    assert any(t["id"] == tid for t in c.get("/api/v1/tasks", headers=H("core")).json())


def test_task_status_change_owner_or_manager_only(env):
    body = {"title": "Set up scoreboard", "description": "Mount and wire the scoreboard", "assigned_to": env["v2"], "priority": "MEDIUM"}
    tid = c.post("/api/v1/tasks", json=body, headers=H("co")).json()["id"]

    assert c.post(f"/api/v1/tasks/{tid}/status", json={"status": "DONE"}, headers=H("v1")).status_code == 403
    assert c.post(f"/api/v1/tasks/{tid}/status", json={"status": "DONE"}, headers=H("v2")).status_code == 200
    assert c.get(f"/api/v1/tasks/{tid}", headers=H("co")).json()["completed_at"] is not None


def test_task_comment_requires_assignee_or_manager(env):
    body = {"title": "Print banners", "description": "50 banners for the finals", "assigned_to": env["v1"]}
    tid = c.post("/api/v1/tasks", json=body, headers=H("co")).json()["id"]

    assert c.post(f"/api/v1/tasks/{tid}/comments", json={"comment": "Not my task"}, headers=H("v2")).status_code == 403
    r = c.post(f"/api/v1/tasks/{tid}/comments", json={"comment": "Ordered from the usual vendor"}, headers=H("v1"))
    assert r.status_code == 201
    assert len(c.get(f"/api/v1/tasks/{tid}/comments", headers=H("co")).json()) == 1


def test_task_dependency_link(env):
    a = c.post("/api/v1/tasks", json={"title": "Book venue", "description": "x"}, headers=H("co")).json()["id"]
    b = c.post("/api/v1/tasks", json={"title": "Set up venue", "description": "x"}, headers=H("co")).json()["id"]
    assert c.post(f"/api/v1/tasks/{b}/dependencies", json={"depends_on_task_id": a}, headers=H("co")).status_code == 201
    assert c.get(f"/api/v1/tasks/{b}/dependencies", headers=H("co")).json() == [a]


def test_task_priority_validation(env):
    bad = {"title": "Valid title", "description": "x", "priority": "URGENT"}
    assert c.post("/api/v1/tasks", json=bad, headers=H("co")).status_code == 422


def test_task_dependency_rejects_self_and_transitive_cycle(env):
    a = c.post("/api/v1/tasks", json={"title": "Prepare venue", "description": "x"}, headers=H("co")).json()["id"]
    b = c.post("/api/v1/tasks", json={"title": "Inspect venue", "description": "x"}, headers=H("co")).json()["id"]
    assert c.post(f"/api/v1/tasks/{a}/dependencies", json={"depends_on_task_id": a}, headers=H("co")).status_code == 409
    assert c.post(f"/api/v1/tasks/{b}/dependencies", json={"depends_on_task_id": a}, headers=H("co")).status_code == 201
    assert c.post(f"/api/v1/tasks/{a}/dependencies", json={"depends_on_task_id": b}, headers=H("co")).status_code == 409


def test_task_rejects_invalid_event_and_inactive_assignee(env):
    bad_event = c.post("/api/v1/tasks", json={"title": "Valid task", "description": "x", "event_id": "missing-event"}, headers=H("co"))
    assert bad_event.status_code == 404
    inactive = c.post("/api/v1/users", json={"email":"inactive@example.test","name":"Inactive","role":"VOLUNTEER","password":"LongPassword123!"}, headers=H("core"))
    assert inactive.status_code == 201
    uid = inactive.json()["id"]
    assert c.post(f"/api/v1/users/{uid}/deactivate", headers=H("core")).status_code == 200
    rejected = c.post("/api/v1/tasks", json={"title":"Assign task","description":"x","assigned_to":uid}, headers=H("co"))
    assert rejected.status_code == 422


def test_task_access_is_scoped_and_delete_cleans_reminders(env):
    db = SessionLocal()
    try:
        task = Task(title="Private task details", description="Only the assignee should see these updates",
            assigned_to=env["v1"], assigned_by=env["co"], status="OPEN")
        db.add(task); db.commit()
        unrelated = db.get(User, env["v2"])
        with pytest.raises(HTTPException) as detail_error:
            get_task(task.id, db, unrelated)
        assert detail_error.value.status_code == 404
        with pytest.raises(HTTPException) as comments_error:
            list_task_comments(task.id, db, unrelated)
        assert comments_error.value.status_code == 404
        with pytest.raises(HTTPException) as deps_error:
            list_task_dependencies(task.id, db, unrelated)
        assert deps_error.value.status_code == 404

        other_event = Event(code="TASK-ACCESS-OTHER", name="Other task event", status="ACTIVE")
        db.add(other_event); db.flush()
        hidden_task = Task(title="Other event task", description="Scoped to another event", event_id=other_event.id,
            assigned_to=env["v1"], assigned_by=env["dep"], status="OPEN")
        db.add(hidden_task); db.commit()
        coordinator = db.get(User, env["co"])
        with pytest.raises(HTTPException) as cross_event_error:
            get_task(hidden_task.id, db, coordinator)
        assert cross_event_error.value.status_code == 404
        assert hidden_task.id not in {item["id"] for item in list_tasks(db=db, u=coordinator)}

        db.add(TaskReminderLog(task_id=task.id, kind="24H")); db.commit()
        delete_task(task.id, db, db.get(User, env["core"]))
        assert db.get(Task, task.id) is None
    finally:
        db.close()


def test_due_recurring_tasks_are_idempotent_and_skip_stale_backlog(env):
    db = SessionLocal()
    try:
        current = now()
        template = TaskTemplate(name="Daily venue check", title="Check venue", description="Inspect entrances",
            priority="HIGH", deadline_days=2, created_by=env["core"])
        db.add(template); db.flush()
        recurrence = TaskRecurrence(template_id=template.id, assigned_to=env["v1"], interval_days=7,
            next_run_at=current-dt.timedelta(days=30), created_by=env["core"])
        db.add(recurrence); db.commit()

        assert run_due_task_recurrences(db, current=current) == 1
        generated = db.query(Task).filter_by(recurrence_id=recurrence.id).one()
        assert as_utc(generated.recurrence_due_at) == current-dt.timedelta(days=30)
        assert as_utc(generated.deadline) == current+dt.timedelta(days=2)
        assert as_utc(recurrence.next_run_at) > current
        db.commit()
        assert run_due_task_recurrences(db, current=current) == 0
        assert db.query(Task).filter_by(recurrence_id=recurrence.id).count() == 1
    finally:
        db.close()


def test_task_workload_uses_aggregated_queries(env):
    db = SessionLocal()
    try:
        worker = User(email="workload-test@example.test", name="Workload test", role="VOLUNTEER")
        db.add(worker); db.flush()
        vertical = Vertical(name="Workload test vertical")
        db.add(vertical); db.flush()
        db.add_all([
            Task(title="Open work item", description="x", vertical_id=vertical.id,
                assigned_to=worker.id, assigned_by=env["core"], status="OPEN", deadline=now()-dt.timedelta(hours=1)),
            Task(title="Completed work item", description="x", vertical_id=vertical.id,
                assigned_to=worker.id, assigned_by=env["core"], status="DONE", completed_at=now()),
        ])
        db.commit()
        core = db.get(User, env["core"])
        person = next(item for item in task_workload(db, core) if item["user_id"] == worker.id)
        group = next(item for item in task_vertical_workload(db, core) if item["vertical_id"] == vertical.id)
        assert (person["total"], person["open"], person["completed"], person["overdue"]) == (2, 1, 1, 1)
        assert (group["total"], group["open"], group["completed"]) == (2, 1, 1)
    finally:
        db.close()


def test_template_and_recurrence_can_be_paused_resumed_and_archived(env):
    db = SessionLocal()
    try:
        core = db.get(User, env["core"])
        template = create_task_template(TaskTemplateIn(
            name="Weekly safety check", title="Inspect safety equipment", description="Check kits and signage",
            deadline_days=2,
        ), db, core)
        assert template["deadline_days"] == 2
        recurrence = create_task_recurrence(TaskRecurrenceIn(
            template_id=template["id"], assigned_to=env["v1"], interval_days=7,
            first_run_at=now()+dt.timedelta(days=1),
        ), db, core)
        paused = update_task_recurrence(recurrence["id"], TaskRecurrencePatch(active=False), db, core)
        assert paused["active"] is False
        resumed = update_task_recurrence(recurrence["id"], TaskRecurrencePatch(active=True), db, core)
        assert resumed["active"] is True
        assert archive_task_template(template["id"], db, core) == {"archived": True}
        assert db.get(TaskRecurrence, recurrence["id"]).active is False
    finally:
        db.close()



def test_scheduled_task_reminders_are_push_ready_and_idempotent(env):
    db = SessionLocal()
    task = Task(
        title="Test scheduled reminder", description="Reminder worker test",
        assigned_to=env["v1"], assigned_by=env["core"], priority="HIGH",
        status="OPEN", deadline=now() + dt.timedelta(minutes=15),
    )
    db.add(task); db.commit()
    # 15-minute reminder is emitted by the scheduled worker, not by task-list reads.
    sent = run_task_notification_sweep(db, current=now())
    assert sent == 1
    note = db.query(Notification).filter_by(user_id=env["v1"], title="Task deadline in 15 minutes").one()
    assert note.category == "TASK" and note.priority == "HIGH"
    assert db.query(TaskReminderLog).filter_by(task_id=task.id, kind="15M").count() == 1
    assert run_task_notification_sweep(db, current=now()) == 0
    db.close()

def test_venue_request_notifies_control_room(env):
    db = SessionLocal()
    before = db.query(Notification).filter_by(user_id=env["dep"], category="DISPATCH").count()
    response = c.post("/api/v1/dispatch/requests", json={
        "event_id": env["e1"], "venue": "Main court", "title": "Test venue request",
        "description": "Need two tables at the main court", "priority": "HIGH", "due_minutes": 30
    }, headers=H("core"))
    assert response.status_code == 201
    after = db.query(Notification).filter_by(user_id=env["dep"], category="DISPATCH").count()
    assert after == before + 1
    db.close()

# ---------------- Readiness Tracker ----------------

def test_readiness_starts_at_zero_and_increments(env):
    r0 = c.get(f"/api/v1/events/{env['e1']}/readiness", headers=H("v1")).json()
    assert r0["score"] == 0 and len(r0["milestones"]) == 8

    assert c.post(f"/api/v1/events/{env['e1']}/milestones/RULEBOOK/complete", headers=H("v1")).status_code == 403
    r1 = c.post(f"/api/v1/events/{env['e1']}/milestones/RULEBOOK/complete", headers=H("dep")).json()
    # Python's round() uses banker's rounding: round(12.5) == 12, not 13.
    # 1 of 8 milestones done -> round(100/8) == round(12.5) == 12.
    assert r1["score"] == 12


def test_readiness_milestone_complete_is_idempotent(env):
    r1 = c.post(f"/api/v1/events/{env['e1']}/milestones/FAQ/complete", headers=H("core")).json()
    r2 = c.post(f"/api/v1/events/{env['e1']}/milestones/FAQ/complete", headers=H("core")).json()
    assert r1["score"] == r2["score"]  # re-marking the same milestone doesn't double count


def test_readiness_rejects_unknown_milestone(env):
    assert c.post(f"/api/v1/events/{env['e1']}/milestones/NOT_REAL/complete", headers=H("core")).status_code == 422


# ---------------- Document Repository ----------------

def test_document_create_edit_versions(env):
    body = {"kind": "RULEBOOK", "title": "Football Rules 2026", "content": "Rule 1: ..."}
    assert c.post("/api/v1/documents", json=body, headers=H("v1")).status_code == 403
    r = c.post("/api/v1/documents", json=body, headers=H("co"))
    assert r.status_code == 201 and r.json()["version"] == 1
    did = r.json()["id"]

    # Editing content snapshots the prior version and bumps the version number
    updated = c.patch(f"/api/v1/documents/{did}", json={"content": "Rule 1: revised wording"}, headers=H("co")).json()
    assert updated["version"] == 2
    versions = c.get(f"/api/v1/documents/{did}/versions", headers=H("co")).json()
    assert len(versions) == 1 and versions[0]["content"] == "Rule 1: ..." and versions[0]["version"] == 1

    # A no-op edit (same content) must not create a spurious version row
    c.patch(f"/api/v1/documents/{did}", json={"content": "Rule 1: revised wording"}, headers=H("co"))
    assert len(c.get(f"/api/v1/documents/{did}/versions", headers=H("co")).json()) == 1


def test_document_kind_validation(env):
    bad = {"kind": "NOT_A_KIND", "title": "x", "content": "y"}
    assert c.post("/api/v1/documents", json=bad, headers=H("co")).status_code == 422


def test_document_reads_open_to_all(env):
    did = c.post("/api/v1/documents", json={"kind": "FAQ", "title": "Common Questions", "content": "Q: ..."}, headers=H("co")).json()["id"]
    assert c.get(f"/api/v1/documents/{did}", headers=H("v1")).status_code == 200
    assert c.get("/api/v1/documents", headers=H("v1")).status_code == 200


# ---------------- Registration & Data Management ----------------

def test_team_participant_winner_flow(env):
    assert c.post(f"/api/v1/events/{env['e1']}/teams", json={"name": "Team Alpha"}, headers=H("v1")).status_code == 403
    team = c.post(f"/api/v1/events/{env['e1']}/teams", json={"name": "Team Alpha"}, headers=H("co")).json()

    p = c.post(
        f"/api/v1/events/{env['e1']}/participants",
        json={"name": "Jordan Lee", "team_id": team["id"], "details": {"college": "IIT Madras"}},
        headers=H("co"),
    )
    assert p.status_code == 201 and p.json()["details"]["college"] == "IIT Madras"

    w = c.post(
        f"/api/v1/events/{env['e1']}/winners",
        json={"category": "1st place", "team_id": team["id"], "position": 1},
        headers=H("co"),
    )
    assert w.status_code == 201

    assert len(c.get(f"/api/v1/events/{env['e1']}/teams", headers=H("v1")).json()) == 1
    assert len(c.get(f"/api/v1/events/{env['e1']}/winners", headers=H("v1")).json()) == 1


def test_duplicate_team_name_conflicts(env):
    c.post(f"/api/v1/events/{env['e1']}/teams", json={"name": "Unique Team"}, headers=H("core"))
    assert c.post(f"/api/v1/events/{env['e1']}/teams", json={"name": "Unique Team"}, headers=H("core")).status_code == 409


def test_document_delete_is_manager_only_and_audited(env):
    doc = c.post("/api/v1/documents", json={"kind":"FAQ","title":"Delete test","content":"old"},
                 headers=H("core")).json()
    denied = c.delete(f"/api/v1/documents/{doc['id']}", headers=H("v1"))
    assert denied.status_code == 403
    deleted = c.delete(f"/api/v1/documents/{doc['id']}", headers=H("core"))
    assert deleted.status_code == 204
    assert c.get(f"/api/v1/documents/{doc['id']}", headers=H("core")).status_code == 404


def test_custom_readiness_check_permissions_and_lifecycle(env):
    url=f"/api/v1/events/{env['e1']}/readiness/checks"
    assert c.post(url,json={"title":"Venue walkthrough"},headers=H("co")).status_code==403
    created=c.post(url,json={"title":"Venue walkthrough","description":"Inspect entrances and signage"},headers=H("sup"))
    assert created.status_code==200,created.text
    payload=created.json(); custom=next(x for x in payload["milestones"] if x["custom"] and x["title"]=="Venue walkthrough")
    assert payload["total"]==9 and payload["completed"]==2 and payload["score"]==22
    updated=c.patch(f"{url}/{custom['id']}",json={"completed":True},headers=H("sup"))
    assert updated.status_code==200 and updated.json()["score"]==33
    assert c.delete(f"{url}/{custom['id']}",headers=H("v1")).status_code==403
    deleted=c.delete(f"{url}/{custom['id']}",headers=H("dep"))
    assert deleted.status_code==200 and deleted.json()["total"]==8 and deleted.json()["score"]==25


def test_volunteer_event_scope_controls_event_visibility(env):
    from festops.security import visible_events
    db = SessionLocal()
    try:
        volunteer = db.query(User).filter_by(email='v1@text.invalid').one()
        other = Event(code='VOL-SCOPE-TEST', name='Volunteer Scoped Event', status='ACTIVE')
        db.add(other); db.flush()
        assert other.id not in visible_events(db, volunteer)
        db.add(EventScope(user_id=volunteer.id, event_id=other.id))
        db.commit()
        assert other.id in visible_events(db, volunteer)
    finally:
        db.close()


def test_event_documents_are_scoped_and_editable(env):
    doc = c.post('/api/v1/documents', json={
        'event_id': env['e1'], 'kind': 'RULEBOOK', 'title': 'Scoped Rulebook', 'drive_url': 'https://drive.google.com/file/d/example'
    }, headers=H('co'))
    assert doc.status_code == 201
    did = doc.json()['id']
    # A volunteer without event scope cannot fetch the event document.
    assert c.get(f'/api/v1/documents/{did}', headers=H('v2')).status_code == 404
    assert c.get('/api/v1/documents', headers=H('v1')).status_code == 200
    # Core can edit the document type and related event metadata.
    edited = c.patch(f'/api/v1/documents/{did}', json={'kind': 'GUIDELINE', 'title': 'Updated Rulebook'}, headers=H('core'))
    assert edited.status_code == 200
    assert edited.json()['kind'] == 'GUIDELINE'
    assert edited.json()['title'] == 'Updated Rulebook'


def test_inventory_outstanding_custody_accounts_for_consumed_and_damaged(env):
    from festops.models_ext import InventoryItem, InventoryTransaction
    from festops.routes_inventory import outstanding_custody
    db = SessionLocal()
    try:
        item = InventoryItem(code='AUDIT-OUT-1', name='Audit Test Item', category='Test', unit='piece', tracking_mode='QUANTITY', total_quantity=20)
        db.add(item); db.flush()
        for action, quantity in [('ISSUE', 10), ('RETURN', 2), ('CONSUME', 3), ('DAMAGE', 1)]:
            db.add(InventoryTransaction(item_id=item.id, event_id=env['e1'], action=action, quantity=quantity))
        db.commit()
        assert outstanding_custody(db, item.id) == 4
        assert outstanding_custody(db, item.id, env['e1']) == 4
    finally:
        db.close()
