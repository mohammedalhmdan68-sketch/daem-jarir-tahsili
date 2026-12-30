# Release gate — Tahsili
This branch is a review draft. Do not merge or enable authentication before end-to-end verification.
- Database: existing Neon project soft-forest-63644728, neondb, production. Initial five tables and RLS were confirmed in the Console. Do not reuse any Nafis or Qudrat database.
- SQL 002 was applied and committed on the empty isolated Neon preview branch br-crimson-cell-bjnpdon7 on 2026-12-30; production has not been changed. Create a dedicated login secret for the runtime role using the provider's secure settings; never commit it.
- Runtime: TAHSILI_RUNTIME_DATABASE_URL must use tahsili_runtime, not DATABASE_URL (owner). Keep all DB secrets server-side. No public/student data is seeded.
- Provider candidate: Neon managed Better Auth. Enable only after free-tier and school data policy review. Managed Better Auth was enabled on the isolated preview branch only (free plan). The preview Auth URL was observed in the Console. The legacy /jwks endpoint returned HTTP 404; Neon documentation specifies /.well-known/jwks.json, EdDSA, and issuer/audience equal to the Auth URL origin. Code updated accordingly; live retrieval and signed-session verification remain pending. Public provider signup must not grant access to the application; approval in tahsili.accounts remains mandatory. Provision accounts through an approved workflow; never accept a role submitted by browser.
- Required server environment names: NEON_AUTH_BASE_URL, NEON_AUTH_JWKS_URL, TAHSILI_AUTH_AUDIENCE, TAHSILI_RUNTIME_DATABASE_URL. Keep TAHSILI_ENABLE_AUTH unset or false until verified.
- `npm test`: 62 local tests, including mocked provider/DB tests. No claim of live JWT authentication, cryptographic integration, runtime login, or deployment. SQL 002 was verified separately in isolated Neon preview.
- Before release: run live JWT valid/invalid/expired/wrong audience and cross-school checks in an isolated environment, confirm the runtime role has no direct table grants, verify account disable and session revocation behavior, test concurrent traffic and backups, and obtain school authorization before collecting student personal data. No billing upgrade without approval.
- Student workflow: diagnostics once, recommendation, practice, mastery, comprehensive assessment. Question bank remains empty until authorized files are supplied.

## 2026-12-30 live database evidence (preview only)
- Before migration: 5 tables, 5 RLS enabled; 0 schools/classes/accounts/memberships/audit rows; runtime role and lookup absent.
- SQL 002 completed through COMMIT. Catalog query confirmed NOLOGIN, no elevated flags, no inherited roles, zero direct table privileges, schema USAGE and lookup EXECUTE only, PUBLIC EXECUTE revoked, SECURITY DEFINER with search_path=pg_catalog.
- Synthetic active/disabled/unknown/correct-school lookup checks all returned true as neondb_owner; ROLLBACK confirmed 0 schools, 0 accounts, 5 RLS tables. Attempted SET LOCAL ROLE failed with SQLSTATE 42501; do not count this as a runtime-role connection test. No synthetic or real student records retained.
- Vercel connector lookup for daem-jarir-tahsili returned 404, and repo-filtered project list was empty in the connected Hobby team. Neon linked preview deployment exists but its Vercel browser page requires sign-in. Do not promote or set production auth until the blocked checks pass.
- No paid upgrade, production migration, live user signup, question-bank insertion, or changes to other projects made.


## Subsequent review deployment evidence
- Vercel authenticated dashboard confirmed Hobby project; preview deployment ed4a24f706261a676c43c071e342a9328cc0c2b1 Ready.
- Neon preview runtime LOGIN configured with generated secret; Vercel secret scoped to the exact review branch only. Provider URL, JWKS and audience scoped to same branch. Live /api/preview-check returned all four checks true: connected, restricted, unknownAccountDenied, jwks. This supersedes the earlier connectivity blocker.
- A synthetic example.invalid identity was created using the isolated provider API. Provider issued a session token and signed JWT; neither is committed. No real student data.
- New /api/auth permits only exact preview branch and synthetic email pattern; server owns authorization, provider session is revalidated on each request via /token, local approval mandatory, secure HttpOnly SameSite=Strict session cookie, same-origin POST, logout attempts provider revocation. Existing production auth flag remains disabled. 78 local tests pass; live portal sign-in/denial and revocation pending verification at commit time.
- Student portal is an authenticated empty-state scaffold, not an assessment engine. No results or questions seeded, no actual roster, no load certification. Amiri web font configured and 110% root sizing; exact font version 1.003 not established.
