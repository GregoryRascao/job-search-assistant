# CareerPilot — Seniority parsing fix v1

## Cause
The parser inferred seniority from the full job header. When the title said `Java Developer Junior` and a separate field said `Contract: Internship`, the generic `internship` term was found first and incorrectly set seniority to `internship`.

## Fix
Seniority is now inferred from the extracted job title first. If no seniority level is present in the title, the parser falls back to the header context (so `Back-End Developer` with `Mid-Senior level role` can still be classified as `medior`). Employment type remains inferred separately as `internship`.

## Apply
From the project root:
1. Stop CareerPilot with `Ctrl+C`.
2. Extract this ZIP into the root of `job-search-assistant`, preserving folders and replacing the included file.
3. Run:

```bash
npm test
npm run build
```

4. If both pass, restart with `npm run dev`.

This patch replaces only `apps/api/src/jobs/job-preview.service.ts`. It does not touch SQLite, saved jobs, applications, or test files.
