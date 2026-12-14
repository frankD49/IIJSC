# IIJSC Stroke Research Registry — PocketBase build

Private, responsive web app taking an eligible stroke case from **data entry →
review → coded CSV export**, driven by `data-dictionary.csv` as the single
source of truth. Backend is **PocketBase 0.43** (collections + API rules +
`pb_hooks`); frontend is Next.js 15 + TypeScript.

## Layout

| Path | Role |
|---|---|
| `data-dictionary.csv` | Versioned field dictionary: key, label, definition, type, allowed values, unit, source, required stage, `essential_at_submit`, missing-data options, visibility rule, validation rules, export file. |
| `pb/pb_migrations/` | Collection schema + API rules + indexes (incl. partial unique index on `client_request_id`). |
| `pb/pb_hooks/main.pb.js` | Code generation (`P-…`, `E-…` via `counters`), edit-lock guards, status-field protection, submit/approve/return/reopen endpoints `/api/registry/{submit,review}`, field-level `audit_log`, follow-up milestone generation, death propagation (`NA`), users self-edit guard. |
| `pb/pb_public/rcf/` | Registry Contact Finder — single-page web app served by PocketBase at `/rcf/`; links participant codes to phone numbers in the `contact_links` collection (excluded from exports). |
| `pb/pb_hooks/registry-utils.js` | Shared hook helpers (CJS module; required per-callback — PocketBase hook callbacks run in isolated realms, file scope is not shared). |
| `lib/` | `dictionary.ts` (loader), `csv.ts`, `validation.ts` (ranges, cross-field rules, essential-at-submit), `measures.ts` (summary metrics), `export.ts` (CSV + manifest builder), `pb.ts`/`pb-browser.ts` (server/browser clients). |
| `deploy/` | `ON-PREM.md` — self-hosted runbook (mini-PC + travel router, $0/month). |
| `app/` | Pages: `/` case register, `/episodes/new`, `/episodes/[id]` (dictionary-driven form), `/review`, `/export`, `/summary`, `/admin`, `/login`; `actions.ts` server actions; `api/export/route.ts` zipped export. |
| `scripts/` | `check-dictionary.ts`, `seed.ts`, `verify-export.ts`, `test-rules.ts`, `recalc-summary.ts`, `lib.ts`. Node 24 runs them via native TS type-stripping. |

## Commands

```bash
# install deps once
npm install

# create/reset the backend database
npm run pb:migrate
pocketbase superuser upsert --dir pb/pb_data admin@iijsc.test <password>

# run PocketBase (http://127.0.0.1:8090, admin UI at /_/)
npm run pb

# seed users + synthetic cohort (ischaemic, haemorrhagic, unknown-onset,
# rehab-only, recurrent, unreachable follow-up, death propagation)
npm run seed

# checks
npm run check:dictionary   # dictionary integrity + identifier boundary
npm run test:rules        # backend permission tests (UPDATE locks, workflow)
npm run verify:export     # builds export via the real code path, verifies
                          # counts + sha256 manifest into exports/<ts>/
npm run verify:summary    # recomputes the five summary measures from the
                          # exported CSVs; asserts agreement with the page

# frontend
npm run dev               # http://localhost:3000
npm run build
```

Seed users (password `registry-staff-123`): `entrant@iijsc.test` (data_entry),
`reviewer@iijsc.test` (reviewer), `exporter@iijsc.test` (admin, `can_export`).

## Workflow

`draft → submitted → approved`, `return` (submitted→returned, reason required),
`reopen` (approved→draft, reason required, removes the episode from the current
approved export). All transitions go through `/api/registry/{submit,review}` —
direct `status` PATCHes are rejected by hooks. Edit lock: episodes are read-only
for non-superusers once they leave `draft`/`returned`; `acute_outcomes` and
`rehab_stays` inherit the parent lock. `follow_ups` stay editable after approval
because the 30/90/180-day milestones accrue later.

## Export

`GET /api/export` (requires `can_export` or admin; recorded in `export_events`)
returns a zip containing `episodes.csv` (one row per episode), `rehab_stays.csv`,
`follow_ups.csv`, `data-dictionary.csv`, `manifest.json` (version, filters,
approval rule, row counts, SHA-256 per file). Missing-data codes `UNK/ND/NP/NA`
are preserved. No direct identifiers exist in the schema — `check-dictionary`
enforces the boundary.

## Field provenance

The dictionary is aligned to three protocols (each field's definition names its
source). **SSNAP** (UK Sentinel Stroke National Audit): in-hospital onset,
arrival mode, first ward type, stroke-unit admission/arrival, onset during
sleep, swallow screen, comorbidity set. **Get With The Guidelines–Stroke**
(AHA/ASA): first-NIHSS timestamp and precision, thrombolysis-not-given reason,
discharge antithrombotic/statin, pre-stroke and discharge mRS handling.
**SIREN** (Stroke Investigative Research and Educational Network, West Africa):
ethnicity, education, heart failure, dyslipidaemia, CKD, HIV, sickle cell,
alcohol, lifestyle/psychosocial factors (INTERSTROKE-derived), family history,
hypertension treatment status, admission BP, OCSP clinical classification,
TOAST ischaemic aetiology, SMASH-U haemorrhage aetiology, ECG/echo/carotid
workup. No new field is essential-at-submit — that list stays deliberately
short pending protocol sign-off.

## Acceptance status (synthetic cohort)

- `check:dictionary` — 50 fields, all checks pass.
- `test:rules` — data-entry `UPDATE` on approved/submitted records rejected at
  the backend (403); direct status flips rejected; reviewer field edits denied;
  export_events write restricted; anonymous listing returns empty set; positive
  workflow paths verified (draft→submitted→approved; reopen requires reason).
- `verify:export` — 5 approved episodes → 5 `episodes.csv` rows; participant
  with 2 episodes counted once; episode with 2 rehab stays appears once in
  `episodes.csv` and twice in `rehab_stays.csv`; all exported columns have
  dictionary entries; manifest SHA-256s match.
- Export endpoint: anonymous → redirect to login; `data_entry` role → 403.
- `verify:summary` — all five Phase 4 measures recomputed independently from
  `episodes.csv`/`rehab_stays.csv`/`follow_ups.csv` agree with the summary
  page's computation (`lib/measures.ts`).
