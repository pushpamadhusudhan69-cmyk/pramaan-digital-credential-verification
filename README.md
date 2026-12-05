# PRAMAAN

PRAMAAN is a digital identity and document-authenticity prototype. It contains a local, role-based trust-network workflow alongside the original document-console demonstrations.

## Run locally

Requirements: Node.js 22.5 or later.

```bash
npm install
npm run dev
```

Open the Vite URL (usually `http://localhost:5173`). This starts both the frontend and local API; if the PRAMAAN frontend is already running, it reuses it and starts the missing service. Vite proxies `/api` requests to `http://127.0.0.1:8787`. Use `Ctrl+C` to stop services started by this command.

To run either process separately, use `npm run dev:frontend` for Vite and `npm run dev:api` for the API.

## Render demo deployment

`render.yaml` configures one Node service to build and serve the frontend and API together. It keeps SQLite, uploads and signing keys on a persistent disk at `/var/data`; the PostgreSQL integration remains disabled. The persistent-disk service uses Render's paid Starter plan. Review the current price in Render before creating it.

The public demo enables the existing synthetic demo accounts. Do not enter real personal data or use this configuration for production identity verification. To deploy, connect this project from a Git repository in Render and apply the blueprint. The workspace itself must first be pushed to a repository; it currently has no Git remote.

## Optional Supabase PostgreSQL

The local SQLite database remains the default. To use Supabase, create a project and copy its PostgreSQL **connection strings** from **Connect** in the project dashboard. Use a transaction-pooler URI for the app runtime and a direct database-owner URI for migrations. If your network cannot reach Supabase's IPv6 direct endpoint, use its session-pooler URI for migrations. Do not use the Supabase service-role key or put database credentials in frontend variables.

For the runtime URI, choose **Transaction pooler** and copy its exact host; use port `6543`, username `pramaan_runtime.<project-ref>`, and SSL. For migrations, choose **Direct connection** (username `postgres`, port `5432`); if direct IPv6 is unreachable, use **Session pooler** (username `postgres.<project-ref>`, port `5432`). Copy the host and password from the dashboard rather than constructing them. Percent-encode reserved characters in passwords before putting them in a URI.

1. Copy the transaction-pooler URI from **Connect** into `PRAMAAN_DATABASE_URL` in the ignored local `.env`, using username `pramaan_runtime.<project-ref>`. Choose a strong role password and use it in this URI.
2. Copy the database-owner URI from **Connect** into `PRAMAAN_MIGRATION_DATABASE_URL` in the separate ignored `.env.migrate`. The migration command alone reads this file; never put the owner URI in `.env`.
3. Run `npm run db:migrate`. The additive migration creates `pramaan_runtime` with login enabled and without superuser, database-creation, role-creation, or `BYPASSRLS` privileges; it grants the role its table access and RLS policies. It does not import, update, or delete SQLite records.
4. In Supabase **Database → Roles**, set the password for `pramaan_runtime` to the same strong password used in the runtime URI. Do not grant it database-owner privileges.
5. Run `npm run db:verify`. Only after verification succeeds, start or restart PRAMAAN with `npm run dev`. The API rejects a superuser or RLS-bypassing runtime account. The frontend continues to call the same `/api` routes. `GET /api/health` reports the selected database as `sqlite` or `postgres`.

The API connects only as `pramaan_runtime`, a non-superuser, non-`BYPASSRLS` role. The privileged URI is read only by the migration command. The migration installs row-level security policies for organisation boundaries and consent-scoped issuer records.

`PRAMAAN_DATABASE_URL` is the runtime URI; `PRAMAAN_MIGRATION_DATABASE_URL` is a one-time migration-only URI stored separately. You do not need a Supabase project URL, anon key, or service-role key. `PRAMAAN_JWT_SECRET` is optional and is for PRAMAAN's existing backend session signing, not a Supabase key. Keep uploads and issuer private keys in the existing protected `data/` directory, or set `PRAMAAN_DATA_DIR` to a persistent private location. Only synthetic sandbox records are seeded; do not enter real personal data in the hackathon demo.

The PostgreSQL API integration tests are opt-in and require a separate disposable Supabase project. Put its runtime URI in `PRAMAAN_POSTGRES_TEST_DATABASE_URL` in `.env`, and put its migration-owner URI in the ignored `.env.test.migrate` as `PRAMAAN_POSTGRES_TEST_MIGRATION_DATABASE_URL`; set `PRAMAAN_POSTGRES_TESTS=true` in `.env` to enable the test. The owner URI is parsed only by the test module, not loaded into the normal API environment. The test creates synthetic demo seed data and a temporary verification case; the case's test records are cleaned up, but seeded demo rows remain. Do not point these tests at a database containing records you need to preserve. Without these values, the tests skip; passing SQLite tests do not establish that Supabase is connected.

## Trust-network demo

Choose **Trust network** on the landing page. Demo accounts and the shared password are shown on the sign-in screen; the seeded password is `DemoPass!26`.

The local workflow supports:

- Employer case creation, sandbox-institution selection or update before evidence is submitted, and candidate consent or revocation. Changing an institution invalidates prior consent so the candidate must authorize the new request.
- Scoped, consent-gated issuer access and protected document upload
- Genuine and altered sample-credential verification using Ed25519 signatures
- Issuer student records, credential issuance, credential revocation and audit events
- Evidence-linked verification checks, mismatch details, chain-of-custody timelines and printable reports
- Role-scoped workspaces for network administrators, institutions, employers and candidates

All organisations and personal records are synthetic sandbox data. The local API uses Node's built-in SQLite database by default and stores database files, issuer keys and uploaded documents under the ignored `data/` directory. Set `PRAMAAN_DATA_DIR` to use another local storage location. When configured, the optional Supabase mode stores trust-network records in PostgreSQL while uploads and issuer private keys remain in that protected local storage directory.

## Existing document console

The `/app` console and its registry, browser-side SHA-256 fingerprinting, upload, QR, investigation, audit and report screens remain available. Those screens are local demonstrations and are separate from the backed trust-network workflow.

## Validation and limitations

Run `npm run test:api` for the local API and workflow tests, `npm run build` for the TypeScript/Vite production build, and `npm run lint` for linting.

The local issuer is a sandbox connector, not a live university integration. PDF and image files can be stored, but OCR, scanned-document extraction, PDF structural analysis, visual forensics and advanced AI detection are unavailable; the service reports unsupported extraction honestly and does not fabricate those findings. Authentication and the seeded signing identities are demonstration-only and are not production identity infrastructure. The legacy console still contains clearly illustrative sample records and indicators.
