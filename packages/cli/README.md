# Baton cli

Local repository context and developer handoff toolkit for Node.js 22+. MIT licensed. The shared engine is bundled; no external AI API or unpublished workspace runtime dependency is required.

```sh
baton --help
baton context --root /approved/project --out /approved/context --format both
baton handoff --root /approved/project --notes /approved/session.json
baton snapshot --root /approved/project --out /approved/snapshot
```

Analysis is read-only and local. Repository content is untrusted data. No project scripts or recommendations are executed. Static evidence does not establish passing tests or runtime behavior. Sensitive/generated files and symlinks are excluded; redaction is heuristic, so review output before sharing. Snapshots contain proprietary metadata even without full source.

Help documents discovery, mapping, architecture/Mermaid, context/task/handoff/onboarding, changes, PR/release drafts, snapshots, comparison, refresh and workflow. Outputs default to stdout. Writes require an explicit destination; existing artifacts require --force. Release notes require --from and --to local refs.
