# PROJECT_CONTEXT.md

> **Last updated:** 2026-05-12  
> **Purpose:** Single-source-of-truth for AI agents and developers working on this codebase.

---

## 1. Project Overview

**MediCare** is a full-stack clinic appointment management system that allows patients to sign up, book time-slot-based appointments with doctors, and pay consultation fees (full or partial) via Stripe. Admin/staff users manage doctors, patients, clinic schedules, and can issue refunds — all through a responsive React dashboard.

- **Problem it solves:** Replaces manual clinic scheduling and cash-only payments with a digital, real-time booking and payment workflow.
- **Intended users:** Two roles — **Patients** (self-service booking & payment) and **Admin/Staff** (clinic operations, doctor management, refunds).
- **Deployment model:** Single-server monorepo — a Vite-powered React SPA communicates with a co-located Express API backed by a local SQLite file database.

---

## 2. Tech Stack

### Frontend

| Technology | Version | Purpose |
|---|---|---|
| React | 19.2 | UI component library |
| React Router | 7.10 (v7) | Client-side routing & protected routes |
| Vite | 7.2 | Dev server, bundler, HMR |
| Stripe React SDK | `@stripe/react-stripe-js` 6.1, `@stripe/stripe-js` 9.1 | Embedded payment card element |
| date-fns | 4.1 | Date formatting & interval logic |
| lucide-react | 0.556 | Icon library (SVG icons as React components) |
| uuid | 13.0 | Client-side UUID generation |
| Vanilla CSS | — | Design system with HSL tokens, dark mode, glassmorphism, animations |

### Backend

| Technology | Version | Purpose |
|---|---|---|
| Node.js | ≥ 18 | Runtime |
| Express | 4.18 | HTTP framework, routing, middleware |
| SQLite3 | 5.1 (via `sqlite3` npm) | Embedded relational database |
| Stripe Node SDK | 22.0 | PaymentIntent creation, refunds, webhook verification |
| jsonwebtoken | 9.0 | JWT signing & verification |
| helmet | 8.1 | Security HTTP headers |
| cors | 2.8 | Cross-origin request policy |
| express-rate-limit | 8.3 | Rate limiting on payment endpoints |
| morgan | 1.10 | HTTP request logging |
| dotenv | 17.4 | `.env` file loading |
| Nodemailer | 7.x | Prototype appointment-change & urgent pre-travel email alerts (Ethereal/console fallback) |
| crypto (built-in) | — | `scrypt` password hashing |

### Dev Tooling

| Tool | Purpose |
|---|---|
| concurrently | Run frontend + backend dev servers with one command (`npm run all`) |
| nodemon | Auto-restart backend on file changes |
| ESLint 9 + react-hooks + react-refresh plugins | Linting |

### External Services

| Service | Usage |
|---|---|
| **Stripe** (PaymentIntents API + Webhooks) | Processes card payments in INR; confirms bookings via webhook events |

---

## 3. Project Structure

```
aPPONIMENT_SYSTEM/
│
├── index.html                  # Vite HTML entry point; global error overlay script
├── package.json                # Frontend deps, scripts (dev/build/all/server)
├── vite.config.js              # Vite config — React plugin, defaults
├── eslint.config.js            # ESLint flat config (React hooks + refresh)
├── .env                        # Frontend env vars (VITE_STRIPE_PUBLISHABLE_KEY, VITE_API_BASE_URL)
├── .env.example                # Committed template for frontend .env
├── .gitignore                  # Excludes .env, *.db, node_modules, dist, logs, IDE files
├── .gitattributes              # Git line-ending config
├── LICENSE.txt                 # MIT license
├── README.md                   # Setup guide, feature list, tech stack, deployment notes
│
├── public/
│   ├── favicon.svg             # Browser tab icon
│   └── vite.svg                # Vite logo asset
│
├── src/                        # ── FRONTEND (React 19 SPA) ──
│   ├── main.jsx                # App bootstrap — StrictMode, ErrorBoundary, Stripe <Elements> provider
│   ├── App.jsx                 # Router setup — all routes, lazy-loaded pages, ProtectedRoute guards
│   ├── index.css               # Global design system — CSS variables, dark mode, layout, animations (1050+ lines)
│   │
│   ├── context/
│   │   └── AppContext.jsx      # Global state (useReducer) + async dispatch wrapper + JWT auth + theme toggle
│   │
│   ├── hooks/
│   │   └── useApi.js           # Generic fetch hook with AbortController, loading/error states
│   │
│   ├── components/
│   │   ├── ErrorBoundary.jsx   # React class-based error boundary — catches render crashes
│   │   ├── Auth/               # (empty — auth logic lives in Home.jsx and AppContext)
│   │   ├── Layout/
│   │   │   ├── MainLayout.jsx  # Sidebar + <Outlet> wrapper; mobile hamburger header
│   │   │   ├── Sidebar.jsx     # Navigation links (role-filtered), theme toggle, logout, ClinicClock
│   │   │   └── ProtectedRoute.jsx  # Role-based route guard — redirects to "/" if unauthorized
│   │   └── UI/
│   │       ├── Toast.jsx       # Toast notification system (context provider + portal rendering)
│   │       ├── Modal.jsx       # Reusable portal-based modal with backdrop blur
│   │       ├── ClinicClock.jsx # Live clock in sidebar — shows OPEN/CLOSED/ON BREAK status
│   │       ├── NotificationBell.jsx # In-app notification modal & unread badge for patients
│   │       └── SlotHoldTimer.jsx   # Countdown timer for 10-min payment window
│   │
│   ├── pages/
│   │   ├── Home.jsx            # Landing page — login/signup forms, MystifyCanvas animation, feature cards
│   │   ├── Dashboard.jsx       # Role-split dashboard (PatientDashboard vs StaffDashboard)
│   │   ├── Appointments.jsx    # Appointment list table + booking modal with time-slot grid
│   │   ├── Doctors.jsx         # Doctor cards grid + add/edit/delete modal (admin only for CRUD)
│   │   ├── Patients.jsx        # Patient cards grid + add/edit/delete modal (admin-only list view)
│   │   ├── AdminPanel.jsx      # Clinic settings form + change admin password
│   │   ├── PaymentPage.jsx     # Stripe card payment — full or partial (deposit ≥ 20%)
│   │   ├── PayRemainderPage.jsx    # Pay outstanding balance on a partially-paid appointment
│   │   └── BookingConfirmedPage.jsx # Post-payment confirmation screen with summary
│   │
│   └── assets/
│       └── react.svg           # React logo (unused decorative asset)
│
├── server/                     # ── BACKEND (Express + SQLite) ──
│   ├── index.js                # All API routes, middleware stack, webhook handler, slot cleanup cron
│   ├── db.js                   # SQLite connection, schema creation, migrations, default seed data
│   ├── services/
│   │   └── mailer.js           # Prototype Nodemailer service (Ethereal preview URL + console fallback)
│   └── tests/
│       └── api.test.js         # Integration & security tests (`npm test`)
│   ├── package.json            # Backend deps (express, stripe, sqlite3, helmet, jwt, etc.)
│   ├── nodemon.json            # Nodemon config — ignores clinic.db changes
│   ├── .env                    # Backend secrets (STRIPE keys, JWT_SECRET, PORT, DB_PATH)
│   ├── .env.example            # Committed template for backend .env
│   └── clinic.db               # SQLite database file (auto-created on first run, gitignored)
│
└── dist/                       # Production build output (gitignored)
```

### File-by-File Summary

| File | What it does |
|---|---|
| `src/main.jsx` | Mounts React app inside `<StrictMode>`, wraps with `ErrorBoundary` and Stripe `<Elements>` provider. Gracefully handles missing Stripe key. |
| `src/App.jsx` | Defines all routes with `react-router-dom`. Pages are **lazy-loaded** via `React.lazy()`. Wraps app in `AppProvider` → `ToastProvider` → `Router`. |
| `src/index.css` | **1050-line design system**: HSL color tokens (light + dark), spacing scale, shadows, glassmorphism, `.card`/`.btn` utilities, responsive grid, sidebar layout, 10 micro-animations, home page scoped styles, `prefers-reduced-motion` support. |
| `src/context/AppContext.jsx` | Central state store using `useReducer`. Manages: doctors, patients, appointments, clinicSettings. Provides `asyncDispatch` (wraps every action in a fetch call to the API). Handles JWT token, dark mode, login/logout, and `authFetch` helper. |
| `src/hooks/useApi.js` | Lightweight `useApi(url)` hook — returns `{ data, loading, error, refetch }`. Uses `AbortController` for cleanup. |
| `src/pages/Home.jsx` | Public landing page. Contains **MystifyCanvas** (animated bouncing polygon screensaver), login/signup form for patients, admin password login. Calls `/api/login/patient` and `/api/admin/verify`. |
| `src/pages/Dashboard.jsx` | Renders `PatientDashboard` or `StaffDashboard` based on `userRole`. Patient view: next appointment, quick actions. Staff view: stat cards (counts), today's schedule table. |
| `src/pages/Appointments.jsx` | Table of appointments (filtered by patient for patient role). Booking modal with dynamic **time-slot grid** that respects working hours, break times, slot duration, and existing bookings. After booking → redirects to `PaymentPage`. |
| `src/pages/PaymentPage.jsx` | Stripe `<CardElement>` checkout. Options: pay full fee or partial deposit (≥ 20%). Shows `SlotHoldTimer` (10 min). Calls `/api/payments/create-intent`, then `stripe.confirmCardPayment()`. On success → navigates to `BookingConfirmedPage`. |
| `src/pages/PayRemainderPage.jsx` | For partially-paid appointments. Fetches balance due, presents Stripe card form, calls `/api/payments/pay-remainder`. |
| `server/index.js` | **Single-file Express server** (567 lines). Contains: Helmet/CORS/Morgan middleware, JWT auth middleware (`requireAuth`, `requireAdmin`), all REST routes (doctors, patients, appointments, payments, settings, admin), Stripe webhook handler, and a 5-minute `setInterval` cron for expired slot cleanup. |
| `server/db.js` | Opens SQLite connection, creates tables (`doctors`, `patients`, `appointments`, `settings`, `payments`, `slot_holds`), runs column migrations via `ALTER TABLE ADD COLUMN` (silently ignores if exists), creates indexes, seeds default settings row. |

---

## 4. Core Features & Modules

### 4.1 Authentication & Authorization

| Aspect | Detail |
|---|---|
| **Files** | `src/pages/Home.jsx`, `src/context/AppContext.jsx`, `server/index.js` (lines 21–36, 210–238, 512–551) |
| **What it does** | Patient login (email/phone + password), patient signup, admin password-only login. Issues JWT tokens stored in `localStorage`. |
| **Key logic** | Passwords hashed with Node.js `crypto.scrypt` (salt:hash format). JWTs expire in 7 days (patient) or 1 day (admin). Two middleware guards: `requireAuth` (verifies JWT) and `requireAdmin` (checks `role === 'admin'` in token payload). |
| **Auth flow** | Patient login → `POST /api/login/patient` → returns `{ user, token }` → stored via `AppContext.login()`. Admin → `POST /api/admin/verify` → returns `{ token }`. |
| **Frontend guard** | `ProtectedRoute` component checks `userRole` from context against `allowedRoles` prop; redirects to `/` if unauthorized. |

### 4.2 Doctor Management

| Aspect | Detail |
|---|---|
| **Files** | `src/pages/Doctors.jsx`, `server/index.js` (lines 116–158) |
| **What it does** | View all doctors (both roles). Admin can add, edit, and delete doctors via modal forms. |
| **Key logic** | Each doctor has a `consultation_fee` (defaults to ₹50). Deleting a doctor cascade-deletes their appointments in the backend. |
| **CRUD** | `GET /api/doctors`, `POST /api/doctors` (admin), `PUT /api/doctors/:id` (admin), `DELETE /api/doctors/:id` (admin). |

### 4.3 Patient Management

| Aspect | Detail |
|---|---|
| **Files** | `src/pages/Patients.jsx`, `server/index.js` (lines 160–208) |
| **What it does** | Admin sees full patient list with cards. Patients see a privacy notice. Both can add patients. Admin can edit/delete. |
| **Key logic** | Passwords never returned in GET responses (stripped server-side). Deleting a patient cascade-deletes their appointments. If no password provided during creation, defaults to `'password123'`. |

### 4.4 Appointment Booking

| Aspect | Detail |
|---|---|
| **Files** | `src/pages/Appointments.jsx`, `server/index.js` (lines 237–299) |
| **What it does** | Patients select a doctor, pick a date, then choose from a **time-slot grid** generated from clinic settings. Booking creates the appointment + a 10-minute slot hold. |
| **Key logic** | Slot grid is computed client-side using `workingHoursStart/End`, `breakStart/End`, and `slotDuration` from settings. Server uses `BEGIN IMMEDIATE` transaction to prevent double-booking the same doctor+time. New appointments start as `status: 'Pending'`, `booking_status: 'pending_payment'`, `payment_status: 'unpaid'`. After booking → user is redirected to `/payment/:id`. |
| **Conflict detection** | Client-side: checks overlap within `slotDuration` minutes. Server-side: queries for existing non-cancelled appointment at same doctor+date inside a transaction. |

### 4.5 Stripe Payment Flow

| Aspect | Detail |
|---|---|
| **Files** | `src/pages/PaymentPage.jsx`, `src/pages/PayRemainderPage.jsx`, `src/pages/BookingConfirmedPage.jsx`, `src/components/UI/SlotHoldTimer.jsx`, `server/index.js` (lines 301–410, 46–90) |
| **What it does** | After booking, patient has 10 minutes to pay via Stripe. Two options: **full payment** or **partial deposit** (minimum 20% of fee). Partially-paid appointments can later be completed via the "Pay Remainder" page. |
| **Payment flow** | 1) Frontend calls `POST /api/payments/create-intent` with amount → 2) Server creates Stripe `PaymentIntent` + records in `payments` table → 3) Returns `client_secret` → 4) Frontend calls `stripe.confirmCardPayment()` with `<CardElement>` → 5) Stripe webhook (`POST /api/payments/webhook`) fires `payment_intent.succeeded` → 6) Server updates `payments.status`, `appointments.amount_paid`, `appointments.payment_status`, `appointments.booking_status`, and deletes the slot hold. |
| **Currency** | All payments in **INR** (Indian Rupees). Amounts stored in rupees (float), sent to Stripe in **paisa** (cents × 100). |
| **Slot hold** | Created in `slot_holds` table with 10-minute expiry. `SlotHoldTimer` component shows countdown. If expired, payment is blocked (HTTP 410). A server-side `setInterval` (every 5 min) cleans up expired holds and marks appointments as `cancelled`. |

### 4.6 Refund System

| Aspect | Detail |
|---|---|
| **Files** | `src/pages/Appointments.jsx` (handleRefund), `server/index.js` (lines 423–455) |
| **What it does** | Admin can refund the most recent successful payment on any appointment. |
| **Key logic** | Calls `POST /api/admin/payments/:id/refund` → server calls `stripe.refunds.create()` → updates `payments.status = 'refunded'` → recalculates `appointments.amount_paid` and `payment_status`. |

### 4.7 Clinic Settings & Admin Panel

| Aspect | Detail |
|---|---|
| **Files** | `src/pages/AdminPanel.jsx`, `server/index.js` (lines 493–551) |
| **What it does** | Admin configures: clinic name, working hours (start/end), break hours (start/end), slot duration (15/20/30/45/60 min), default consultation fee. Also provides admin password change. |
| **Key logic** | Settings stored in a single-row `settings` table (`id = 1`, enforced by `CHECK` constraint). Password change calls `PUT /api/admin/password` and re-hashes with scrypt. |

### 4.8 Dashboard

| Aspect | Detail |
|---|---|
| **Files** | `src/pages/Dashboard.jsx` |
| **What it does** | Renders different views per role. **Patient**: personalized welcome, next upcoming appointment card, quick action buttons. **Staff/Admin**: stat cards (total doctors, patients, today's appointments), today's schedule table, quick action row. |

### 4.9 UI System & Theming

| Aspect | Detail |
|---|---|
| **Files** | `src/index.css`, `src/context/AppContext.jsx` (dark mode state), `src/components/Layout/Sidebar.jsx` (toggle button) |
| **What it does** | Full light/dark mode with CSS custom properties. Theme preference persisted in `localStorage('theme')`. Toggling adds/removes `.dark` class on `<html>`. |
| **Design tokens** | HSL-based palette: `--primary` (blue 217°), `--secondary` (purple 262°), `--accent` (rose 329°), `--success`, `--warning`, `--danger`. Spacing scale (`xs` → `xl`). Layered shadows. Glassmorphism variables. |
| **Animations** | 10 micro-animations: page fade-in, heartbeat logo pulse, staggered card entrance, input focus glow, nav underline slide, button press sink, table row hover, skeleton shimmer, toast slide-in. All disabled via `prefers-reduced-motion`. |

### 4.10 Landing Page (Home)

| Aspect | Detail |
|---|---|
| **Files** | `src/pages/Home.jsx`, `src/index.css` (lines 667–1052, `.home-*` scoped classes) |
| **What it does** | Public marketing page with: animated **MystifyCanvas** (bouncing polygon screensaver using `<canvas>`), hero section, stat pills, login/signup card with role toggle (Patient vs Admin), feature cards grid, footer. |
| **Key logic** | `MystifyCanvas` uses `requestAnimationFrame` loop, `ResizeObserver`, and draws polygon trails with fading alpha. Pauses when `document.hidden`. |

---

## 5. Data Flow & Architecture

### 5.1 High-Level Architecture

```
┌─────────────────────────────────────────────────────────┐
│                      BROWSER                            │
│                                                         │
│  React 19 SPA (Vite)                                    │
│  ┌──────────────┐  ┌──────────┐  ┌───────────────────┐  │
│  │  AppContext   │  │  Pages   │  │  Stripe Elements  │  │
│  │  (useReducer) │  │ (lazy)   │  │  (<CardElement>)  │  │
│  └──────┬───────┘  └────┬─────┘  └────────┬──────────┘  │
│         │               │                 │              │
│         └───── authFetch (JWT Bearer) ────┘              │
│                         │                                │
└─────────────────────────┼────────────────────────────────┘
                          │ HTTP (JSON)
                          ▼
┌─────────────────────────────────────────────────────────┐
│                EXPRESS SERVER (:3000)                    │
│                                                         │
│  Middleware: Helmet → Morgan → CORS → express.json      │
│  Auth: requireAuth (JWT) → requireAdmin (role check)    │
│                                                         │
│  ┌──────────┐  ┌────────────┐  ┌─────────────────────┐  │
│  │ REST API │  │  Stripe    │  │  Cron (setInterval) │  │
│  │ Routes   │  │  Webhook   │  │  Slot hold cleanup  │  │
│  └────┬─────┘  └──────┬─────┘  └──────────┬──────────┘  │
│       │               │                   │              │
│       └───────────────┼───────────────────┘              │
│                       │                                  │
│                 ┌─────▼─────┐                            │
│                 │  SQLite3  │                             │
│                 │ clinic.db │                             │
│                 └───────────┘                             │
└─────────────────────────────────────────────────────────┘
                          │
                          │ Stripe API (HTTPS)
                          ▼
                 ┌─────────────────┐
                 │  Stripe Servers │
                 │  (PaymentIntent │
                 │   + Webhooks)   │
                 └─────────────────┘
```

### 5.2 Request Flow: Booking an Appointment

```
Patient clicks "Confirm Appointment" in Appointments.jsx
  │
  ▼
AppContext.asyncDispatch({ type: 'ADD_APPOINTMENT', payload })
  │  ── POST /api/appointments (with JWT Bearer token)
  ▼
Server: requireAuth middleware validates JWT
  │
  ▼
Server: BEGIN IMMEDIATE transaction
  ├── Check no existing booking at same doctor + time
  ├── Fetch doctor's consultation_fee (fallback to settings.defaultConsultationFee)
  ├── INSERT appointment (status=Pending, booking_status=pending_payment)
  ├── INSERT slot_hold (expires in 10 minutes)
  └── COMMIT
  │
  ▼
Response: { id, doctorId, patientId, date, total_fee, ... }
  │
  ▼
Frontend navigates to /payment/:id → PaymentPage.jsx
  │
  ▼
Patient selects full/partial → form submit
  │  ── POST /api/payments/create-intent
  ▼
Server: creates Stripe PaymentIntent (amount in paisa, currency: inr)
  │  ── INSERT into payments table
  ▼
Response: { client_secret }
  │
  ▼
Frontend: stripe.confirmCardPayment(client_secret, { card })
  │
  ▼
Stripe processes card → fires webhook event
  │  ── POST /api/payments/webhook (raw body, signature verified)
  ▼
Server webhook handler:
  ├── UPDATE payments.status = 'succeeded'
  ├── UPDATE appointments.amount_paid, payment_status, booking_status = 'confirmed'
  └── DELETE slot_hold
```

### 5.3 Frontend State Management Pattern

The app uses a **Flux-like pattern** with `useReducer` + async dispatch wrapper:

```
User Action → Page Component → asyncDispatch(action)
                                    │
                          ┌─────────▼──────────┐
                          │  Switch on action   │
                          │  type → fetch()     │
                          │  to Express API     │
                          └─────────┬──────────┘
                                    │
                          ┌─────────▼──────────┐
                          │  On success:        │
                          │  dispatch() to      │
                          │  local reducer      │
                          │  (optimistic-ish)   │
                          └─────────┬──────────┘
                                    │
                          ┌─────────▼──────────┐
                          │  Reducer updates    │
                          │  state → React      │
                          │  re-renders UI      │
                          └────────────────────┘
```

- **State shape:** `{ doctors: [], patients: [], appointments: [], clinicSettings: {} }`
- **NOT optimistic:** Dispatch to reducer only happens after API confirms success.
- **Initial load:** `useEffect` in `AppProvider` fires `Promise.all` fetching all 4 endpoints on mount (and when `token` changes).

### 5.4 Design Patterns Used

| Pattern | Where | Description |
|---|---|---|
| **Flux / useReducer** | `AppContext.jsx` | Centralized state with action-based mutations |
| **Async Dispatch Wrapper** | `AppContext.jsx` → `asyncDispatch()` | Every reducer action is intercepted, executed as an API call first, then dispatched locally |
| **Provider Pattern** | `AppContext`, `ToastProvider` | React context providers wrap the app tree |
| **Protected Route** | `ProtectedRoute.jsx` | HOC-style guard checking role before rendering children |
| **Portal Pattern** | `Modal.jsx`, `Toast.jsx` | Rendered via `createPortal` to `document.body` |
| **Lazy Loading** | `App.jsx` | All 9 page components loaded via `React.lazy()` + `<Suspense>` |
| **Middleware Chain** | `server/index.js` | Express middleware stack: Helmet → Morgan → CORS → raw body (webhook) → JSON parser → routes |
| **Transaction-based writes** | `server/index.js` (appointments) | `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` for race-safe booking |
| **Webhook-driven confirmation** | `server/index.js` | Payment confirmation is driven by Stripe webhook events, not client-side success |
| **Cron-style cleanup** | `server/index.js` (line 480) | `setInterval` every 5 min deletes expired slot holds and cancels stale bookings |

---

## 6. Key Functions & Components

### 6.1 Backend — Critical Functions

| Function | File | Purpose | Inputs | Outputs |
|---|---|---|---|---|
| `hashPassword(password)` | `server/index.js:95` | Hashes a plaintext password with a random 16-byte salt using `crypto.scrypt` (64-byte key) | `string` password | `Promise<string>` in format `salt:derivedKeyHex` |
| `verifyPassword(password, hash)` | `server/index.js:105` | Splits stored hash on `:`, re-derives key from password+salt, compares | `string` password, `string` hash | `Promise<boolean>` |
| `requireAuth(req, res, next)` | `server/index.js:21` | Express middleware — extracts JWT from `Authorization: Bearer <token>`, verifies with `JWT_SECRET`, attaches decoded payload to `req.user` | Request with auth header | Calls `next()` or returns 401 |
| `requireAdmin(req, res, next)` | `server/index.js:33` | Express middleware — checks `req.user.role === 'admin'` | `req.user` set by `requireAuth` | Calls `next()` or returns 403 |
| `initDb()` | `server/db.js:14` | Creates all tables if not exist, runs `ALTER TABLE ADD COLUMN` migrations (silently ignores duplicates), creates indexes, seeds default settings row | None | Side-effect: tables ready in `clinic.db` |
| Webhook handler | `server/index.js:46` | Handles `payment_intent.succeeded` and `payment_intent.payment_failed` events from Stripe | Raw request body + `stripe-signature` header | Updates `payments`, `appointments`, deletes `slot_holds` |
| Slot cleanup cron | `server/index.js:480` | `setInterval` (5 min) — finds expired `slot_holds`, deletes them, marks associated `pending_payment` appointments as `cancelled` | None (timer-driven) | Side-effect: DB cleanup |

### 6.2 Frontend — Core Components

| Component | File | Purpose | Key Props / Inputs |
|---|---|---|---|
| `AppProvider` | `src/context/AppContext.jsx:74` | Root context provider. Holds all global state, auth, theme. Fetches initial data on mount. | `children` |
| `useApp()` | `src/context/AppContext.jsx:302` | Hook to access context — returns `{ state, dispatch, loading, darkMode, toggleTheme, userRole, login, logout, currentUser, token }` | None |
| `asyncDispatch(action)` | `src/context/AppContext.jsx:129` | Wraps every dispatch in an API call. Switches on `action.type` to determine endpoint/method. Dispatches to local reducer only on success. | `{ type: string, payload: any }` |
| `authFetch(url, options)` | `src/context/AppContext.jsx:80` | Wrapper around `fetch()` that auto-injects `Authorization: Bearer <token>` header | Same as `fetch()` |
| `ProtectedRoute` | `src/components/Layout/ProtectedRoute.jsx` | Checks `userRole` against `allowedRoles` array. Redirects to `/` if not authorized. | `allowedRoles: string[]`, `children` |
| `MainLayout` | `src/components/Layout/MainLayout.jsx` | Shell layout — renders `<Sidebar>` + `<Outlet>` for nested routes. Manages mobile menu state. | None |
| `Sidebar` | `src/components/Layout/Sidebar.jsx` | Navigation links (filtered by role), clinic clock, theme toggle, logout button. | `isOpen: boolean`, `onClose: () => void` |
| `Modal` | `src/components/UI/Modal.jsx` | Portal-rendered overlay with blur backdrop, close button, animation. | `isOpen`, `onClose`, `title`, `children` |
| `ToastProvider` / `useToast()` | `src/components/UI/Toast.jsx` | Context-based notification system. `addToast(message, type)` shows auto-dismissing (3s) toast. Types: `success`, `error`, `info`. | `message: string`, `type: string` |
| `ClinicClock` | `src/components/UI/ClinicClock.jsx` | Live updating clock (1s interval). Computes OPEN/CLOSED/ON BREAK by comparing current time against clinic working hours and break settings. | None (reads from `AppContext`) |
| `SlotHoldTimer` | `src/components/UI/SlotHoldTimer.jsx` | Countdown timer showing minutes:seconds until slot hold expires. Turns red under 2 min. Calls `onExpire` callback when done. | `expiresAt: string (ISO)`, `onExpire: () => void` |
| `ErrorBoundary` | `src/components/ErrorBoundary.jsx` | Class component — catches React render errors, shows fallback UI with "Try Again" button. | `children` |
| `MystifyCanvas` | `src/pages/Home.jsx:56` | Canvas-based animated screensaver — bouncing polygon trails with color palette cycling. Uses `requestAnimationFrame` + `ResizeObserver`. | None |
| `useApi(url)` | `src/hooks/useApi.js` | Generic data-fetching hook with `AbortController`. Returns `{ data, loading, error, refetch }`. | `url: string`, `options?: RequestInit` |

### 6.3 Frontend — Page Components

| Page | File | Route | Role Access | Primary Actions |
|---|---|---|---|---|
| `Home` | `src/pages/Home.jsx` | `/` | Public | Login (patient/admin), Signup (patient) |
| `Dashboard` | `src/pages/Dashboard.jsx` | `/dashboard` | admin, patient | View stats, next appointment, quick actions |
| `Appointments` | `src/pages/Appointments.jsx` | `/appointments` | admin, patient | List, book new (modal), change status, delete, refund |
| `Doctors` | `src/pages/Doctors.jsx` | `/doctors` | admin, patient | List cards; admin: add/edit/delete |
| `Patients` | `src/pages/Patients.jsx` | `/patients` | admin | List cards, add/edit/delete |
| `AdminPanel` | `src/pages/AdminPanel.jsx` | `/admin` | admin | Edit clinic settings, change admin password |
| `PaymentPage` | `src/pages/PaymentPage.jsx` | `/payment/:id` | patient | Stripe checkout (full or partial) |
| `PayRemainderPage` | `src/pages/PayRemainderPage.jsx` | `/pay-remainder/:id` | patient | Pay outstanding balance |
| `BookingConfirmedPage` | `src/pages/BookingConfirmedPage.jsx` | `/booking-confirmed/:id` | patient | Confirmation summary |

---

## 7. Configuration & Environment

### 7.1 Frontend Environment Variables (`/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_STRIPE_PUBLISHABLE_KEY` | No | *(empty)* | Stripe publishable key (`pk_test_...`). If empty or missing, Stripe Elements load as `null` — payment pages show errors gracefully. |
| `VITE_API_BASE_URL` | No | `http://localhost:3000/api` | Base URL for all API calls. Change for production deployments. |

### 7.2 Backend Environment Variables (`/server/.env`)

| Variable | Required | Default (in code) | Description |
|---|---|---|---|
| `PORT` | No | `3000` | Express server listen port |
| `JWT_SECRET` | **Yes** | `'aPPONIMENT_SYSTEM_SUPER_SECRET'` | Secret for signing/verifying JWTs. **Must be changed in production.** |
| `DB_PATH` | No | `./clinic.db` | Path to SQLite database file (relative to `/server`) |
| `FRONTEND_URL` | No | `http://localhost:5173` | Allowed CORS origin |
| `STRIPE_SECRET_KEY` | **Yes** | *(none)* | Stripe secret key (`sk_test_...`) for creating PaymentIntents and refunds |
| `STRIPE_WEBHOOK_SECRET` | **Yes** | *(none)* | Stripe webhook signing secret (`whsec_...`) for verifying webhook signatures |

### 7.3 Config Files

| File | Purpose |
|---|---|
| `vite.config.js` | Vite build config — only loads `@vitejs/plugin-react`. No custom aliases or proxy. |
| `eslint.config.js` | ESLint flat config — `js.configs.recommended` + `react-hooks` + `react-refresh`. Ignores `dist/`. Custom rule: unused vars OK if name starts with uppercase or `_`. |
| `server/nodemon.json` | Tells nodemon to ignore `clinic.db`, `clinic.db-journal`, `clinic.db-wal` to prevent restart loops. |
| `.gitignore` | Excludes: `.env` (keeps `.env.example`), `*.db`, `node_modules/`, `dist/`, logs, OS files, IDE files. Also excludes `package-lock.json`. |
| `.gitattributes` | Line-ending normalization (`* text=auto`). |

### 7.4 Setup Steps

```bash
# 1. Clone
git clone <repo-url> && cd aPPONIMENT_SYSTEM

# 2. Configure environment
cp .env.example .env                    # Frontend
cp server/.env.example server/.env      # Backend
# Edit both .env files with real Stripe keys and a strong JWT_SECRET

# 3. Install dependencies
npm install            # Frontend (project root)
cd server && npm install && cd ..   # Backend

# 4. Start both servers
npm run all            # Runs frontend (Vite :5173) + backend (Express :3000) concurrently

# 5. (Optional) Stripe webhook forwarding for local dev
stripe listen --forward-to http://localhost:3000/api/payments/webhook
# Copy the webhook secret into server/.env as STRIPE_WEBHOOK_SECRET
```

---

## 8. API & Interface Reference

### 8.1 REST API Endpoints

All endpoints are prefixed with `/api`. Base URL: `http://localhost:3000/api`.

#### Doctors

| Method | Endpoint | Auth | Description | Request Body | Response |
|---|---|---|---|---|---|
| `GET` | `/doctors` | None | List all doctors | — | `Doctor[]` |
| `POST` | `/doctors` | Admin | Create a doctor | `{ name, specialty, experience, image?, consultation_fee? }` | `Doctor` |
| `PUT` | `/doctors/:id` | Admin | Update a doctor | `{ name, specialty, experience, image?, consultation_fee? }` | `Doctor` |
| `DELETE` | `/doctors/:id` | Admin | Delete doctor + cascade appointments | — | `{ message: "Deleted" }` |

#### Patients

| Method | Endpoint | Auth | Description | Request Body | Response |
|---|---|---|---|---|---|
| `GET` | `/patients` | None | List all patients (passwords stripped) | — | `Patient[]` (no password field) |
| `POST` | `/patients` | None | Register a patient | `{ name, age, phone, history?, email, password? }` | `Patient` (no password) |
| `PUT` | `/patients/:id` | None | Update patient info | `{ name, age, phone, history?, email }` | `Patient` |
| `DELETE` | `/patients/:id` | Admin | Delete patient + cascade appointments | — | `{ message: "Deleted" }` |

#### Authentication

| Method | Endpoint | Auth | Description | Request Body | Response |
|---|---|---|---|---|---|
| `POST` | `/login/patient` | None | Patient login (email or phone) | `{ email, password }` | `{ success, user, token }` |
| `POST` | `/admin/verify` | None | Admin password login | `{ password }` | `{ success, token }` |
| `PUT` | `/admin/password` | Admin | Change admin password | `{ newPassword }` | `{ success: true }` |

#### Appointments

| Method | Endpoint | Auth | Description | Request Body | Response |
|---|---|---|---|---|---|
| `GET` | `/appointments` | None | List all appointments | — | `Appointment[]` |
| `POST` | `/appointments` | Auth | Book appointment (transactional) | `{ doctorId, patientId, date, reason? }` | `Appointment` |
| `PUT` | `/appointments/:id/status` | Auth | Update appointment status (notifies on admin cancel) | `{ status, reason? }` | `{ id, status, ... }` |
| `PUT` | `/appointments/:id/reschedule` | Auth | Reschedule appointment (admin urgent alert; patient 24h fee rule) | `{ newDate, reason? }` | Rescheduled appointment or `{ requiresFee, feeAmount, ... }` |
| `POST` | `/appointments/:id/acknowledge` | Auth | Patient acknowledges staff reschedule/cancel | — | `{ id, change_status, acknowledged_at }` |
| `POST` | `/appointments/:id/patient-cancel` | Auth | Patient cancels after change (sets `refund_status = 'requested'` if paid) | — | `{ id, status, booking_status, refund_status }` |
| `DELETE` | `/appointments/:id` | Auth | Delete appointment + slot hold | Query: `?user_id=` (optional) | `{ message: "Deleted" }` |
| `GET` | `/appointments/:id/payment` | Auth | Get payment details + `hold_expires_at` (owner/admin) | — | `{ appointment_id, booking_status, payment_status, total_fee, amount_paid, balance_due, hold_expires_at, pending_new_date, payments[] }` |

#### Notifications

| Method | Endpoint | Auth | Description | Request Body | Response |
|---|---|---|---|---|---|
| `GET` | `/notifications` | Auth | List notifications for current user | — | `Notification[]` |
| `PUT` | `/notifications/:id/read` | Auth | Mark one notification read | — | `{ id, is_read: 1 }` |
| `PUT` | `/notifications/read-all` | Auth | Mark all notifications read | — | `{ success: true }` |

#### Payments (Rate limited: 10 req/min)

| Method | Endpoint | Auth | Description | Request Body | Response |
|---|---|---|---|---|---|
| `POST` | `/payments/create-intent` | Auth | Create Stripe PaymentIntent | `{ appointment_id, payment_type, amount }` | `{ client_secret, payment_id }` |
| `POST` | `/payments/confirm-intent` | Auth | Verify succeeded PaymentIntent and credit appointment idempotently | `{ appointment_id, payment_intent_id }` | `{ success, ... }` |
| `POST` | `/payments/test-auto-confirm` | Auth (dev/test only) | Auto-confirm payment in dev/test mode (`403` in prod) | `{ appointment_id, payment_type, amount? }` | `{ success, testMode: true, ... }` |
| `POST` | `/payments/create-reschedule-intent` | Auth | Create Stripe PaymentIntent for ≤24h reschedule fee | `{ appointment_id }` | `{ client_secret, payment_id, fee_amount, new_date }` |
| `POST` | `/payments/confirm-reschedule` | Auth | Verify succeeded reschedule fee PaymentIntent and move slot | `{ appointment_id, payment_intent_id }` | `{ success, new_date }` |
| `POST` | `/payments/pay-remainder` | Auth | Pay remaining balance | `{ appointment_id }` | `{ client_secret, payment_id }` |
| `POST` | `/payments/webhook` | Stripe sig | Stripe webhook (raw body) | Stripe event JSON | `{ received: true }` |

#### Admin

| Method | Endpoint | Auth | Description | Request Body | Response |
|---|---|---|---|---|---|
| `POST` | `/admin/payments/:id/refund` | Admin | Refund a payment via Stripe | — | `{ success, refund }` |

#### Settings

| Method | Endpoint | Auth | Description | Request Body | Response |
|---|---|---|---|---|---|
| `GET` | `/settings` | None | Get clinic settings | — | `Settings` object |
| `PUT` | `/settings` | Admin | Update clinic settings | `{ name, workingHoursStart, workingHoursEnd, breakStart, breakEnd, slotDuration, defaultConsultationFee, reschedulingFeePercent }` | `Settings` object |

### 8.2 Frontend Routes

| Path | Component | Access | Description |
|---|---|---|---|
| `/` | `Home` | Public | Landing page with login/signup |
| `/dashboard` | `Dashboard` | admin, patient, staff | Role-specific dashboard |
| `/appointments` | `Appointments` | admin, patient, staff | Appointment list + booking |
| `/doctors` | `Doctors` | admin, patient, staff | Doctor directory / management |
| `/patients` | `Patients` | admin, staff | Patient records |
| `/admin` | `AdminPanel` | admin | Clinic settings + password change |
| `/payment/:id` | `PaymentPage` | patient | Stripe checkout for new booking |
| `/pay-remainder/:id` | `PayRemainderPage` | patient | Pay outstanding balance |
| `/booking-confirmed/:id` | `BookingConfirmedPage` | patient | Post-payment confirmation |

### 8.3 Webhook Events Handled

| Stripe Event | Server Action |
|---|---|
| `payment_intent.succeeded` | Mark payment as `succeeded`, update appointment `amount_paid` / `payment_status` / `booking_status`, delete slot hold |
| `payment_intent.payment_failed` | Mark payment as `failed`, log error |

---

## 9. Database / State / Storage

### 9.1 Database: SQLite3 (`server/clinic.db`)

The database is a single file auto-created on first server start. Schema is defined in `server/db.js`.

#### Table: `doctors`

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | TEXT | PRIMARY KEY | UUID |
| `name` | TEXT | NOT NULL | Doctor's full name |
| `specialty` | TEXT | — | e.g. "Cardiologist" |
| `experience` | INTEGER | — | Years of experience |
| `image` | TEXT | — | URL to profile image |
| `consultation_fee` | REAL | NOT NULL DEFAULT 50.0 | Per-appointment fee in ₹ (added via migration) |

#### Table: `patients`

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | TEXT | PRIMARY KEY | UUID |
| `name` | TEXT | NOT NULL | Patient's full name |
| `age` | INTEGER | — | Age in years |
| `phone` | TEXT | — | Phone number (also usable for login) |
| `history` | TEXT | — | Free-text medical history |
| `email` | TEXT | — | Email address (added via migration) |
| `password` | TEXT | — | scrypt hash in `salt:key` format (added via migration) |

#### Table: `appointments`

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | TEXT | PRIMARY KEY | UUID |
| `doctorId` | TEXT | FK → doctors(id) | Assigned doctor |
| `patientId` | TEXT | FK → patients(id) | Booking patient |
| `date` | TEXT | — | ISO 8601 datetime string |
| `reason` | TEXT | — | Visit reason (optional) |
| `status` | TEXT | DEFAULT 'Pending' | Workflow status: `Pending`, `Completed`, `Cancelled` |
| `createdAt` | TEXT | — | ISO timestamp of creation |
| `payment_status` | TEXT | NOT NULL DEFAULT 'unpaid' | `unpaid`, `partial`, `paid` (migration) |
| `booking_status` | TEXT | NOT NULL DEFAULT 'pending_payment' | `pending_payment`, `confirmed`, `cancelled` (migration) |
| `total_fee` | REAL | NOT NULL DEFAULT 0.0 | Consultation fee snapshot at booking time (migration) |
| `amount_paid` | REAL | NOT NULL DEFAULT 0.0 | Running total of successful payments (migration) |
| `previous_date` | TEXT | — | Prior slot datetime before reschedule (migration) |
| `change_status` | TEXT | NOT NULL DEFAULT 'none' | `'none'`, `'pending_patient_response'`, `'acknowledged'` (migration) |
| `change_reason` | TEXT | — | Optional reschedule/cancel reason (migration) |
| `changed_by` | TEXT | — | `'admin'` or `'patient'` (migration) |
| `is_urgent` | INTEGER | NOT NULL DEFAULT 0 | `1` when change occurs ≤2h or same-day (migration) |
| `acknowledged_at` | TEXT | — | ISO timestamp when patient acknowledged (migration) |
| `refund_status` | TEXT | NOT NULL DEFAULT 'none' | `'none'`, `'requested'`, `'refunded'` (migration) |

> **Note:** `balance_due` is computed in application code as `total_fee - amount_paid` — there is no stored column for it.

#### Table: `settings` (single-row)

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY, CHECK (id = 1) | Enforces exactly one row |
| `name` | TEXT | — | Clinic name (default: `'MediCare Clinic'`) |
| `workingHoursStart` | TEXT | — | e.g. `'09:00'` |
| `workingHoursEnd` | TEXT | — | e.g. `'17:00'` |
| `breakStart` | TEXT | — | e.g. `'13:00'` (migration) |
| `breakEnd` | TEXT | — | e.g. `'14:00'` (migration) |
| `slotDuration` | INTEGER | DEFAULT 30 | Minutes per slot (migration) |
| `defaultConsultationFee` | REAL | DEFAULT 50.0 | Fallback fee if doctor has none (migration) |
| `reschedulingFeePercent` | REAL | DEFAULT 10.0 | Percentage of doctor fee charged for patient reschedules ≤24h (migration) |
| `adminPassword` | TEXT | DEFAULT 'admin' | scrypt hash (or plaintext for legacy) (migration) |

#### Table: `payments`

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | TEXT | PRIMARY KEY | UUID |
| `appointment_id` | TEXT | NOT NULL, FK → appointments(id) ON DELETE CASCADE | Linked appointment |
| `user_id` | TEXT | NOT NULL | Patient who paid |
| `stripe_payment_intent_id` | TEXT | NOT NULL | Stripe PaymentIntent ID (`pi_...`) |
| `stripe_charge_id` | TEXT | — | Stripe charge ID (set by webhook on success) |
| `amount` | REAL | NOT NULL | Amount in ₹ (rupees, not paisa) |
| `currency` | TEXT | NOT NULL DEFAULT 'inr' | Always `'inr'` |
| `payment_type` | TEXT | NOT NULL | `'full'`, `'partial'`, or `'remainder'` |
| `status` | TEXT | NOT NULL DEFAULT 'pending' | `'pending'`, `'succeeded'`, `'failed'`, `'refunded'` |
| `created_at` | TEXT | DEFAULT datetime('now') | Auto-set timestamp |
| `updated_at` | TEXT | DEFAULT datetime('now') | Auto-set timestamp |

#### Table: `slot_holds`

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | TEXT | PRIMARY KEY | UUID |
| `appointment_id` | TEXT | NOT NULL, UNIQUE, FK → appointments(id) ON DELETE CASCADE | One hold per appointment |
| `user_id` | TEXT | NOT NULL | Patient holding the slot |
| `expires_at` | TEXT | NOT NULL | ISO timestamp (10 min from booking) |
| `pending_new_date` | TEXT | — | Target slot held during ≤24h reschedule fee checkout (migration) |
| `created_at` | TEXT | DEFAULT datetime('now') | Auto-set timestamp |

#### Table: `notifications`

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | TEXT | PRIMARY KEY | UUID |
| `user_id` | TEXT | NOT NULL | Recipient patient ID |
| `appointment_id` | TEXT | FK → appointments(id) ON DELETE CASCADE | Linked appointment |
| `type` | TEXT | NOT NULL | `'rescheduled'`, `'cancelled'`, etc. |
| `title` | TEXT | NOT NULL | Notification heading |
| `message` | TEXT | NOT NULL | Notification body |
| `is_urgent` | INTEGER | NOT NULL DEFAULT 0 | `1` for same-day / ≤2h changes |
| `is_read` | INTEGER | NOT NULL DEFAULT 0 | `0` unread, `1` read |
| `created_at` | TEXT | DEFAULT datetime('now') | Auto-set timestamp |

#### Indexes

| Index | Columns | Purpose |
|---|---|---|
| `idx_appointments_doctor_date` | `appointments(doctorId, date)` | Fast double-booking check |
| `idx_appointments_user` | `appointments(patientId)` | Fast patient appointment lookup |
| `idx_appointments_status` | `appointments(status)` | Filter by status |

#### Migration Strategy

Migrations are inline in `server/db.js` using `ALTER TABLE ADD COLUMN`. Each statement silently catches errors (column already exists). This is **append-only** — columns are never removed or renamed. Order matters: migrations run after `CREATE TABLE IF NOT EXISTS`.

### 9.2 Frontend State Management

State is managed via React Context + `useReducer` in `src/context/AppContext.jsx`.

#### State Shape

```js
{
  doctors: [],          // Doctor[]
  patients: [],         // Patient[] (no passwords)
  appointments: [],     // Appointment[]
  clinicSettings: {     // Settings object
    name: 'MediCare Clinic',
    workingHoursStart: '09:00',
    workingHoursEnd: '17:00',
    breakStart: '13:00',
    breakEnd: '14:00'
  }
}
```

#### Reducer Actions

| Action Type | Payload | Effect |
|---|---|---|
| `SET_INITIAL_DATA` | `{ doctors, patients, appointments, clinicSettings }` | Bulk-replace all state on initial load |
| `ADD_DOCTOR` | `Doctor` object | Appends to `doctors` array |
| `UPDATE_DOCTOR` | `Doctor` object with `id` | Replaces matching doctor by `id` |
| `DELETE_DOCTOR` | `id` string | Filters out doctor by `id` |
| `ADD_PATIENT` | `Patient` object | Appends to `patients` array |
| `UPDATE_PATIENT` | `Patient` object with `id` | Replaces matching patient by `id` |
| `DELETE_PATIENT` | `id` string | Filters out patient by `id` |
| `ADD_APPOINTMENT` | `Appointment` object | Appends to `appointments` array |
| `UPDATE_APPOINTMENT_STATUS` | `{ id, status }` | Updates `status` field on matching appointment |
| `DELETE_APPOINTMENT` | `id` string | Filters out appointment by `id` |
| `UPDATE_SETTINGS` | `Settings` object | Replaces `clinicSettings` |

#### Persisted in localStorage

| Key | Value | Set By |
|---|---|---|
| `token` | JWT string | `login()` |
| `user` | JSON-stringified user object | `login()` |
| `userRole` | `'admin'` or `'patient'` | `login()` |
| `theme` | `'dark'` or `'light'` | `toggleTheme()` |

---

## 10. Known Constraints & Important Notes

### 10.1 Hardcoded Values

| Value | Location | Description |
|---|---|---|
| `'aPPONIMENT_SYSTEM_SUPER_SECRET'` | `server/index.js:14` | **Fallback JWT secret** — used if `JWT_SECRET` env var is missing. Must be overridden in production. |
| `'password123'` | `server/index.js:175` | Default password for patients created without a password field. |
| `'admin'` | `server/db.js:114` | Default admin password seeded on first run. |
| `50.0` | `server/db.js:114`, `server/index.js:126,138,265` | Default consultation fee in ₹ (used as fallback in multiple places). |
| `10 * 60000` (10 minutes) | `server/index.js:273` | Slot hold duration — hardcoded, not configurable via settings. |
| `5 * 60 * 1000` (5 minutes) | `server/index.js:491` | Slot cleanup cron interval. |
| `'inr'` | `server/index.js:335,374` | Currency hardcoded to Indian Rupees for all Stripe payments. |
| `20` (20%) | `server/index.js:326` | Minimum partial payment percentage. |
| `7d` / `1d` | `server/index.js:226,523` | JWT expiry: 7 days for patients, 1 day for admins. |

### 10.2 Security Considerations

- **Several GET endpoints have no auth** (`/api/doctors`, `/api/patients`, `/api/appointments`, `/api/settings`, `/api/appointments/:id/payment`). Any client can read this data.
- **`PUT /api/patients/:id`** and **`PUT /api/appointments/:id/status`** have **no auth middleware** — any client can update these.
- **Admin password change** (`PUT /api/admin/password`) in `AdminPanel.jsx` does **not send the JWT token** in the request (uses plain `fetch` instead of `authFetch`). The server endpoint requires admin auth, so this will fail silently in some scenarios.
- **Legacy plaintext admin password** — `POST /api/admin/verify` has a fallback path (line 528) that accepts plaintext comparison if the stored password doesn't contain `:`. This exists for backward compatibility.
- The **`uuid` package** is used for ID generation (both client and server). Client-side IDs generated in `Home.jsx` signup use `Date.now().toString()` instead — these get overwritten by the server.

### 10.3 Architectural Limitations

- **Single-file backend** — All 567 lines of routes, middleware, and business logic live in `server/index.js`. No separation into controllers/services/routes.
- **No database connection pooling** — Uses the `sqlite3` callback-based API directly, not a promise wrapper. Nested callbacks create deep indentation (e.g., appointment creation is 6 levels deep).
- **No input validation library** — Server relies on manual checks. No schema validation (Joi, Zod, etc.).
- **No email service** — The `BookingConfirmedPage` says "A confirmation has been sent to your email" but no email is actually sent.
- **`balance_due` is computed, not stored** — Calculated as `total_fee - amount_paid` in JS. Any rounding issues with floats could cause tiny discrepancies.
- **No pagination** — All `GET` list endpoints return every record with no limit/offset.
- **Slot cleanup cron is in-process** — Runs via `setInterval` in the same Node.js process. If the server crashes, cleanup stops.

### 10.4 Things an Agent Must Be Careful About

| ⚠️ Caution | Reason |
|---|---|
| **Do NOT move the webhook route** (`POST /api/payments/webhook`) below `express.json()` | It must receive the raw body (`express.raw()`) for Stripe signature verification. It is intentionally placed *before* `app.use(express.json())` on line 92. |
| **Do NOT change the `settings` table structure** without updating the seed insert | The `CHECK (id = 1)` constraint means only one row can exist. The seed `INSERT` and all `UPDATE` queries reference `WHERE id = 1`. |
| **Do NOT remove migration `ALTER TABLE` statements** from `db.js` | Existing databases in the wild may not have newer columns. Migrations must remain for backward compatibility. |
| **Stripe amounts are in paisa** | The server multiplies by 100 before sending to Stripe and divides by 100 when recording. Getting this wrong causes 100x over/under charges. |
| **The `src/components/Auth/` directory is empty** | Auth logic is split between `Home.jsx` (forms) and `AppContext.jsx` (state). Don't expect auth components there. |
| **`package-lock.json` is gitignored** | This is intentional per `.gitignore` line 37. Don't commit it. |

---

## 11. Glossary

| Term | Meaning |
|---|---|
| **Slot** | A bookable time window defined by `slotDuration` (default 30 min) within clinic working hours, excluding break time |
| **Slot Hold** | A 10-minute reservation created when an appointment is booked but not yet paid. Prevents double-booking during the payment window. Stored in `slot_holds` table. |
| **booking_status** | Lifecycle of the booking itself: `pending_payment` → `confirmed` (after payment) or `cancelled` (if hold expires) |
| **payment_status** | Financial state of an appointment: `unpaid` → `partial` (deposit paid) → `paid` (full amount received) |
| **status** | Appointment workflow state: `Pending` → `Completed` or `Cancelled` (set by admin) |
| **Partial Payment / Deposit** | Patient pays ≥ 20% of the consultation fee upfront; the remainder can be paid later via `/pay-remainder/:id` |
| **PaymentIntent** | Stripe API object representing a single payment attempt. Created server-side, confirmed client-side with card details. |
| **client_secret** | Stripe-issued secret string returned from `create-intent`; used client-side to confirm the payment without exposing the secret key |
| **paisa** | Smallest currency unit for INR (1 ₹ = 100 paisa). Stripe expects amounts in paisa. |
| **asyncDispatch** | Custom wrapper in `AppContext` that intercepts reducer actions, makes an API call, and only dispatches to the local reducer on success |
| **authFetch** | Wrapper around `fetch()` that auto-attaches the JWT `Bearer` token from context |
| **MystifyCanvas** | Animated canvas background on the home page — bouncing polygon trails inspired by the classic Windows screensaver |
| **Design Tokens** | CSS custom properties (HSL values) defined in `:root` and `.dark` in `index.css` that control the entire color system |

---

> **End of PROJECT_CONTEXT.md** — This document covers the complete codebase as of 2026-05-12.
