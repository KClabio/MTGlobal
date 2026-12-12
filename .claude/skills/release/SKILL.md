---
name: release
description: Use when the owner explicitly asks to release the MTGlobal website or publish it on GitHub ("release", "publish on GitHub", "release 2.0.0"), or asks to rebuild an older release's notes. Covers choosing patch / minor / major, the screenshot folder, and the npm run release routine. Never release on your own or straight after a merge.
---

# Releasing the MTGlobal website

Only when the owner explicitly says so ("release", "publish on GitHub"). Never on your own, and never straight after a merge: "merge" means merge only (see CLAUDE.md, "Branches" and "Commits and releases").

- Each release is a version (one tag + GitHub Release), holding every merge since the previous one. The first was 1.0.0 (1.1.0 = every security, critical and major fix from the pre-launch test).
- **Choosing the version: decided by me at every release, without asking.** Read every waiting merge again (`git log origin/main..main`, the `## [Unreleased]` section, and `git diff --stat origin/main..main` where a message is unclear), give each merge a level, and use the **highest** one (one minor merge among patches makes a minor release):
  - **Patch** (1.0.0 → 1.0.1): small fixes, minor errors, optimisation and speed, any small change. E.g. a typo, a fixed check, a faster query. Run the release command without `--version` (it adds 0.0.1).
  - **Minor** (1.0.0 → 1.1.0): a new feature, finishing a half-done feature, a new layout: any addition or change that is quite visible and affects what visitors see or how they use the pages. E.g. the "Xác nhận yêu cầu" button, the new Trang chủ top section, the email layout. Add `--version X.Y.0` (the minor number + 1, patch back to 0).
  - **Major** (1.0.0 → 2.0.0): fundamental changes: rewriting the structure, redesigning or replacing the core tech stack or how the website works underneath. E.g. moving off Express/EJS or MongoDB, a full rewrite. Add `--version X.0.0`.
  - Say the chosen version and a one-line reason before the dry run. A version the owner names ("release 2.0.0") wins.
- Screenshots: if the decided version differs from the folder the branches used (`docs/screenshots/<expected next version>/`), `git mv` the folder to the real version and update its changelog links before the dry run.

## Release routine (owner asked for it)
1. Decide the version (see above): read the waiting merges, pick patch / minor / major, and say which and why. Rename the screenshot folder if needed.
2. On `main`, with the merges waiting there (`git log --oneline origin/main..main`); stage any extra file by name (`git add <files>`), never `git add -A`.
3. Run `npm run release -- -m "<two plain sentences>" --session <Claude-Session url>` (+ `--version X.Y.Z` for minor or major). Try `--dry-run` first: it lists the waiting merges and the version.

The script dates the `[Unreleased]` section, sets the version in `package.json`, and makes the version commit (on top of the waiting merges) with the trailer from CLAUDE.md. It then tags `vX.Y.Z`, pushes `main` (every waiting merge with it) and the tag, and creates the GitHub Release. Each release's notes hold the whole changelog from that version down to 1.0.0.

- `node scripts/release.js --notes-only 1.0.7` prints one release's notes, so an older release can be rebuilt with `gh release edit`.
