# Release gate — Tahsili
This branch is a review draft. Do not merge or enable authentication before end-to-end verification.
- Database: existing Neon project soft-forest-63644728, neondb, production. Initial five tables and RLS were confirmed in the Console. Do not reuse any Nafis or Qudrat database.
- Test SQL 002 on an isolated empty branch before applying it. Create a dedicated login secret for the runtime role using the provider's secure settings; never commit it.
- Runtime: TAHSILI_RUNTIME_DATABASE_URL must use tahsili_runtime, not DATABASE_URL (owner). Keep all DB secrets server-side. No public/student data is seeded.
- Provider candidate: Neon managed Better Auth. Enable only after free-tier and school data policy review. Confirm the exact branch Auth URL, JWKS path, issuer, JWT algorithm and audience against actual provider configuration. Provision accounts through an approved workflow; never accept a role submitted by browser.
- Required server environment names: NEON_AUTH_BASE_URL, NEON_AUTH_JWKS_URL, TAHSILI_AUTH_AUDIENCE, TAHSILI_RUNTIME_DATABASE_URL. Keep TAHSILI_ENABLE_AUTH unset or false until verified.
- `npm test`: 60 local tests, including mocked provider/DB tests. No claim of live authentication, cryptographic integration, SQL 002 execution, or deployment.
- Before release: run live JWT valid/invalid/expired/wrong audience and cross-school checks in an isolated environment, confirm the runtime role has no direct table grants, verify account disable and session revocation behavior, test concurrent traffic and backups, and obtain school authorization before collecting student personal data. No billing upgrade without approval.
- Student workflow: diagnostics once, recommendation, practice, mastery, comprehensive assessment. Question bank remains empty until authorized files are supplied.
