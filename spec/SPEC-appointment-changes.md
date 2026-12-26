# Spec: Appointment Changes, Rescheduling & Pre-Travel Notifications — V1

## Objective
Ensure patients with a confirmed appointment are notified before travelling whenever clinic staff reschedule or cancel their appointment, allow patients to acknowledge/accept or cancel (with refund eligibility), give staff visibility into unacknowledged urgent changes, and allow patients to self-reschedule their own confirmed appointments (free if > 24 hours before the current appointment, or with a Stripe rescheduling fee if within 24 hours).

### User Stories & Core Flows
1. **Staff/Admin Reschedule or Cancel (Confirmed Appointment):**
   - Admin/staff can reschedule a confirmed appointment to a new available date/time (or cancel it) with an optional reason/note.
   - Changing a confirmed appointment immediately:
     - Updates the appointment record (`date`, `previous_date`, `change_status = 'pending_patient_response'`, `acknowledged_at = NULL`, `change_reason`, `changed_by = 'admin'`).
     - Marks the change as **Urgent** (`is_urgent = 1`) if the previous appointment time is within **2 hours** or on the **same calendar day** as the change.
     - Inserts an in-app notification row for the patient.
     - Dispatches an email to the patient's `email` on file (with `[URGENT]` in the subject when `is_urgent = 1`).
2. **Patient Pre-Travel Alert & Response:**
   - Logged-in patients see an unread badge in the sidebar, an in-app notification drawer/list, and a prominent banner on Dashboard/Appointments for any unacknowledged change.
   - For a **rescheduled** appointment, the patient can click **Accept New Time** (sets `change_status = 'acknowledged'`, `acknowledged_at = now`) or **Cancel Appointment** (marks `status = 'Cancelled'`, `booking_status = 'cancelled'`, and if paid, sets `refund_status = 'requested'` so admin can approve the refund).
   - For a **cancelled** appointment, the patient can click **Acknowledge** (and see refund status if they paid).
3. **Staff Unacknowledged Visibility:**
   - On the staff Appointments table / Dashboard, appointments with `change_status = 'pending_patient_response'` display an **Unacknowledged** badge (highlighted red if `is_urgent = 1`) alongside the patient's `phone` number so staff can call them if they haven't seen the alert before travelling.
4. **Patient Self-Reschedule (24-Hour Fee Rule):**
   - Patients can click **Reschedule** on their own confirmed (`booking_status = 'confirmed'`, `status = 'Pending'`) appointment and pick an open slot.
   - **> 24 hours** before the current appointment time: reschedules immediately at **no fee** (updates `date`, logs change, sends confirmation email + in-app notification).
   - **≤ 24 hours** before the current appointment time: creates a temporary slot hold (`slot_holds`, 10-min TTL) for the new slot and routes the patient to pay the **rescheduling fee** (**10% of the doctor's consultation fee**, configurable via `settings.reschedulingFeePercent`, default `10`) via Stripe PaymentIntent (`payment_type = 'reschedule_fee'`). On payment confirmation (webhook or verify endpoint), the appointment moves to the new `date` and releases the old slot.

## Tech Stack
- **Frontend:** React 19.2, React Router 7.10, Vite 7.2, `@stripe/react-stripe-js` 6.1, `date-fns` 4.1, `lucide-react` 0.556, Vanilla CSS (HSL design tokens)
- **Backend:** Node.js (≥ 18), Express 4.18, SQLite3 5.1 (`sqlite3`), Stripe Node SDK 22.0, `jsonwebtoken` 9.0, `nodemailer` (to be added for email delivery)
- **Auth & Security:** JWT (`requireAuth`, `requireAdmin`), `helmet`, `cors`, `express-rate-limit`

## Commands
```bash
# Run frontend + backend concurrently
npm run all

# Run frontend only
npm run dev

# Run backend only
npm run server

# Build frontend production bundle
npm run build

# Lint frontend
npm run lint
```

## Project Structure
```text
server/
  db.js              → SQLite schema, ALTER TABLE migrations, settings defaults
  index.js           → REST API routes, Stripe webhook, slot hold cleanup
  services/
    mailer.js        → (new) Nodemailer transport (SMTP from .env, Ethereal/console fallback in dev)
src/
  context/
    AppContext.jsx   → Global state + authFetch + notification state/polling
  components/
    Layout/
      Sidebar.jsx    → Unread notification badge + link/toggle
    UI/
      NotificationBell.jsx → (new) In-app notification panel & urgent banner
  pages/
    Appointments.jsx → Staff reschedule/cancel, Unacknowledged badge, Patient reschedule/accept/cancel
    Dashboard.jsx    → Urgent change banner for patients; unacknowledged count for staff
    AdminPanel.jsx   → Rescheduling fee % setting (reschedulingFeePercent, default 10%)
    PaymentPage.jsx  → (or dedicated ReschedulePaymentPage) Stripe payment for ≤24h rescheduling fee
```

## Code Style
- CommonJS (`require` / `module.exports`) in `server/`; ES modules (`import` / `export`) in `src/`.
- Parameterized SQLite queries (`?` placeholders) — never interpolate user input into SQL strings.
- Reuse `authFetch`, `Modal`, and `useToast` from `src/` rather than duplicating fetch or UI patterns.
- Example backend route pattern:
```js
app.put('/api/appointments/:id/reschedule', requireAuth, async (req, res) => {
    const { newDate, reason } = req.body;
    if (!newDate) return res.status(400).json({ error: 'newDate is required' });
    // Validate slot availability, compute 24h fee rule if patient, update DB, notify
});
```

## Testing Strategy
- **Static & Build Verification:** `npm run lint` (0 warnings) and `npm run build` after frontend changes.
- **API & Flow Verification:** Node integration test script or `curl`/HTTP checks against local `server/index.js` covering:
  1. Admin reschedules confirmed appointment → `change_status = 'pending_patient_response'`, `is_urgent` set accurately, `notifications` row created, email dispatched/logged.
  2. Patient acknowledges or cancels → `acknowledged_at` updated, staff view reflects acknowledged state.
  3. Patient self-reschedules > 24h out → free immediate move, old slot freed.
  4. Patient self-reschedules ≤ 24h out → requires Stripe `reschedule_fee` PaymentIntent before moving slot.
  5. Unauthorized/cross-patient access to reschedule/notifications returns `401`/`403`.

## Boundaries
- **Always:**
  - Require `requireAuth` on all appointment status, reschedule, cancel, and notification endpoints.
  - Verify ownership (`patientId === req.user.id` or `req.user.role === 'admin'`) before mutating or reading notifications/appointments.
  - Keep existing `pending_payment` booking flow and Stripe webhook idempotency intact.
  - Preserve existing comments and docstrings unrelated to this change.
- **Ask First:**
  - Adding any npm dependency other than `nodemailer`.
  - Changing existing `appointments` columns' semantics or breaking existing API response shapes.
- **Never:**
  - Commit `.env` files, real SMTP credentials, or Stripe secret keys.
  - Delete or overwrite `server/clinic.db` data.
  - Bypass Stripe signature verification or 24-hour fee checks on the server (always compute the 24-hour window server-side from the stored appointment `date`, never trust client-supplied fee flags).

## Success Criteria
1. **Database:** `notifications` table exists; `appointments` has `previous_date`, `change_status`, `change_reason`, `changed_by`, `is_urgent`, `acknowledged_at`, `refund_status`; `settings` has `reschedulingFeePercent` (default `10`).
2. **Staff Reschedule/Cancel:** Admin can reschedule or cancel a confirmed appointment from the UI; backend validates slot availability, sets `is_urgent` when within 2 hours / same-day, creates a `notifications` row, and sends an email (or logs Ethereal preview URL in dev).
3. **Patient Alert & Response:** Patient sees an unread notification badge + urgent banner, can click **Accept New Time** / **Acknowledge** or **Cancel** (marking `refund_status = 'requested'` if paid), and staff immediately see the updated acknowledgment and refund-request status.
4. **Patient Self-Reschedule:** Patient can pick a new open slot; > 24h before appointment updates immediately for free; ≤ 24h before appointment requires paying `10%` of the doctor's `consultation_fee` (`reschedulingFeePercent`) via Stripe before the slot is moved.
5. **Security & Quality:** `npm run lint` and `npm run build` pass with 0 errors, and server-side ownership + 24h fee checks are enforced.

## Out of Scope (Deferred to V2)
- SMS / WhatsApp notifications (Twilio / Meta Cloud API).
- Browser Web Push / native mobile push notifications.
- Automatic bulk-rescheduling when clinic working hours or break times are edited in `AdminPanel`.
- Automatic Stripe refund execution on patient-initiated cancellation after staff reschedule (V1 flags refund eligibility for admin action via existing `/api/admin/payments/:id/refund`, or can be automated in V2).

## Email Delivery (Prototype Mode)
- No SMTP credentials required. `server/services/mailer.js` uses `nodemailer` Ethereal test accounts (printing a clickable preview URL in the server console) with a graceful fallback to structured console logging if offline.

## Open Questions
None — all requirements resolved.
