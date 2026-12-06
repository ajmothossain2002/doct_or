# Doctor ERP --- Phase 2 Product Requirements Document

**File:** `phase-2-prd.md`\
**Version:** 1.0\
**Phase:** Patient Management\
**Prerequisite:** Phase 1 implemented\
**Stack:** Existing React + Vite, Node.js, PostgreSQL and Docker
architecture

------------------------------------------------------------------------

## 1. Objective

Implement a complete Patient Management module on top of the existing
Phase 1 foundation.

Doctors must be able to register, search, view and update their own
patients. The administrator must be able to manage patient records
according to configured permissions, including assigning patients to
doctors.

Phase 2 must include real frontend screens, backend APIs, PostgreSQL
persistence, validation, doctor-level ownership enforcement, audit
events and automated tests.

**Do not rebuild Phase 1.** Reuse its authentication, RBAC, database
connection, migration system, Docker setup, UI components, API
conventions and audit services.

## 2. Scope

### In scope

-   Patient registration and unique patient code generation.
-   Patient list, detail and edit screens.
-   Search, filters, sorting and server-side pagination.
-   Doctor ownership and patient assignment.
-   Admin patient management and reassignment.
-   Archive/restore using a consistent soft-delete lifecycle.
-   Patient visit-history section as a future-module placeholder with a
    real empty state.
-   Audit metadata and audit logs for patient operations.
-   Patient-specific RBAC permissions.
-   Responsive frontend, API integration, tests and documentation.

### Out of scope

-   Appointment scheduling and interactive calendar.
-   Consultation records.
-   Prescriptions.
-   Invoice creation or PDF generation.
-   Payment collection.
-   Daily/monthly income reports.
-   Notifications and reminders.

These belong to later phases. Do not implement them in Phase 2.

## 3. Mandatory pre-implementation inspection

Before changing files:

1.  Inspect the current Doctor ERP repository and README.
2.  Inspect the actual Phase 1 database schema and migration history.
3.  Inspect authentication, RBAC, API response conventions, validation,
    audit services and frontend design system.
4.  Run existing tests and record the baseline.
5.  Identify whether a `patients` table already exists from Phase 1.
6.  Produce a short implementation and migration plan.

Do not recreate existing infrastructure, duplicate services, or modify
already-applied migrations. Extend the schema using new migrations and
preserve existing data. If Phase 1 has a blocking defect, document it
and make only the necessary tested correction.

## 4. Roles and ownership

### Super Admin

Subject to configured permissions, the administrator can: - View all
patient records. - Register and edit patients. - Assign/reassign a
patient to a doctor. - Search and filter across patients. - View patient
audit history. - Archive and restore records.

### Doctor

Subject to configured permissions, a doctor can: - Register a patient
and assign the patient to themselves. - View, search and filter their
own patients. - View patient details. - Update permitted patient
information. - See the patient's visit-history section.

A doctor must not access another doctor's patients unless an explicit
authorized assignment/share relationship exists.

### Ownership convention

For the initial implementation, each patient has one primary doctor. Use
the same ID convention already adopted in Phase 1, preferably the
doctor's `users.id`.

For doctor-created records, derive `primary_doctor_id` from the
authenticated user. Never trust a doctor ID submitted by the frontend.

If multi-doctor sharing is required, introduce a `patient_assignments`
junction table with patient ID, doctor user ID, assignment metadata and
revocation/history fields. Do not add a second ownership mechanism
without documenting its source of truth.

Patient reassignment must be a dedicated permission-protected operation.
The former doctor must lose access unless another explicit assignment
remains.

## 5. Patient database model

First inspect the Phase 1 `patients` table. Extend it through a new
migration; do not recreate it.

Recommended fields:

  Field                       Type / requirement
  --------------------------- ----------------------------------------
  `id`                        UUID primary key
  `patient_code`              Unique human-readable identifier
  `full_name`                 Required VARCHAR
  `phone`                     VARCHAR; validate and normalize
  `email`                     Optional VARCHAR
  `gender`                    Optional controlled value
  `date_of_birth`             Optional DATE
  `address_line`              Optional TEXT/VARCHAR
  `city`                      Optional VARCHAR
  `state`                     Optional VARCHAR
  `postal_code`               Optional VARCHAR
  `country`                   Optional VARCHAR; India may be default
  `emergency_contact_name`    Optional VARCHAR
  `emergency_contact_phone`   Optional VARCHAR
  `notes`                     Optional TEXT; restrict access
  `primary_doctor_id`         UUID FK to doctor user
  `created_at`                TIMESTAMPTZ
  `updated_at`                TIMESTAMPTZ
  `created_by`                UUID FK to users
  `updated_by`                UUID FK to users
  `deleted_at`                Nullable TIMESTAMPTZ
  `deleted_by`                Nullable UUID FK

Do not add sensitive medical-history fields merely for possible future
use. Collect only information approved for the current workflow.
Detailed clinical information belongs in a separately permissioned
clinical-record module.

### Patient code

Generate the code on the backend. It must: - Be unique and immutable. -
Be protected by a database unique constraint. - Be generated safely
under concurrent registrations. - Not use a frontend-generated value or
expose sequential database IDs.

A format such as `PAT-YYYY-000001` is acceptable if approved. Use a
sequence or another concurrency-safe strategy.

### Phone handling

-   Normalize phone numbers consistently.
-   Validate format on the backend.
-   Preserve country code where supplied.
-   Do not assume phone numbers are unique unless explicitly required.
-   Multiple patients may share a family phone number.
-   Search must support normalized phone values.

### Database rules

-   Use foreign keys and appropriate constraints.
-   Index `primary_doctor_id`, `created_at`, patient code and fields
    used for search.
-   Use parameterized SQL.
-   Use transactions for patient changes and corresponding audit events.
-   Use soft deletion; do not cascade-delete historical business
    records.
-   Avoid adding both `is_active` and soft-delete fields if they
    represent the same lifecycle state.

## 6. Patient workflows

### Register

1.  Authorized user opens Patient Management.
2.  Selects Add Patient.
3.  Completes the registration form.
4.  For a doctor, ownership is derived from the authenticated identity.
5.  For an administrator, doctor assignment is selectable if permitted.
6.  Backend validates and generates the patient code.
7.  Patient is saved in PostgreSQL.
8.  Audit event is written in the same transaction.
9.  UI confirms success and displays the generated patient code.

### List and view

-   Doctors see only their assigned patients.
-   Administrators see records within their permissions.
-   Admin can filter by primary doctor.
-   Open a patient detail page from the list.
-   Default sort should be documented and stable, for example most
    recently updated first with patient ID as a tie-breaker.

### Search and filters

Support: - Patient name. - Patient code. - Phone number. - Assigned
doctor (admin only). - Created date range. - Active/archived status,
subject to permission.

Search/filter/pagination must run in PostgreSQL through the backend. Do
not download all records and filter in React.

### Edit

-   Check authentication, permission and ownership.
-   Validate changed fields.
-   Update `updated_at` and `updated_by`.
-   Write safe before/after audit information.
-   Do not allow a doctor to change `primary_doctor_id` through a normal
    edit request.

### Reassign

Administrator-only by default, subject to `patients.assign`: - Select
patient and new doctor. - Verify the target is an active doctor. -
Update ownership transactionally. - Record old and new doctor in audit
history. - Preserve assignment history if required by product policy.

### Archive and restore

Choose one consistent lifecycle model. Recommended: `deleted_at` and
`deleted_by` as soft deletion fields. - Archived records are excluded
from the default active list. - Authorized users may view archived
records. - Authorized administrators may restore records. - Preserve
appointments, invoices and audit history. - No normal UI hard-delete
operation.

## 7. Patient profile UI

Create a dedicated patient detail page.

### Header

-   Patient name and patient code.
-   Record status.
-   Primary doctor.
-   Edit action when permitted.
-   Archive/restore action when permitted.

### Sections

**Basic information:** name, patient code, date of birth, gender.\
**Contact:** phone, email, address.\
**Additional:** approved emergency contact and notes.\
**Record metadata:** created date, updated date, created by, updated
by.\
**Visit history:** show a real empty state such as "No visits recorded
yet." Do not invent visits or implement appointments/consultations in
this phase.

## 8. Frontend screens

### Patient list

-   Page title and patient count.
-   Add Patient action.
-   Search input.
-   Filters and clear-filter action.
-   Paginated table.
-   Patient code, name, phone, primary doctor (admin), created date,
    status.
-   View/edit row actions based on permissions.
-   Loading, empty, no-results, error and permission-denied states.

### Registration/edit form

Group fields into: 1. Basic information. 2. Contact information. 3.
Address. 4. Emergency contact (if approved). 5. Doctor assignment (admin
only).

Include required indicators, inline validation, backend error mapping,
save/cancel, duplicate-submit prevention and unsaved-change handling.

### Patient detail

-   Identity header.
-   Patient information.
-   Primary doctor.
-   Record metadata.
-   Visit-history empty state.
-   Permission-aware actions.

### Design

-   Reuse the Phase 1 design system and layout.
-   Do not redesign unrelated Phase 1 screens.
-   Responsive desktop, tablet and mobile layouts.
-   Accessible labels, keyboard navigation, visible focus and adequate
    contrast.
-   Consistent tables, forms, dialogs, notifications and loading states.
-   All controls must work against real APIs; no fake functionality.

## 9. RBAC permissions

Add patient permissions through the existing Phase 1 permission and seed
system:

``` text
patients.view
patients.create
patients.update
patients.archive
patients.restore
patients.assign
patients.view_all
patients.view_audit
```

Rules: - `patients.view` grants access only within the user's ownership
scope. - `patients.view_all` permits broader access only when granted. -
`patients.assign` controls reassignment. - Archive and restore are
separate permissions. - `patients.view_audit` controls patient-specific
audit history.

Do not bypass the permission engine with hardcoded frontend role checks.
Any protected Super Admin override must follow the existing system-role
design and be tested.

## 10. Backend API

Retain the Phase 1 base path and response conventions (for example
`/api/v1`).

  -------------------------------------------------------------------------------
  Method                  Endpoint                        Purpose
  ----------------------- ------------------------------- -----------------------
  GET                     `/patients`                     List within authorized
                                                          scope

  POST                    `/patients`                     Register patient

  GET                     `/patients/:id`                 Patient details

  PATCH                   `/patients/:id`                 Update permitted fields

  POST                    `/patients/:id/archive`         Archive

  POST                    `/patients/:id/restore`         Restore

  POST                    `/patients/:id/assign-doctor`   Reassign primary doctor

  GET                     `/patients/:id/audit-logs`      Patient audit history,
                                                          if permitted
  -------------------------------------------------------------------------------

List query parameters may include:

``` text
?page=1
&limit=20
&search=...
&sortBy=created_at
&sortOrder=desc
&status=active
&doctorId=...
&createdFrom=YYYY-MM-DD
&createdTo=YYYY-MM-DD
```

Only appropriately authorized administrators may filter across doctors
or provide `doctorId`.

API requirements: - Validate UUIDs, query parameters and request
bodies. - Apply pagination limits. - Use stable sorting with a unique
secondary key. - Use parameterized SQL. - Enforce ownership in
repository/service queries. - Never trust client-supplied doctor
ownership for doctor requests. - Use transactions for patient mutations
and required audit events. - Follow a consistent 404/403 policy that
does not disclose another doctor's records.

Example response shape:

``` json
{
  "success": true,
  "message": "Patients fetched successfully",
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

## 11. Audit requirements

Reuse the centralized Phase 1 audit service. Record: - Patient
creation. - Patient detail updates. - Patient archive and restore. -
Patient assignment/reassignment. - Sensitive unauthorized access
attempts where supported by the existing security audit policy.

Each event should identify actor, action, module, entity type, patient
ID, timestamp, and safe changed-field information. Include IP/user agent
where available.

Do not store complete sensitive patient records in audit snapshots when
changed-field snapshots are sufficient. Never log credentials or tokens.
Patient mutations and required audit events must commit atomically.
Normal users cannot edit or delete audit history.

## 12. Security and privacy

-   Enforce doctor ownership on every patient read/write endpoint.
-   Apply authorization to list, detail, update, archive, restore,
    reassignment and audit operations.
-   Validate and normalize all input server-side.
-   Use parameterized SQL.
-   Do not put patient details in URLs, analytics events or general
    application logs.
-   Restrict patient notes to authorized roles.
-   Reuse Phase 1 session security and CSRF protections.
-   Use HTTPS in production.
-   Do not expose stack traces or database errors.
-   Collect only approved and necessary information.
-   Define retention and backup policies before production use.
-   Review applicable Indian privacy and healthcare-data requirements
    before using real patient data.

## 13. Testing requirements

### Database

-   Migration works against an existing Phase 1 database.
-   Existing records remain intact.
-   Patient code uniqueness is enforced under concurrent creation.
-   Invalid doctor references are rejected.
-   Archived patients are excluded from the default list.
-   Reassignment preserves required history.
-   Patient and audit changes are transactional.

### API and security

-   Authorized doctor can register a patient.
-   Doctor-created patient is assigned to authenticated doctor.
-   Doctor cannot spoof another owner.
-   Doctor lists only their patients.
-   Doctor cannot view/update/archive another doctor's patient.
-   Admin access follows configured permissions.
-   Reassignment requires permission and an active doctor.
-   Invalid payloads are rejected.
-   Search, filtering, sorting and pagination work.
-   Archive/restore behavior is correct.
-   Audit events are written.

### Frontend

-   Patient list loads from the real API.
-   Search/filter/pagination work.
-   Registration validates and displays generated patient code.
-   Edit form loads and saves real data.
-   Unauthorized actions are hidden/disabled appropriately.
-   Backend still rejects unauthorized requests.
-   Loading, empty, error and no-result states work.
-   Responsive layout is usable.

### Regression

-   Existing login/logout works.
-   Existing RBAC remains intact.
-   Admin and doctor dashboards still load.
-   User/role/permission screens still work.
-   Docker startup and database persistence remain healthy.
-   All Phase 1 tests continue to pass.

## 14. Definition of done

Phase 2 is complete only when: 1. Patient migration is committed and
tested. 2. Registration works against PostgreSQL. 3. Patient codes are
unique and concurrency-safe. 4. List, detail and update workflows work.
5. Search, filtering, sorting and pagination run server-side. 6. Doctor
ownership is enforced on all patient endpoints. 7. Admin access follows
configured permissions. 8. Reassignment works securely, if included. 9.
Archive/restore is implemented consistently. 10. Patient operations
generate audit events. 11. Frontend is connected to real APIs. 12.
Automated tests, including cross-doctor access tests, pass. 13. Phase 1
regression tests pass. 14. README and API documentation are updated. 15.
No fake data or nonfunctional controls are presented as completed
features.

## 15. Implementation sequence

1.  Inspect Phase 1 code and run baseline tests.
2.  Review current patient schema and migration history.
3.  Produce schema-difference and migration plan.
4.  Confirm ownership convention and patient-code format.
5.  Add/extend schema using a new migration.
6.  Add patient permissions and safe seed updates.
7.  Implement patient repository.
8.  Implement patient service and validation.
9.  Implement APIs and ownership checks.
10. Integrate audit events transactionally.
11. Add unit, integration and security tests.
12. Build patient list.
13. Build registration and edit forms.
14. Build patient detail and visit-history empty state.
15. Integrate search, filters and pagination.
16. Run full regression tests.
17. Update README and API documentation.

## 16. Instructions to Antigravity

Treat this document as the Phase 2 source of truth.

-   Inspect the actual Phase 1 implementation before changing files.
-   Reuse the existing architecture, UI system, authentication, RBAC,
    database and audit services.
-   Do not rebuild or duplicate Phase 1.
-   Do not introduce a new ORM, state-management library or
    architectural pattern without a concrete reason and documented
    approval.
-   Do not modify already-applied migrations.
-   Preserve existing users and database data.
-   Do not implement calendar scheduling, consultations, invoices or
    reports in this phase.
-   Do not use fake data to simulate completed backend functionality.
-   Do not claim completion until tests verify the feature.

At handover, report: 1. Implemented features. 2. Migrations added. 3.
API endpoints added. 4. Frontend screens added. 5. Tests executed and
results. 6. Known limitations. 7. Commands to run the application. 8.
Recommended Phase 3 next step.

**Phase 2 success criterion:** An authorized doctor can securely
register, find, view and update only their own patients, while the
administrator can manage patient records according to permissions, with
all important changes audited.
