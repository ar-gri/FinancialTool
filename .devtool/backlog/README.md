# Backlog

Each work item is one markdown file in this folder, named `<id>.md` (for example `12.md`). The devtool board reads and writes these files; you can edit them directly too.

## File format

```markdown
---
id: 12
title: Filter bar for the board
status: in-progress
type: feature
priority: high
labels: ui, backlog
branch: claude/12-filter-bar-for-the-board
archived: false
created: 2026-11-24
updated: 2026-11-24
---
Free markdown description.

## Acceptance criteria
- [x] Text search
- [ ] Label filter
```

The header sits between the first two `---` lines. Each line is `key: value`, split at the first colon. One pair of surrounding quotes is stripped from values; `labels` also accepts `[a, b]`. Unknown keys are kept and written back unchanged. Line endings may be LF or CRLF; the app writes LF.

Required keys: `id` (must equal the number in the file name), `title` (not empty) and `status`. Optional keys default to `type: feature`, `priority: medium`, no labels, no branch, `archived: false` and empty dates. A file with an unknown value, a missing header or a missing required key is shown as unreadable on the board.

## Allowed values

- status: `backlog`, `todo`, `in-progress`, `in-review`, `done`
- type: `feature`, `bug`, `chore`
- priority: `high`, `medium`, `low`
- archived: `true` or `false`
- labels: comma-separated list
- branch: empty when no branch exists yet
- created, updated: dates like `2026-11-24`

## Acceptance criteria

The `## Acceptance criteria` heading starts a section that runs to the next `## ` heading or the end of the file. Lines in it of the form `- [ ] text` or `- [x] text` are the checklist. Any other text stays part of the description.

On save, the description is written first and the criteria section last. Text that follows the criteria in the file therefore moves above them.

## Creating an item

The new id is the highest file number in this folder plus 1, and the file name is `<id>.md`. Set `status` to `backlog` unless told otherwise.

Two branches that each create an item with the same id conflict on merge. Rename one file and change its `id` to resolve it.

## Status sync

When an item has a `branch`, the app looks up its pull request: an open or draft PR moves the item to `in-review`, a merged PR moves it to `done`. It never moves items backwards, so an item moved back by hand while its PR is still open moves forward again at the next sync.

## GitHub sync

When the board is connected to GitHub (settings in `.devtool/github.json`, set up from the board: a GitHub Project, or the repository's issues only), it keeps each item and one issue in line. The sync runs after every change to the backlog (about 1.5 seconds after the last one) and when "Sync GitHub" is clicked. The optional header key `issue: 47` links an item to its issue; leave it alone, or remove it to create a new issue at the next sync. The issue holds the title, the description and acceptance criteria (as its body), the labels plus a `type: <type>` label, and the closed state (done = closed as completed, archived = closed as not planned). Status and priority are fields of the Project, or the labels `status: <status>` and `priority: <priority>` when only the issues are synced.
