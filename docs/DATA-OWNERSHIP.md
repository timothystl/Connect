# Data Ownership

## Connect-owned facts

Connect is authoritative for people, households, membership, contact preferences, individual
gifts, batches, deposits, funds, donor statements, volunteer records, schedules, and Serve intake.
Giving remains part of Connect. Consumers receive approved summaries rather than unrestricted
access or a second write path.

## Finance-owned facts

Finance ([timothystl/finance](https://github.com/timothystl/finance)) owns accounting imports,
chart-of-accounts mapping, budgets, actuals, balances, forecasts, planning, property finance,
compensation scenarios, QuickBooks, and payroll processing. Its production database is
`timothy-finance-db`.

Connect's legacy Finance screens still read and write the Finance-owned tables
(`src/finance-storage.js` lists them) and the Tuition Aid tables. In production
`FINANCE_STORAGE_MODE` and `TUITION_STORAGE_MODE` are `finance`, so these go to
`timothy-finance-db` through Connect's `FINANCE_DB` binding; with `connect` they use
`timothy-connect-db`. Connect-owned fund and Giving data are still read directly by those legacy
screens; that is current coupling, not the target contract. Check the live mode and data before any
migration or cleanup, and never load synthetic fixtures into production.

## External ownership

- Church Website owns public content, newsletters, public forms, and the current payroll surface.
- myMDO owns childcare families, children, schedules, attendance, billing, payments, clocks, and
  approved payroll inputs.
- QuickBooks Budget API is not an active integration. CSV/Excel budget import is authoritative
  unless a separate product decision reopens that integration.

## Contract rule

Cross-product interfaces must define schema/version, authorization, idempotency, failure behavior,
reconciliation, deprecation, and rollback. No consumer may turn a projection into an authoritative
writer accidentally.

The first proposed production-shaped interface is
`contracts/giving-summary-v1.schema.json`. Connect remains its producer and authoritative Giving
owner; Finance is the consumer. It exposes fund/period aggregates, counts, integer-cent totals, and
reconciliation state while excluding donor, person, household identifier, address, and contact
fields. The schema and synthetic example do not create a runtime endpoint or authorize production
reads.

`contracts/message-delivery-v1.schema.json` defines a proposed Connect-to-delivery-adapter request
for email, SMS, and Web Push. It carries bounded channel-specific contact/content fields,
idempotency, correlation, and an explicit transactional-or-consented authorization check. It does
not contain provider credentials or authorize a runtime provider call, queue, scheduled delivery,
or production traffic. Connect remains responsible for the message purpose, recipient eligibility,
and audit record; an adapter may report delivery outcome but does not become the source of truth for
people, consent, or message history.
The paired `message-delivery-result-v1.schema.json` limits adapter outcomes to accepted, delivered,
temporary failure, or permanent failure with explicit retry, dead-letter, or no-retry disposition.
It forbids unbounded raw provider responses.

`contracts/person-reference-v1.schema.json` defines an audience-bound pseudonymous reference for a
Connect-authoritative person record. It never exposes the internal numeric `person_id`, identity or
contact fields, demographics, household/membership, Giving, roles, or permissions. References are
separate per consumer and explicitly carry `authorizationGranted: false`; correlation never grants
access. The schema and examples do not create a lookup, matching flow, account link, shared login,
database mapping, or production identity traffic.

## Annual report

Connect owns the annual report (`annual_reports`, `annual_report_sections`, `annual_membership_snapshots`; photos in R2 under
`annual-report/<year>/`). Membership, register, giving and attendance figures are copied in from
Connect when a report is started or refreshed, and can be typed over. Assets, income and expenses are
typed in from Finance's reports; there is no feed. Baptized members, confirmed members and distinct
member households are captured once at midnight Central on January 1 for the year just ended, whether
or not a report has been started. The snapshot is independent of report drafts and contains the actual
capture timestamp. Existing reports are updated in their blank or automatic cells; typed overrides are
preserved. Starting or refreshing a report uses the snapshot for either year when available. Older
years without a capture use the previous saved report for comparison or require verified manual
values; today's directory is not used for past years. Readers need Reports; writers
also need Directory edit. Giving and finance tables are withheld from roles without those permissions.

## Giving import interface

Official Breeze and CSV imports run from Finance's Data & Imports → Giving imports, using the
admin-only `giving-import-v1` contract. Connect remains the authoritative giving backend and owns
people and permissions. The former immediate import endpoints return a relocation message.
`giving_import_jobs`, `giving_import_history`, `giving_import_people` and `giving_import_guards`
implement preview, atomic resumable application, provenance and donor backfill. Missing payments are
not automatically deleted; protected gifts retain local corrections and deposit links. A preview
marks payments already held identically as unchanged (applying them writes nothing), fills check
numbers from Breeze's account log (the giving list has none), keeps recorded check numbers and
notes when Breeze sends none, never matches a
blank Breeze donor number to a person, and sets negative amounts (refunds, adjustments) aside for
staff to record as refunds. Connect's old Breeze Giving Sync card points to Finance. Giver letters
include everyone who gave in the year, including people since marked inactive, and the letters
status reports gifts with no donor (`unassigned`). Deploy Connect
before the companion Finance interface. No real contributions are imported as part of deployment.
