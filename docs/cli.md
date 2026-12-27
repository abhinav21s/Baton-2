# CLI reference

Use an installed `baton`, or replace it with `node packages/cli/dist/index.js` from the source directory. Supply an explicit `--root` for analysis. Commands never execute discovered scripts. Outputs go to stdout unless `--out DIRECTORY` is selected. `--format md|json|both` selects report representations; snapshots and discovery are JSON. Use `--force` only when replacing requested artifacts is authorized.

| Command | Working example |
| --- | --- |
| Help/version | `baton --help` / `baton --version` |
| Discovery | `baton discover --root ./examples/typescript-app` |
| Purposeful map | `baton map --root ./examples/typescript-app --max-depth 4` |
| Architecture/Mermaid | `baton architecture --root ./examples/typescript-app --out ./.tmp/arch --format both` |
| Context + conventions | `baton context --root ./examples/typescript-app --out ./.tmp/context --format both` |
| Task context | `baton task --root ./examples/typescript-app --task "authenticate session" --include "src/**"` |
| Handoff | `baton handoff --root ./examples/typescript-app --notes ./examples/session-notes.json` |
| Current changes | `baton changes --root ./examples/typescript-app` |
| Onboarding | `baton onboarding --root ./examples/python-app` |
| PR draft | `baton pr --root ./examples/typescript-app --notes ./examples/session-notes.json` |
| Release draft | `baton release --root /approved/git-project --from v1.0.0 --to HEAD` |
| Snapshot | `baton snapshot --root ./examples/typescript-app --out ./.tmp/before` |
| Compare | `baton compare --before ./.tmp/before/PROJECT_SNAPSHOT.json --after ./.tmp/after/PROJECT_SNAPSHOT.json` |
| Refresh | `baton refresh --root ./examples/typescript-app --previous ./.tmp/before/PROJECT_SNAPSHOT.json --out ./.tmp/after --format both` |
| Full refresh | Add `--full` to refresh |
| Agent workflow | `baton workflow --root ./examples/typescript-app --notes ./examples/session-notes.json --out ./.tmp/workflow --format both` |

Release and reference change summaries require actual selected local Git references. They fail for non-Git samples rather than invent history. `changes --from REF --to REF` also supports explicit comparison. No remote refs or revision expressions such as HEAD~1 are accepted; use a local branch, tag, HEAD or commit hash.

Common scope flags: `--max-depth 12`, `--max-files 3000`, `--max-file-bytes 200000`, `--max-total-bytes 20000000`, `--timeout-ms 15000`. Scope is bounded by schema maximums. Include/exclude globs are repeatable and follow gitignore pattern semantics. Parent ignored directories stay excluded. Nested .gitignore/.batonignore files are respected. Sensitive paths cannot be re-included.

Context flags: `--profile compact|balanced|detailed` (6000/18000/60000 maximum characters per rendered artifact), `--budget 8000`, `--tokens 2000` (explicitly an estimate at four characters/token). The smallest selected limit applies; minimum explicit character budget is 512. Markdown and JSON are measured independently and stay valid; whole items and section omissions are declared. Maps, discovery, architecture structured data and snapshots instead use assessment and MCP response limits.

Exit code 0 means successful execution; validation/runtime failures return 1 with bounded stderr diagnostics. stdout holds artifacts, while MCP stdout is exclusively protocol traffic. JSON input files are explicitly selected regular files <=20 MB. Snapshot/notes validation rejects invalid schemas. Writes preflight all requested names and refuse symlink destinations. Output directories should be outside the assessed project to avoid subsequent self-inclusion.
