# Ground Mode and Live Operations shortcuts

## Included
- Plain-language quick actions for reporting a problem, checking duty coverage, assignments, live overview and schedule.
- Ground Mode toggle in Quick actions; saved locally in this browser.
- Larger quick-action targets, stronger contrast and focus indication, and mobile spacing.

## Live operations
The existing Command Center is linked as **Live overview**. The current project spec calls for an overview of progress, pending/completed tasks, deadlines, submissions, registrations, readiness and alerts. This patch does not fabricate new live metrics or claim a separate real-time feed; it reuses the existing Command Center route.

## Plain language
Keep labels short and natural. Technical enum/API values remain untouched to avoid breaking backend workflows.

## Important
Ground Mode is a visual usability mode, not offline support. Changes to live data still require connectivity and the relevant account permissions.
