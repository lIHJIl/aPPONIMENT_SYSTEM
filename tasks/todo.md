# Task Breakdown: Appointment Changes, Rescheduling & Pre-Travel Notifications

- [x] **Task 1: Add DB schema migrations & prototype mailer service**
  - **Acceptance:** `notifications` table, new `appointments` change/refund columns, and `settings.reschedulingFeePercent` (default `10`) are created on server startup; `nodemailer` is installed and `server/services/mailer.js` sends via Ethereal or logs cleanly to console if offline.
  - **Verify:** Start `npm run server` and confirm zero SQLite errors and clean startup.
  - **Files:** `server/package.json`, `server/db.js`, `server/services/mailer.js`

- [x] **Task 2: Implement notification endpoints & staff reschedule/cancel API**
  - **Acceptance:** `GET/PUT /api/notifications` (auth-scoped) work; `PUT /api/appointments/:id/reschedule` (admin path) validates slot availability, sets `previous_date`, `change_status = 'pending_patient_response'`, `is_urgent` (≤2h or same-day), creates notification, and triggers email; `PUT /api/appointments/:id/status` requires auth and notifies patient when admin cancels a confirmed appointment.
  - **Verify:** Test via `Invoke-RestMethod` / curl against local server; confirm DB rows and console email preview URL.
  - **Files:** `server/index.js`

- [x] **Task 3: Implement patient acknowledgment, patient-cancel refund request & 24h self-reschedule API**
  - **Acceptance:** `POST /api/appointments/:id/acknowledge` and `POST /api/appointments/:id/patient-cancel` (sets `refund_status = 'requested'` if paid) enforce patient ownership; patient `PUT /api/appointments/:id/reschedule` enforces server-side 24h check (free if >24h; creates `slot_holds` + returns `requiresFee: true` with 10% of doctor's `consultation_fee` if ≤24h); Stripe `reschedule_fee` PaymentIntent + webhook/verify moves the slot on payment success.
  - **Verify:** Test >24h free reschedule, ≤24h fee calculation + PaymentIntent creation, and cross-user 403 rejection.
  - **Files:** `server/index.js`

- [x] **Task 4: Add notifications state, unread badge & NotificationBell UI**
  - **Acceptance:** `AppContext` fetches and polls `notifications` for logged-in users and exposes `markNotificationRead`, `acknowledgeAppointment`, and `rescheduleAppointment`; `Sidebar` shows unread count badge and opens `NotificationBell` list with urgent indicators.
  - **Verify:** `npm run lint` passes with 0 warnings.
  - **Files:** `src/context/AppContext.jsx`, `src/components/UI/NotificationBell.jsx`, `src/components/Layout/Sidebar.jsx`

- [x] **Task 5: Update Appointments, Dashboard, PaymentPage & AdminPanel UIs**
  - **Acceptance:** Staff can reschedule confirmed appointments, see **Unacknowledged** (with patient `phone`) and **Refund Requested** badges; patients see urgent pre-travel banner on `Dashboard`/`Appointments` with **Accept New Time** / **Acknowledge** and **Cancel**, can self-reschedule (>24h free, ≤24h routed to `PaymentPage` for 10% Stripe fee); `AdminPanel` lets admin configure `reschedulingFeePercent`.
  - **Verify:** `npm run lint` and `npm run build` pass with 0 errors.
  - **Files:** `src/pages/Appointments.jsx`, `src/pages/Dashboard.jsx`, `src/pages/PaymentPage.jsx`, `src/pages/AdminPanel.jsx`
