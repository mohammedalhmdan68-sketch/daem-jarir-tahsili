
### Five-subject review phase (2026-12-30)
- Added ecology to database, API validation, student journey, and staff reporting. Diagnostic/mock design retains 60 items (12 per subject); practice 10. This is an internal proposed distribution, not an assertion about the official exam.
- Updated independent responsive visual system, school-student terminology, five-subject cards, actual bank counts, and scoped diagnostic performance. Homepage routes to signed-in portal.
- Local Node suite: 113/113. Browser visual test could not run locally because the installed Chromium wrapper has no executable. Live migration and transactional verification required before release.
- Production release remains blocked. No bank supplied; no student registration opened.
- Live Neon review branch: migration 007 committed successfully; transactional verification completed (BEGIN, DO, ROLLBACK, SELECT), including blocking four-subject readiness, 12 questions per subject, score 48/60, ecology recommendation/practice, and staff report. Post-rollback counts bank/attempts/items = 0/0/0; runtime execute true, PUBLIC execute false.
- Vercel review commit d66265e9a046a8f6e95ca72e9873d31f60df1051 Ready. Live portal loaded; computed font-family Amiri with root 17.6px (110% of 16px), no horizontal overflow at current viewport. Exact font file version and authenticated dashboard/student mobile visual acceptance not yet verified.
- Verified preview URL: https://daem-jarir-tahsili-rbs85v4tf-mohammedalhmdan68-sketch.vercel.app/portal.html
