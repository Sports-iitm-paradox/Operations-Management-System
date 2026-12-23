"""Shared in-app and Web Push notification delivery helpers."""
import json
import logging
import os

from .models import Notification, PushSubscription

log = logging.getLogger("oms.notifications")

def push_configured() -> bool:
    return bool(os.getenv("VAPID_PUBLIC_KEY") and os.getenv("VAPID_PRIVATE_KEY") and os.getenv("VAPID_CLAIMS_EMAIL"))

def send_web_push(db, user_id: str, title: str, body: str, url: str = "/notifications") -> int:
    """Best-effort Web Push. In-app notification persistence is independent."""
    if not push_configured():
        return 0
    try:
        from pywebpush import webpush
    except Exception:
        log.exception("pywebpush package unavailable")
        return 0
    sent = 0
    subscriptions = db.query(PushSubscription).filter_by(user_id=user_id).all()
    payload = json.dumps({"title": title, "body": body or "", "url": url, "icon": "/icon-192.png"})
    for sub in subscriptions:
        try:
            webpush(
                subscription_info={"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}},
                data=payload,
                vapid_private_key=os.environ["VAPID_PRIVATE_KEY"],
                vapid_claims={"sub": os.environ["VAPID_CLAIMS_EMAIL"]},
                ttl=3600,
            )
            sent += 1
        except Exception as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            if status in (404, 410):
                db.delete(sub)
            else:
                log.warning("Push delivery failed for subscription %s", sub.id)
    return sent

def notify_user(db, user_id: str, title: str, body: str = "", category: str = "GENERAL", priority: str = "NORMAL", url: str = "/notifications"):
    """Create an inbox notification and attempt a push to every subscribed device."""
    if not user_id:
        return None
    note = Notification(user_id=user_id, title=title, body=body or "", category=category, priority=priority)
    db.add(note)
    send_web_push(db, user_id, title, body or "", url)
    return note
