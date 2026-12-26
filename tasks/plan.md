# Implementation Plan: Appointment Changes, Rescheduling & Pre-Travel Notifications

> **Spec:** [spec/SPEC-appointment-changes.md](file:///e:/Folders/codes/aPPONIMENT_SYSTEM/spec/SPEC-appointment-changes.md)

---

## 1. Major Components & Dependencies

1. **Database & Mailer Foundation (`server/db.js`, `server/services/mailer.js`)**
   - Add `notifications` table (`id`, `user_id`, `appointment_id`, `type`, `title`, `message`, `is_urgent`, `is_read`, `created_at`).
   - Add appointment change-tracking columns via safe `ALTER TABLE` migrations: `previous_date`, `change_status` (`none` | `pending_patient_response` | `acknowledged`), `change_reason`, `changed_by` (`admin` | `patient`), `is_urgent`, `acknowledged_at`, `refund_status` (`none` | `requested` | `refunded`).
   - Add `reschedulingFeePercent` (default `10`) to `settings`.
   - Install `nodemailer` in `server/` and create `server/services/mailer.js` (Ethereal test account + console fallback, zero SMTP config).

2. **Backend API & Stripe 24h Reschedule Fee (`server/index.js`)**
   - **Notifications API:** `GET /api/notifications`, `PUT /api/notifications/:id/read`, `PUT /api/notifications/read-all` (all `requireAuth`, scoped to `req.user.id`).
   - **Staff Reschedule / Cancel:**
     - `PUT /api/appointments/:id/reschedule` (handles both admin and patient):
       - *Admin:* Validates new slot availability, updates `date` & `previous_date`, sets `change_status = 'pending_patient_response'`, `is_urgent` (within 2h or same-day), creates notification + sends email.
       - *Patient:* Verifies ownership, computes 24-hour window server-side from current `appointment.date`. If > 24h, moves slot immediately for free + notifies. If ≤ 24h, creates a `slot_holds` hold for `newDate` (or stores `pending_reschedule_date` on `slot_holds` / metadata) and returns `{ requiresFee: true, feeAmount, feePercent }` so the client initiates Stripe checkout.
     - `PUT /api/appointments/:id/status` (add `requireAuth` + ownership/admin check): when admin cancels a confirmed appointment, sets `booking_status = 'cancelled'`, `is_urgent`, creates notification + sends email.
   - **Patient Response:**
     - `POST /api/appointments/:id/acknowledge` (`requireAuth`, patient owner): sets `change_status = 'acknowledged'`, `acknowledged_at = now`, marks related notifications read.
     - `POST /api/appointments/:id/patient-cancel` (`requireAuth`, patient owner): cancels appointment (`status = 'Cancelled'`, `booking_status = 'cancelled'`), sets `refund_status = 'requested'` if `amount_paid > 0`, marks change acknowledged.
   - **Stripe Reschedule Fee Payment:**
     - Extend `/api/payments/create-intent` (or add `/api/payments/create-reschedule-intent`) for `payment_type = 'reschedule_fee'` using `10%` (`settings.reschedulingFeePercent`) of doctor's `consultation_fee`.
     - On Stripe webhook / verify-intent success for `reschedule_fee`, move `appointment.date` to the held `newDate`, clear hold, update `amount_paid` (or record fee payment separately without breaking `consultation_fee` balance), and send confirmation notification/email.
   - **Settings API:** Expose & allow updating `reschedulingFeePercent` in `/api/settings`.

3. **Frontend State & Notification UI (`src/context/AppContext.jsx`, `src/components/UI/NotificationBell.jsx`, `src/components/Layout/Sidebar.jsx`)**
   - Add `notifications` + `unreadCount` to `AppContext` (fetched on login + polled every 30s).
   - Add `NotificationBell` popover/drawer in `Sidebar` with unread badge, urgent styling, and mark-as-read actions.

4. **Frontend Appointment & Dashboard Flows (`src/pages/Appointments.jsx`, `src/pages/Dashboard.jsx`, `src/pages/AdminPanel.jsx`, `src/pages/PaymentPage.jsx`)**
   - **Staff UI (`Appointments.jsx`):** Add **Reschedule** modal (reusing slot grid logic) + reason input; show **Unacknowledged** badge (red if `is_urgent`) with patient `phone` fallback; show **Refund Requested** badge.
   - **Patient UI (`Dashboard.jsx` & `Appointments.jsx`):** Show urgent pre-travel alert banner for `pending_patient_response` with **Accept New Time** / **Acknowledge** and **Cancel (Request Refund)** buttons; add **Reschedule** button on confirmed appointments showing whether it's free (> 24h) or requires the 10% fee (≤ 24h).
   - **Payment UI (`PaymentPage.jsx`):** Support `reschedule_fee` mode (passing `appointmentId`, `newDate`, `feeAmount`) to pay the 10% fee via Stripe and return to Appointments.
   - **Admin Settings (`AdminPanel.jsx`):** Add input for `reschedulingFeePercent` (default `10%`).

---

## 2. Implementation Order & Parallelism

- **Sequential Core:** Step 1 (DB + Mailer) → Step 2 (Backend API) → Step 3 (AppContext + Notification UI) → Step 4 (Page UIs).
- **Parallelizable within Step 4:** `AdminPanel.jsx` (fee % setting) and `Dashboard.jsx` (urgent banner) can be updated independently once `AppContext` exposes notifications and settings.

---

## 3. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| **Slot race condition during ≤24h reschedule fee payment** | Create a 10-minute `slot_holds` entry for the target `newDate` before Stripe checkout, and check `slot_holds` + `appointments` in slot availability queries. |
| **Client spoofing the 24h free window** | Always compute `(new Date(appointment.date) - Date.now()) <= 24 * 60 * 60 * 1000` on the server from the DB row, never from client input. |
| **Prototype offline without internet for Ethereal** | `mailer.js` caches the Ethereal transporter once and wraps `createTestAccount` / `sendMail` in `try/catch`, falling back to structured console logging so API calls never fail because of email. |
| **Existing `appointments` date string format mismatch** | Inspect and use the exact `YYYY-MM-DD HH:mm` / ISO format already stored by `Appointments.jsx` when parsing 2h/24h windows. |

---

## 4. Verification Checkpoints

1. **After Backend (Steps 1–2):** Start server, verify SQLite migrations succeed without errors, and test admin reschedule, urgent flag, patient acknowledge, patient >24h free reschedule, and ≤24h fee calculation via HTTP requests.
2. **After Frontend (Steps 3–4):** Run `npm run lint` (0 warnings) and `npm run build` (clean build), then verify end-to-end flows in the app.
