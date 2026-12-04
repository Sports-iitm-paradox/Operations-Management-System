# Sports OMS v7 bug-fix notes

- Removed Registration data from primary navigation, mobile/More navigation, and route registration. Event roster/result APIs and data are not deleted from the database.
- Task creation no longer blocks on an empty description; the UI submits a clear placeholder description. Assignees are selected from active accounts instead of manually pasting opaque user IDs. Added actionable failure copy.
- Readiness now provides retry and a production-schema troubleshooting hint when the readiness endpoint fails.
- Staffing coverage reports 0% when there are no scheduled sessions/role slots, instead of the misleading 100% (0/0).
- Production deployments must apply Alembic migrations. Never stamp the database to head to conceal missing tables.
