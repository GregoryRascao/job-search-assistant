# CareerPilot — Priority & Ranking v1

## Purpose

This patch separates the numeric match score from the practical priority of a job application. The assessment is rule-based and explanatory; it is not a prediction of recruitment success.

## Behavior

- `Bonne cible`: reserved for high-scoring offers where an explicit mandatory-requirements section was detected, confidence is adequate, there are no apparent gaps and all but at most one mandatory requirement are supported or partially supported.
- `Candidature envisageable`: useful fit signals exist, but some requirements remain to be confirmed, or no explicit mandatory-requirements section was detected.
- `Candidature peu prioritaire`: score below 50/100, at least two apparent gaps, or at least three mandatory items are undocumented, under review, or apparent gaps.

“Non documenté” is treated as uncertainty, not proof that the candidate lacks a skill. The UI also presents the numeric score and confidence separately from priority.

The job-list priority is recalculated by the current scorer when offers are fetched. The detailed dossier persists `applicationPriority` in analysis version 2. Existing stored dossiers are not migrated or deleted; regenerate a dossier to see the new priority data.

## Files to replace

Extract this patch at the repository root, keeping folder paths:

- `apps/api/src/jobs/application-analysis.ts`
- `apps/api/src/jobs/application-analysis.spec.ts`
- `apps/api/src/jobs/scoring.ts`
- `apps/api/test/scoring.spec.ts`
- `apps/web/src/App.tsx`
- `apps/web/src/styles.css`

This patch assumes the current project already includes the URL/description import UI, the detailed application dossier and the analysis-quality changes from previous patches. It does not include `job-preview.service.ts` or modify the SQLite schema.

## Verify locally

From the repository root:

```bash
npm test
npm run build
npm run dev
```

After restarting, open the offers list to see the recalibrated priority labels. Re-run **Préparer candidature** on an existing offer to generate a dossier with its new explanation. Already saved dossiers do not update until regenerated.
