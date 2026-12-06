# Doctor ERP --- Phase 3 Product Requirements Document

**File:** `phase-3-prd.md`\
**Version:** 1.0\
**Phase:** Appointment Scheduling & Calendar\
**Prerequisites:** Phase 1 foundation and Phase 2 Patient Management
implemented\
**Architecture:** Existing React + Vite, Node.js, PostgreSQL and Docker
architecture

------------------------------------------------------------------------

## 1. Objective

Implement appointment scheduling and a doctor-centric calendar.

Doctors must be able to schedule visits for their assigned patients,
view appointments in calendar and chronological list formats, update
appointment details, reschedule or cancel visits, and mark visits as
completed or no-show.

The administrator must be able to view and manage appointments according
to permissions, including filtering by doctor.

Phase 3 must integrate with the existing patient module. It must not
rebuild authentication, RBAC, user management, patient management,
database infrastructure, or audit services.

## 2. Mandatory pre-implementation inspection

Before changing files:

1.  Inspect the current application and run existing tests.
2.  Review Phase 1 authentication, RBAC, audit, API conventions and
    frontend design system.
3.  Review Phase 2 patient schema, ownership rules, patient APIs and
    archive behavior.
4.  Inspect the existing `appointments` table, if it was created in an
    earlier phase.
5.  Review migration history; never modify already-applied migrations.
6.  Prepare a concise implementation plan and schema-difference report.

Reuse existing services and patterns. Preserve all existing data. If an
existing phase has a blocking defect, document and fix only what is
necessary with regression tests.

## 3. Roles and access control

### Doctor

Subject to permissions, a doctor can: - View their own calendar. - View
their own appointments in list format. - Create appointments for
patients assigned to them. - View appointment details for their own
appointments. - Update appointment date, time, duration, reason and
notes where permitted. - Reschedule appointments. - Cancel
appointments. - Mark an appointment completed or no-show. - View the
related patient profile if they retain patient access.

A doctor must not schedule appointments for a patient they are not
authorized to access.

### Super Admin

Subject to permissions, an administrator can: - View appointments across
doctors. - Filter appointments by doctor, date, status and patient. -
Create or update appointments for a selected doctor. - Reassign an
appointment to another eligible doctor. - Cancel appointments. - View
appointment history and audit records.

### Backend enforcement

All list, detail, create, update, status, cancellation, and reassignment
operations must enforce both RBAC and record ownership. Frontend
filtering is not a security boundary.

## 4. Appointment data model

Inspect the Phase 1 `appointments` table before creating or changing it.
Extend it using a new migration.

Recommended fields:

  -----------------------------------------------------------------------
  Field                               Type / rule
  ----------------------------------- -----------------------------------
  `id`                                UUID primary key

  `appointment_code`                  Unique human-readable code

  `patient_id`                        Required FK to patients

  `doctor_id`                         Required FK to doctor user

  `appointment_date`                  DATE, required

  `start_time`                        TIME, required

  `end_time`                          TIME, required

  `status`                            Controlled value

  `reason`                            Optional text

  `notes`                             Optional text; permission
                                      restricted

  `cancellation_reason`               Nullable text

  `cancelled_at`                      Nullable timestamptz

  `cancelled_by`                      Nullable FK to users

  `created_at`                        Timestamptz

  `updated_at`                        Timestamptz

  `created_by`                        FK to users

  `updated_by`                        FK to users

  `deleted_at`                        Nullable, only if consistent with
                                      existing lifecycle policy

  `deleted_by`                        Nullable FK
  -----------------------------------------------------------------------

Do not store a consultation fee in the doctor profile or appointment
record as a fixed charge. The amount charged for a visit is entered
during invoice creation in Phase 4.

### Appointment status

Use these initial statuses:

-   `SCHEDULED`
-   `CONFIRMED`
-   `COMPLETED`
-   `CANCELLED`
-   `NO_SHOW`

Define allowed state transitions in the backend. For example: -
SCHEDULED → CONFIRMED, COMPLETED, CANCELLED, NO_SHOW - CONFIRMED →
COMPLETED, CANCELLED, NO_SHOW - CANCELLED → no normal transition;
rescheduling should create a new appointment or follow a documented
reactivation policy - COMPLETED → no normal status reversal without an
explicitly authorized correction workflow - NO_SHOW → no normal
transition without an authorized correction

Do not allow arbitrary status strings from the client.

### Appointment code

Generate a unique code server-side. Enforce uniqueness in PostgreSQL and
handle concurrent creation safely. Do not use a frontend-generated code.

### Time handling

-   Store appointment date and time consistently.
-   Use the practice's configured timezone; default display timezone is
    `Asia/Kolkata`.
-   Do not interpret browser-local timestamps inconsistently.
-   Document whether appointments are stored as local date/time plus
    practice timezone or as absolute timestamps. Use one consistent
    approach throughout API, database and UI.
-   Validate that end time is later than start time.

## 5. Scheduling rules

### 5.1 Patient eligibility

-   Patient must exist and be active/not archived.
-   Doctor must be active.
-   Doctor must be authorized to access the patient.
-   For doctor-created appointments, doctor ID comes from the
    authenticated user.
-   For admin-created appointments, selected doctor must be an active
    doctor and the admin must have assignment permission.

### 5.2 Prevent overlapping appointments

A doctor must not have overlapping active appointments.

For a given doctor, appointments overlap when:

`new_start < existing_end AND new_end > existing_start`

Requirements: - Enforce overlap prevention in a concurrency-safe
manner. - Do not rely only on checking availability in the frontend. -
Use a PostgreSQL exclusion constraint with an appropriate range
representation where practical, or a transaction/locking strategy that
prevents concurrent conflicting inserts. - Exclude CANCELLED
appointments from conflict checks. - Decide and document whether NO_SHOW
and COMPLETED appointments block historical time slots. They should not
block new appointments in the past; historical records must remain
unchanged. - Return a clear conflict response when a slot is
unavailable.

### 5.3 Duration

-   User selects start and end time or a duration.
-   If duration presets are offered, make them configurable or clearly
    documented.
-   Do not assume every consultation has the same duration.
-   Enforce minimum and maximum reasonable durations server-side, with
    values documented as product configuration.

### 5.4 Rescheduling

-   Rescheduling must validate patient access, doctor access, new time
    range and conflicts.
-   Preserve the original appointment history.
-   Record old and new schedule in audit history.
-   Decide whether rescheduling updates the same appointment or cancels
    the original and creates a new linked appointment. Prefer a
    dedicated appointment history/audit record and document the chosen
    behavior.
-   Do not silently overwrite history.

### 5.5 Cancellation

-   Cancellation requires an authorized action.
-   Capture cancellation timestamp and actor.
-   Cancellation reason may be optional or required according to product
    policy; define it consistently.
-   Cancelled appointments remain visible in history and are excluded
    from default upcoming views.

## 6. Doctor calendar requirements

The calendar is the primary doctor home workflow.

### 6.1 Views

Provide: - Month view. - Week view. - Day view. - Chronological list
view.

The list view must sort by: 1. Appointment date ascending. 2. Start time
ascending. 3. Stable unique tie-breaker.

Provide previous/next navigation and a Today action.

### 6.2 Calendar event display

Each appointment should display: - Patient name. - Appointment start and
end time. - Status. - Optional short reason, if permitted.

Do not expose sensitive patient notes in calendar event summaries.

Use consistent status colors and include text labels so status is not
communicated by color alone.

### 6.3 Filters

Doctor: - Date range. - Appointment status. - Search by patient
name/code/phone within authorized scope.

Admin: - All doctor filters. - Doctor selector. - Patient filter. - Date
range. - Status.

### 6.4 Calendar interactions

-   Select an empty slot to open the create appointment form with
    date/time prefilled.
-   Select an event to open appointment details.
-   Reschedule through a clear edit/reschedule action.
-   Do not rely on drag-and-drop alone; provide accessible form
    controls.
-   If drag-and-drop is implemented, it must invoke the same backend
    validation and conflict checks.

## 7. Appointment list and detail

### List page

Display: - Appointment code. - Date. - Start/end time. - Patient. -
Doctor (admin view). - Status. - Created date where useful. - Actions
based on permission.

Support server-side pagination, sorting, filters and search.

### Appointment detail

Display: - Appointment code. - Patient identity and link. - Doctor. -
Date and time. - Status. - Reason and permitted notes. - Creation/update
metadata. - Cancellation details if applicable. - Audit/history section
if authorized.

Provide status actions based on valid state transitions.

## 8. Frontend screens

Implement: 1. Doctor calendar page. 2. Appointment list page. 3. Create
appointment form/modal. 4. Appointment detail drawer/page. 5.
Edit/reschedule form. 6. Cancellation confirmation dialog. 7. Admin
appointment management view.

Form fields: - Patient selector with server-side search limited to
authorized patients. - Doctor selector for authorized admins only. -
Date. - Start time. - End time or duration. - Reason. - Notes, subject
to permission.

Validation: - Patient required. - Doctor required where applicable. -
Date/time required. - End time after start. - No conflicting
appointment. - Patient active and accessible. - Doctor active. - Prevent
duplicate submissions. - Display server conflict details clearly.

Reuse the Phase 1/2 design system. Do not redesign unrelated screens.

## 9. RBAC permissions

Add through the existing permission system:

``` text
calendar.view
appointments.view
appointments.view_all
appointments.create
appointments.update
appointments.reschedule
appointments.cancel
appointments.complete
appointments.mark_no_show
appointments.assign_doctor
appointments.view_audit
```

Rules: - Doctors receive only the permissions required for their
workflow. - `appointments.view` remains ownership-scoped. -
`appointments.view_all` permits broader administrative access only when
granted. - Status changes and reassignment require their respective
permissions. - Backend checks must apply on every endpoint.

Do not hardcode role names as a substitute for the permission engine.

## 10. Backend API specification

Retain the Phase 1 API base path and response conventions (for example
`/api/v1`).

Recommended endpoints:

  --------------------------------------------------------------------------------
  Method                  Endpoint                         Purpose
  ----------------------- -------------------------------- -----------------------
  GET                     `/appointments`                  List appointments in
                                                           authorized scope

  POST                    `/appointments`                  Create appointment

  GET                     `/appointments/:id`              Appointment detail

  PATCH                   `/appointments/:id`              Update permitted fields

  POST                    `/appointments/:id/reschedule`   Reschedule

  POST                    `/appointments/:id/cancel`       Cancel

  POST                    `/appointments/:id/complete`     Mark completed

  POST                    `/appointments/:id/no-show`      Mark no-show

  GET                     `/calendar/events`               Calendar event range

  GET                     `/appointments/availability`     Check candidate slot
                                                           availability

  GET                     `/appointments/:id/history`      Appointment history, if
                                                           implemented
  --------------------------------------------------------------------------------

Calendar query example:

``` text
GET /calendar/events?from=2026-12-01&to=2026-12-31&view=month
```

List query parameters may include:

``` text
?page=1
&limit=20
&from=YYYY-MM-DD
&to=YYYY-MM-DD
&status=SCHEDULED
&patientId=...
&doctorId=...
&search=...
&sortBy=appointment_date
&sortOrder=asc
```

Only authorized admins may query across doctors or submit a doctor
filter.

### API behavior

-   Validate all IDs, dates, times, statuses and query parameters.
-   Use parameterized SQL.
-   Enforce patient and doctor ownership in the backend.
-   Apply pagination limits.
-   Return a consistent conflict response for overlapping slots (HTTP
    409).
-   Use transactions for appointment changes and audit events.
-   Do not expose another doctor's appointment details through conflict
    errors.

## 11. Audit requirements

Reuse the centralized audit service. Record: - Appointment created. -
Appointment details updated. - Appointment rescheduled. - Appointment
cancelled. - Appointment completed. - Appointment marked no-show. -
Doctor reassignment. - Unauthorized sensitive access attempts, where
supported by policy.

Include actor, action, module, entity ID, timestamp, and safe
before/after schedule/status data. Do not log unnecessary patient notes
or sensitive details.

Appointment mutation and required audit event must commit atomically.
Preserve appointment history; normal users cannot edit/delete audit
history.

## 12. Testing requirements

### Scheduling and database

-   Migration works against existing Phase 1/2 database.
-   Valid appointment can be created.
-   Invalid time range is rejected.
-   Inactive/archived patient cannot be scheduled.
-   Inactive doctor cannot be scheduled.
-   Doctor-created appointment uses authenticated doctor ID.
-   Doctor cannot schedule for an inaccessible patient.
-   Overlapping appointments are rejected.
-   Concurrent conflicting requests cannot both succeed.
-   Cancelled appointments no longer block a slot.
-   Reschedule validates conflicts and preserves history.
-   Appointment code uniqueness is enforced.

### Authorization

-   Doctor sees only own appointments.
-   Doctor cannot access another doctor's appointment by changing UUID.
-   Doctor cannot change doctor ownership.
-   Admin access follows permissions.
-   Unauthorized status transitions are rejected.
-   Permission revocation is enforced by backend.

### Calendar

-   Month, week and day views load correct date ranges.
-   List view sorts date/time correctly.
-   Today and previous/next navigation work.
-   Filters and search work server-side.
-   Events display correct patient, time and status.
-   Timezone behavior is tested.

### Regression

-   Phase 1 and Phase 2 tests continue to pass.
-   Login, RBAC, patient management and audit still work.
-   Docker and PostgreSQL persistence remain healthy.

## 13. Definition of done

Phase 3 is complete only when: 1. Appointment schema migration is
committed and tested. 2. Doctors can create appointments for their
authorized patients. 3. Calendar month/week/day views work. 4.
Chronological list view works. 5. Appointment details and updates work.
6. Reschedule and cancellation work with history. 7. Completion and
no-show actions work. 8. Overlap prevention is concurrency-safe. 9.
Doctor-level data isolation is verified. 10. Admin appointment view
follows permissions. 11. All appointment actions are audited. 12.
Frontend uses real APIs and PostgreSQL data. 13. Automated tests and
Phase 1/2 regressions pass. 14. README and API documentation are
updated.

## 14. Implementation sequence

1.  Inspect current Phase 1/2 implementation and run baseline tests.
2.  Review appointment schema and ownership convention.
3.  Document date/time and timezone strategy.
4.  Prepare migration plan.
5.  Add/extend appointment schema and indexes/constraints.
6.  Add appointment permissions and safe seed updates.
7.  Implement repository and scheduling service.
8.  Implement concurrency-safe overlap prevention.
9.  Implement appointment APIs and ownership checks.
10. Integrate audit events transactionally.
11. Add unit, integration and security tests.
12. Implement calendar event API.
13. Build month/week/day calendar views.
14. Build chronological list view.
15. Build create/edit/reschedule/cancel workflows.
16. Build admin appointment management view.
17. Run full regression suite.
18. Update documentation.

## 15. Instructions to Antigravity

Treat this document as the Phase 3 source of truth.

-   Inspect the actual Phase 1 and Phase 2 code before changes.
-   Reuse existing authentication, RBAC, patient ownership, audit,
    database, API and UI patterns.
-   Do not rebuild earlier phases.
-   Do not modify applied migrations; add new migrations.
-   Do not store consultation fees in doctor profiles or appointments.
-   The amount charged is entered during invoice creation in Phase 4.
-   Do not implement invoice generation, payment tracking or income
    reports in this phase.
-   Do not use fake data or nonfunctional controls.
-   Test overlapping appointment requests under concurrency.
-   Preserve historical appointment and audit data.

At handover, report migrations, APIs, screens, tests and results, known
limitations, run commands, and the recommended Phase 4 next step.

**Phase 3 success criterion:** A doctor can schedule and manage
appointments for their own patients using a reliable calendar and
chronological list, with concurrency-safe conflict prevention, correct
permissions, and complete audit history.
