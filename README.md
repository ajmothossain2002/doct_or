# Doctor ERP — Phase 1

Role-based doctor practice-management foundation built with **React + Vite + TypeScript + Tailwind CSS**, **Node.js + Express + TypeScript**, **PostgreSQL**, **Nginx**, and **Docker Compose**.

## Implemented Scope (Phases 1–5)

- Dockerized `frontend` (Nginx on host `8080` -> container `80`, or `FRONTEND_PORT` in `.env`), `backend` (internal port `3001`), and `db` (PostgreSQL, internal port `5432`)
- Transactional SQL migrations (`schema_migrations`) and idempotent role/permission/Super Admin seed scripts
- Argon2id password hashing, short-lived JWT access tokens (memory-only on client), and SHA-256 hashed rotating refresh tokens in `HttpOnly` + `SameSite` cookies with reuse detection and double-submit CSRF protection
- Dynamic data-driven RBAC, last-active-Super-Admin protection, and doctor-level record ownership isolation across patients, appointments, invoices, PDFs, and income reports
- Centralized, append-only `audit_logs` with `Asia/Kolkata` display formatting and automatic secret stripping
- **Patient Management:** Register with server-generated `PAT-YYYY-000001` codes, normalized phone search, structured address/emergency contact, primary doctor assignment/reassignment, archive/restore lifecycle, visit history, and patient-scoped audit trail (`patients.view`, `patients.create`, `patients.update`, `patients.archive`, `patients.restore`, `patients.assign`, `patients.view_all`, `patients.view_audit`)
- **Services Catalog:** Create, edit, search, soft-delete, and restore billable clinic services (`SRV-YYYY-000001`) with `price_per_day` (`services.view`, `services.view_all`, `services.create`, `services.update`, `services.delete`, `services.restore`) for direct selection on invoice line items (priced by `Days × Price/Day`, snapshotted immutably onto invoices)
- **Calendar & Appointments:** Month, Week, Day, and chronological List views (`Asia/Kolkata` clinic schedule) with server-generated `APT-YYYY-000001` codes, 10–240 minute duration validation, DB-backed GiST overlap prevention, workflow state transitions (`SCHEDULED`, `CONFIRMED`, `COMPLETED`, `CANCELLED`, `NO_SHOW`), doctor reassignment, and appointment audit history (`appointments.view`, `appointments.view_all`, `appointments.create`, `appointments.update`, `appointments.reschedule`, `appointments.cancel`, `appointments.complete`, `appointments.mark_no_show`, `appointments.assign_doctor`, `appointments.view_audit`)
- **Visits, Invoicing & PDF Export:** Transactional appointment-to-visit completion (`VIS-YYYY-000001`), permission-restricted visit summaries (`visits.view`, `visits.complete`, `visits.update_summary`), per-visit consultation/service fees entered at invoice creation (never from `doctor_profiles`), decimal-safe minor-unit arithmetic (`NUMERIC(12,2)` / `NUMERIC(12,3)`), `INV-YYYY-000001` & `PAY-YYYY-000001` concurrency-safe numbering, Draft/Issued/Partially Paid/Paid/Void lifecycle, transactional partial/full payments with race-safe balance checks, downloadable A4 PDF invoices (`invoice-INV-...pdf`), and RBAC permissions (`invoices.view`, `invoices.view_all`, `invoices.create`, `invoices.issue`, `invoices.download`, `invoices.void`, `payments.view`, `payments.create`, `payments.view_all`)
- **Income Reports:** Daily and monthly reports in `Asia/Kolkata` distinguishing invoiced, paid, refunded, net collected, and outstanding amounts, with CSV export

> **Business rule note:** `doctor_profiles` intentionally omits `consultation_fee`. Consultation/service fees are entered and preserved per visit at invoice creation (Phase 2).

## Installed & Pinned Versions

| Layer | Package / Image | Exact Installed Version |
| :--- | :--- | :--- |
| Frontend | `react`, `react-dom` | `19.3.1` |
| Build tool | `vite` | `8.4.1` |
| Styling | `tailwindcss`, `@tailwindcss/vite` | `4.3.5` |
| Frontend routing & state | `react-router-dom`, `zustand`, `axios` | `7.18.7`, `5.1.0`, `1.22.0` |
| Frontend TypeScript | `typescript` | `6.0.3` |
| Backend runtime | `node` (Docker & Host) | `24-alpine` (`v24.22.0` host) |
| API framework | `express` | `5.3.0` |
| Database & driver | `postgres` (Docker), `pg` | `17-alpine`, `8.23.1` |
| Security & validation | `argon2`, `jsonwebtoken`, `helmet`, `zod`, `express-rate-limit` | `0.45.2`, `9.0.3`, `8.3.0`, `4.6.7`, `8.7.5` |
| Backend TypeScript & tests | `typescript`, `vitest`, `supertest` | `5.9.3`, `5.1.2`, `7.3.2` |
| Web server | `nginx` (Docker) | `1.27-alpine` |

## Prerequisites

- **Docker Engine / Docker Desktop** + **Docker Compose**
- Optional for local non-Docker dev/tests: **Node.js 24 LTS** and **PostgreSQL 17**

## Task Runner (`tasks.py`)

Use `tasks.py` (Python 3.8+, zero external Python dependencies) for one-command local startup, testing, and deployment across Windows, macOS, and Linux:

```powershell
python tasks.py              # List all available commands
python tasks.py bootstrap    # Create .env from .env.example (first time)
python tasks.py dev          # Start local dev stack (Vite HMR + tsx watch + DB port 5432)
python tasks.py deploy       # Build & start production stack detached (alias: prod)
python tasks.py health       # Check container statuses and probe /api/v1/health
python tasks.py ps           # Show container status
python tasks.py logs         # Tail live container logs
python tasks.py migrate      # Run pending SQL migrations inside backend container
python tasks.py seed         # Run idempotent role/permission/Super Admin seed
python tasks.py test         # Run backend typecheck + Vitest integration suite
python tasks.py down         # Stop containers (preserves pgdata volume)
python tasks.py clean        # Stop containers AND delete pgdata volume (asks confirmation)
```

## Quick Start (Docker Production-Like Stack)

1. Copy `.env.example` to `.env` and replace all placeholder passwords/secrets:
   ```powershell
   Copy-Item .env.example .env
   ```
   Set strong values for `POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET`, and `BOOTSTRAP_ADMIN_PASSWORD`.
   If serving over HTTPS in production, set `COOKIE_SECURE=true` and `CORS_ORIGIN=https://your-domain`.

2. Start PostgreSQL, Backend (runs migrations & seeds automatically on startup), and Frontend:
   ```powershell
   docker compose up --build -d
   ```

3. Verify service health and open the app:
   - Frontend & Reverse Proxy: `http://localhost:8080`
   - Health check (via proxy): `http://localhost:8080/api/v1/health`

4. Stop containers (preserves `pgdata` volume):
   ```powershell
   docker compose down
   ```

## Local Development Override

To expose PostgreSQL on `localhost:5432` and run Vite HMR + `tsx watch` inside containers:

```powershell
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

For local host execution against a running PostgreSQL instance:

```powershell
cd backend
npm install
npm run migrate
npm run seed
npm run dev
```

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

## Running Tests & Type Checks

```powershell
# Backend typecheck, build, and tests
cd backend
npm run typecheck
npm run build
npm test

# Frontend typecheck and production build
cd ../frontend
npm run typecheck
npm run build
```

> `backend/tests/api.integration.test.ts` runs against PostgreSQL when `DATABASE_URL` is reachable and skips gracefully when PostgreSQL is offline.

## Key API Endpoints (`/api/v1`)

- **Auth:** `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/change-password`
- **Users:** `GET /users`, `POST /users`, `GET /users/:id`, `PATCH /users/:id`, `PATCH /users/:id/status`, `PUT /users/:id/roles`
- **Roles & Permissions:** `GET /roles`, `POST /roles`, `GET /roles/:id`, `PATCH /roles/:id`, `DELETE /roles/:id`, `PUT /roles/:id/permissions`, `GET /permissions`, `GET /permissions/modules`
- **Dashboard & Audit:** `GET /dashboard/summary`, `GET /audit-logs`
- **Patients:** `GET/POST /patients`, `GET/PATCH /patients/:id`, `POST /patients/:id/archive`, `POST /patients/:id/restore`, `POST /patients/:id/assign-doctor`, `GET /patients/:id/audit-logs`
- **Services:** `GET/POST /services`, `GET/PATCH/DELETE /services/:id`, `POST /services/:id/restore`
- **Appointments & Calendar:** `GET/POST /appointments`, `POST /appointments/batch`, `GET /appointments/availability`, `POST /appointments/availability/batch`, `GET/PATCH/DELETE /appointments/:id`, `POST /appointments/:id/reschedule`, `POST /appointments/:id/cancel`, `POST /appointments/:id/complete`, `POST /appointments/:id/no-show`, `POST /appointments/:id/assign-doctor`, `GET /appointments/:id/history`, `GET /calendar/events`
- **Visits & Invoices:** `GET /visits`, `GET/PATCH /visits/:id`, `POST /visits/:id/invoices`, `GET/POST /invoices`, `GET/PATCH /invoices/:id`, `POST /invoices/:id/issue`, `POST /invoices/:id/void`, `POST /invoices/:id/cancel`, `GET/POST /invoices/:id/payments`, `GET /invoices/:id/pdf`
- **Reports:** `GET /reports/income/daily`, `GET /reports/income/monthly`
