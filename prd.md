# Doctor ERP --- Phase 1 Product Requirements Document

**Document:** `prd.md`\
**Version:** 1.1\
**Status:** Ready for Phase 1 implementation\
**Product:** Doctor ERP\
**Implementation agent:** Antigravity\
**Architecture:** React + Vite + Node.js + PostgreSQL + Docker\
**Date:** 4 December 2026

------------------------------------------------------------------------

## 1. Product overview

Doctor ERP is a role-based doctor practice-management system. It will
allow doctors to manage their patients, schedule visits through a
calendar, generate invoices after visits, download invoices, review
visit history, and track income.

A system administrator (the product owner) will manage user accounts,
roles, permissions, and account activation.

### Phase 1 objective

Build the reliable technical foundation:

-   Dockerized frontend, backend, and PostgreSQL database.
-   React + Vite frontend.
-   Node.js backend and REST API.
-   PostgreSQL connectivity, migrations, and seed data.
-   Secure login and logout.
-   Dynamic role-based access control (RBAC).
-   Admin user, role, and permission management.
-   Active/inactive account management.
-   Centralized audit metadata and audit logs.
-   Initial protected doctor and administrator application layouts.

Patient scheduling, consultation workflows, invoice generation, and
financial reports are future phases. Phase 1 may establish their
database foundations where specified, but must not attempt to implement
those complete workflows.

------------------------------------------------------------------------

## 2. Reference project: Event ERP

The product owner will provide an Event ERP ZIP archive for reference.

**Important implementation instruction:** Before starting
implementation, wait for and inspect the supplied Event ERP ZIP. Review
its existing:

-   Docker Compose configuration and Dockerfiles.
-   Frontend and backend container setup.
-   PostgreSQL configuration, volumes, networks, and health checks.
-   Login and authentication implementation.
-   Role and permission implementation.
-   Feature/module organization.
-   Database migration and seed conventions.
-   Audit metadata and audit-log patterns.
-   Environment configuration and developer setup documentation.

Prepare a short reference assessment identifying which patterns should
be reused, adapted, or rejected for Doctor ERP.

Reuse proven patterns where appropriate, but do not copy the Event ERP
architecture blindly. Doctor ERP uses React + Vite and Node.js; adapt
the reference to this stack. Do not overwrite or modify the supplied
reference archive.

If the ZIP has not yet been supplied, do not pretend it has been
inspected. You may prepare a proposed implementation plan, but clearly
identify reference-dependent decisions and wait for the archive before
finalizing those decisions.

------------------------------------------------------------------------

## 3. Product roles and workflows

### 3.1 Administrator

The administrator is the system owner and can:

-   View users and doctors.
-   Create and update user accounts.
-   Activate and deactivate accounts.
-   Assign roles to users.
-   Create and update custom roles.
-   Assign and revoke permissions.
-   View system-level records permitted by policy.
-   View audit logs.
-   Access administrative dashboards.

Protect the system from accidental removal or deactivation of the last
active Super Admin.

### 3.2 Doctor

A doctor logs in as a normal user account with the Doctor role.

The intended doctor workflow is:

1.  Doctor logs in.
2.  Doctor lands on a dashboard with a calendar-oriented home page.
3.  Doctor schedules a patient visit by selecting a patient, date, and
    time.
4.  Doctor attends the visit and marks it completed.
5.  Doctor generates an invoice for that visit.
6.  Doctor downloads the invoice.
7.  Doctor reviews previously visited patients and visit history.
8.  Doctor views daily and monthly income reports based on invoices and
    payment records.

Doctors must only access their own authorized patients, appointments,
invoices, and reports. Enforce this restriction in the backend and
database query layer, not only in the frontend.

------------------------------------------------------------------------

## 4. Technology and version policy

Use stable, production-ready releases available when implementation
begins.

  -----------------------------------------------------------------------
  Layer                   Technology              Requirement
  ----------------------- ----------------------- -----------------------
  Frontend                React                   Latest stable

  Build tool              Vite                    Latest stable

  Language                TypeScript              Strict mode

  Styling                 Tailwind CSS            Latest stable

  Backend runtime         Node.js                 Active LTS or latest
                                                  supported LTS

  API framework           Express                 Latest stable
                                                  compatible release

  Database                PostgreSQL              Latest stable supported
                                                  release

  Database driver         `pg` (node-postgres)    Latest stable

  Password hashing        Argon2id                Maintained stable
                                                  implementation

  Authentication          Short-lived access      Secure implementation
                          token + rotating        
                          refresh token           

  Web server              Nginx                   Latest stable

  Containers              Docker Engine + Docker  Current stable
                          Compose                 
  -----------------------------------------------------------------------

Version rules:

-   Verify actual stable versions from official release sources at
    implementation time.
-   Do not assume or hardcode unverified future version numbers.
-   Do not use alpha, beta, nightly, experimental, or release-candidate
    versions.
-   Pin exact dependency versions in lockfiles.
-   Pin Docker image versions; avoid floating `latest` tags in
    production.
-   Document the exact versions actually installed in the README.

------------------------------------------------------------------------

## 5. System architecture

Use a **modular monolith** for Phase 1. Do not introduce microservices.

### 5.1 Containers

  -----------------------------------------------------------------------
  Service                 Responsibility          Port
  ----------------------- ----------------------- -----------------------
  `frontend`              React production build  Host 8080 → container
                          served by Nginx         80

  `backend`               Node.js REST API        Internal 3001

  `db`                    PostgreSQL database     Internal 5432; optional
                                                  host exposure for local
                                                  development
  -----------------------------------------------------------------------

The browser must call the API through the frontend origin using
`/api/v1/...`. Nginx should reverse-proxy API requests to the backend.

### 5.2 Docker requirements

-   Provide `docker-compose.yml`.
-   Provide a development override such as `docker-compose.dev.yml` if
    needed.
-   Use multi-stage Docker builds.
-   Use a private Docker network for application services.
-   Persist PostgreSQL data using a named Docker volume.
-   Add health checks for PostgreSQL and backend.
-   Backend must wait for a healthy database.
-   Frontend must depend on backend readiness where appropriate.
-   Use environment variables for configuration.
-   Provide `.env.example` with safe placeholders only.
-   Never commit real credentials, keys, or secrets.
-   Implement graceful backend shutdown and database connection-pool
    cleanup.
-   Ensure data survives container recreation and restart.
-   Do not expose PostgreSQL publicly in production.

### 5.3 Proposed repository structure

``` text
doctor-erp/
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── router/
│   │   │   ├── providers/
│   │   │   └── layouts/
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── dashboard/
│   │   │   ├── users/
│   │   │   ├── roles/
│   │   │   ├── permissions/
│   │   │   ├── patients/
│   │   │   ├── calendar/
│   │   │   └── audit-logs/
│   │   ├── shared/
│   │   │   ├── components/
│   │   │   ├── hooks/
│   │   │   ├── services/
│   │   │   ├── types/
│   │   │   └── utils/
│   │   └── main.tsx
│   ├── Dockerfile
│   └── nginx.conf
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── database/
│   │   │   ├── migrations/
│   │   │   └── seeds/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── roles/
│   │   │   ├── permissions/
│   │   │   ├── patients/
│   │   │   ├── appointments/
│   │   │   ├── dashboard/
│   │   │   └── audit/
│   │   ├── shared/
│   │   │   ├── errors/
│   │   │   ├── validators/
│   │   │   ├── security/
│   │   │   └── utils/
│   │   ├── app.ts
│   │   └── server.ts
│   ├── tests/
│   └── Dockerfile
├── docker-compose.yml
├── docker-compose.dev.yml
├── .env.example
├── .gitignore
└── README.md
```

Each backend module should separate routes, controllers, services,
repositories, validation schemas, types, and tests as appropriate.
Controllers must not contain direct SQL queries. Repositories access the
database; services implement business rules.

The final folder structure may be adapted to proven patterns found in
the supplied Event ERP reference, provided the feature boundaries and
separation of concerns remain clear.

------------------------------------------------------------------------

## 6. PostgreSQL database design

Use PostgreSQL as the source of truth.

General rules:

-   UUID primary keys for core entities.
-   Explicit foreign keys and appropriate constraints.
-   Index foreign keys and frequently filtered/sorted columns.
-   Use parameterized SQL.
-   Use migrations for all schema changes.
-   Seed system roles and permissions through repeatable seed scripts.
-   Use `NUMERIC`, not floating-point types, for money.
-   Persist timestamps in UTC; display in `Asia/Kolkata` by default.
-   Avoid cascading deletion of business history.
-   Use soft deletion where historical records must remain available.

### 6.1 `users`

Central identity/account table for doctors and administrators.

  Column            Type / rule
  ----------------- ----------------------------------------
  `id`              UUID primary key
  `email`           Unique, case-insensitive
  `phone`           Nullable; uniqueness policy documented
  `password_hash`   Required; Argon2id hash
  `full_name`       Required
  `is_active`       Boolean
  `is_verified`     Boolean
  `last_login_at`   Nullable timestamptz
  `created_at`      Timestamptz
  `updated_at`      Timestamptz
  `created_by`      Nullable UUID FK to users
  `updated_by`      Nullable UUID FK to users
  `deleted_at`      Nullable timestamptz
  `deleted_by`      Nullable UUID FK to users

Rules:

-   Never store plaintext passwords.
-   Inactive accounts cannot log in or refresh sessions.
-   Email uniqueness must be case-insensitive.
-   A user can have one or more roles.
-   Deactivation must preserve historical appointments, invoices, and
    audit history.

### 6.2 `doctor_profiles`

  -----------------------------------------------------------------------
  Column                              Type / rule
  ----------------------------------- -----------------------------------
  `id`                                UUID primary key

  `user_id`                           Unique FK to users

  `doctor_code`                       Unique

  `specialization`                    Nullable or required according to
                                      product validation

  `qualification`                     Nullable

  `registration_number`               Nullable; uniqueness policy
                                      documented

  `created_at`                        Timestamptz

  `updated_at`                        Timestamptz

  `created_by`                        Nullable UUID FK

  `updated_by`                        Nullable UUID FK
  -----------------------------------------------------------------------

**Important correction: Do not add a `consultation_fee` field to
`doctor_profiles`.** Consultation fees are not stored as a fixed
doctor-profile attribute. The applicable fee/amount will be entered and
stored when creating the relevant invoice. Invoice line items and
invoice totals must preserve the amount charged for that particular
visit.

### 6.3 `roles`

  Column             Type / rule
  ------------------ ------------------
  `id`               UUID primary key
  `name`             Required
  `slug`             Unique
  `description`      Nullable
  `is_system_role`   Boolean
  `created_at`       Timestamptz
  `updated_at`       Timestamptz
  `created_by`       Nullable UUID FK
  `updated_by`       Nullable UUID FK

Initial roles:

-   `SUPER_ADMIN`
-   `DOCTOR`

Support custom roles in the future.

### 6.4 `permissions`

  Column             Type / rule
  ------------------ ------------------
  `id`               UUID primary key
  `module`           Required
  `action`           Required
  `permission_key`   Unique
  `description`      Nullable

Initial permission examples:

``` text
dashboard.view

users.view
users.create
users.update
users.activate
users.deactivate

roles.view
roles.create
roles.update
roles.delete
roles.assign_permissions

patients.view
patients.create
patients.update
patients.delete

calendar.view
calendar.create
calendar.update
calendar.delete

invoices.view
invoices.create
invoices.download

reports.view
reports.daily_income
reports.monthly_income

audit.view
```

Permissions must be data-driven. Do not hardcode role names or
permission lists throughout the application.

### 6.5 `user_roles`

-   `user_id` UUID FK.
-   `role_id` UUID FK.
-   `assigned_by` UUID FK.
-   `assigned_at` timestamptz.
-   Composite primary key: (`user_id`, `role_id`).

### 6.6 `role_permissions`

-   `role_id` UUID FK.
-   `permission_id` UUID FK.
-   `assigned_by` UUID FK.
-   `assigned_at` timestamptz.
-   Composite primary key: (`role_id`, `permission_id`).

### 6.7 `patients`

Foundational schema for the next phase.

  -----------------------------------------------------------------------
  Column                              Type / rule
  ----------------------------------- -----------------------------------
  `id`                                UUID primary key

  `patient_code`                      Unique

  `full_name`                         Required

  `phone`                             Required or nullable according to
                                      registration policy

  `email`                             Nullable

  `gender`                            Nullable

  `date_of_birth`                     Nullable date

  `address`                           Nullable text

  `primary_doctor_id`                 UUID FK to doctor user/profile,
                                      with one consistent documented
                                      convention

  `notes`                             Nullable

  `created_at`                        Timestamptz

  `updated_at`                        Timestamptz

  `created_by`                        UUID FK

  `updated_by`                        UUID FK

  `deleted_at`                        Nullable timestamptz

  `deleted_by`                        Nullable UUID FK
  -----------------------------------------------------------------------

Treat a patient as a patient record, not automatically as a login
account.

If future requirements allow multiple doctors to share a patient,
introduce a `patient_assignments` junction table. Do not bypass
ownership checks.

### 6.8 `appointments`

Foundational schema for the calendar phase.

  -----------------------------------------------------------------------
  Column                              Type / rule
  ----------------------------------- -----------------------------------
  `id`                                UUID primary key

  `patient_id`                        UUID FK

  `doctor_id`                         UUID FK to doctor user/profile,
                                      using the same convention as
                                      patient ownership

  `appointment_date`                  Date

  `start_time`                        Time

  `end_time`                          Time

  `status`                            Controlled status value

  `reason`                            Nullable text

  `notes`                             Nullable text

  `created_at`                        Timestamptz

  `updated_at`                        Timestamptz

  `created_by`                        UUID FK

  `updated_by`                        UUID FK
  -----------------------------------------------------------------------

Initial statuses:

-   `SCHEDULED`
-   `CONFIRMED`
-   `COMPLETED`
-   `CANCELLED`
-   `NO_SHOW`

Add an index on `(doctor_id, appointment_date, start_time)`. Validate
that end time is later than start time. Prevent overlapping appointments
for the same doctor through a concurrency-safe database/service
strategy, not frontend validation alone.

### 6.9 `refresh_tokens`

Store only hashed refresh tokens and the data needed for secure session
management:

-   User association.
-   Token family/session identifier.
-   Expiration.
-   Revocation timestamp.
-   Created timestamp.
-   Rotation/reuse detection metadata as appropriate.

### 6.10 `audit_logs`

  Column          Type / rule
  --------------- ------------------
  `id`            UUID primary key
  `user_id`       Nullable UUID FK
  `action`        Required
  `module`        Required
  `entity_type`   Required
  `entity_id`     Nullable UUID
  `old_values`    Nullable JSONB
  `new_values`    Nullable JSONB
  `ip_address`    Nullable INET
  `user_agent`    Nullable text
  `created_at`    Timestamptz

Audit logs should be append-only for normal application users. Never
include passwords, access tokens, refresh tokens, or other secrets in
audit snapshots.

### 6.11 Audit metadata requirements

Every applicable mutable business record should track:

-   `created_at`
-   `updated_at`
-   `created_by`
-   `updated_by`
-   `deleted_at`
-   `deleted_by`

Creation and update metadata must be populated by trusted backend logic
using the authenticated actor. Important operations must also create
centralized audit events.

Where a business change and its audit event are both required, write
them in the same database transaction. Do not silently modify or delete
audit history.

------------------------------------------------------------------------

## 7. Authentication and authorization

### 7.1 Login

Implement:

-   Email/password login.
-   Argon2id password hashing.
-   Short-lived access tokens.
-   Rotating refresh tokens in HttpOnly, Secure, SameSite cookies.
-   Logout and session revocation.
-   Authentication middleware on protected APIs.
-   Login rate limiting.
-   Generic invalid-credential responses.
-   Active-account check on login and refresh.
-   `last_login_at` update after successful login.
-   Current-user endpoint.

Do not store long-lived authentication tokens in localStorage. Protect
cookie-based refresh operations against CSRF. Use HTTPS in production.

### 7.2 RBAC

Authorization has three independent checks:

1.  **Authentication:** Who is making the request?
2.  **Permission:** Is the user allowed to perform this action?
3.  **Ownership:** Is this particular record within the user's
    authorized data scope?

Initial access matrix:

  Area          Super Admin                  Doctor
  ------------- ---------------------------- --------------------------
  Dashboard     System-wide                  Own dashboard
  Users         Full administrative access   No access by default
  Roles         Full administrative access   No access
  Permissions   Full administrative access   No access
  Patients      All permitted records        Assigned patients only
  Calendar      All permitted calendars      Own calendar
  Invoices      All permitted invoices       Own invoices
  Reports       System-wide                  Own financial/visit data
  Audit logs    Administrative access        No access by default

This matrix is the initial seed policy. The backend must evaluate stored
permissions dynamically. The administrator can grant permissions through
the UI, subject to protected system-level rules.

Do not allow a doctor to grant themselves roles or permissions. Do not
rely on frontend navigation visibility for security.

### 7.3 Doctor data isolation

Every doctor-scoped query must enforce ownership/assignment in the
backend repository or service layer.

Apply this to patient lists and details, appointments, invoices,
reports, exports, and downloads. Changing an ID in a URL must not grant
access to another doctor's records.

------------------------------------------------------------------------

## 8. Phase 1 functional scope

### 8.1 In scope

1.  Initialize frontend and backend.
2.  Dockerize frontend, backend, and PostgreSQL.
3.  Establish and verify PostgreSQL connection.
4.  Implement migrations and seed scripts.
5.  Bootstrap the first Super Admin securely.
6.  Implement login, logout, refresh, and current-user flow.
7.  Implement protected frontend routes and layouts.
8.  Implement backend authentication middleware.
9.  Implement dynamic RBAC and permission middleware.
10. Implement user creation, listing, detail, and update.
11. Implement user activation/deactivation.
12. Implement role creation, listing, and update.
13. Implement role-permission assignment/revocation.
14. Implement audit services and audit-log listing.
15. Implement initial doctor and admin dashboard shells.
16. Implement automated tests and setup documentation.

### 8.2 Frontend screens

**Login** - Email and password. - Password visibility toggle. -
Validation. - Loading, success, and error states.

**Doctor dashboard** - Welcome and profile summary. - Calendar-oriented
dashboard shell. - Upcoming-appointment placeholder. - Patient/visit
summary placeholders. - Permission-aware navigation.

**Admin dashboard** - Total users. - Active users. - Inactive users. -
Doctor listing/summary. - Navigation to users, roles, permissions, and
audit logs.

**User management** - User table. - Search and filters. - Create and
edit user. - Role assignment. - Active/inactive status. - Last login
display.

**Role management** - Role list. - Create and edit custom role. -
Protected system roles.

**Permission management** - Module-wise permission matrix. -
Assign/revoke permissions. - Save changes with clear confirmation and
error handling.

**Audit logs** - Searchable and filterable audit history. - Actor,
action, module, entity, and timestamp. - No edit/delete controls for
ordinary users.

Use a consistent, professional medical SaaS design. Provide responsive
layouts, reusable components, loading states, empty states, error
states, and confirmation dialogs.

### 8.3 Navigation

Doctor:

``` text
Dashboard
Calendar
Patients
Invoices
Reports
My Profile
Logout
```

Administrator:

``` text
Dashboard
User Management
Role Management
Permission Management
Doctors
Patients
Calendar
Invoices
Reports
Audit Logs
Settings
Logout
```

Future module menu items may be shown as disabled or omitted until
implemented. Never present a nonfunctional placeholder as a completed
feature.

------------------------------------------------------------------------

## 9. API specification

Base path: `/api/v1`

### Authentication

  Method   Endpoint                  Purpose
  -------- ------------------------- ----------------------------------------
  POST     `/auth/login`             Login
  POST     `/auth/refresh`           Refresh session
  POST     `/auth/logout`            Logout
  GET      `/auth/me`                Current user and effective permissions
  PATCH    `/auth/change-password`   Change password

### Users

  Method   Endpoint              Purpose
  -------- --------------------- ---------------------
  GET      `/users`              List users
  POST     `/users`              Create user
  GET      `/users/:id`          User detail
  PATCH    `/users/:id`          Update user
  PATCH    `/users/:id/status`   Activate/deactivate
  PUT      `/users/:id/roles`    Assign roles

### Roles

  Method   Endpoint                   Purpose
  -------- -------------------------- ---------------------------------
  GET      `/roles`                   List roles
  POST     `/roles`                   Create role
  GET      `/roles/:id`               Role detail
  PATCH    `/roles/:id`               Update role
  DELETE   `/roles/:id`               Delete eligible custom role
  PUT      `/roles/:id/permissions`   Replace/update role permissions

### Permissions

  Method   Endpoint                 Purpose
  -------- ------------------------ -------------------------------
  GET      `/permissions`           List permissions
  GET      `/permissions/modules`   Permissions grouped by module

### Dashboard and audit

  Method   Endpoint               Purpose
  -------- ---------------------- --------------------------
  GET      `/dashboard/summary`   Dashboard summary
  GET      `/audit-logs`          Search/filter audit logs

Use a consistent response format:

``` json
{
  "success": true,
  "message": "User fetched successfully",
  "data": {},
  "meta": null
}
```

Use consistent error responses with stable error codes. Apply correct
HTTP status codes, validation, pagination, and filtering conventions.

------------------------------------------------------------------------

## 10. Future product modules --- architecture preparation only

These are product requirements, not Phase 1 delivery commitments.

### Patient management

-   Register and update patients.
-   Search patients.
-   View patient profiles and visit history.
-   Enforce doctor ownership/assignment.

### Calendar and appointments

-   Month, week, day, and list views.
-   Schedule by date and time.
-   Sort list view chronologically.
-   Show patient and appointment status.
-   Reschedule and cancel visits.
-   Prevent overlapping appointments for a doctor.

### Invoicing

-   Generate invoice after a visit.
-   Enter the consultation/service amount during invoice creation.
-   Do not derive or require a fixed consultation fee from the doctor
    profile.
-   Preserve the amount charged on the invoice even if future prices
    change.
-   Include invoice number, doctor, patient, visit date, line items,
    totals, applicable tax/discount, and payment status.
-   Download PDF.

### Income reports

Distinguish: - Invoiced amount. - Amount actually paid. - Outstanding
amount. - Refunds.

Provide daily and monthly reports using invoice/payment records, with
doctor-level data isolation.

------------------------------------------------------------------------

## 11. Security and privacy

-   Never expose database credentials or server secrets to the frontend.
-   Validate all API payloads on the backend.
-   Use parameterized SQL.
-   Apply strict CORS and secure HTTP headers.
-   Rate-limit authentication endpoints.
-   Enforce permission and ownership checks server-side.
-   Protect cookie-based refresh operations against CSRF.
-   Do not expose stack traces or sensitive database details to clients.
-   Keep audit records free of authentication secrets.
-   Use HTTPS in production.
-   Maintain backups and test restoration.
-   Establish appropriate access, retention, consent, and
    incident-response policies before handling real patient data.
-   Review applicable Indian privacy and healthcare-data requirements
    before production use.

------------------------------------------------------------------------

## 12. Testing and acceptance criteria

Phase 1 is not complete until all applicable tests pass.

### Infrastructure and database

-   Docker Compose starts all services.
-   Health checks report correct status.
-   Backend connects to PostgreSQL.
-   Fresh database migrations succeed.
-   Seed scripts are repeatable/safe.
-   Database data survives container restart/recreation.
-   Backend handles database unavailability gracefully.

### Authentication

-   Initial Super Admin can log in.
-   Active doctor can log in.
-   Invalid credentials are rejected.
-   Inactive account cannot log in.
-   Inactive account cannot refresh an existing session.
-   Logout revokes the refresh session.
-   Protected APIs reject unauthenticated requests.

### Authorization

-   Doctor cannot access administrative APIs.
-   Doctor cannot change their own role or permissions.
-   Unauthorized permission changes are rejected.
-   Permission revocation takes effect on subsequent requests.
-   Doctor cannot access another doctor's patient or appointment
    records.
-   Ownership checks apply even when record IDs are manually changed.

### User and role management

-   Admin can create and update users.
-   Admin can assign roles.
-   Admin can activate and deactivate users.
-   Admin can create/update eligible custom roles.
-   Admin can assign/revoke permissions.
-   Last active Super Admin cannot be accidentally removed.

### Audit

-   Login success/failure is recorded according to policy.
-   User creation/update/status changes are recorded.
-   Role and permission changes are recorded.
-   Audit entries identify actor, action, module, entity, and timestamp.
-   Normal application users cannot edit/delete audit records.
-   Secrets never appear in audit snapshots.

### Frontend and delivery

-   Login works against the real backend.
-   Protected layouts work after refresh.
-   Navigation reflects effective permissions.
-   Admin screens use real APIs and database data.
-   Loading, empty, validation, and error states work.
-   README allows a developer to run the project from a clean checkout.

------------------------------------------------------------------------

## 13. Out of scope for Phase 1

Do not implement the complete versions of:

-   Patient CRUD and full patient profile.
-   Appointment scheduling and calendar interactions.
-   Consultation records.
-   Prescription management.
-   Invoice generation and PDF download.
-   Payment collection and reconciliation.
-   Daily/monthly income calculations.
-   Advanced analytics.
-   Notifications and reminders.

Keep the architecture extensible for these modules. Only implement their
foundational schema if specified above and agreed after reviewing the
reference project.

------------------------------------------------------------------------

## 14. Implementation sequence

1.  Receive and inspect the Event ERP ZIP.
2.  Write a concise reference assessment.
3.  Confirm the adapted architecture and repository structure.
4.  Initialize frontend and backend.
5.  Configure Docker Compose, networks, volumes, and health checks.
6.  Establish PostgreSQL connectivity.
7.  Implement migrations and seeds.
8.  Implement backend foundation and error handling.
9.  Implement authentication and session management.
10. Implement RBAC and ownership middleware.
11. Implement user, role, and permission APIs.
12. Implement audit services.
13. Build frontend design system and application layouts.
14. Implement login and protected routes.
15. Implement admin and doctor dashboard shells.
16. Implement user, role, permission, and audit screens.
17. Write and run automated tests.
18. Complete README, environment documentation, and handover.

Work incrementally. After each major step, run the relevant tests and
verify the actual running application.

------------------------------------------------------------------------

## 15. Final instructions to Antigravity

Treat this PRD as the Phase 1 source of truth.

Before modifying files, inspect the existing workspace and the supplied
Event ERP ZIP. Do not assume the workspace is empty. Do not overwrite
existing work without understanding it.

Reuse the Event ERP's useful Docker, authentication, RBAC, migration,
audit, and feature-architecture patterns where appropriate, adapting
them to React + Vite and Node.js.

**Critical business correction:** `doctor_profiles` must not contain
`consultation_fee`. The amount is entered during invoice creation and
stored against that invoice.

Do not build all ERP modules in Phase 1. Prioritize a working Docker
environment, PostgreSQL connectivity, secure authentication, dynamic
RBAC, user administration, and auditability.

Do not claim a feature is complete until it is connected to the real
backend/database and its tests pass. Report completed work, commands
executed, test results, known limitations, and the next implementation
step.
