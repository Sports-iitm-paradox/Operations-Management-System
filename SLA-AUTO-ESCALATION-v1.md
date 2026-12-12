# SLA automatic escalation and in-app notifications

- Dispatch queue and activity-feed reads invoke an idempotent SLA sweep.
- Open requests past `due_at` are automatically moved to `ESCALATED`, priority `CRITICAL`, and receive an `SLA_ESCALATED` audit/feed update.
- Notifications are inserted for the request creator and current assigned responder using the existing notifications table.
- The sweep is idempotent: it checks for an existing `SLA_ESCALATED` update before inserting notifications.
- This is request-triggered automation (polling-driven), not a background scheduler. If the app receives no requests, escalation is delayed until the next queue/feed poll.
- Delivery is in-app notification persistence. Email, SMS, WhatsApp, mobile push and external provider configuration are not included.
