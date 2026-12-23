# Smart Notifications & Communication

## What is included
- Web Push subscriptions using the browser Push API and VAPID (no Firebase project required).
- Push delivery for new duty assignments, cancellations, reassignments and venue changes.
- Duty reminders at 24 hours, 1 hour and 15 minutes before a duty, processed by an idempotent scheduled job.
- Task assignment/reassignment and deadline-change alerts, plus scheduled 24-hour, 1-hour, 15-minute and overdue reminders with idempotent delivery.
- Venue operations push alerts for new control-room requests, assignment, status changes, resolution, verification and SLA escalation.
- Inventory notifications are intentionally not enabled.
- Core/Deputy Core announcement composer with department, vertical and selected-person targeting.
- Immediate and scheduled announcements, priority levels, notification inbox delivery and announcement history.
- A GitHub Actions workflow that calls the scheduled job every five minutes.

## Deployment checklist

### 1. Install backend dependencies
From the project root:
```powershell
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Generate Web Push VAPID keys
Run:
```powershell
npx --yes web-push generate-vapid-keys --json
```
Keep the `privateKey` private. Never put it in GitHub source code or share it publicly.

### 3. Add environment variables in Vercel
Open Vercel → your Sports OMS project → Settings → Environment Variables. Add these for Production:
- `VAPID_PUBLIC_KEY`: generated public key
- `VAPID_PRIVATE_KEY`: generated private key
- `VAPID_CLAIMS_EMAIL`: `mailto:your-admin-email@example.com`
- `CRON_SECRET`: a long random secret

Generate a random secret in PowerShell:
```powershell
-join ((1..64) | ForEach-Object { 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[(Get-Random -Maximum 62)] })
```
Use the exact same value for the GitHub secret below. Do not commit it.

### 4. Add GitHub Actions settings
Open GitHub repository → Settings → Secrets and variables → Actions.

Add repository variable:
- Name: `OMS_API_URL`
- Value: `https://YOUR-PRODUCTION-DOMAIN`

Add repository secret:
- Name: `OMS_CRON_SECRET`
- Value: the exact same value as Vercel `CRON_SECRET`

The workflow `.github/workflows/notification-jobs.yml` runs every five minutes. You can also run it manually from GitHub → Actions → Sports OMS scheduled notifications → Run workflow.

### 5. Update Neon
Make sure `DATABASE_URL` in your local `.env` points to the correct Neon database. Back up the database before applying a production migration. Then run:
```powershell
.\.venv\Scripts\Activate.ps1
alembic current
alembic upgrade head
alembic current
```
The new head is `0015`. Do not use `alembic stamp` to skip the migration.

### 6. Deploy the application
```powershell
git add .
git commit -m "Add smart push notifications and announcements"
git push origin main
```
Wait for the Vercel deployment to finish successfully.

### 7. Enable notifications on each phone
**Android:** Open the deployed site in Chrome, sign in, open Notifications and tap Enable push notifications. Allow the browser permission. For best reliability, install Sports OMS as a PWA from Chrome's menu.

**iPhone:** Open the site in Safari, use Share → Add to Home Screen, launch the installed Sports OMS icon, sign in, open Notifications and tap Enable push notifications. Allow the permission prompt. iOS Web Push requires the installed Home Screen web app.

**Desktop:** Open Sports OMS in a supported browser, sign in, open Notifications and enable push notifications.

Each member must enable notifications separately on each device. The app's in-app notification centre continues to work even when push is not enabled.

## First test
1. Sign in as a Core or Deputy Core account and publish a test announcement to selected individuals (your own account is a good first test).
2. Confirm it appears in the Notifications inbox and as a browser/mobile push on a subscribed device.
3. Create a test duty assigned to a subscribed account and confirm the immediate assignment push.
4. Run the GitHub Actions workflow manually and inspect its response. For a real reminder test, create a duty or task whose due/start time is within the next 5–20 minutes, then run the workflow. Test a venue request with a short response deadline to verify SLA escalation. The job is idempotent and will not resend a reminder already logged.
5. Test cancellation, reassignment and venue changes.

## Important limitations and operational notes
- This uses standards-based Web Push with VAPID, not Firebase Cloud Messaging. It supports modern desktop/Android browsers and installed Home Screen PWAs on supported iOS versions.
- Push delivery requires HTTPS and explicit browser permission.
- GitHub scheduled workflows can start later than the exact cron minute. For time-critical production operations, use a reliable external scheduler calling `POST /api/v1/internal/notification-jobs` with header `x-cron-secret: <CRON_SECRET>`.
- The VAPID private key and CRON secret must remain server-side.
- Scheduled announcements are sent when the scheduler next runs after their scheduled time.
- Read/unread status is tracked in the existing notification inbox. This implementation does not claim confirmed device-level delivery/read receipts from the push provider.

## Troubleshooting: server says VAPID is not configured
The API checks `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_CLAIMS_EMAIL` at runtime. If the UI reports missing variables:
1. Open the exact Vercel project that serves the API service.
2. Confirm all three variable names are spelled exactly and values are non-empty.
3. Ensure each variable includes the Production environment (Preview variables do not configure Production).
4. Redeploy after saving the variables. Existing deployments do not automatically receive newly added environment variables.
5. Sign out/in or refresh the deployed app and retry. The API diagnostics endpoint reports missing variable NAMES only; it never returns secret values.

## Delegated announcement permissions
Core and Deputy Core have full access. They can open Announcements → Announcement access hierarchy and grant another active member one or more permissions: department-wide publishing, vertical publishing, individual targeting, or Full announcement access. Full access includes all three publishing audiences and visibility of all announcement history. Permissions are checked on the backend. Revoke access removes the delegated permission row.

Individual recipient selection uses searchable checkboxes, a Select all shown action, and a clear selection action. The same responsive layout is used on desktop and mobile.
