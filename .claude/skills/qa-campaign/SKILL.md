---
name: qa-campaign
description: Use when running, resuming or re-running the MTGlobal pre-launch test campaign (npm run qa, a use case number), after fixing a finding from the Pre-launch Test Report (fixes.json, rebuild, republish), or when setting up ZAP, Java or the W3C checker for use cases 38–44.
---

# Real-world test campaign (`npm run qa`)

The report artifact, its privacy rules and "don't run `npm test` and `npm run qa` at the same time" are in CLAUDE.md. This is how to run the campaign and update the report.

## After a fix
The report is built from `tests/output/qa/report/index.html` (`node tests/qa/build-report.mjs`). After a fix:
- add an entry to `tests/output/qa/fixes.json` (title, id, severity, on, reason, consequence, how, evidence)
- re-run the use case (`npm run qa -- --only <n>`)
- rebuild, then republish to the **same** URL (Artifact publish with `url`)

## How it runs
- `tests/qa/run.mjs` runs the scenarios in `tests/qa/scenarios/*.mjs` (smoke, load/stress/spike/endurance, forms, sessions, links, accessibility, browsers, print, page speed) against its own MongoDB on :27018 (`tests/output/qa/mongo-data`, content copied from the dev database, made-up accounts and requests) and its own site on :3001. It never touches :3000 or the dev data.
- Progress is saved in `tests/output/qa/progress.json` after every step: `--status`, `--resume`, `--only 26,29`, `--restart 29`, `--pause` (or Ctrl+C). `QA_FAST=1` shortens the long runs (for testing the checkpoints).
- `node tests/qa/build-report.mjs` turns the results into `tests/output/qa/report/index.html` (template `tests/qa/report.html`). Results and the report stay out of git (the repo is public; security findings).
- Use cases 38–44 use the official tools: 38 OWASP ZAP (the Windows app, headless; `winget install ZAP.ZAP`), 39 OWASP ASVS probes, 40–41 the W3C HTML/CSS checker (`vnu-jar`, a devDependency), 42 WCAG 2.2 checks in Playwright, 43 SEO + structured data, 44 ZAP logged in as the owner on the admin pages (it puts the QA database and `public/uploads` back afterwards). 38, 40–41 and 44 need Java (`winget install EclipseAdoptium.Temurin.17.JRE`); if `java` isn't found in an older shell, put `C:\Program Files\Eclipse Adoptium\jre-…\bin` on the PATH. The QA copy writes its emails to `tests/output/qa/mail`, never sends them.
