# Workflows and examples

Assume `baton` below means the approved installed CLI. Paths are examples to replace with the selected local scope. All output writes require an explicitly selected `--out` directory; existing files require explicit replacement authorization through `--force`.

## Context or onboarding

Run `baton discover --root /project`, then `baton context --root /project --profile balanced --format both --out /approved/context`. For onboarding, use `baton onboarding --root /project`. Inspect the references and warnings before presenting the result. MCP equivalents: `get_project_summary`, `generate_project_context`, `generate_onboarding`.

## Task preparation

Run `baton task --root /project --task "understand authentication" --profile compact`. Inspect ranked files and reasons. Adjust with repeatable `--include` and `--exclude` globs; explain if the task finds no matches. MCP equivalent: `generate_task_context` with `task` and optional scope options. This prepares context, not a code change.

## Handoff

Ask for missing developer notes only when they matter. Accepted note keys are `completed`, `decisions`, `blockers`, `pending` (string arrays), `notes` and `motivation` (strings). Run `baton handoff --root /project --notes /approved/session.json --out /approved/handoff --format both`. MCP equivalent: `generate_handoff` with notes. Preserve reported/observed distinctions and unknown test status. For the orchestrated local sequence use `baton workflow --root /project`.

## Architecture, PR and release drafts

Use `baton architecture --root /project --out /approved/architecture --format both` for Markdown, JSON and editable Mermaid. `baton pr --root /project` describes current local status as a review draft. `baton release --root /project --from v1.0.0 --to HEAD` requires both explicit local refs; no fetch occurs. MCP equivalents are `get_project_architecture`, `generate_pr_description` and `generate_release_notes`.

## Snapshot and refresh

Run `baton snapshot --root /project --out /approved/before`. After authorized development changes, `baton refresh --root /project --previous /approved/before/PROJECT_SNAPSHOT.json --out /approved/after --format both`. Compare with `baton compare --before /approved/before/PROJECT_SNAPSHOT.json --after /approved/after/PROJECT_SNAPSHOT.json`. Snapshot storage may contain proprietary metadata even after redaction. MCP takes snapshot objects, never arbitrary input file paths.

## Manual fallback checklist

1. Establish the selected root and available authorized files. Exclude credentials, actual environment files, keys, generated directories, symlinks and unrelated files.
2. Read available manifests and documented project purpose. Identify only evidenced technologies and commands. Record commands without running them.
3. Select important paths, entry-point declarations, static imports and convention files. Clearly label filename-based purpose inference and unknown runtime behavior.
4. Review available Git status/history only through read-only authorized tools. If absent, mark branch, commit, staging and recent changes unknown.
5. Record TODO/FIXME and explicit task documents with relative file/line references. Incorporate only supplied session notes as reported information.
6. Use the requested report sections and evidence labels. Check every important claim has a source or an explicit unknown/inference label. State omitted files, limits and unverified tests. Do not fabricate a Baton snapshot from a partial manual review or pretend the engine ran.
